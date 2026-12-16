/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import crypto from 'node:crypto'
import forge from 'node-forge'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Logger from './Logger.js'
import { Environment } from './utils/Environment.js'
import { AMT_ODCA_ROOT_CERTS } from './certs/amt-odca.js'
import {
  AmtChainVerificationError,
  diceChainRefusal,
  getTrustedAmtRoots,
  TLSTunnelManager
} from './TLSTunnelManager.js'
import { AMT_DICE_SUBCA_CERTS } from './certs/amt-dice.js'
import { DEBUG_DEVICE_TOP_PEM, PUBLISHED_DICE_SUBCA_PEM } from './test/helper/diceCerts.js'

const DEBUG_SUBCA_FP = 'AD:79:7C:06:1C:EC:A3:88:3B:3C:CB:ED:40:8B:26:49:8E:84:71:1C:5B:E5:B2:71:65:14:31:42:F8:E0:1A:60'
const SUBCA_FP = 'FB:31:E4:10:9E:75:63:53:2B:3D:19:79:57:28:2A:5C:7A:9B:5D:C8:AC:49:B4:B7:BD:B0:C7:B8:A8:CF:48:F0'

/** Fingerprints of the trust anchors that `top` is, or is signed by. */
function anchors(roots: ReturnType<typeof getTrustedAmtRoots>, top: crypto.X509Certificate): string[] {
  return roots
    .filter(({ cert }) => top.fingerprint256 === cert.fingerprint256 || top.verify(cert.publicKey))
    .map(({ cert }) => cert.fingerprint256)
}

describe('getTrustedAmtRoots', () => {
  const productionTop = new crypto.X509Certificate(PUBLISHED_DICE_SUBCA_PEM)
  const debugTop = new crypto.X509Certificate(DEBUG_DEVICE_TOP_PEM)

  it('trusts only the production SubCA when the debug root is not enabled', () => {
    const roots = getTrustedAmtRoots(false)
    expect(roots.some(({ debug }) => debug)).toBe(false)
    const fps = roots.map(({ cert }) => cert.fingerprint256)
    expect(fps).toContain(SUBCA_FP)
    expect(fps).not.toContain(DEBUG_SUBCA_FP)
  })

  it('accepts a production device chain through the production SubCA in either setting', () => {
    expect(anchors(getTrustedAmtRoots(false), productionTop)).toEqual([SUBCA_FP])
    expect(anchors(getTrustedAmtRoots(true), productionTop)).toEqual([SUBCA_FP])
  })

  it('refuses a debug device chain when the debug root is not enabled', () => {
    expect(anchors(getTrustedAmtRoots(false), debugTop)).toEqual([])
  })

  it('accepts a debug device chain only through the debug SubCA when enabled', () => {
    const roots = getTrustedAmtRoots(true)
    expect(roots.filter(({ debug }) => debug).map(({ cert }) => cert.fingerprint256)).toEqual([DEBUG_SUBCA_FP])
    expect(anchors(roots, debugTop)).toEqual([DEBUG_SUBCA_FP])
  })
})

describe('refusing a DICE chain', () => {
  const debugTop = new crypto.X509Certificate(DEBUG_DEVICE_TOP_PEM)
  const original = Environment.Config

  afterEach(() => {
    Environment.Config = original
  })

  const verify = (
    allowDebugRoot: boolean,
    chain: crypto.X509Certificate[] = [debugTop]
  ): { ok: boolean; reason: string; summary?: string } => {
    Environment.Config = { ...original, amt_dice_allow_debug_root: allowDebugRoot } as any
    const manager: any = new TLSTunnelManager({} as any, 'client', true)
    manager.peerChainDer = chain.map((cert) => cert.raw)
    return manager.verifyAmtChainAgainstODCA({})
  }

  /** A self-signed certificate that carries the Intel DICE SubCA name but chains to no Intel root. */
  const forgedSubCA = (cn = 'Intel DICE SubCA CAID:343_1'): crypto.X509Certificate => {
    const keys = forge.pki.rsa.generateKeyPair(1024)
    const cert = forge.pki.createCertificate()
    cert.publicKey = keys.publicKey
    cert.serialNumber = '01'
    cert.validity.notBefore = new Date(Date.now() - 1000)
    cert.validity.notAfter = new Date(Date.now() + 86400000)
    const name = [
      { name: 'organizationName', value: 'Intel Corporation' },
      { name: 'commonName', value: cn }
    ]
    cert.setSubject(name)
    cert.setIssuer(name)
    cert.sign(keys.privateKey, forge.md.sha256.create())
    return new crypto.X509Certificate(forge.pki.certificateToPem(cert))
  }

  it.each([false, true])(
    'refuses an untrusted certificate that only carries the Intel DICE SubCA name (debug root enabled: %s)',
    (allowDebugRoot) => {
      const verdict = verify(allowDebugRoot, [forgedSubCA()])

      expect(verdict.ok).toBe(false)
      expect(verdict.summary).toBe('Intel DICE chain verification failed: not signed by a trusted root')
    }
  )

  it('keeps device-supplied text in the refusal reason on one bounded line', () => {
    const verdict = verify(false, [forgedSubCA(`Intel DICE SubCA\tforged ${'x'.repeat(500)}`)])

    expect(verdict.ok).toBe(false)
    expect(verdict.reason).not.toContain('\t')
    expect(verdict.reason).toContain('...(')
    // Only the device-supplied subject is bounded. The trusted roots listed are fixed.
    expect(verdict.reason).not.toContain('x'.repeat(250))
  })

  it('names the roots that were checked, and marks the debug root only when it is enabled', () => {
    const off = verify(false, [forgedSubCA()]).reason
    const on = verify(true, [forgedSubCA()]).reason

    expect(off).toContain(`fp256=${SUBCA_FP}`)
    expect(off).toContain('Intel DICE SubCA CAID:343_1')
    expect(off).not.toContain(DEBUG_SUBCA_FP)
    expect(off).not.toContain('[DICE debug root]')
    expect(on).toContain(`fp256=${SUBCA_FP}`)
    expect(on).toContain(`fp256=${DEBUG_SUBCA_FP}`)
    expect(on).toContain('[DICE debug root]')
    // The ODCA roots are listed as well.
    for (const pem of AMT_ODCA_ROOT_CERTS) {
      expect(on).toContain(new crypto.X509Certificate(pem).fingerprint256)
    }
  })

  it('bounds the rejected peer names in the debug diagnostics', () => {
    const hostile = forgedSubCA(`Intel DICE SubCA\tforged ${'x'.repeat(500)}`)
    const lines: string[] = []
    const spy = vi.spyOn(Logger.prototype, 'debug').mockImplementation((line: string) => {
      lines.push(line)
    })
    const manager: any = new TLSTunnelManager({} as any, 'client', true)
    manager.logTLSDiagnostics(
      {
        authorized: false,
        getProtocol: () => 'TLSv1.3',
        getCipher: () => ({}),
        getPeerCertificate: () => ({
          raw: hostile.raw,
          subject: { CN: `a\tb${'y'.repeat(500)}` },
          issuer: { CN: `c\td${'z'.repeat(500)}` },
          fingerprint256: 'fp'
        })
      },
      new Error('refused')
    )
    spy.mockRestore()

    const peerLines = lines.filter((line) => line.includes('peer '))
    expect(peerLines.length).toBe(2)
    for (const line of peerLines) {
      expect(line).not.toContain('\t')
      expect(line).not.toContain('x'.repeat(250))
      expect(line).not.toContain('y'.repeat(250))
      expect(line).not.toContain('z'.repeat(250))
    }
  })

  it.each([false, true])(
    'still accepts a chain that terminates at an ODCA root, for AMT 21 and earlier (debug root enabled: %s)',
    (allowDebugRoot) => {
      const odcaRoot = new crypto.X509Certificate(AMT_ODCA_ROOT_CERTS[0])

      const verdict = verify(allowDebugRoot, [odcaRoot])

      expect(verdict.ok).toBe(true)
      expect(verdict.reason).toContain('terminates at trusted AMT root')
    }
  )

  it('says the DICE chain failed', () => {
    const verdict = verify(false)

    expect(verdict.ok).toBe(false)
    expect(verdict.summary).toBe('Intel DICE chain verification failed: not signed by a trusted root')
    // The full reason, with the hint for pre-production hardware, stays for the logs.
    expect(verdict.reason).toContain('top fp256=')
    expect(verdict.reason).toContain('RPS_AMT_DICE_ALLOW_DEBUG_ROOT=true')
  })

  describe('the NON-PRODUCTION warning', () => {
    const releaseTop = new crypto.X509Certificate(PUBLISHED_DICE_SUBCA_PEM)

    /** Runs the verification and returns the verdict with the NON-PRODUCTION warnings it logged. */
    const verifyAndCollectWarnings = (
      allowDebugRoot: boolean,
      chain: crypto.X509Certificate[]
    ): { verdict: { ok: boolean; reason: string }; warnings: string[] } => {
      const warnings: string[] = []
      const spy = vi.spyOn(Logger.prototype, 'warn').mockImplementation((line: string) => {
        if (line.includes('NON-PRODUCTION')) warnings.push(line)
      })
      try {
        return { verdict: verify(allowDebugRoot, chain), warnings }
      } finally {
        spy.mockRestore()
      }
    }

    it('is logged once, naming the debug root, when a chain is accepted through it', () => {
      const { verdict, warnings } = verifyAndCollectWarnings(true, [debugTop])

      expect(verdict.ok).toBe(true)
      expect(verdict.reason).toContain('DICE debug root')
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(`fp=${DEBUG_SUBCA_FP}`)
    })

    it.each([false, true])(
      'is not logged when a production chain is accepted through the release root (debug root enabled: %s)',
      (allowDebugRoot) => {
        const { verdict, warnings } = verifyAndCollectWarnings(allowDebugRoot, [releaseTop])

        expect(verdict.ok).toBe(true)
        expect(warnings).toEqual([])
      }
    )

    it('is not logged when a debug chain is refused because the debug root is not enabled', () => {
      const { verdict, warnings } = verifyAndCollectWarnings(false, [debugTop])

      expect(verdict.ok).toBe(false)
      expect(warnings).toEqual([])
    })
  })

  it('carries the summary on the error the activation reads', () => {
    const error = new AmtChainVerificationError('full reason', 'short summary')

    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('full reason')
    expect(error.summary).toBe('short summary')
  })
})

describe('Intel DICE SubCA as the trust anchor, and CA constraints', () => {
  const production = new crypto.X509Certificate(PUBLISHED_DICE_SUBCA_PEM)
  const debugTop = new crypto.X509Certificate(DEBUG_DEVICE_TOP_PEM)
  const original = Environment.Config

  afterEach(() => {
    Environment.Config = original
  })

  interface Issued {
    cert: crypto.X509Certificate
    pem: string
    keys: forge.pki.rsa.KeyPair
    forgeCert: forge.pki.Certificate
  }

  /** A certificate for the chain tests, signed by `issuer` or self-signed. Stands in for certificates we cannot sign. */
  const issue = (cn: string, isCa: boolean, issuer?: Issued): Issued => {
    const keys = forge.pki.rsa.generateKeyPair(1024)
    const cert = forge.pki.createCertificate()
    cert.publicKey = keys.publicKey
    cert.serialNumber = '01'
    cert.validity.notBefore = new Date(Date.now() - 1000)
    cert.validity.notAfter = new Date(Date.now() + 86400000)
    cert.setSubject([{ name: 'commonName', value: cn }])
    cert.setIssuer(issuer != null ? issuer.forgeCert.subject.attributes : cert.subject.attributes)
    cert.setExtensions([{ name: 'basicConstraints', cA: isCa }])
    cert.sign((issuer ?? { keys }).keys.privateKey, forge.md.sha256.create())
    const pem = forge.pki.certificateToPem(cert)
    return { cert: new crypto.X509Certificate(pem), pem, keys, forgeCert: cert }
  }

  const verify = (
    allowDebugRoot: boolean,
    chain: crypto.X509Certificate[]
  ): { ok: boolean; reason: string; summary?: string } => {
    Environment.Config = { ...original, amt_dice_allow_debug_root: allowDebugRoot } as any
    const manager: any = new TLSTunnelManager({} as any, 'client', true)
    manager.peerChainDer = chain.map((cert) => cert.raw)
    return manager.verifyAmtChainAgainstODCA({})
  }

  /** Trusts `pem` as an Intel DICE SubCA for the duration of one test. */
  const trustAsSubCA = (pem: string): void => {
    AMT_DICE_SUBCA_CERTS.push(pem)
  }

  afterEach(() => {
    AMT_DICE_SUBCA_CERTS.length = 1
  })

  it('accepts a chain that ends at the production SubCA', () => {
    expect(verify(false, [production]).ok).toBe(true)
  })

  it('accepts a chain that ends at the pre-production SubCA only when the debug root is enabled', () => {
    expect(verify(true, [debugTop]).ok).toBe(true)
    expect(verify(false, [debugTop]).ok).toBe(false)
  })

  it('accepts a chain signed by a trusted SubCA whose SubCA is not sent', () => {
    const subCa = issue('Intel DICE SubCA CAID:343_1', true)
    const leaf = issue('AMT RCFG', false, subCa)
    trustAsSubCA(subCa.pem)

    expect(verify(false, [leaf.cert]).ok).toBe(true)
  })

  it('accepts a chain that also carries the certificate above the trusted SubCA', () => {
    const root = issue('DCP DICE Global Root CA', true)
    const subCa = issue('Intel DICE SubCA CAID:343_1', true, root)
    const leaf = issue('AMT RCFG', false, subCa)
    trustAsSubCA(subCa.pem)

    expect(
      verify(false, [
        leaf.cert,
        subCa.cert,
        root.cert
      ]).ok
    ).toBe(true)
    expect(
      verify(false, [
        leaf.cert,
        subCa.cert,
        root.cert
      ]).reason
    ).toContain('chain contains trusted AMT root')
  })

  it('refuses the same chain when its SubCA is not trusted', () => {
    const root = issue('DCP DICE Global Root CA', true)
    const subCa = issue('Intel DICE SubCA CAID:343_1', true, root)
    const leaf = issue('AMT RCFG', false, subCa)

    expect(
      verify(false, [
        leaf.cert,
        subCa.cert,
        root.cert
      ]).ok
    ).toBe(false)
  })

  it('refuses a certificate that issues another one but is not a CA', () => {
    const subCa = issue('Intel DICE SubCA CAID:343_1', true)
    const notCa = issue('CSME NVL SVN 01 AMT CA', false, subCa)
    const leaf = issue('AMT RCFG', false, notCa)
    trustAsSubCA(subCa.pem)

    const verdict = verify(false, [
      leaf.cert,
      notCa.cert,
      subCa.cert
    ])

    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toBe(
      'chain[1] issues a certificate but is not a CA certificate (basicConstraints CA:TRUE is missing)'
    )
    expect(verdict.summary).toBe('Intel DICE chain verification failed: an issuer is not a CA certificate')
  })

  it('accepts issuers that are CAs, and a leaf that is not', () => {
    const subCa = issue('Intel DICE SubCA CAID:343_1', true)
    const ca = issue('CSME NVL SVN 01 AMT CA', true, subCa)
    const leaf = issue('AMT RCFG', false, ca)
    trustAsSubCA(subCa.pem)

    expect(
      diceChainRefusal([
        leaf.cert,
        ca.cert,
        subCa.cert
      ])
    ).toBeUndefined()
    expect(
      verify(false, [
        leaf.cert,
        ca.cert,
        subCa.cert
      ]).ok
    ).toBe(true)
  })

  it('does not apply the CA check to ODCA chains', () => {
    const odcaRoot = new crypto.X509Certificate(AMT_ODCA_ROOT_CERTS[0])

    expect(verify(false, [odcaRoot]).ok).toBe(true)
  })
})
