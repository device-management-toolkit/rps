/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import ClientResponseMsg from '../utils/ClientResponseMsg.js'
import { getTlsTrustMaterial } from './tlsReuse.js'
import { Environment } from '../utils/Environment.js'
import { devices } from '../devices.js'
import {
  type EnterpriseAssistantMessage,
  enterpriseAssistantSocket,
  promises
} from '../WSEnterpriseAssistantListener.js'
import {
  GATEWAY_TIMEOUT_ERROR,
  UNEXPECTED_PARSE_ERROR,
  EA_TIMEOUT_ERROR,
  CONNECTION_RESET_ERROR,
  TLS_TUNNEL_ERROR,
  hasStatusCode
} from '../utils/constants.js'
import Logger from '../Logger.js'
import { type HttpHandler } from '../HttpHandler.js'
import {
  type ClientObject,
  type ComponentResult,
  type ComponentResults,
  type FailureComponent,
  type ProvisioningFailure
} from '../models/RCS.Config.js'
import { resolveFailure } from '../utils/resolveFailure.js'
import { describeCode, type ErrorCode, isDeviceOriginCode, type ReturnValueTable } from '../utils/errorCatalog.js'
import { MqttProvider } from '../utils/MqttProvider.js'
import pkg, { type HttpZResponseModel } from 'http-z'
import { parseChunkedMessage } from '../utils/parseChunkedMessage.js'
import { TLSTunnelManager } from '../TLSTunnelManager.js'

const invokeWsmanLogger = new Logger('invokeWsmanCall')
const progressLogger = new Logger('sendProgressToDevice')
const componentLogger = new Logger('ComponentResult')

// Best-effort progress note to rpc-go — emitted both at phase boundaries (state entry)
// and for per-item milestones (e.g. each WiFi profile / proxy add) via transition actions.
// Gated on the client advertising `progressSupported`; failures are swallowed.
export const sendProgressToDevice = (clientId: string, label: string): void => {
  try {
    const clientObj = devices[clientId]
    if (clientObj?.ClientSocket == null) {
      return
    }
    if (clientObj.ClientData?.payload?.progressSupported !== true) {
      return
    }
    const responseMessage = ClientResponseMsg.get(clientId, null, 'progress', 'ok', label)
    clientObj.ClientSocket.send(JSON.stringify(responseMessage))
  } catch (err) {
    progressLogger.warn(`Failed to send progress to device ${clientId}: ${(err as Error).message}`)
  }
}

/**
 * If retries is more than 0, will resend the message
 * if the response cannot be parsed.
 *
 * @param context
 * @param retries <optional> ADDITIONAL times to send the message.
 * If you want to try a total of 3 times, retries should equal 2
 */
export class HttpResponseError extends Error {
  statusCode: number

  constructor(message: string, statusCode: number) {
    super(message)
    this.name = this.constructor.name
    this.statusCode = statusCode
    Error.captureStackTrace(this, this.constructor)
  }
}

/** The rpc-go client disconnected, so nothing more is sent to its device. */
export class ClientDisconnectedError extends Error {
  constructor(clientId: string) {
    super(`Client ${clientId} disconnected`)
    this.name = 'ClientDisconnectedError'
  }
}

/** Throws once the client has disconnected. Call it right before any request or write that follows an await. */
export const requireConnectedClient = (clientId: string): ClientObject => {
  const client = devices[clientId]
  if (client == null || client.disconnectController.signal.aborted === true) {
    throw new ClientDisconnectedError(clientId)
  }
  return client
}

/** Abort MPS requests and retries, normalizing disconnect errors at one boundary. */
export const mpsRequest = async <T>(
  clientId: string | undefined,
  request: (options: { signal?: AbortSignal }) => Promise<T>
): Promise<T> => {
  const options = clientId == null ? {} : { signal: requireConnectedClient(clientId).disconnectController.signal }
  try {
    return await request(options)
  } catch (error) {
    if (clientId != null) requireConnectedClient(clientId)
    throw error
  }
}

/** A disposable rejection shared by operations that wait for a client response. */
export const rejectOnDisconnect = (clientId: string): { promise: Promise<never>; dispose: () => void } => {
  const signal = requireConnectedClient(clientId).disconnectController.signal
  let onAbort!: () => void
  const promise = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new ClientDisconnectedError(clientId))
    signal.addEventListener('abort', onAbort, { once: true })
  })
  return { promise, dispose: () => signal.removeEventListener('abort', onAbort) }
}

/** Sleeps for `ms`, ending early with ClientDisconnectedError if the client disconnects meanwhile. */
export const sleepWhileConnected = async (clientId: string, ms: number): Promise<void> => {
  const disconnect = rejectOnDisconnect(clientId)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, ms)
      }),
      disconnect.promise
    ])
  } finally {
    clearTimeout(timer)
    disconnect.dispose()
  }
}
const invokeWsmanCallInternal = async <T>(context: any): Promise<T> => {
  const { clientId, xmlMessage, httpHandler } = context
  const clientObj = devices[clientId]
  if (xmlMessage == null) {
    throw new Error('xmlMessage is null - cannot send WSMAN request')
  }
  // Keep-alive only makes sense when reusing a TLS tunnel across messages.
  // Non-TLS path opens a fresh socket per message in rpc-go, so Connection: close is optimal there.
  const persistentTunnel = Environment.Config.amt_tls_tunnel_persistent !== false
  const keepAlive = clientObj.tlsEnforced === true && persistentTunnel
  const message = httpHandler.wrapIt(xmlMessage, clientObj.connectionParams, keepAlive)

  // Log the outgoing WSMAN request
  const actionMatch = xmlMessage?.match(/<a:Action>([^<]+)<\/a:Action>/)
  const resourceMatch = xmlMessage?.match(/<w:ResourceURI>([^<]+)<\/w:ResourceURI>/)
  const action = actionMatch ? actionMatch[1].split('/').pop() : 'unknown'
  const resource = resourceMatch ? resourceMatch[1].split('/').pop() : 'unknown'
  invokeWsmanLogger.debug(`WSMAN REQUEST: ${action} on ${resource}`)
  // Remembered so a failure of this call (transport error or non-zero ReturnValue) can name it.
  clientObj.lastWsmanCall = `${resource}.${action}`
  clientObj.wsmanCallFailed = false
  invokeWsmanLogger.debug(`WSMAN REQUEST XML:\n${xmlMessage}`)

  if (clientObj.tlsEnforced === true) {
    return await invokeWsmanCallViaTLSTunnel<T>(context, message)
  }

  // Standard WebSocket JSON path
  const clientMsg = ClientResponseMsg.get(clientId, message, 'wsman', 'ok')
  const clientMsgStr = JSON.stringify(clientMsg)
  clientObj.pendingPromise = new Promise<T>((resolve, reject) => {
    clientObj.resolve = resolve
    clientObj.reject = reject
  })
  if (clientObj.ClientSocket) {
    clientObj.ClientSocket.send(clientMsgStr)
    return await clientObj.pendingPromise
  }
  invokeWsmanLogger.warn('No client socket')
  return clientObj.reject as any
}

/**
 * Sends WSMAN message through the TLS tunnel when TLS is enforced.
 * The TLS tunnel encrypts the message before sending via WebSocket to rpc-go.
 */
const invokeWsmanCallViaTLSTunnel = async <T>(context: any, message: string): Promise<T> => {
  const { clientId, httpHandler } = context
  const clientObj = devices[clientId]

  // Re-establish tunnel if needed
  if (clientObj.tlsTunnelNeedsReset === true || clientObj.tlsTunnelManager == null) {
    const reason = clientObj.tlsTunnelNeedsReset ? 'tunnel needs reset' : 'no tunnel manager'
    invokeWsmanLogger.info(`Creating new TLS tunnel (${reason})`)

    if (clientObj.tlsTunnelManager != null) {
      clientObj.tlsTunnelManager.close()
    }

    // Trust anchor selection depends on where we are in the provisioning lifecycle:
    //   - Pre-CCM: no cert material yet → caCert is undefined; TLSTunnelManager falls
    //     back to walking the OnDie CA chain.
    //   - Post-CCM / already-activated, no cert pinned yet: we need a temporary
    //     tunnel before we can fetch AMT_PublicKeyCertificate / AMT_TLSCredentialContext
    //     to identify the device's live cert. No trust anchor exists for this window;
    //     digest auth via the admin password is the trust boundary. Skip verification.
    //   - After RPS has generated/uploaded a TLS cert: issuedCertPEM pins the exact
    //     cert. If an MPS root CA was used instead, mpsRootCertPEM wins.
    const { hasManagedIdentity, hasRetainedIdentity, caCert } = getTlsTrustMaterial(clientObj.tls)
    const hasTrustAnchor = caCert != null && caCert !== ''

    // Phase A (post-CCM transition): CCM complete but issued cert not yet installed on AMT.
    // If no trust anchor is available, skip verification as before.
    // If MPS root trust anchor exists, enforce verification and allow temporary
    // self-signed fallback for AMT's brief post-CCM transition period.
    const inPostCcmTransitionNoAnchor = clientObj.activationStatus === true && !hasManagedIdentity && !hasTrustAnchor
    const inPostCcmTransitionSelfSignedPhase =
      clientObj.activationStatus === true && !hasManagedIdentity && hasTrustAnchor
    const skipVerify = context.skipTlsVerification === true || inPostCcmTransitionNoAnchor
    // Reuse requires authenticated TLS, regardless of the bootstrap verification setting.
    const rejectUnauthorized = skipVerify
      ? false
      : hasRetainedIdentity || Environment.Config.amt_post_tls_reject === true

    if (context.skipTlsVerification === true) {
      invokeWsmanLogger.warn(
        `Skipping TLS peer verification for this call (${clientId}) - deactivation/unprovision path`
      )
    } else if (inPostCcmTransitionNoAnchor) {
      invokeWsmanLogger.warn(
        `Skipping TLS peer verification for this tunnel (${clientId}) - post-CCM transition without trust anchor`
      )
    } else if (inPostCcmTransitionSelfSignedPhase && rejectUnauthorized) {
      invokeWsmanLogger.warn(
        `TLS post-CCM transition for ${clientId}: enforcing MPS-root verification with temporary self-signed fallback until issued cert is installed`
      )
    }

    clientObj.tlsTunnelManager = new TLSTunnelManager(
      clientObj.ClientSocket,
      clientId,
      rejectUnauthorized,
      Environment.Config.amt_legacy_tls_compatibility === true,
      caCert,
      {
        allowPostCcmTransitionSelfSigned: inPostCcmTransitionSelfSignedPhase && rejectUnauthorized
      }
    )
    clientObj.tlsTunnelSessionId = clientObj.tlsTunnelManager.getSessionId()
    clientObj.tlsTunnelNeedsReset = false

    invokeWsmanLogger.debug(
      `TLS tunnel connecting: port=${clientObj.connectionParams?.port ?? '?'}, session=${clientObj.tlsTunnelSessionId}, verify=${rejectUnauthorized}`
    )
    try {
      await clientObj.tlsTunnelManager.connect()
      const sessionId = clientObj.tlsTunnelSessionId
      clientObj.tlsTunnelManager.onData((data: Buffer) => {
        processTLSTunnelResponse(clientId, data, httpHandler, sessionId)
      })
      invokeWsmanLogger.info(`TLS tunnel established`)
    } catch (err) {
      requireConnectedClient(clientId) // a closed tunnel after a disconnect is not a TLS failure
      invokeWsmanLogger.error(`TLS tunnel connect failed: ${(err as Error).message}`)
      clientObj.tlsTunnelManager = undefined
      clientObj.tlsTunnelSessionId = undefined
      clientObj.tlsTunnelNeedsReset = true
      clientObj.amtReconfiguring = true // AMT may be reconfiguring - next operation should wait
      throw new TLS_TUNNEL_ERROR((err as Error).message)
    }
  }

  clientObj.tlsResponseBuffer = undefined
  const responsePromise = new Promise<T>((resolve, reject) => {
    clientObj.resolve = (value: T): void => {
      clientObj.pendingPromise = undefined
      resolve(value)
    }
    clientObj.reject = (error: unknown): void => {
      clientObj.pendingPromise = undefined
      reject(error)
    }
  })
  clientObj.pendingPromise = responsePromise

  try {
    await clientObj.tlsTunnelManager!.send(Buffer.from(message))
  } catch (err) {
    invokeWsmanLogger.error(`TLS send error: ${(err as Error).message}`)
    // Tunnel is broken, mark for reset and signal AMT may be reconfiguring
    clientObj.tlsTunnelNeedsReset = true
    clientObj.amtReconfiguring = true
    clientObj.reject(err)
  }

  const result = await responsePromise

  // When tunnel persistence is disabled, we send Connection: close so AMT tears down
  // the TCP socket after each response. Close the tunnel here so the next call rebuilds.
  if (Environment.Config.amt_tls_tunnel_persistent === false) {
    invokeWsmanLogger.debug('Closing TLS tunnel after response (amt_tls_tunnel_persistent=false)')
    clientObj.tlsTunnelManager?.close()
    clientObj.tlsTunnelManager = undefined
    clientObj.tlsTunnelSessionId = undefined
    clientObj.tlsTunnelNeedsReset = true
  }

  return result
}

/**
 * Processes HTTP response received through the TLS tunnel.
 * Called by TLSTunnelManager.onData callback.
 *
 * HTTP responses may span multiple TLS records, so we buffer data until we have
 * a complete response (detected by finding the end of chunked encoding: 0\r\n\r\n)
 */
export const processTLSTunnelResponse = (
  clientId: string,
  data: Buffer,
  httpHandler: HttpHandler,
  sessionId?: string
): void => {
  const clientObj = devices[clientId]

  if (sessionId != null && sessionId !== clientObj?.tlsTunnelSessionId) return

  if (clientObj == null || clientObj.pendingPromise == null) {
    invokeWsmanLogger.debug(`TLS response received but no pending promise (${data.length} bytes)`)
    return
  }

  // Accumulate data in buffer
  if (clientObj.tlsResponseBuffer == null) {
    clientObj.tlsResponseBuffer = data
  } else {
    clientObj.tlsResponseBuffer = Buffer.concat([clientObj.tlsResponseBuffer, data])
  }

  // Check if we have a complete HTTP response
  const bufferStr = clientObj.tlsResponseBuffer.toString()
  const isChunked = /Transfer-Encoding:\s*chunked/i.test(bufferStr)
  const hasCompleteChunkedResponse = isChunked && bufferStr.endsWith('0\r\n\r\n')

  let hasCompleteContentLengthResponse = false
  const contentLengthMatch = bufferStr.match(/Content-Length:\s*(\d+)/i)
  if (contentLengthMatch) {
    const contentLength = parseInt(contentLengthMatch[1], 10)
    const headerEndIndex = bufferStr.indexOf('\r\n\r\n')
    if (headerEndIndex !== -1) {
      const bodyStart = headerEndIndex + 4
      const bodyLength = clientObj.tlsResponseBuffer.length - bodyStart
      hasCompleteContentLengthResponse = bodyLength >= contentLength
    }
  }

  if (!hasCompleteChunkedResponse && !hasCompleteContentLengthResponse) {
    return
  }

  const responseData = clientObj.tlsResponseBuffer
  clientObj.tlsResponseBuffer = undefined

  try {
    const { parse } = pkg
    const httpRsp = parse(responseData.toString()) as HttpZResponseModel
    const statusCode = httpRsp.statusCode

    if (statusCode === 200) {
      const isChunkedResponse = /Transfer-Encoding:\s*chunked/i.test(responseData.toString())
      const xmlBody = isChunkedResponse ? parseChunkedMessage(httpRsp.body.text) : httpRsp.body.text
      const resolveValue = xmlBody ? httpHandler.parseXML(xmlBody) : null
      if (xmlBody != null && xmlBody !== '' && resolveValue != null) {
        invokeWsmanLogger.debug(`WSMAN RESPONSE XML:\n${xmlBody}`)
        clientObj.resolve(resolveValue)
      } else {
        invokeWsmanLogger.warn(`WSMAN RESPONSE: parse failed`)
        clientObj.reject(new UNEXPECTED_PARSE_ERROR())
      }
    } else {
      // Non-200 (including 401 digest challenges) are rejected so the error state machine
      // handles the retry/auth flow consistently with the non-TLS path. The error machine
      // installs the digest challenge from Www-Authenticate and bounds retries via unauthCount.
      invokeWsmanLogger.warn(`WSMAN RESPONSE: HTTP ${statusCode}`)
      clientObj.reject(httpRsp)
    }
  } catch (err) {
    invokeWsmanLogger.error(`Response parse error: ${(err as Error).message}`)
    clientObj.reject(new UNEXPECTED_PARSE_ERROR())
  }
}

const invokeWsmanCall = async <T>(context: any, maxRetries = 0, timeoutMs?: number, oneShot = false): Promise<T> => {
  const { clientId } = context
  const clientObj = devices[clientId]

  // If AMT is reconfiguring (connection_reset received), wait BEFORE starting the operation.
  // This must happen outside the timeout race so the wait doesn't count against operation timeout.
  if (clientObj?.amtReconfiguring === true) {
    const delaySeconds = Environment.Config.delay_tls_timer
    invokeWsmanLogger.info(`Waiting ${delaySeconds}s for AMT TLS reconfiguration...`)
    await sleepWhileConnected(clientId, delaySeconds * 1000)
    clientObj.amtReconfiguring = false
  }

  let retriesUsed = 0
  // One-shot calls (ACM activation/upgrade) drop the session on success; never re-issue them.
  const maxAttempts = oneShot ? 1 : Math.max(maxRetries + 1, Environment.Config.wsman_max_attempts)
  const timeoutValue = timeoutMs ?? Environment.Config.delay_timer * 1000
  const retryDelayMs = Environment.Config.delay_tls_timer * 1000

  while (retriesUsed < maxAttempts) {
    // Every request, including each retry, passes here: once the client is gone, nothing more is sent.
    requireConnectedClient(clientId)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        invokeWsmanCallInternal<T>(context),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new GATEWAY_TIMEOUT_ERROR()), timeoutValue)
        })
      ])
      // Diagnostics describe the call that just failed; a call that succeeded has none to report.
      if (clientObj != null) {
        clientObj.wsmanDiagnostics = undefined
      }
      return result as any
    } catch (error) {
      // On TLS transport errors, clean up tunnel so next operation gets a fresh one.
      // A parsed HTTP response of any status (401 challenge, 400 for a missing object, ...)
      // proves the tunnel works: the error belongs to the state machine, not the transport.
      // AMT responses are rejected as the raw parsed message; transport failures are Error
      // instances (which also carry a synthetic statusCode, so that field alone cannot decide).
      const isHttpResponse = !(error instanceof Error) && hasStatusCode(error)
      if (clientObj?.tlsEnforced === true && !isHttpResponse) {
        invokeWsmanLogger.warn(`Error during TLS operation, marking tunnel for reset`)
        if (clientObj.tlsTunnelManager != null) {
          clientObj.tlsTunnelManager.close()
          clientObj.tlsTunnelManager = undefined
          clientObj.tlsTunnelSessionId = undefined
        }
        clientObj.tlsTunnelNeedsReset = true
        clientObj.tlsResponseBuffer = undefined
        // On timeout errors, AMT may be reconfiguring - next operation should wait
        if (error instanceof GATEWAY_TIMEOUT_ERROR) {
          clientObj.amtReconfiguring = true
        }
      }

      const isRetryableError =
        error instanceof UNEXPECTED_PARSE_ERROR ||
        error instanceof CONNECTION_RESET_ERROR ||
        error instanceof TLS_TUNNEL_ERROR ||
        error instanceof GATEWAY_TIMEOUT_ERROR

      if (isRetryableError && retriesUsed < maxAttempts - 1) {
        retriesUsed++
        const errorType = (error as any)?.constructor?.name ?? typeof error
        const shouldDelay =
          error instanceof CONNECTION_RESET_ERROR ||
          error instanceof TLS_TUNNEL_ERROR ||
          error instanceof GATEWAY_TIMEOUT_ERROR ||
          clientObj?.amtReconfiguring === true

        if (shouldDelay) {
          const configuredDelaySeconds = Environment.Config.delay_tls_timer
          invokeWsmanLogger.info(
            `Retryable WSMAN error (${errorType}); retry ${retriesUsed}/${maxAttempts - 1}, waiting ${configuredDelaySeconds}s (${retryDelayMs}ms) before retry... (Error: ${(error as any)?.message})`
          )
          await sleepWhileConnected(clientId, retryDelayMs)
          clientObj.amtReconfiguring = false
        } else {
          invokeWsmanLogger.warn(
            `Retryable WSMAN error (${errorType}); retry ${retriesUsed}/${maxAttempts - 1} without delay... (Error: ${(error as any)?.message})`
          )
        }

        continue
      }

      // Skip the exhaustion log only for the expected one-shot timeout; still log real failures.
      const isExpectedOneShotTimeout = oneShot && error instanceof GATEWAY_TIMEOUT_ERROR
      if (isRetryableError && retriesUsed >= maxAttempts - 1 && !isExpectedOneShotTimeout) {
        const errorType = (error as any)?.constructor?.name ?? typeof error
        const tunnelState = clientObj?.tlsTunnelManager != null ? 'present' : 'none'
        const sessionId = clientObj?.tlsTunnelSessionId ?? 'none'
        invokeWsmanLogger.error(
          `Max WSMAN attempts (${maxAttempts}) exhausted for device ${clientId}. Error: ${(error as any)?.message}`
        )
        invokeWsmanLogger.error(
          `WSMAN final failure context: attempts=${maxAttempts}, retriesUsed=${retriesUsed}, errorType=${errorType}, tunnelState=${tunnelState}, sessionId=${sessionId}, tunnelNeedsReset=${clientObj?.tlsTunnelNeedsReset === true}, amtReconfiguring=${clientObj?.amtReconfiguring === true}`
        )
        // Keep the same context on the device so the final failure report carries it to the logs
        // and to rpc-go alongside the code and step.
        if (clientObj != null) {
          clientObj.wsmanDiagnostics = {
            attempts: maxAttempts,
            retriesUsed,
            errorType,
            errorMessage: (error as any)?.message,
            tunnelState,
            sessionId,
            tunnelNeedsReset: clientObj.tlsTunnelNeedsReset === true,
            amtReconfiguring: clientObj.amtReconfiguring === true
          }
        }
      }
      if (clientObj != null) {
        clientObj.wsmanCallFailed = true
      }
      throw error
    } finally {
      clearTimeout(timer) // a settled or released request must not leave its timeout running
    }
  }
  return await Promise.reject(new Error('Max retries reached'))
}
const invokeEnterpriseAssistantCallInternal = async (context: any): Promise<EnterpriseAssistantMessage> => {
  const { clientId, message } = context
  enterpriseAssistantSocket.send(JSON.stringify(message))
  if (promises[clientId] == null) {
    promises[clientId] = {} as any
  }
  promises[clientId].pendingPromise = new Promise<any>((resolve, reject) => {
    promises[clientId].resolve = resolve
    promises[clientId].reject = reject
  })
  return await promises[clientId].pendingPromise
}

const invokeEnterpriseAssistantCall = async (context: any): Promise<EnterpriseAssistantMessage> => {
  const { clientId } = context
  const signal = requireConnectedClient(clientId).disconnectController.signal
  const disconnect = rejectOnDisconnect(clientId)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      invokeEnterpriseAssistantCallInternal(context),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new EA_TIMEOUT_ERROR()), Environment.Config.delay_timer * 1000)
      }),
      disconnect.promise
    ])
  } finally {
    clearTimeout(timer)
    disconnect.dispose()
    if (signal.aborted) delete promises[clientId]
  }
}

export type EnumerationContext = string

export function coalesceMessage(prefixMsg: string, err: any): string {
  let msg = prefixMsg
  if (err?.statusCode) {
    msg = `${msg} ${err.statusCode}`
    if (err.statusMessage) {
      msg = `${msg} ${err.statusMessage}`
    }
  }
  if (err?.message) {
    msg = `${msg} ${err.message}`
  } else {
    if (err != null && typeof err === 'string') {
      msg = `${msg} ${err}`
    }
  }
  return msg
}

// Every component RPS can report on. Used to backfill 'NotApplicable' entries so the
// Components block always carries the full, predictable key set (issue #2665).
/** Components that are always present in the status message (NotApplicable when not attempted). */
type CoreComponent = Exclude<keyof ComponentResults, 'Network' | 'Features' | 'Unconfiguration'>

const ALL_COMPONENTS: CoreComponent[] = [
  'Activation',
  'WiredNetwork',
  'WirelessNetwork',
  'TLS',
  'CIRAProxy',
  'CIRAConnection'
]

const NOT_APPLICABLE_DETAILS: Record<CoreComponent, string> = {
  Activation: 'Activation not part of this configuration',
  WiredNetwork: 'Wired network not part of this configuration',
  WirelessNetwork: 'Wireless network not part of this configuration',
  TLS: 'TLS not part of this configuration',
  CIRAProxy: 'CIRA proxy not part of this configuration',
  CIRAConnection: 'CIRA connection not part of this configuration'
}

/**
 * Normalizes a human-readable detail string to sentence-case with no trailing period, so the
 * structured Components block reads consistently regardless of which child machine produced it.
 */
export function normalizeDetails(details: string): string {
  const trimmed = details.trim().replace(/\.+$/, '')
  if (trimmed.length === 0) {
    return trimmed
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}

/**
 * Maps a legacy control-mode status string onto a clean machine-readable mode enum.
 * Returns undefined when the string is absent or carries no recognizable control mode.
 */
export function deriveControlMode(statusMessage: string | undefined): 'ACM' | 'CCM' | undefined {
  if (statusMessage == null) {
    return undefined
  }
  const normalized = statusMessage.toLowerCase()
  if (normalized.includes('admin')) {
    return 'ACM'
  }
  if (normalized.includes('client')) {
    return 'CCM'
  }
  return undefined
}

/** Maps the device-reported AMT control mode (1 = CCM, 2 = ACM) onto the result Mode enum. */
export function deriveModeFromCurrentMode(currentMode: number | undefined): 'ACM' | 'CCM' | undefined {
  if (currentMode === 1) {
    return 'CCM'
  }
  if (currentMode === 2) {
    return 'ACM'
  }
  return undefined
}

/** Builds the proxy/wifi "added N / failed M" status, appends it to status.Network, returns message + failure flag. */
export function updateNetworkStatus(opts: {
  clientId: string
  errorMessage?: string
  statusMessage?: string
  added?: string | null
  failedItems?: string | null
  itemLabel: string
}): { message: string | undefined; failed: boolean } {
  const { clientId, errorMessage, statusMessage, added, failedItems, itemLabel } = opts
  const device = devices[clientId]
  const networkStatus = device.status.Network
  let message: string | undefined
  if (errorMessage) {
    message = errorMessage
  } else if (failedItems) {
    message =
      added != null ? `Added ${added} ${itemLabel}. Failed to add ${failedItems}` : `Failed to add ${failedItems}`
  } else {
    message = statusMessage
  }
  if (message != null) {
    device.status.Network = networkStatus ? `${networkStatus}. ${message}` : message
  }
  return { message, failed: !!errorMessage || !!failedItems }
}

/**
 * Records a structured per-component activation result onto the shared device status object
 * (issue #2665). This is additive: it sits alongside the legacy flat status strings and is
 * serialized into the final WebSocket `message` payload. Recording a component result never
 * alters control flow — a failure is captured for visibility but does not change the
 * activation outcome.
 *
 * Shape invariants enforced here: Details are normalized to sentence-case (the failure reason rides
 * in Details), and undefined optional fields are omitted.
 *
 * Pass `failure` when the component itself failed: the same structured log line and MQTT event
 * that a terminal failure gets are then emitted for it, since a component failure does not end the
 * flow and would otherwise never be reported that way.
 */
export function recordComponentResult(
  clientId: string,
  component: keyof ComponentResults,
  result: ComponentResult,
  failure?: ProvisioningFailure
): void {
  const clientObj = devices[clientId]
  if (clientObj?.status == null) {
    return
  }
  if (clientObj.status.Components == null) {
    clientObj.status.Components = {}
  }
  const normalized: ComponentResult = { Result: result.Result }
  if (result.Mode != null) {
    normalized.Mode = result.Mode
  }
  if (result.Details != null) {
    normalized.Details = normalizeDetails(result.Details)
  }
  if (result.Result === 'Failure') {
    if (result.Code != null) {
      normalized.Code = result.Code
    }
    if (result.Step != null) {
      normalized.Step = result.Step
    }
    if (result.AmtReturnValue != null) {
      normalized.AmtReturnValue = result.AmtReturnValue
    }
    if (result.Reason != null) {
      normalized.Reason = result.Reason
    }
    if (result.HttpStatus != null) {
      normalized.HttpStatus = result.HttpStatus
    }
    if (result.WsmanCall != null) {
      normalized.WsmanCall = result.WsmanCall
    }
    if (result.Detail != null) {
      normalized.Detail = result.Detail
    }
  }
  clientObj.status.Components[component] = normalized
  if (result.Result === 'Failure' && failure != null) {
    emitProvisioningFailure(componentLogger, clientId, failure, 'activation', undefined, 'component')
  }
}

/**
 * Builds a Failure component result from a structured failure, carrying the same fields as the
 * terminal `Status.Error` block (code, step, reason, AMT return value, HTTP status, WSMAN call,
 * wire-safe detail) alongside the human-readable details. `details` defaults to the legacy text
 * the machine already produced so flat output is unchanged.
 */
export function componentFailureResult(failure: ProvisioningFailure | undefined, details?: string): ComponentResult {
  const result: ComponentResult = { Result: 'Failure' }
  const text = details ?? failure?.Reason
  if (text != null) {
    result.Details = text
  }
  if (failure != null) {
    const wire = toWireFailure(failure)
    result.Code = wire.Code
    result.Step = wire.Step
    result.Reason = wire.Reason
    if (wire.AmtReturnValue != null) {
      result.AmtReturnValue = wire.AmtReturnValue
    }
    if (wire.HttpStatus != null) {
      result.HttpStatus = wire.HttpStatus
    }
    if (wire.WsmanCall != null) {
      result.WsmanCall = wire.WsmanCall
    }
    if (wire.Detail != null) {
      result.Detail = wire.Detail
    }
  }
  return result
}

/**
 * Chooses the failure that ended the flow: the structured failure on the root machine's context,
 * or one synthesized from the legacy text so the Error block is always present on a failed run.
 * Component results are deliberately not consulted: a component failure (wired, wireless, CIRA,
 * TLS) never ends the flow, so a failed component is not the reason the flow failed.
 */
export function resolveStatusError(
  clientId: string,
  failure: ProvisioningFailure | undefined,
  fallback: { component: FailureComponent; code: ErrorCode; message?: string }
): ProvisioningFailure {
  if (failure != null) {
    return { ...failure }
  }
  return {
    Code: fallback.code,
    Component: fallback.component,
    Step: 'UNKNOWN',
    Reason: fallback.message != null && fallback.message !== '' ? fallback.message : describeCode(fallback.code)
  }
}

/**
 * The failure as it is sent to the device. `Detail` is the raw text of the underlying error; for
 * RPS-side failures (database, secrets, MPS, Enterprise Assistant) that text can name internal
 * hosts, ports and paths, and the websocket peer is a device RPS has not authenticated, so it is
 * dropped here and kept only in the RPS log line. Device-origin failures keep it, cut to
 * MAX_WIRE_DETAIL_LENGTH so an oversized error text cannot bloat the message; the log keeps all of it.
 */
export const MAX_WIRE_DETAIL_LENGTH = 512

export function toWireFailure(failure: ProvisioningFailure): ProvisioningFailure {
  const wire = { ...failure }
  if (!isDeviceOriginCode(failure.Code)) {
    delete wire.Detail
    // An HTTP status on an RPS-side failure came from an internal service (MPS, the secret
    // provider), not from AMT: the device would read it as an AMT response.
    delete wire.HttpStatus
  } else if (wire.Detail != null && wire.Detail.length > MAX_WIRE_DETAIL_LENGTH) {
    wire.Detail = `${wire.Detail.slice(0, MAX_WIRE_DETAIL_LENGTH)}...`
  }
  return wire
}

/**
 * Records the failure that ended the flow: sets the wire-safe failure on `status.Error` (when the
 * device has a status object) so it reaches rpc-go, emits it (see emitProvisioningFailure), and
 * returns the wire-safe failure. Never throws.
 */
export function reportProvisioningFailure(
  logger: Logger,
  clientId: string,
  failure: ProvisioningFailure,
  flow: 'activation' | 'deactivation' | 'maintenance',
  task?: string
): ProvisioningFailure {
  const wire = toWireFailure(failure)
  const clientObj = devices[clientId]
  if (clientObj?.status != null) {
    clientObj.status.Error = wire
  }
  emitProvisioningFailure(logger, clientId, failure, flow, task)
  return wire
}

/**
 * Emits one structured log line carrying the full failure plus the transport diagnostics captured
 * by invokeWsmanCall, and publishes the wire-safe version of the same record as an MQTT event
 * (the internal error text of an RPS-side failure is left out, as it is for the device; the
 * transport diagnostics are included for operators). Used for the failure that ended the flow and
 * for each failed component. `scope` tells the two apart: a 'component' failure does not end the
 * flow, so its event must not be read as "the activation failed". It is in the record and, for
 * MQTT, also in the event's methods. Does not touch `status.Error`. Never throws.
 */
export function emitProvisioningFailure(
  logger: Logger,
  clientId: string,
  failure: ProvisioningFailure,
  flow: 'activation' | 'deactivation' | 'maintenance',
  task?: string,
  scope: 'flow' | 'component' = 'flow'
): void {
  const wire = toWireFailure(failure)
  try {
    const clientObj = devices[clientId]
    const identity = {
      flow,
      scope,
      ...(task != null ? { task } : {}),
      clientId,
      uuid: clientObj?.uuid,
      hostname: clientObj?.hostname
    }
    const wsman = clientObj?.wsmanDiagnostics
    logger.error(`Provisioning failure: ${JSON.stringify({ ...identity, ...failure, wsman })}`)
    // publishEvent returns a promise when MQTT is on; a broker outage must not become an unhandled rejection.
    Promise.resolve(
      MqttProvider.publishEvent(
        'fail',
        scope === 'component' ? [flow, 'component'] : [flow],
        JSON.stringify({ ...identity, ...wire, wsman }),
        clientObj?.uuid
      )
    ).catch((err: unknown) => {
      logger.warn(`Failed to publish provisioning failure for ${clientId}: ${(err as Error).message}`)
    })
    if (clientObj != null) {
      clientObj.wsmanDiagnostics = undefined
    }
  } catch (err) {
    logger.warn(`Failed to report provisioning failure for ${clientId}: ${(err as Error).message}`)
  }
}

/**
 * Finalizes the structured Components block just before it is serialized to the device (issue #2665):
 * backfills Activation for already-activated devices that skipped the activation steps, and fills every
 * un-attempted component with a NotApplicable entry so the key set is always complete. Additive only —
 * the legacy flat status strings are left untouched for backwards compatibility.
 */
export function finalizeComponentResults(clientId: string, overallSuccess: boolean): void {
  const clientObj = devices[clientId]
  if (clientObj?.status == null) {
    return
  }
  const status = clientObj.status
  if (status.Components == null) {
    status.Components = {}
  }
  // Backfill Activation for already-activated devices (fresh activations already recorded it).
  if (overallSuccess && status.Components.Activation == null) {
    if (status.Status != null) {
      // Activated this session: prose status carries the mode.
      recordComponentResult(clientId, 'Activation', {
        Result: 'Success',
        Mode: deriveControlMode(status.Status),
        Details: status.Status
      })
    } else {
      // Pure reconfigure: status.Status unset, so use the reported control mode.
      const mode = deriveModeFromCurrentMode(clientObj.ClientData?.payload?.currentMode)
      if (mode != null) {
        recordComponentResult(clientId, 'Activation', {
          Result: 'Success',
          Mode: mode,
          Details: `Device already activated in ${mode === 'ACM' ? 'admin' : 'client'} control mode`
        })
      }
    }
  }
  for (const component of ALL_COMPONENTS) {
    if (status.Components[component] == null) {
      status.Components[component] = { Result: 'NotApplicable', Details: NOT_APPLICABLE_DETAILS[component] }
    }
  }
}

/** Drops NotApplicable entries (for logging only — the full set still goes to RPC). */
export function applicableComponents(components: ComponentResults | undefined): ComponentResults {
  const result: ComponentResults = {}
  if (components == null) {
    return result
  }
  for (const [name, entry] of Object.entries(components) as [keyof ComponentResults, ComponentResult][]) {
    if (entry?.Result !== 'NotApplicable') {
      result[name] = entry
    }
  }
  return result
}

// ---------------------------------------------------------------------------------------------
// Structured failure helpers
// ---------------------------------------------------------------------------------------------

interface ActionArgs {
  context: any
  event: any
}

export interface FailAtOptions {
  /** Catalog code for this step. A transport-class error (timeout, parse, reset, tunnel, EA timeout) or a non-zero `returnValue` takes precedence over it; HTTP-status and generic errors do not. */
  code?: ErrorCode
  /**
   * Legacy human-readable text assigned to `errorMessage` (or `statusMessage`). Machines being
   * migrated pass their existing string here so the flat status output is unchanged. Defaults to
   * the catalog reason.
   */
  message?: string | ((args: ActionArgs) => string)
  /** Resolver for the thrown value, usually `({ event }) => event.error`. */
  error?: (args: ActionArgs) => unknown
  /** Resolver for the method ReturnValue, usually `({ event }) => returnValueOf(event.output, 'AddWiFiSettings')`. */
  returnValue?: (args: ActionArgs) => number | undefined
  /** wsman-messages table that documents the method; without it the ReturnValue is carried undecoded. */
  table?: ReturnValueTable
  /** Which legacy context field receives the text; defaults to errorMessage. */
  assignTo?: 'errorMessage' | 'statusMessage'
}

/**
 * Reads `<Method>_OUTPUT.ReturnValue` from a parsed WSMAN response. Returns undefined when the
 * response does not carry that output so callers can distinguish "no code" from "code 0".
 */
export function returnValueOf(output: any, method: string): number | undefined {
  const value = output?.Envelope?.Body?.[`${method}_OUTPUT`]?.ReturnValue
  if (typeof value === 'number') {
    return value
  }
  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) {
    return Number(value)
  }
  return undefined
}

/**
 * Builds the structured failure for a step plus the legacy text, without touching xstate. Used by
 * `failAt` and by machines that need the failure outside an `assign` (e.g. maintenance done output).
 */
export function buildFailure(
  step: string,
  component: FailureComponent,
  options: FailAtOptions,
  args: ActionArgs
): { failure: ProvisioningFailure; message: string } {
  const error = options.error != null ? options.error(args) : undefined
  const returnValue = options.returnValue != null ? options.returnValue(args) : undefined
  const failure = resolveFailure(step, component, {
    code: options.code,
    error,
    returnValue,
    table: options.table
  })
  // Name the WSMAN call when it is what failed: either it was answered with a non-zero
  // ReturnValue, or it is the call that just threw. A step that fails for another reason is not
  // about the last call that happened to be sent, so it does not get one.
  const clientObj = devices[args.context?.clientId]
  const answered = failure.AmtReturnValue != null
  const threw = clientObj?.wsmanCallFailed === true && isDeviceOriginCode(failure.Code)
  if (clientObj?.lastWsmanCall != null && (answered || threw)) {
    failure.WsmanCall = clientObj.lastWsmanCall
  }
  const message = typeof options.message === 'function' ? options.message(args) : options.message ?? failure.Reason
  return { failure, message }
}

/**
 * Assigner for a failing transition. Use as `actions: assign(failAt('STEP', 'Component', {...}))`.
 * Sets `failure` to the structured description and `errorMessage` (or `statusMessage`) to the legacy
 * text, so existing flat-status behaviour is preserved while the code, step and reason ride along.
 */
export function failAt(
  step: string,
  component: FailureComponent,
  options: FailAtOptions = {}
): (args: ActionArgs) => Record<string, unknown> {
  return (args: ActionArgs) => {
    const { failure, message } = buildFailure(step, component, options, args)
    const field = options.assignTo ?? 'errorMessage'
    return { [field]: message, failure }
  }
}

/**
 * Value for `failure` on a transition into the error machine: records the step, the thrown error
 * and the WSMAN call, and leaves the legacy text alone (the error machine supplies that).
 * Use as `assign({ failure: stepFailure('STEP', 'Component') })`.
 */
export function stepFailure(
  step: string,
  component: FailureComponent,
  options: FailAtOptions = {}
): (args: ActionArgs) => ProvisioningFailure {
  return (args: ActionArgs) =>
    buildFailure(step, component, { error: ({ event }) => event.error, ...options }, args).failure
}

/**
 * Failure to record when the error machine gives up (`ONFAILED`). The failure recorded on the way
 * into ERROR names the real step and call, so it wins. The error machine's own failure only knows
 * its internal state (UNAUTHORIZED / BADREQUEST / UNKNOWN) and is the fallback, re-homed to the
 * invoking component; failing that, one is derived from the last response.
 */
export function failureAfterErrorMachine(component: FailureComponent, args: ActionArgs): ProvisioningFailure {
  const { context, event } = args
  if (context.failure != null) {
    return context.failure
  }
  if (event?.failure != null) {
    return { ...event.failure, Component: component }
  }
  return buildFailure('ERROR', component, { error: () => context.message }, args).failure
}

/**
 * Legacy text for a parent to show when the error machine gives up (`ONFAILED`). The error machine
 * only sees the last response the parent stored, which is often not the error that sent it there.
 * When it could not classify that response (its UNKNOWN state), the reason of the failure the
 * parent recorded says what actually failed, so that is used; otherwise its own text is kept.
 */
export function messageAfterErrorMachine(component: FailureComponent, args: ActionArgs): string {
  const { event } = args
  if (event?.failure?.Step !== 'UNKNOWN') {
    return event?.output
  }
  return failureAfterErrorMachine(component, args).Reason
}

const isDigestRealmValid = (realm: string): boolean => {
  const regex = /[0-9A-Fa-f]{32}/g
  let isValidRealm = false
  let realmElements: any
  if (realm?.startsWith('Digest:')) {
    realmElements = realm.split('Digest:')
    if (realmElements[1].length === 32 && regex.test(realmElements[1])) {
      isValidRealm = true
    }
  }
  return isValidRealm
}
export interface CommonContext {
  clientId: string
  httpHandler: HttpHandler
  message?: any | null
  errorMessage?: string
  statusMessage?: string
  xmlMessage?: string | null
  parseErrorCount?: number
  targetAfterError?: string | null
  // Deactivation / unprovision flow: the device is about to be wiped, so skip strict TLS cert
  // verification for this call. The factory self-signed cert on a TLS-enforced box has no
  // trust anchor we could validate against, and we already hold the admin credential.
  skipTlsVerification?: boolean
  // Structured description of the step that failed (set by `failAt`). Carried to the final
  // status message so the code, step and reason reach rpc-go and the logs together.
  failure?: ProvisioningFailure
}

export interface CommonMaintenanceContext extends CommonContext {
  taskName: string
  errorMessage: string
}
export {
  invokeWsmanCall,
  invokeEnterpriseAssistantCall,
  invokeEnterpriseAssistantCallInternal,
  invokeWsmanCallInternal,
  isDigestRealmValid
}
