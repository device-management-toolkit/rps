/*********************************************************************
 * Copyright (c) Intel Corporation 2024
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import tls from 'node:tls'
import crypto from 'node:crypto'
import { Duplex } from 'node:stream'
import type Server from 'ws'
import ClientResponseMsg from './utils/ClientResponseMsg.js'
import { AMT_ODCA_ROOT_CERTS } from './certs/amt-odca.js'
import {
  AMT_DICE_DEBUG_ROOT_CERTS,
  AMT_DICE_DEBUG_SUBCA_CERTS,
  AMT_DICE_ROOT_CERTS,
  AMT_DICE_SUBCA_CERTS
} from './certs/amt-dice.js'
import { Environment } from './utils/Environment.js'
import Logger from './Logger.js'
import { ensurePemCertificate } from './utils/certHelpers.js'
import {
  checkAmtChain,
  checkDiceEditionAgainstRoot,
  describeChain,
  dnAttribute,
  isDiceChain,
  sanitizeForLog,
  type ChainFinding
} from './utils/amtChainDiagnostics.js'

const logger = new Logger('TLSTunnelManager')

let sessionCounter = 0
const tlsInputDrainTimeoutMs = 1000

/**
 * The device's certificate chain was refused. `message` is the full reason for the logs and `summary` is a short
 * explanation that says which kind of chain failed, for the provisioning status.
 */
export class AmtChainVerificationError extends Error {
  constructor(
    message: string,
    readonly summary: string
  ) {
    super(message)
    this.name = 'AmtChainVerificationError'
  }
}

interface ChainVerdict {
  ok: boolean
  reason: string
  /** Set when the chain is refused. */
  summary?: string
}

export interface TrustedAmtRoot {
  cert: crypto.X509Certificate
  /** True for a pre-production (debug) root. Such a root is only present when explicitly enabled. */
  debug: boolean
  /** True for a DICE root (AMT 22+), whose chains must also contain the pinned Intel DICE SubCA. */
  dice: boolean
}

/**
 * The roots an AMT chain may terminate at: the ODCA roots (AMT 21 and earlier) and the release DICE
 * roots (AMT 22+) always, and the DICE debug root only when `allowDiceDebugRoot` is set, for
 * pre-production hardware.
 */
export function getTrustedAmtRoots(allowDiceDebugRoot: boolean): TrustedAmtRoot[] {
  const sources: { pems: string[]; debug: boolean; dice: boolean }[] = [
    { pems: AMT_ODCA_ROOT_CERTS, debug: false, dice: false },
    { pems: AMT_DICE_ROOT_CERTS, debug: false, dice: true }
  ]
  if (allowDiceDebugRoot) {
    sources.push({ pems: AMT_DICE_DEBUG_ROOT_CERTS, debug: true, dice: true })
  }
  const roots: TrustedAmtRoot[] = []
  for (const { pems, debug, dice } of sources) {
    for (const pem of pems) {
      try {
        roots.push({ cert: new crypto.X509Certificate(pem), debug, dice })
      } catch (err) {
        logger.warn(`Failed to parse trusted AMT root: ${(err as Error).message}`)
      }
    }
  }
  return roots
}

function spkiDer(cert: crypto.X509Certificate): Buffer {
  return cert.publicKey.export({ type: 'spki', format: 'der' }) as Buffer
}

/**
 * Extra checks for a chain that ends at a DICE root, from Intel's "Verifying the ODCA Certificate Chain".
 * Returns the reason the chain is refused, or undefined when it passes.
 *
 * The DCP DICE root is not Intel's own, so a signature from it is not enough: the chain must contain Intel's
 * DICE SubCA (CAID:343_1), the certificate Intel names as the one to verify against for Nova Lake and later.
 * The release SubCA is required for the release root and the debug SubCA for the debug root. Every certificate
 * that issues another one must also be a CA, as in any other certificate chain verification.
 */
export function diceChainRefusal(chain: crypto.X509Certificate[], debug: boolean): string | undefined {
  const pins = (debug ? AMT_DICE_DEBUG_SUBCA_CERTS : AMT_DICE_SUBCA_CERTS).map((pem) =>
    spkiDer(new crypto.X509Certificate(pem))
  )
  if (!chain.some((cert) => pins.some((pin) => pin.equals(spkiDer(cert))))) {
    const edition = debug ? 'debug ' : ''
    return `chain is signed by the DCP DICE ${edition}root but does not contain the pinned Intel DICE ${edition}SubCA CAID:343_1`
  }
  for (let i = 1; i < chain.length; i++) {
    if (!chain[i].ca) {
      return `chain[${i}] issues a certificate but is not a CA certificate (basicConstraints CA:TRUE is missing)`
    }
  }
  return undefined
}

function dicePolicySummary(refusal: string): string {
  return refusal.includes('not a CA certificate')
    ? 'an issuer is not a CA certificate'
    : 'not issued by the Intel DICE SubCA'
}

/** Name and fingerprint of a trusted root, marking the debug root: the release and debug DICE roots share a subject. */
function describeTrustedRoot({ cert, debug }: TrustedAmtRoot): string {
  const name = dnAttribute(cert.subject, 'CN')[0] ?? cert.subject.replace(/\n/g, ' ')
  return `${sanitizeForLog(name)} fp256=${cert.fingerprint256}${debug ? ' [DICE debug root]' : ''}`
}

interface TLSTunnelOptions {
  allowPostCcmTransitionSelfSigned?: boolean
}

export class TLSTunnelManager {
  private clientSocket: Server
  private clientId: string
  private rejectUnauthorized: boolean
  private legacyTlsCompatibility: boolean
  private caCerts: string | undefined
  private tlsSocket: tls.TLSSocket | null = null
  private duplexStream: Duplex
  private connected = false
  private handshakeStarted = false
  // Set once a handshake record (0x16) from the peer has been seen on this session. Before
  // that, this reader treats application-data records as stale; after it, TLS 1.3
  // may deliver the remaining server handshake as encrypted 0x17 records.
  private serverHandshakeSeen = false
  private preHandshakeBuffer: Buffer = Buffer.alloc(0)
  private pendingData: Buffer[] = []
  private sessionId: string
  private intentionalClose = false
  /** Rejects the connect() in progress, so closing the tunnel never leaves it waiting forever. */
  private rejectPendingConnect?: (error: Error) => void
  private inputEnded = false
  private writeBuffer: Buffer[] = []
  private flushPending = false
  private peerChainDer: Buffer[] = []
  private allowPostCcmTransitionSelfSigned: boolean

  constructor(
    clientSocket: Server,
    clientId: string,
    rejectUnauthorized: boolean,
    legacyTlsCompatibility = false,
    caCerts?: string,
    options?: TLSTunnelOptions
  ) {
    this.clientSocket = clientSocket
    this.clientId = clientId
    this.rejectUnauthorized = rejectUnauthorized
    this.legacyTlsCompatibility = legacyTlsCompatibility
    this.caCerts = caCerts
    this.allowPostCcmTransitionSelfSigned = options?.allowPostCcmTransitionSelfSigned === true
    this.sessionId = `${clientId}-${++sessionCounter}-${Date.now()}`
    this.duplexStream = this.createWebSocketDuplex()
  }

  getSessionId(): string {
    return this.sessionId
  }

  private getLegacyServerConnectFlag(): number | undefined {
    return (crypto.constants as unknown as { SSL_OP_LEGACY_SERVER_CONNECT?: number }).SSL_OP_LEGACY_SERVER_CONNECT
  }

  private applyLegacyTlsCompatibility(tlsOptions: tls.ConnectionOptions): void {
    // Keep support for newer protocol versions while allowing older AMT stacks to negotiate TLS 1.1.
    tlsOptions.minVersion = 'TLSv1.1'

    // OpenSSL SECLEVEL=0 relaxes minimum policy checks for legacy certificates/ciphers.
    // It does not force a weak cipher; the negotiated cipher is still the best mutually supported option.
    tlsOptions.ciphers = 'DEFAULT:@SECLEVEL=0'
    logger.warn('TLS connect: enabling legacy AMT TLS compatibility profile (TLSv1.1+/SECLEVEL=0)')

    const legacyFlag = this.getLegacyServerConnectFlag()
    if (typeof legacyFlag === 'number') {
      // Needed for older AMT TLS stacks that still request legacy renegotiation.
      const existingSecureOptions = typeof tlsOptions.secureOptions === 'number' ? tlsOptions.secureOptions : 0
      tlsOptions.secureOptions = existingSecureOptions | legacyFlag
    } else {
      logger.warn('TLS connect: SSL_OP_LEGACY_SERVER_CONNECT is unavailable in this runtime')
    }
  }

  private logNegotiatedTLSDetails(): void {
    if (this.tlsSocket == null) {
      return
    }

    const protocol = this.tlsSocket.getProtocol() ?? 'unknown'
    const cipher = this.tlsSocket.getCipher?.()
    const cipherInfo = cipher != null ? `, cipher=${cipher.name} (${cipher.version})` : ''
    logger.info(`TLS connected: protocol=${protocol}${cipherInfo}, session=${this.sessionId}`)
  }

  private createWebSocketDuplex(): Duplex {
    return new Duplex({
      read: (): void => {},
      write: (chunk: Buffer, encoding: BufferEncoding, callback: (error?: Error | null) => void): void => {
        // Buffer the chunk - will be flushed after TLS write completes
        this.writeBuffer.push(Buffer.from(chunk))

        // Schedule flush on next tick to collect all TLS record fragments
        if (!this.flushPending) {
          this.flushPending = true
          setImmediate(() => {
            this.flushWriteBuffer()
          })
        }
        callback(null)
      }
    })
  }

  private flushWriteBuffer(): void {
    this.flushPending = false
    if (this.intentionalClose || this.inputEnded) {
      this.writeBuffer = []
      return
    }
    if (this.writeBuffer.length === 0) {
      return
    }

    // Combine all buffered chunks into a single message
    const combined = Buffer.concat(this.writeBuffer)
    this.writeBuffer = []

    const base64Data = combined.toString('base64')
    const msg = ClientResponseMsg.get(this.clientId, base64Data, 'tls_data', 'ok')
    msg.tlsSessionId = this.sessionId
    try {
      this.clientSocket.send(JSON.stringify(msg), (err?: Error) => {
        if (err) {
          logger.error(`Flush failed: ${err.message}`)
        }
      })
    } catch (err) {
      logger.error(`Flush exception: ${(err as Error).message}`)
    }
  }

  injectData(data: Buffer): void {
    if (!this.connected && !this.serverHandshakeSeen) {
      // RPC chunks are not record boundaries. Buffer complete records so a stale
      // application's header and payload are discarded together, even across chunks.
      this.preHandshakeBuffer = Buffer.concat([this.preHandshakeBuffer, data])
      // Before ServerHello, each buffered record must start with a TLS content type
      // and legacy version prefix. Let OpenSSL reject malformed input immediately.
      const validHeader = (): boolean =>
        this.preHandshakeBuffer.length === 0 ||
        (this.preHandshakeBuffer[0] >= 0x14 &&
          this.preHandshakeBuffer[0] <= 0x17 &&
          (this.preHandshakeBuffer.length < 2 || this.preHandshakeBuffer[1] === 0x03))
      while (this.preHandshakeBuffer.length > 0) {
        if (!validHeader()) {
          this.forwardTlsData(this.preHandshakeBuffer)
          this.preHandshakeBuffer = Buffer.alloc(0)
          return
        }
        if (this.preHandshakeBuffer.length < 5) return
        const recordLength = 5 + this.preHandshakeBuffer.readUInt16BE(3)
        if (this.preHandshakeBuffer.length < recordLength) return
        const contentType = this.preHandshakeBuffer[0]
        const record = this.preHandshakeBuffer.subarray(0, recordLength)
        this.preHandshakeBuffer = this.preHandshakeBuffer.subarray(recordLength)
        if (contentType === 0x17) continue
        if (contentType === 0x16) {
          this.serverHandshakeSeen = true
          this.forwardTlsData(Buffer.concat([record, this.preHandshakeBuffer]))
          this.preHandshakeBuffer = Buffer.alloc(0)
          return
        }
        // Preserve alerts and other records for the TLS library to validate.
        this.forwardTlsData(record)
      }
      return
    }
    // After ServerHello, forward chunks immediately, including encrypted TLS 1.3
    // handshake records and chunks beginning in the middle of a record.
    this.forwardTlsData(data)
  }

  private forwardTlsData(data: Buffer): void {
    // Capture server certificates from TLS Handshake Certificate message (type 0x0b)
    // before OpenSSL processes them, so we can diagnose verification failures
    if (!this.connected && data.length > 5 && data[0] === 0x16) {
      this.extractHandshakeCerts(data)
    }

    if (this.handshakeStarted) {
      this.duplexStream.push(data)
    } else {
      this.pendingData.push(data)
    }
  }

  /**
   * Attempts to extract certificate bytes from a TLS message, handling
   * both standard handshake records and fragmented data.
   */
  private findCertificateInTlsData(data: Buffer): Buffer[] {
    const certs: Buffer[] = []

    // Try to find Certificate handshake message (type 0x0b) at various positions
    for (let i = 0; i < data.length - 8; i++) {
      if (data[i] === 0x0b) {
        // Found potential Certificate message at offset i
        // Next 3 bytes are the length of the message
        const msgLen = (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]
        if (i + msgLen + 4 > data.length) continue // Message extends beyond buffer

        // Next 3 bytes are the cert_list_length
        const certsLen = (data[i + 4] << 16) | (data[i + 5] << 8) | data[i + 6]
        let offset = i + 7
        let certIndex = 0

        // Extract all certificates from the list
        while (offset + 3 < i + 4 + msgLen && certIndex < 10) {
          const certLen = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2]
          offset += 3
          if (offset + certLen > data.length) break
          certs.push(data.subarray(offset, offset + certLen))
          offset += certLen
          certIndex++
        }
        if (certs.length > 0) break
      }
    }
    return certs
  }

  /**
   * Parses raw TLS Handshake record to extract Certificate messages.
   * TLS record: [type 1B][version 2B][length 2B][handshake...]
   * Handshake Certificate: [type=0x0b 1B][length 3B][certs_length 3B][cert entries...]
   * Each cert entry: [cert_length 3B][DER cert data...]
   */
  private extractHandshakeCerts(data: Buffer): void {
    try {
      const certs = this.findCertificateInTlsData(data)
      if (certs.length === 0) return

      // Capture the raw DER chain for downstream verification. Node's getPeerCertificate()
      // can truncate the chain when validation fails, so we keep the wire-format copy.
      this.peerChainDer = certs
    } catch (err) {
      logger.silly(`extractHandshakeCerts: ${(err as Error).message}`)
    }
  }

  private async connectAttempt(useLegacyProfile: boolean): Promise<void> {
    return await new Promise((resolve, reject) => {
      let settled = false
      const settleReject = (err: Error): void => {
        if (settled) return
        settled = true
        this.rejectPendingConnect = undefined
        reject(err)
      }
      const settleResolve = (): void => {
        if (settled) return
        settled = true
        this.rejectPendingConnect = undefined
        resolve()
      }
      this.rejectPendingConnect = settleReject

      logger.debug(
        `TLS connect attempt: profile=${useLegacyProfile ? 'legacy-compat' : 'modern-default'}, rejectUnauthorized=${this.rejectUnauthorized}, session=${this.sessionId}`
      )

      // We always pass rejectUnauthorized=false to Node and do the trust evaluation
      // ourselves after secureConnect. Node delegates to OpenSSL's default verify, which
      // enforces Extended Key Usage strictly — that rejects AMT's RCFG activation cert
      // (valid Intel OnDie chain but no serverAuth EKU) with INVALID_PURPOSE. Our custom
      // verifiers walk the chain cryptographically and skip the EKU check, which is the
      // behavior we want for AMT management TLS.
      const doCustomVerification = this.rejectUnauthorized
      let chainRefused = false

      const tlsOptions: tls.ConnectionOptions = {
        socket: this.duplexStream as any,
        ca: this.caCerts != null ? ensurePemCertificate(this.caCerts) : AMT_ODCA_ROOT_CERTS,
        rejectUnauthorized: false
      }

      if (useLegacyProfile) {
        this.applyLegacyTlsCompatibility(tlsOptions)
      }

      this.tlsSocket = tls.connect(tlsOptions, () => {
        if (doCustomVerification) {
          const verifyResult =
            this.caCerts != null
              ? this.verifyPeerAgainstCustomCA(this.tlsSocket!)
              : this.verifyAmtChainAgainstODCA(this.tlsSocket!)

          if (!verifyResult.ok) {
            const err = new AmtChainVerificationError(verifyResult.reason, verifyResult.summary ?? verifyResult.reason)
            // The activation logs the failure with the device once, at error level.
            logger.warn(`TLS custom verification failed: ${verifyResult.reason}`)
            this.logTLSDiagnostics(this.tlsSocket!, err)
            chainRefused = true
            this.tlsSocket?.destroy(err)
            settleReject(err)
            return
          }
          logger.debug(`TLS custom verification succeeded: ${verifyResult.reason}`)
        }

        this.connected = true
        this.logNegotiatedTLSDetails()
        settleResolve()
      })

      this.tlsSocket.on('error', (err: Error) => {
        if (chainRefused) {
          // Raised by destroy() after the chain was refused and already logged.
          logger.debug(`TLS socket closed after the chain was refused: ${err.message}`)
          return
        }
        logger.error(`TLS error: ${err.message}`)
        this.logTLSDiagnostics(this.tlsSocket!, err)
        if (!this.connected) {
          settleReject(err)
        }
      })

      this.tlsSocket.on('close', () => {
        if (!this.connected && !this.intentionalClose) {
          settleReject(new Error('TLS tunnel closed before handshake completed'))
        }
        this.connected = false
      })
    })
  }

  async connect(): Promise<void> {
    // Log the CA cert(s) we're trusting so we can verify their extensions
    this.logCACerts()
    this.handshakeStarted = true

    // Flush pending data
    for (const data of this.pendingData) {
      this.duplexStream.push(data)
    }
    this.pendingData = []

    const useLegacyProfile = this.legacyTlsCompatibility
    await this.connectAttempt(useLegacyProfile)
  }

  private splitPemBundle(pemBundle: string): string[] {
    const matches = pemBundle.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)
    return matches ?? [pemBundle]
  }

  private verifyPeerAgainstCustomCA(socket: tls.TLSSocket): ChainVerdict {
    const peer = socket.getPeerCertificate(true) as tls.DetailedPeerCertificate
    if (peer?.raw == null) {
      return { ok: false, reason: 'peer certificate not available after handshake' }
    }

    const leaf = new crypto.X509Certificate(peer.raw)
    const now = Date.now()
    const validFrom = Date.parse(leaf.validFrom)
    const validTo = Date.parse(leaf.validTo)
    if (!Number.isNaN(validFrom) && now < validFrom) {
      return { ok: false, reason: `peer certificate not yet valid (validFrom=${leaf.validFrom})` }
    }
    if (!Number.isNaN(validTo) && now > validTo) {
      return { ok: false, reason: `peer certificate expired (validTo=${leaf.validTo})` }
    }

    const configuredCA = this.caCerts != null ? ensurePemCertificate(this.caCerts) : ''
    const caCandidates = this.splitPemBundle(configuredCA)
    if (caCandidates.length === 0) {
      return { ok: false, reason: 'no custom CA certificate candidates provided' }
    }

    for (let i = 0; i < caCandidates.length; i++) {
      try {
        const ca = new crypto.X509Certificate(caCandidates[i])
        const signatureValid = leaf.verify(ca.publicKey)
        if (!signatureValid) {
          continue
        }

        if (leaf.checkIssued(ca)) {
          return {
            ok: true,
            reason: `leaf signature verified against custom CA[${i}] (${ca.subject})`
          }
        }

        // Signature validation is authoritative; checkIssued can fail on formatting quirks.
        return {
          ok: true,
          reason: `leaf signature verified against custom CA[${i}] (issuer formatting mismatch tolerated)`
        }
      } catch (err) {
        logger.warn(`Failed to evaluate custom CA[${i}] during TLS verification: ${(err as Error).message}`)
      }
    }

    // Post-CCM transition: AMT may temporarily present a self-signed cert before
    // the RPS-issued cert is installed. Allow this only when explicitly enabled.
    if (this.allowPostCcmTransitionSelfSigned) {
      try {
        const isSelfSigned = leaf.verify(leaf.publicKey)
        if (isSelfSigned) {
          logger.warn(`TLS post-CCM transition: accepting temporary AMT self-signed leaf (${leaf.fingerprint256})`)
          return {
            ok: true,
            reason: `post-CCM transition self-signed leaf accepted (${leaf.fingerprint256})`
          }
        }
      } catch (err) {
        logger.warn(`Post-CCM transition self-signed verification failed: ${(err as Error).message}`)
      }
    }

    return {
      ok: false,
      reason: `leaf certificate signature did not validate against any provided custom CA (${caCandidates.length} candidate(s))`
    }
  }

  private logCACerts(): void {
    try {
      const caSource = this.caCerts != null ? 'MPS root CA (custom)' : 'Intel ODCA (fallback)'
      const effectiveCa = this.caCerts != null ? ensurePemCertificate(this.caCerts) : AMT_ODCA_ROOT_CERTS
      const caCerts = Array.isArray(effectiveCa) ? effectiveCa : this.splitPemBundle(effectiveCa)
      logger.debug(`Loaded ${caCerts.length} CA cert(s) for TLS verification (source: ${caSource})`)
      for (let i = 0; i < caCerts.length; i++) {
        try {
          const x509 = new crypto.X509Certificate(caCerts[i])
          logger.silly(
            `  CA[${i}] fp256=${x509.fingerprint256}, subject=${x509.subject}, validTo=${x509.validTo}, isCA=${x509.ca}`
          )
        } catch (parseErr) {
          logger.error(`  CA[${i}] parse error: ${(parseErr as Error).message}`)
        }
      }
    } catch (err) {
      logger.error(`logCACerts failed: ${(err as Error).message}`)
    }
  }

  private logTLSDiagnostics(socket: tls.TLSSocket, err: Error): void {
    try {
      logger.debug(`TLS diagnostics for session ${this.sessionId}:`)
      logger.debug(`  rejectUnauthorized: ${this.rejectUnauthorized}`)
      logger.debug(`  authorized: ${socket.authorized}`)
      logger.debug(`  authorizationError: ${socket.authorizationError ?? 'none'}`)
      logger.debug(`  protocol: ${socket.getProtocol() ?? 'unknown'}`)
      logger.debug(`  cipher: ${JSON.stringify(socket.getCipher?.() ?? 'unavailable')}`)

      let peerCert: tls.DetailedPeerCertificate | undefined
      try {
        peerCert = socket.getPeerCertificate(true) as tls.DetailedPeerCertificate
      } catch {
        // getPeerCertificate may throw if handshake never completed
      }

      if (peerCert?.subject) {
        logger.debug(
          `  peer cert: fp256=${peerCert.fingerprint256 ?? 'n/a'}, serial=${peerCert.serialNumber ?? 'n/a'}, subject=${sanitizeForLog(JSON.stringify(peerCert.subject))}, issuer=${sanitizeForLog(JSON.stringify(peerCert.issuer))}, validFrom=${peerCert.valid_from ?? 'n/a'}, validTo=${peerCert.valid_to ?? 'n/a'}`
        )

        // Parse raw DER for concise normalized view
        if (peerCert.raw) {
          try {
            const x509 = new crypto.X509Certificate(peerCert.raw)
            logger.debug(
              `  peer x509: fp256=${x509.fingerprint256}, subject=${sanitizeForLog(x509.subject.replace(/\n/g, ' '))}, issuer=${sanitizeForLog(x509.issuer.replace(/\n/g, ' '))}, validTo=${x509.validTo}, isCA=${x509.ca}`
            )
          } catch (parseErr) {
            logger.debug(`  x509 parse error: ${(parseErr as Error).message}`)
          }
        }
      } else {
        logger.debug(`  peer certificate: not available (handshake may not have completed)`)
      }

      // Log the CA certs we're trusting
      const effectiveCa = this.caCerts != null ? this.caCerts : AMT_ODCA_ROOT_CERTS
      const caCount = Array.isArray(effectiveCa) ? effectiveCa.length : 1
      logger.debug(
        `  trusted CA certs loaded: ${caCount} (source: ${this.caCerts != null ? 'MPS root CA' : 'Intel ODCA'})`
      )
    } catch (diagErr) {
      logger.debug(`  diagnostics collection failed: ${(diagErr as Error).message}`)
    }
  }

  /**
   * Verifies the peer certificate chain (as captured from the handshake) terminates at
   * one of the trusted Intel ODCA root certs. Each adjacent pair is checked by signature,
   * then the topmost cert is matched to a trusted root either by fingerprint (if the peer
   * sent the root) or by signature (if the peer only sent up to an intermediate).
   *
   * We deliberately do not check Extended Key Usage here. AMT's RCFG activation leaf is
   * issued by Intel specifically for remote configuration and does not carry the
   * serverAuth EKU, which would make OpenSSL's default verify reject it with
   * INVALID_PURPOSE despite a cryptographically valid chain.
   */
  private verifyAmtChainAgainstODCA(socket: tls.TLSSocket): ChainVerdict {
    let chain: crypto.X509Certificate[]
    if (this.peerChainDer.length > 0) {
      try {
        chain = this.peerChainDer.map((der) => new crypto.X509Certificate(der))
      } catch (err) {
        return { ok: false, reason: `failed to parse captured peer chain: ${(err as Error).message}` }
      }
    } else {
      chain = this.extractChainFromPeerCertificate(socket)
    }

    if (chain.length === 0) {
      return { ok: false, reason: 'peer certificate chain not available after handshake' }
    }

    this.logPeerChain(chain)
    const kind = isDiceChain(chain) ? 'Intel DICE' : 'AMT ODCA'
    const refuse = (reason: string, summary = `${kind} chain verification failed: ${reason}`): ChainVerdict => ({
      ok: false,
      reason,
      summary
    })

    const now = Date.now()
    for (let i = 0; i < chain.length; i++) {
      const cert = chain[i]
      const validFrom = Date.parse(cert.validFrom)
      const validTo = Date.parse(cert.validTo)
      if (!Number.isNaN(validFrom) && now < validFrom) {
        return refuse(`chain[${i}] not yet valid (validFrom=${cert.validFrom})`)
      }
      if (!Number.isNaN(validTo) && now > validTo) {
        return refuse(`chain[${i}] expired (validTo=${cert.validTo})`)
      }
    }

    for (let i = 0; i < chain.length - 1; i++) {
      try {
        if (!chain[i].verify(chain[i + 1].publicKey)) {
          return refuse(`chain[${i}] signature does not validate against chain[${i + 1}] public key`)
        }
      } catch (err) {
        return refuse(`chain[${i}] signature check error: ${(err as Error).message}`)
      }
    }

    const allowDebugRoot = Environment.Config.amt_dice_allow_debug_root === true
    const trustedRoots = getTrustedAmtRoots(allowDebugRoot)

    if (trustedRoots.length === 0) {
      return refuse('no trusted AMT roots available')
    }

    const topCert = chain[chain.length - 1]
    for (const { cert: root, debug, dice } of trustedRoots) {
      let matched: string | undefined
      if (topCert.fingerprint256 === root.fingerprint256) {
        matched = `chain terminates at trusted AMT root (fp=${root.fingerprint256})`
      } else {
        try {
          if (topCert.verify(root.publicKey)) {
            matched = `top of chain signed by trusted AMT root (fp=${root.fingerprint256})`
          }
        } catch {
          // Try the next root.
        }
      }
      if (matched != null) {
        const refusal = dice ? diceChainRefusal(chain, debug) : undefined
        if (refusal != null) {
          return refuse(refusal, `${kind} chain verification failed: ${dicePolicySummary(refusal)}`)
        }
        if (isDiceChain(chain)) {
          for (const finding of checkDiceEditionAgainstRoot(chain, debug)) {
            logger[finding.level](`AMT chain check: ${finding.message}`)
          }
        }
        if (debug) {
          logger.warn(
            `NON-PRODUCTION: chain accepted through the DICE debug root (amt_dice_allow_debug_root=true), fp=${root.fingerprint256}`
          )
          return { ok: true, reason: `${matched} [DICE debug root, pre-production hardware]` }
        }
        return { ok: true, reason: matched }
      }
    }

    const debugHint = allowDebugRoot
      ? ''
      : ' (set amt_dice_allow_debug_root / RPS_AMT_DICE_ALLOW_DEBUG_ROOT=true to accept pre-production DICE hardware)'
    return refuse(
      `chain does not terminate at any trusted AMT root (${trustedRoots.length} root(s) checked: ${trustedRoots.map(describeTrustedRoot).join('; ')}; top subject=${sanitizeForLog(topCert.subject.replace(/\n/g, ' '))}, top fp256=${topCert.fingerprint256})${debugHint}`,
      `${kind} chain verification failed: not signed by a trusted root`
    )
  }

  /** Records the whole chain and the UPID and production findings. Informational only: never changes the verdict. */
  private logPeerChain(chain: crypto.X509Certificate[]): void {
    try {
      logger.debug(`AMT peer chain: ${chain.length} certificate(s), session=${this.sessionId}`)
      for (const line of describeChain(chain)) {
        logger.debug(line)
      }

      const findings: ChainFinding[] = checkAmtChain(chain)
      for (const finding of findings) {
        logger[finding.level](`AMT chain check: ${finding.message}`)
      }
    } catch (err) {
      logger.warn(`Failed to log AMT peer chain details: ${(err as Error).message}`)
    }
  }

  private extractChainFromPeerCertificate(socket: tls.TLSSocket): crypto.X509Certificate[] {
    const chain: crypto.X509Certificate[] = []
    const seen = new Set<string>()
    let current: tls.DetailedPeerCertificate | undefined
    try {
      current = socket.getPeerCertificate(true) as tls.DetailedPeerCertificate
    } catch {
      return chain
    }
    while (current?.raw != null) {
      try {
        const x509 = new crypto.X509Certificate(current.raw)
        if (seen.has(x509.fingerprint256)) break
        seen.add(x509.fingerprint256)
        chain.push(x509)
      } catch {
        break
      }
      if (current.issuerCertificate === current) break
      current = current.issuerCertificate as tls.DetailedPeerCertificate | undefined
    }
    return chain
  }

  async send(data: Buffer): Promise<void> {
    return await new Promise((resolve, reject) => {
      if (this.tlsSocket == null || !this.connected) {
        reject(new Error('TLS tunnel not connected'))
        return
      }
      this.tlsSocket.write(data, (err?: Error | null) => {
        if (err != null) {
          reject(err)
        } else {
          resolve()
        }
      })
    })
  }

  onData(callback: (data: Buffer) => void): void {
    this.tlsSocket?.on('data', callback)
  }

  /** Finish decrypted input before deciding whether the pending HTTP response completed. */
  endInput(onEnd: () => void): void {
    if (this.inputEnded) return
    this.inputEnded = true
    const socket = this.tlsSocket
    if (socket == null || socket.destroyed) {
      onEnd()
      return
    }
    let ended = false
    const finish = (): void => {
      if (ended) return
      ended = true
      clearTimeout(timer)
      socket.removeListener('end', finish)
      socket.removeListener('close', finish)
      onEnd()
    }
    socket.once('end', finish)
    socket.once('close', finish)
    const timer = setTimeout(finish, tlsInputDrainTimeoutMs)
    timer.unref()
    this.duplexStream.push(null)
  }

  close(): void {
    this.intentionalClose = true
    this.rejectPendingConnect?.(new Error('TLS tunnel closed'))
    if (this.tlsSocket != null) {
      this.tlsSocket.destroy()
      this.tlsSocket = null
    }
    this.connected = false
  }

  isConnected(): boolean {
    return this.connected
  }
}
