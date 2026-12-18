/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { AMT, IPS, CIM } from '@device-management-toolkit/wsman-messages'
import { assign, createActor, fromPromise, sendTo, setup } from 'xstate'
import { ClientAction } from '../models/RCS.Config.js'
import { HttpHandler } from '../HttpHandler.js'
import Logger from '../Logger.js'
import { type AMTConfiguration, type AMTDomain } from '../models/index.js'
import { Environment } from '../utils/Environment.js'
import { MqttProvider } from '../utils/MqttProvider.js'
import { devices } from '../devices.js'
import got from 'got'
import { CertManager, type ProvisioningCertInfo } from '../certManager.js'
import { PasswordHelper } from '../utils/PasswordHelper.js'
import { SignatureHelper } from '../utils/SignatureHelper.js'
import { Error } from './error.js'
import { FeaturesConfiguration } from './featuresConfiguration.js'
import { NodeForge } from '../NodeForge.js'
import { Configurator } from '../Configurator.js'
import { Validator } from '../Validator.js'
import { DbCreatorFactory } from '../factories/DbCreatorFactory.js'
import { AMTUserName, GATEWAY_TIMEOUT_ERROR, asArray, hasStatusCode } from '../utils/constants.js'
import { getHostInventory } from '../utils/hostInventory.js'
import { CIRAConfiguration } from './ciraConfiguration.js'
import { TLS } from './tls.js'
import { TimeSync } from './timeMachine.js'
import {
  type CommonContext,
  invokeWsmanCall,
  processTLSTunnelResponse,
  sendProgressToDevice,
  recordComponentResult,
  deriveControlMode,
  finalizeComponentResults,
  applicableComponents,
  componentFailureResult,
  resolveStatusError,
  reportProvisioningFailure,
  failAt,
  failureAfterErrorMachine,
  messageAfterErrorMachine,
  returnValueOf,
  stepFailure,
  ClientDisconnectedError,
  mpsRequest,
  requireConnectedClient,
  sleepWhileConnected
} from './common.js'
import ClientResponseMsg from '../utils/ClientResponseMsg.js'
import { Unconfiguration } from './unconfiguration.js'
import { type DeviceCredentials } from '../interfaces/ISecretManagerService.js'
import { type ClientObject, type ProvisioningFailure } from '../models/RCS.Config.js'
import { NetworkConfiguration } from './networkConfiguration.js'
import { error } from 'console'
import { AmtChainVerificationError, TLSTunnelManager } from '../TLSTunnelManager.js'
import { ensurePemCertificate } from '../utils/certHelpers.js'
import {
  getAMTCertificatePolicy,
  type ProvisioningSignatureParameters,
  resolveProvisioningSignature
} from '../utils/amtCertificatePolicy.js'
import crypto from 'node:crypto'
import { canReuseTlsIdentity, getTlsTrustMaterial } from './tlsReuse.js'
import {
  consoleDevices,
  consoleTenant,
  consoleTlsFlags,
  deviceIPv4Address,
  finalCurrentMode,
  isActivatedMode,
  toConsoleDeviceInfo
} from '../utils/consoleDevice.js'

interface TlsProbeSnapshot {
  settings: AMT.Models.TLSSettingData[]
  credentialContexts: AMT.Models.TLSCredentialContext[]
  sessionId: string
  capturedAt: number
}

interface TlsValidationSnapshot {
  certificates: AMT.Models.PublicKeyCertificate[]
  activeHandles: string[]
  sessionId: string
}

interface TlsProbeResult {
  tlsEnabled: boolean
  hasCredentialContext: boolean
  snapshot?: TlsProbeSnapshot
}

interface TlsIdentityValidationResult {
  valid: boolean
  reuseApproved: boolean
  fingerprint?: string
  sessionId?: string
}

const tlsProbeMaxAgeMs = 30_000
const clientControlMode = 1
const adminControlMode = 2

interface MpsCertificateSecret {
  root_key?: string
  web_tls_config?: { ca?: string }
  mps_tls_config?: { ca?: string }
  root_ca?: string
  ca?: string
}

interface VaultTlsIdentity {
  fingerprint: string
  pem: string
  root?: string
  rootKey?: string
}

interface TlsCertificateValidationResult {
  valid: boolean
  identity?: VaultTlsIdentity
  snapshot?: TlsValidationSnapshot
}

interface EnumerationResult {
  Envelope?: { Body?: { PullResponse?: { EndOfSequence?: unknown; EnumerationContext?: unknown } } }
}

// What the device record writes are given. Console mode also builds the row from the flow's TLS state.
interface DeviceRecordInput {
  clientId: string
  profile?: AMTConfiguration | null
  friendlyName?: string | null
  deactivated?: boolean
  tlsNeedsProvisioning?: boolean
  tlsCCMComplete?: boolean
}

export interface ActivationContext extends CommonContext {
  profile: AMTConfiguration
  amtDomain: AMTDomain | null
  status: 'success' | 'error'
  errorMessage: string
  generalSettings: AMT.Models.GeneralSettings
  isActivated?: boolean
  /** True once the device was unprovisioned again because the upgrade to admin control mode failed. */
  deactivated?: boolean
  hasToUpgrade?: boolean
  amt: AMT.Messages
  ips: IPS.Messages
  cim: CIM.Messages
  certChainPfx: any
  tenantId: string
  canActivate: boolean
  tlsCCMComplete: boolean
  tlsACMComplete: boolean
  tlsTunnelCCMComplete: boolean
  tlsNeedsProvisioning: boolean
  friendlyName?: string | null
  tlsProbeSnapshot?: TlsProbeSnapshot
  tlsReuse?: { fingerprint: string; sessionId: string }
  /** Timeout of the activation call that is being verified on AMT; reported if the check shows it did not take effect. */
  pendingTimeout?: ProvisioningFailure
}

export interface ActivationEvent {
  type: 'ACTIVATION' | 'ACTIVATED' | 'ONFAILED'
  clientId: string
  output?: any
  /** Structured failure forwarded by the error machine alongside the legacy `output` text. */
  failure?: ProvisioningFailure
  tenantId: string
  friendlyName: string
}

/**
 * Wraps the failure built after the activation check. When the check was reached because the
 * activation call timed out, that timeout (with its step and WSMAN call) is the cause to report,
 * not the check that found the device still not activated.
 */
export function afterActivationCheck<T extends object>(build: (args: any) => T): (args: any) => T {
  return (args: any): T => {
    const built = build(args)
    const pending: ProvisioningFailure | undefined = args.context.pendingTimeout
    if (pending == null) {
      return built
    }
    // failAt returns the fields to assign; stepFailure returns the failure itself.
    return ('failure' in built ? { ...built, failure: pending } : pending) as T
  }
}

// Thrown when the AMT password can't be stored before it could be lost (#2990)
export class DeviceSecretWriteError extends globalThis.Error {}

export class Activation {
  nodeForge: NodeForge
  certManager: CertManager
  signatureHelper: SignatureHelper
  configurator: Configurator
  validator: Validator
  logger: Logger
  dbFactory: DbCreatorFactory
  db: any
  error: Error = new Error()
  networkConfiguration: NetworkConfiguration = new NetworkConfiguration()
  featuresConfiguration: FeaturesConfiguration = new FeaturesConfiguration()
  cira: CIRAConfiguration = new CIRAConfiguration()
  unconfiguration: Unconfiguration = new Unconfiguration()
  tls: TLS = new TLS()
  timeSync: TimeSync = new TimeSync()

  logActivationTimeSyncDecision = ({ context }: { context: ActivationContext }): void => {
    const lmsInstalled = devices[context.clientId]?.ClientData?.payload?.lmsInstalled === true
    this.logger.debug(`Activation time sync: lmsInstalled=${lmsInstalled}`)
  }

  updateCredentials({ context }): void {
    const device = devices[context.clientId]
    if (device.connectionParams != null && device.amtPassword != null) {
      device.connectionParams.username = AMTUserName
      device.connectionParams.password = device.amtPassword
    }
  }

  getAMTProfile = async ({ input }: { input: ActivationContext }): Promise<AMTConfiguration | null> => {
    this.db = await this.dbFactory.getDb()
    const profile = await this.configurator.profileManager.getAmtProfile(
      devices[input.clientId].ClientData.payload.profile.profileName,
      input.tenantId
    )
    return profile
  }

  getDeviceFromMPS = async ({ input }: { input: ActivationContext }): Promise<any> => {
    if (Environment.Config.console_mode === true) {
      return await this.getDeviceFromConsole(input)
    }
    const clientObj = devices[input.clientId]
    try {
      if (input.profile != null) {
        const result = await mpsRequest(input.clientId, (options) =>
          got(`${Environment.Config.mps_server}/api/v1/devices/${clientObj.uuid}?tenantId=${input.profile.tenantId}`, {
            ...options,
            method: 'GET'
          })
        )

        if (result?.body != null && result?.body !== '') {
          // Device already known to MPS — stash its deviceInfo so a later status write can carry
          // forward the write-once activatedAt, and remember it exists (issue #2665).
          try {
            const existing = typeof result.body === 'string' ? JSON.parse(result.body) : result.body
            clientObj.existingDeviceInfo = existing?.deviceInfo
          } catch {
            // Non-JSON body — ignore; we just won't have a prior activatedAt to preserve.
          }
          clientObj.registeredInMPS = true
          return true // if we have a result the device is already in their tenant and can activated
        }
      } else {
        this.logger.error('Null object in getDeviceFromMPS()')
      }
      return false // if we have a success repsonse, but no result -- it means the device belongs to another tenant --
      // prevent activation without unprovision first.
    } catch (err) {
      if (err instanceof ClientDisconnectedError) throw err
      return true // no one has registered this device and can be activated
    }
  }

  // Console mode tenant check of the activation machine: a row under another tenant blocks, as MPS's empty
  // answer does; no row, or a row of this tenant, lets activation proceed, and a lookup failure allows it as
  // today. Only a row in an activated mode counts as registered (not an empty mode left by a failed attempt,
  // nor a discovered row).
  getDeviceFromConsole = async (input: ActivationContext): Promise<boolean> => {
    const clientObj = devices[input.clientId]
    if (input.profile == null) {
      this.logger.error('Null object in the Console device lookup: no AMT profile')
      return false
    }
    try {
      const row = await (await consoleDevices()).getByGuid(clientObj.uuid ?? '')
      requireConnectedClient(input.clientId)
      if (row == null) return true
      if (row.tenantId !== (input.profile.tenantId ?? '')) return false
      clientObj.existingDeviceInfo = row.deviceInfo
      clientObj.registeredInMPS = isActivatedMode(row.currentMode)
      return true
    } catch (err) {
      if (err instanceof ClientDisconnectedError) throw err
      this.logger.warn(`Console device lookup for ${clientObj.uuid} failed: ${(err as globalThis.Error)?.message}`)
      return true
    }
  }

  getAMTDomainCert = async ({ input }: { input: ActivationContext }): Promise<AMTDomain | null> => {
    const domain = await this.configurator.domainCredentialManager.getProvisioningCert(
      devices[input.clientId].ClientData.payload.fqdn,
      input.tenantId
    )
    return domain
  }

  /** The provisioning status text for a failed tunnel: names a refused chain, otherwise the generic text. */
  tlsTunnelFailureMessage(error: unknown, fallback: string): string {
    return error instanceof AmtChainVerificationError ? error.summary : fallback
  }

  domainCertFailureMessage(context: ActivationContext): string {
    const device = devices[context.clientId]
    if (context.amtDomain == null) {
      const suffix = device?.ClientData?.payload?.fqdn ?? 'unknown'
      return `Device ${device?.uuid ?? context.clientId} activation failed. Specified AMT domain suffix: ${suffix} does not match list of available AMT domain suffixes`
    }
    return 'Failed to extract domain certificate'
  }

  /**
   * The profile asked for admin control mode, the device reached client control mode and the flow
   * then failed without unprovisioning it: say so on the Activation result, which otherwise reads
   * as a plain success next to the failure.
   */
  noteDeviceLeftInClientControlMode(context: ActivationContext): void {
    const activation = devices[context.clientId]?.status?.Components?.Activation
    if (
      activation?.Result !== 'Success' ||
      activation.Mode !== 'CCM' ||
      context.deactivated === true ||
      context.profile?.activation !== ClientAction.ADMINCTLMODE
    ) {
      return
    }
    // Details has no trailing period on a device; drop one only when it is there.
    const details = (activation.Details ?? 'Client control mode').replace(/\.$/, '')
    activation.Details = `${details}; upgrade to admin control mode failed, device left in client control mode`
  }

  sendMessageToDevice({ context }): void {
    const { clientId, status } = context
    const clientObj = devices[clientId]
    let method: 'failed' | 'success' | 'ok' | 'heartbeat' | null
    if (status === 'success') {
      method = 'success'
      // The status object lives as long as the connection: drop the failure of an earlier attempt.
      delete clientObj.status.Error
    } else {
      // errorMessage is optional/untyped — guard against undefined, not just '' (issue #2665).
      clientObj.status.Status = context.errorMessage ? context.errorMessage : 'Failed'
      method = 'failed'
      // Record the Activation component as a failure when the device never reached an
      // activated control mode (issue #2665). If it activated but a later component failed,
      // 'Set activation status' already recorded Activation as a success — don't overwrite it.
      if (clientObj.activationStatus !== true) {
        recordComponentResult(clientId, 'Activation', componentFailureResult(context.failure, clientObj.status.Status))
      } else {
        this.noteDeviceLeftInClientControlMode(context)
      }
    }
    finalizeComponentResults(clientId, status === 'success')
    if (status !== 'success') {
      // Structured failure (code, component, step, reason) for rpc-go, the logs and MQTT.
      const failure = resolveStatusError(clientId, context.failure, {
        component: 'Activation',
        code: 'RPS_ACTIVATION_FAILED',
        message: clientObj.status.Status
      })
      reportProvisioningFailure(this.logger, clientId, failure, 'activation')
    }
    // Full status to RPC for backwards compatibility.
    const responseMessage = ClientResponseMsg.get(clientId, null, status, method, JSON.stringify(clientObj.status))
    // Log the final per-component provisioning status (only the components that ran).
    this.logger.info(
      `Provisioning status: ${JSON.stringify({ status: applicableComponents(clientObj.status.Components) }, null, '\t')}`
    )
    devices[clientId].ClientSocket?.send(JSON.stringify(responseMessage))
    // Persist final provisioning status to MPS — best-effort, never blocks the device reply (issue #2665).
    void this.persistProvisioningStatusToMPS({
      clientId,
      profile: context.profile,
      friendlyName: context.friendlyName,
      success: status === 'success',
      // Read only by the Console device row write.
      deactivated: context.deactivated,
      tlsNeedsProvisioning: context.tlsNeedsProvisioning,
      tlsCCMComplete: context.tlsCCMComplete
    })
  }

  /**
   * Why the firmware cannot accept the provisioning certificate chain, or null when it can. When
   * `weakAlgorithmsRemoved` is true the firmware needs SHA-384 and RSA-3072 or larger on every
   * certificate of the chain, not only the leaf, so each one is checked and the first failure is named.
   * This does not depend on the device trusting the root, so it runs before the trusted-root hash match.
   */
  rejectedProvisioningCert(clientId: string, certChainPfx: ActivationContext['certChainPfx']): string | null {
    const payload = devices[clientId]?.ClientData?.payload
    const policy = getAMTCertificatePolicy(payload?.weakAlgorithmsRemoved, payload?.ver)
    if (!policy.requiresSha384ProvisioningCert || certChainPfx == null) return null

    const chain: ProvisioningCertInfo[] =
      certChainPfx.certificates?.length > 0
        ? certChainPfx.certificates
        : [{ role: 'leaf', name: 'leaf', hashAlgorithm: certChainPfx.hashAlgorithm ?? null, rsaKeySize: null }]
    for (const cert of chain) {
      const which = `${cert.role} "${cert.name}"`
      if (cert.hashAlgorithm !== 'sha384') {
        return `Provisioning certificate rejected: ${which} is signed with ${cert.hashAlgorithm ?? 'an unknown digest'}, SHA-384 required`
      }
      if (cert.rsaKeySize != null && cert.rsaKeySize < policy.rsaKeySize) {
        return `Provisioning certificate rejected: ${which} has a ${cert.rsaKeySize}-bit RSA key, ${policy.rsaKeySize} bits required`
      }
    }
    // A certificate that cannot be read cannot be checked, so the chain is not accepted on the ones that can.
    if (certChainPfx.unreadableCertificates > 0) {
      return `Provisioning certificate rejected: ${certChainPfx.unreadableCertificates} certificate(s) in the chain cannot be read, so SHA-384 and RSA-${policy.rsaKeySize} cannot be confirmed`
    }
    return null
  }

  createSignedString(clientId: string, hashAlgorithm: string): boolean {
    const clientObj = devices[clientId]
    const amtVersion = clientObj.ClientData?.payload?.ver
    const weakAlgorithmsRemoved = clientObj.ClientData?.payload?.weakAlgorithmsRemoved
    const policy = getAMTCertificatePolicy(weakAlgorithmsRemoved, amtVersion)
    const signingHashAlgorithm = hashAlgorithm?.toLowerCase()
    clientObj.signature = undefined

    if (policy.requiresSha384ProvisioningCert && signingHashAlgorithm !== 'sha384') {
      this.logger.error(
        `AMT ${amtVersion} requires a SHA384 provisioning certificate; received ${signingHashAlgorithm ?? 'unknown'}`
      )
      return false
    }

    clientObj.nonce = PasswordHelper.generateNonce()
    const arr: Buffer[] = [clientObj.ClientData.payload.fwNonce, clientObj.nonce]
    try {
      if (clientObj.certObj != null) {
        clientObj.signature = this.signatureHelper.signString(
          Buffer.concat(arr),
          clientObj.certObj.privateKey,
          hashAlgorithm
        )
        return true
      } else {
        return false
      }
    } catch (err) {
      MqttProvider.publishEvent('fail', ['Activator'], 'Failed to activate', clientObj.uuid)
      return false
    }
  }

  /**
   * Initializes the TLS tunnel if TLS is enforced on the device.
   * This must be called before any WSMAN calls when tlsEnforced is true.
   */
  initializeTLSTunnel = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]

    if (clientObj.tlsEnforced !== true) {
      this.logger.debug(`TLS not enforced for device ${clientObj.uuid}, skipping tunnel setup`)
      return true
    }

    // If tunnel already exists (e.g., from --tls-tunnel activation), skip re-creation
    if (clientObj.tlsTunnelManager != null) {
      this.logger.debug(`TLS tunnel already active for device ${clientObj.uuid}, skipping`)
      return true
    }

    this.logger.info(`Initializing TLS tunnel for device ${clientObj.uuid}`)

    try {
      // Pre-provisioning (currentMode === 0): device presents its OnDie CA chain on the
      // RCFG endpoint; verify by chain walk against AMT_ODCA_ROOT_CERTS.
      //
      // Already-activated (currentMode > 0): device presents whatever cert is currently
      // bound to its WSMAN TLS port — likely the factory self-signed until RPS has
      // uploaded its own. There is no trust anchor we could validate against until we
      // connect and enumerate AMT_PublicKeyCertificate / AMT_TLSCredentialContext. The
      // admin password (already in vault) provides authentication; skip peer verification
      // for this temporary transition tunnel.
      const currentMode: number = clientObj.ClientData?.payload?.currentMode ?? 0
      const isAlreadyActivated = currentMode > 0
      if (isAlreadyActivated) {
        this.logger.warn(
          `Skipping TLS peer verification for temporary transition tunnel on already-activated device ${clientObj.uuid}`
        )
      }

      clientObj.tlsTunnelManager = new TLSTunnelManager(
        clientObj.ClientSocket,
        input.clientId,
        !isAlreadyActivated,
        Environment.Config.amt_legacy_tls_compatibility === true
      )
      clientObj.tlsTunnelSessionId = clientObj.tlsTunnelManager.getSessionId()

      // Connect (initiates TLS handshake)
      await clientObj.tlsTunnelManager.connect()

      // Set up data handler to process responses
      const sessionId = clientObj.tlsTunnelSessionId
      clientObj.tlsTunnelManager.onData((data: Buffer) => {
        processTLSTunnelResponse(input.clientId, data, input.httpHandler, sessionId)
      })

      this.logger.info(`TLS tunnel established for device ${clientObj.uuid}`)
      return true
    } catch (err: unknown) {
      requireConnectedClient(input.clientId) // a closed tunnel after a disconnect is not a TLS failure
      const errMsg = err instanceof globalThis.Error ? err.message : String(err)
      this.logger.error(`Failed to establish TLS tunnel for device ${clientObj.uuid}: ${errMsg}`)
      clientObj.tlsTunnelManager = undefined
      clientObj.tlsTunnelSessionId = undefined
      throw err
    }
  }

  getGeneralSettings = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const amt: AMT.Messages = input.amt
    input.xmlMessage = amt.GeneralSettings.Get()
    return await invokeWsmanCall(input, 2)
  }

  getHostBasedSetupService = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const ips: IPS.Messages = input.ips
    input.xmlMessage = ips.HostBasedSetupService.Get()
    return await invokeWsmanCall(input, 2)
  }

  getNextCERTInChain = async ({ input }: { input: ActivationContext }): Promise<any> => {
    input.xmlMessage = this.injectCertificate(input.clientId, input.ips)
    if (input.xmlMessage == null) {
      throw new globalThis.Error(
        'No certificate available to inject - cert chain may be empty or already fully injected'
      )
    }
    return await invokeWsmanCall(input)
  }

  getPassword = async (input: ActivationContext): Promise<string> => {
    const amtPassword: string | null = await this.configurator.profileManager.getAmtPassword(
      input.profile.profileName,
      input.tenantId
    )
    devices[input.clientId].amtPassword = amtPassword
    if (input.profile.activation === ClientAction.ADMINCTLMODE) {
      const mebxPassword: string | null = await this.configurator.profileManager.getMEBxPassword(
        input.profile.profileName,
        input.tenantId
      )
      devices[input.clientId].mebxPassword = mebxPassword
    }
    const data = `admin:${devices[input.clientId].ClientData.payload.digestRealm}:${amtPassword}`
    const password = SignatureHelper.createMd5Hash(data)
    return password
  }

  private logProvisioningSignature(
    operation: string,
    certDigest: string | null | undefined,
    signature: ProvisioningSignatureParameters
  ): void {
    this.logger.info(
      `Provisioning signature (${operation}): certificateDigest=${certDigest ?? 'unknown'} ` +
        `nonceDigest=${signature.hashAlgorithm} SigningAlgorithm=${signature.signingAlgorithm}`
    )
  }

  // Rewrites the stored device entry through update(), keeping the fields it doesn't change. Throws
  // DeviceSecretWriteError when the write fails so the caller can stop before the device is touched.
  private updateStoredCredentials = async (
    clientId: string,
    update: (stored: DeviceCredentials) => DeviceCredentials
  ): Promise<void> => {
    const clientObj = devices[clientId]
    const path = `devices/${clientObj.uuid}`
    let written: any = null
    try {
      const existing = (await this.configurator.secretsManager.getSecretAtPath(path)) as DeviceCredentials | null
      const { version: _version, ...stored } = existing ?? { AMT_PASSWORD: null }
      requireConnectedClient(clientId) // the read above awaited; never write for a client that has gone
      written = await this.configurator.secretsManager.writeSecretWithObject(path, update(stored), {
        hostname: clientObj.hostname,
        ...consoleTenant(clientObj.ClientData?.tenantId)
      })
    } catch (err) {
      if (err instanceof ClientDisconnectedError) throw err
      this.logger.error(`Failed to store credentials for device ${clientObj.uuid}: ${String(err)}`)
    }
    if (written == null) {
      throw new DeviceSecretWriteError(`Failed to store credentials for device ${clientObj.uuid}`)
    }
  }

  // Stores the AMT password an unactivated device is about to get, so a later failure can't leave the
  // device with a password stored nowhere (#2990). There is no stored password yet that this could
  // overwrite. The final SAVE_DEVICE_TO_SECRET_PROVIDER still writes the full entry.
  storeAmtPassword = async (clientId: string): Promise<void> => {
    const amtPassword = devices[clientId].amtPassword
    if (amtPassword == null) {
      return
    }
    await this.updateStoredCredentials(clientId, (stored) => ({ ...stored, AMT_PASSWORD: amtPassword }))
  }

  // Only a device that isn't activated yet has no stored password that a pre-write could overwrite
  private isUnactivated = (input: ActivationContext): boolean =>
    input.isActivated !== true && input.tlsCCMComplete !== true

  sendAdminSetup = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const ips: IPS.Messages = input.ips
    const { clientId, certChainPfx } = input
    const password = await this.getPassword(input)
    const { hashAlgorithm, signingAlgorithm } = resolveProvisioningSignature(
      certChainPfx.hashAlgorithm,
      devices[clientId]?.ClientData?.payload?.weakAlgorithmsRemoved,
      devices[clientId]?.ClientData?.payload?.ver
    )
    this.createSignedString(clientId, hashAlgorithm)
    const clientObj = devices[clientId]
    if (clientObj.nonce != null && clientObj.signature != null) {
      this.logProvisioningSignature('AdminSetup', certChainPfx.hashAlgorithm, { hashAlgorithm, signingAlgorithm })
      if (this.isUnactivated(input)) {
        await this.storeAmtPassword(clientId)
      }
      input.xmlMessage = ips.HostBasedSetupService.AdminSetup(
        2,
        password,
        clientObj.nonce.toString('base64'),
        signingAlgorithm,
        clientObj.signature
      )
      // One-shot: ACM activation drops the session on success; don't retry (state machine re-checks status).
      return await invokeWsmanCall(input, 0, undefined, true)
    }
    return null
  }

  sendUpgradeClientToAdmin = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const ips: IPS.Messages = input.ips
    const { clientId, certChainPfx } = input
    const { hashAlgorithm, signingAlgorithm } = resolveProvisioningSignature(
      certChainPfx.hashAlgorithm,
      devices[clientId]?.ClientData?.payload?.weakAlgorithmsRemoved,
      devices[clientId]?.ClientData?.payload?.ver
    )
    this.createSignedString(clientId, hashAlgorithm)
    const clientObj = devices[clientId]
    if (clientObj.nonce != null && clientObj.signature != null) {
      this.logProvisioningSignature('UpgradeClientToAdmin', certChainPfx.hashAlgorithm, {
        hashAlgorithm,
        signingAlgorithm
      })
      input.xmlMessage = ips.HostBasedSetupService.UpgradeClientToAdmin(
        clientObj.nonce.toString('base64'),
        signingAlgorithm,
        clientObj.signature
      )
      // One-shot: CCM->ACM upgrade drops the session on success; don't retry (state machine re-checks status).
      return await invokeWsmanCall(input, 0, undefined, true)
    }
    return null
  }

  getActivationStatus = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const ips: IPS.Messages = input.ips
    input.xmlMessage = ips.HostBasedSetupService.Get()
    return await invokeWsmanCall(input)
  }

  sendClientSetup = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const ips: IPS.Messages = input.ips
    const password = await this.getPassword(input)
    if (this.isUnactivated(input)) {
      await this.storeAmtPassword(input.clientId)
    }
    input.xmlMessage = ips.HostBasedSetupService.Setup(2, password)
    return await invokeWsmanCall(input)
  }

  changeAMTPassword = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const amt: AMT.Messages = input.amt
    const password = await this.getPassword(input)
    // Convert MD5 hash to raw string which utf16
    const passwordMatch = password.match(/../g) ?? []
    const result = passwordMatch.map((v) => String.fromCharCode(parseInt(v, 16))).join('')
    // Encode to base64
    const encodedPassword = Buffer.from(result, 'binary').toString('base64')
    input.xmlMessage = amt.AuthorizationService.SetAdminACLEntryEx(AMTUserName, encodedPassword)
    // The stored password is the only one that works until the device accepts the new one, so the new
    // one is stored as pending first and promoted after (#2990). Without an answer the pending one stays,
    // and the Validator accepts it when the device reconnects with it.
    const newPassword = devices[input.clientId].amtPassword
    await this.updateStoredCredentials(input.clientId, (stored) => ({ ...stored, PENDING_AMT_PASSWORD: newPassword }))
    const response = await invokeWsmanCall(input)
    const accepted = returnValueOf(response, 'SetAdminAclEntryEx') === 0
    await this.updateStoredCredentials(input.clientId, ({ PENDING_AMT_PASSWORD: _pending, ...stored }) =>
      accepted ? { ...stored, AMT_PASSWORD: newPassword } : stored
    )
    return response
  }

  setMEBxPassword = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const amt = new AMT.Messages()
    const mebxPassword = devices[input.clientId].mebxPassword
    if (mebxPassword != null) {
      // Keep the stored MEBx password until the device has the new one; the final save, the next step,
      // replaces it and clears the pending one (#2990).
      await this.updateStoredCredentials(input.clientId, (stored) => ({
        ...stored,
        PENDING_MEBX_PASSWORD: mebxPassword
      }))
      input.xmlMessage = amt.SetupAndConfigurationService.SetMEBXPassword(mebxPassword)
      return await invokeWsmanCall(input)
    }
    return null
  }

  injectCertificate(clientId: string, ips: IPS.Messages): string | null {
    const clientObj = devices[clientId]
    // inject certificates in proper order with proper flags
    if (clientObj.count != null && clientObj.certObj != null) {
      if (clientObj.count <= clientObj.certObj.certChain.length) {
        let isLeaf = false
        let isRoot = false
        if (clientObj.count === 1) {
          isLeaf = true
        } else if (clientObj.count === clientObj.certObj.certChain.length) {
          isRoot = true
        }
        const xmlRequestBody = ips.HostBasedSetupService.AddNextCertInChain(
          clientObj.certObj.certChain[clientObj.count - 1],
          isLeaf,
          isRoot
        )
        ++clientObj.count
        this.logger.debug(`xmlRequestBody ${clientObj.uuid} : ${xmlRequestBody}`)
        return xmlRequestBody
      }
    }
    return null
  }

  GetProvisioningCertObj({ context }): void {
    const { amtDomain, clientId } = context
    // Drop any earlier result so a failure here cannot fall back to a certificate extracted before.
    context.certChainPfx = undefined
    try {
      if (amtDomain?.provisioningCert != null && amtDomain.provisioningCertPassword != null) {
        // read in cert
        const pfxb64: string = Buffer.from(amtDomain.provisioningCert, 'base64').toString('base64')
        // convert the certificate pfx to an object
        const pfxobj = this.certManager.convertPfxToObject(pfxb64, amtDomain.provisioningCertPassword)
        // return the certificate chain pems and private key
        context.certChainPfx = this.certManager.dumpPfx(pfxobj)
      } else {
        throw error
      }
    } catch (error) {
      this.logger.error(`Device ${devices[clientId].uuid} Failed to get provisioning certificate.`)
      devices[clientId].certObj = null
    }
  }

  compareCertHashes({ context }): void {
    const { clientId, certChainPfx } = context

    for (const hash of devices[clientId].ClientData.payload.certHashes || []) {
      if (!hash) continue

      const certFingerprint =
        hash.toLowerCase().length === 40
          ? certChainPfx?.fingerprint?.sha1?.toLowerCase()
          : hash.toLowerCase().length === 64
            ? certChainPfx?.fingerprint?.sha256?.toLowerCase()
            : hash.toLowerCase().length === 96
              ? certChainPfx?.fingerprint?.sha384?.toLowerCase()
              : null

      if (hash.toLowerCase() === certFingerprint) {
        devices[clientId].certObj = certChainPfx.provisioningCertificateObj
        return
      }
    }
    this.logger.debug(`No matching certificate hash found for client ${clientId}`)
  }

  readGeneralSettings({ context }): void {
    const clientObj = devices[context.clientId]
    context.generalSettings = context.message.Envelope.Body.AMT_GeneralSettings
    clientObj.ClientData.payload.digestRealm =
      context.generalSettings != null ? context.generalSettings.DigestRealm : null
    clientObj.hostname = clientObj.ClientData.payload.hostname
  }

  readHostBasedSetupService({ context }): void {
    const resBody = context.message.Envelope.Body
    const clientObj = devices[context.clientId]
    clientObj.ClientData.payload.fwNonce = Buffer.from(resBody.IPS_HostBasedSetupService.ConfigurationNonce, 'base64')
    clientObj.ClientData.payload.modes = resBody.IPS_HostBasedSetupService.AllowedControlModes
  }

  setActivationStatus({ context }): void {
    const clientObj = devices[context.clientId]
    this.logger.debug(`Device ${clientObj.uuid} activated in ${clientObj.status.Status}.`)
    // Emit once: the E2E TLS flow activates (CCM) then upgrades (ACM), calling this twice.
    const alreadyActivated = clientObj.activationStatus === true
    clientObj.activationStatus = true
    // Write-once activation timestamp — RPS performed this activation, so stamp 'now' (issue #2665).
    clientObj.activatedAt ??= new Date()
    if (!alreadyActivated) {
      sendProgressToDevice(context.clientId, 'Activation completed')
    }
    recordComponentResult(context.clientId, 'Activation', {
      Result: 'Success',
      Mode: deriveControlMode(clientObj.status.Status),
      Details: clientObj.status.Status
    })
    MqttProvider.publishEvent(
      'success',
      ['Activator', 'execute'],
      `Device activated in ${clientObj.status.Status}`,
      clientObj.uuid
    )
  }

  saveDeviceInfoToSecretProvider = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]
    const isACMProfile = input.profile?.activation === ClientAction.ADMINCTLMODE
    const existing = (await this.configurator.secretsManager.getSecretAtPath(
      `devices/${clientObj.uuid}`
    )) as DeviceCredentials | null

    const data: DeviceCredentials = {
      AMT_PASSWORD: clientObj.amtPassword ?? existing?.AMT_PASSWORD ?? null,
      MEBX_PASSWORD: isACMProfile ? clientObj.mebxPassword ?? existing?.MEBX_PASSWORD ?? null : null
    }

    // Preserve TLS leaf cert so it isn't overwritten by this full-replace vault write
    if (clientObj.tls?.issuedCertPEM) {
      data.TLS_ISSUED_CERTIFICATE = clientObj.tls.issuedCertPEM
    } else if (existing?.TLS_ISSUED_CERTIFICATE) {
      data.TLS_ISSUED_CERTIFICATE = existing.TLS_ISSUED_CERTIFICATE
    }

    if (data.AMT_PASSWORD == null) {
      this.logger.error('Missing AMT password in saveDeviceInfoToSecretProvider()')
      return false
    }

    requireConnectedClient(input.clientId) // the read above awaited; never write for a client that has gone
    const written = await this.configurator.secretsManager.writeSecretWithObject(`devices/${clientObj.uuid}`, data, {
      hostname: clientObj.hostname,
      ...consoleTenant(input.profile?.tenantId)
    })
    // Secret providers return null on a failed write; the device password must not be lost silently (#2946)
    if (written == null) {
      throw new globalThis.Error('Failed to save device credentials to secret provider')
    }
    return true
  }

  // Builds the MPS deviceInfo blob: firmware metadata + structured provisioning status (issue #2665).
  // MPS replaces deviceInfo wholesale, so this always emits the full set.
  buildMpsDeviceInfo(clientObj: ClientObject, profile: AMTConfiguration | null | undefined, success: boolean): any {
    // activatedAt is write-once: this session's stamp, else the value MPS already holds, else null when unknown.
    const activatedAt = clientObj.activatedAt ?? clientObj.existingDeviceInfo?.activatedAt ?? null
    return {
      fwVersion: clientObj.ClientData.payload.ver,
      fwBuild: clientObj.ClientData.payload.build,
      fwSku: clientObj.ClientData.payload.sku,
      currentMode: clientObj.ClientData.payload.currentMode?.toString(),
      features: clientObj.ClientData.payload.features,
      ipAddress: clientObj.ClientData.payload.ipConfiguration?.ipAddress,
      // Host OS, SMBIOS serial number, and Intel UPID reported by rpc-go.
      ...getHostInventory(clientObj.ClientData.payload, clientObj.existingDeviceInfo),
      // Full structured per-component provisioning status (issue #2665): the exact
      // Components object RPS logs and returns to RPC, stored verbatim under `status`.
      status: applicableComponents(clientObj.status?.Components),
      activatedAt,
      lastProvisionedAt: new Date(),
      lastUpdated: new Date()
    }
  }

  // Assembles the full MPS POST body around the deviceInfo blob.
  buildMpsDevicePayload(clientObj: ClientObject, profile: AMTConfiguration | null | undefined, success: boolean): any {
    const jsonData: any = {
      guid: clientObj.uuid,
      hostname: clientObj.hostname,
      mpsusername: clientObj.mpsUsername,
      tags: profile?.tags ?? [],
      tenantId: profile?.tenantId,
      dnsSuffix: clientObj.ClientData?.payload.fqdn,
      deviceInfo: this.buildMpsDeviceInfo(clientObj, profile, success)
    }
    return jsonData
  }

  saveDeviceInfoToMPS = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const { clientId, profile } = input
    const clientObj = devices[clientId]
    const consoleMode = Environment.Config.console_mode === true
    const store = consoleMode ? 'Console' : 'MPS'
    /* Register device metadata with MPS */
    try {
      if (consoleMode) {
        // A profile without CIRA clears a CIRA username left by an earlier profile; with CIRA, CIRA configuration
        // sets it after this write. Only a valid device address is written; none keeps a stored one ('' if new).
        const ipAddress = clientObj.ClientData?.payload?.ipConfiguration?.ipAddress
        const hostname = deviceIPv4Address({ IPAddress: ipAddress }, null)
        const mpsUsername = profile?.ciraConfigName == null ? '' : undefined
        await this.saveDeviceToConsole(input, { success: true, mpsUsername, hostname })
        requireConnectedClient(clientId)
      } else {
        const url = `${Environment.Config.mps_server}/api/v1/devices`
        const jsonData = this.buildMpsDevicePayload(clientObj, profile, true)
        // Empty string clears friendlyName; omit it so an update preserves the existing value.
        if (input.friendlyName != null) {
          jsonData.friendlyName = input.friendlyName
        }
        await mpsRequest(clientId, (options) => got.post(url, { ...options, json: jsonData }))
      }
      clientObj.registeredInMPS = true // device now known to MPS (issue #2665)
      return true
    } catch (err) {
      if (err instanceof ClientDisconnectedError) throw err
      MqttProvider.publishEvent('fail', ['Activator'], `unable to register metadata with ${store}`, clientObj.uuid)
      // Console mode logs only the message: no row value or connection detail reaches the log.
      this.logger.error(
        `unable to register metadata with ${store}`,
        consoleMode ? (err as globalThis.Error)?.message : err
      )
    }
    return false
  }

  // Best-effort final status write, fired from the terminal states so success, already-activated
  // no-op, and failure paths are all covered (issue #2665). MPS upserts, so a success registers a
  // missing device; a failure only updates a device MPS already tracks (no rows for never-registered
  // devices). Fire-and-forget: failures are logged, never block the activation result.
  persistProvisioningStatusToMPS = async (input: DeviceRecordInput & { success: boolean }): Promise<void> => {
    const { clientId, profile, success } = input
    const clientObj = devices[clientId]
    const consoleMode = Environment.Config.console_mode === true
    if (clientObj?.uuid == null) {
      return
    }
    // Don't create an MPS row for a device that failed before it was ever registered.
    if (!success && clientObj.registeredInMPS !== true) {
      return
    }
    try {
      if (consoleMode) {
        // The device's own address read during network configuration; none leaves the row's as is.
        await this.saveDeviceToConsole(input, { success, hostname: clientObj.consoleDeviceAddress })
      } else {
        const jsonData = this.buildMpsDevicePayload(clientObj, profile, success)
        if (input.friendlyName != null) {
          jsonData.friendlyName = input.friendlyName
        }
        // Independent of the RPC connection: rpc-go closes it after the terminal reply.
        // Bound this best-effort final write; POST is not retried.
        await got.post(`${Environment.Config.mps_server}/api/v1/devices`, {
          timeout: { request: 10000 },
          json: jsonData
        })
      }
      clientObj.registeredInMPS = true
    } catch (err) {
      this.logger.error(
        `unable to persist provisioning status to ${consoleMode ? 'Console' : 'MPS'}`,
        consoleMode ? (err as globalThis.Error)?.message : err
      )
    }
  }

  // Console mode: the device row Console reads, in place of the MPS device record; written at registration and
  // again with the final status. hostname is the device IP address Console connects to, never the OS host
  // name; the mode is the one the device is in after this flow, in rpc-go's spelling.
  saveDeviceToConsole = async (
    context: DeviceRecordInput,
    write: { success: boolean; mpsUsername?: string; hostname?: string }
  ): Promise<void> => {
    const clientObj = devices[context.clientId]
    const payload = clientObj.ClientData?.payload
    const currentMode = finalCurrentMode(clientObj, { deactivated: context.deactivated === true })
    const deviceInfo = toConsoleDeviceInfo(this.buildMpsDeviceInfo(clientObj, context.profile, write.success))
    await (
      await consoleDevices()
    ).upsert({
      guid: clientObj.uuid ?? '',
      tenantId: context.profile?.tenantId ?? '',
      ...(write.hostname !== undefined ? { hostname: write.hostname } : {}),
      // As rpc-go: the friendly name asked for, else the OS host name.
      friendlyName:
        context.friendlyName != null && context.friendlyName !== '' ? context.friendlyName : clientObj.hostname ?? '',
      dnsSuffix: payload?.fqdn ?? '',
      tags: context.profile?.tags ?? [],
      ...consoleTlsFlags(context.profile, this.rpsConfiguredTls(context), payload?.ver),
      ...(write.mpsUsername !== undefined ? { mpsUsername: write.mpsUsername } : {}),
      deviceInfo: { ...deviceInfo, currentMode },
      currentMode
    })
  }

  // Console mode: whether RPS turned TLS on for this device in this flow, whatever the profile says. True when
  // it issued the device a TLS certificate, or when the flow takes one of RPS's TLS paths: a --tls-tunnel
  // activation (the tunnel branch after SAVE_DEVICE_TO_MPS) or the condition of the needsPostProvisioningTLS
  // guard without its "no certificate yet" part. A device the legacy LMS override keeps on its non-TLS port
  // takes no TLS path. Read from the same context values those guards read, so the record cannot disagree.
  private rpsConfiguredTls(context: DeviceRecordInput): boolean {
    const clientObj = devices[context.clientId]
    const issuedCert = clientObj.tls?.issuedCertPEM
    if (issuedCert != null && issuedCert !== '') return true
    if (clientObj.tlsTunnelActivation === true) return true
    if (this.isLmsNonTlsAllowed(context.clientId)) return false
    return (
      context.tlsNeedsProvisioning === true ||
      context.tlsCCMComplete === true ||
      clientObj.ClientData?.payload?.tlsEnforced === true
    )
  }

  commitChanges = async ({ input }: { input: ActivationContext }): Promise<any> => {
    const clientObj = devices[input.clientId]
    input.xmlMessage = input.amt.SetupAndConfigurationService.CommitChanges()
    const result = await invokeWsmanCall(input)

    // AMT 19+ (tlsEnforced path): CommitChanges can trigger TLS certificate/state
    // rollover on the same 16993 endpoint. Force a fresh TLS tunnel for the next
    // WSMAN operation to avoid reusing a stale pre-commit channel.
    if (clientObj?.ClientData?.payload?.tlsEnforced === true) {
      this.logger.info(
        `CommitChanges completed for TLS-enforced device ${clientObj.uuid}; forcing fresh TLS tunnel for post-commit operations`
      )

      this.logger.silly(
        `Post-commit TLS rollover: closing current TLS tunnel (session=${clientObj.tlsTunnelSessionId ?? 'none'}) and marking for fresh tunnel creation on next WSMAN call`
      )

      clientObj.tlsTunnelManager?.close()
      clientObj.tlsTunnelManager = undefined
      clientObj.tlsTunnelSessionId = undefined
      clientObj.tlsTunnelNeedsReset = true
      clientObj.tlsResponseBuffer = undefined
      clientObj.amtReconfiguring = true
    }

    return result
  }

  invokeUnprovision = async ({ input }: { input: ActivationContext }): Promise<any> => {
    input.xmlMessage = input.amt.SetupAndConfigurationService.Unprovision(1)
    return await invokeWsmanCall(input)
  }

  fetchMPSRootKey = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]

    this.logger.info(`Fetching MPS root key from vault for device ${clientObj.uuid}`)

    const mpsCerts: any = await this.configurator.secretsManager.getSecretAtPath('MPSCerts')
    if (!mpsCerts?.root_key) {
      if (Environment.Config.console_mode === true) {
        // Console mode: the root that signs device TLS certificates is Console's CIRA root.
        throw new globalThis.Error(
          "Console's root certificate was not found in Vault. Console creates it only with CIRA enabled " +
            '(APP_DISABLE_CIRA=false); enable CIRA in Console and restart it.'
        )
      }
      throw new globalThis.Error('MPS root key not found in vault at MPSCerts')
    }

    if (!clientObj.tls) {
      clientObj.tls = {} as any
    }

    // Parse MPS root private key and store for leaf cert signing
    clientObj.tls.rootCertKey = this.nodeForge.privateKeyFromPem(mpsCerts.root_key)

    // Store MPS root CA cert PEM for use in addCertificate and post-TLS tunnel validation.
    // Select the CA that matches root_key to avoid key/cert mismatch.
    this.stashMpsRootCa(clientObj, mpsCerts, mpsCerts.root_key)

    this.logger.info(`MPS root key loaded for device ${clientObj.uuid}`)
    return true
  }

  /**
   * Stashes web_tls_config.ca from an already-fetched MPSCerts object into
   * clientObj.tls.mpsRootCertPEM, initialising clientObj.tls if needed.
   */
  private stashMpsRootCa(clientObj: ClientObject, mpsCerts: any, rootKeyPem?: string): void {
    const ca: string | undefined = this.selectMpsRootCa(mpsCerts, rootKeyPem)
    if (ca) {
      if (!clientObj.tls) clientObj.tls = {} as any
      clientObj.tls.mpsRootCertPEM = ca
    }
  }

  private getPublicKeyFingerprintFromPrivateKey(privateKeyPem: string): string {
    const keyPub = crypto
      .createPublicKey(crypto.createPrivateKey(privateKeyPem))
      .export({ type: 'spki', format: 'der' }) as Buffer
    return crypto.createHash('sha256').update(keyPub).digest('hex')
  }

  private getPublicKeyFingerprintFromCert(certData: string): string {
    const cert = this.parseX509Certificate(certData)
    const certPub = cert.publicKey.export({ type: 'spki', format: 'der' }) as Buffer
    return crypto.createHash('sha256').update(certPub).digest('hex')
  }

  private certMatchesPrivateKey(certData: string, privateKeyPem: string): boolean {
    try {
      return (
        this.getPublicKeyFingerprintFromCert(certData) === this.getPublicKeyFingerprintFromPrivateKey(privateKeyPem)
      )
    } catch {
      return false
    }
  }

  private selectMpsRootCa(mpsCerts: any, rootKeyPem?: string): string | undefined {
    const candidates: { name: string; cert?: string }[] = [
      { name: 'web_tls_config.ca', cert: mpsCerts?.web_tls_config?.ca },
      { name: 'mps_tls_config.ca', cert: mpsCerts?.mps_tls_config?.ca },
      { name: 'root_ca', cert: mpsCerts?.root_ca },
      { name: 'ca', cert: mpsCerts?.ca }
    ]

    if (rootKeyPem != null) {
      try {
        const keyFp = this.getPublicKeyFingerprintFromPrivateKey(rootKeyPem)
        this.logger.debug(`MPS root_key public-key fingerprint (sha256): ${keyFp}`)
      } catch (err: unknown) {
        const errMsg = err instanceof globalThis.Error ? err.message : String(err)
        this.logger.warn(`Unable to derive public-key fingerprint from root_key: ${errMsg}`)
      }

      for (const candidate of candidates) {
        if (candidate.cert == null) {
          this.logger.debug(`MPS CA candidate ${candidate.name}: missing`)
          continue
        }

        try {
          const cert = this.parseX509Certificate(candidate.cert)
          const certFp = this.getPublicKeyFingerprintFromCert(candidate.cert)
          const certLabel = `${cert.subject} | fp256=${cert.fingerprint256}`
          const isMatch = this.certMatchesPrivateKey(candidate.cert, rootKeyPem)
          this.logger.debug(
            `MPS CA candidate ${candidate.name}: pubkey-fp=${certFp}, subject=${certLabel}, matches root_key=${isMatch}`
          )
          if (!isMatch) {
            continue
          }
        } catch (err: unknown) {
          const errMsg = err instanceof globalThis.Error ? err.message : String(err)
          this.logger.warn(`MPS CA candidate ${candidate.name}: failed to parse/evaluate (${errMsg})`)
          continue
        }

        this.logger.debug(`Selected ${candidate.name} as MPS root CA because it matches root_key`)
        return ensurePemCertificate(candidate.cert)
      }
      this.logger.warn('No CA in MPSCerts matches root_key; falling back to default CA preference order')
    }

    for (const candidate of candidates) {
      if (candidate.cert != null) {
        this.logger.debug(`Selected ${candidate.name} as MPS root CA (fallback)`)
        return ensurePemCertificate(candidate.cert)
      }
    }

    return undefined
  }

  // Extracts the selector text value from an AMT WS-Man SelectorSet entry.
  // The XML parser places element text in `_` and attributes in `$`.
  private selectorValue = (
    selector:
      | AMT.Models.TLSCredentialContext['ElementInContext']['ReferenceParameters']['SelectorSet']['Selector']
      | undefined
  ): string | undefined => selector?._

  private parseX509Certificate = (certData: string): crypto.X509Certificate => {
    // Strip PEM header/footer (handles both proper multi-line PEM and single-line PEM)
    const pemMatch = certData.match(/-----BEGIN CERTIFICATE-----([^-]+)-----END CERTIFICATE-----/)
    if (pemMatch != null) {
      return new crypto.X509Certificate(Buffer.from(pemMatch[1].replace(/\s+/g, ''), 'base64'))
    }
    // Assume raw base64 DER
    return new crypto.X509Certificate(Buffer.from(certData, 'base64'))
  }

  private normalizeFingerprint = (fingerprint: string): string => fingerprint.replace(/:/g, '').toLowerCase()

  private fingerprintOf = (certificate: string): string =>
    this.normalizeFingerprint(this.parseX509Certificate(certificate).fingerprint256)

  private isTunnelStable = (device: ClientObject, sessionId: string | undefined): boolean =>
    sessionId === device.tlsTunnelSessionId && !device.tlsTunnelNeedsReset && !device.amtReconfiguring

  private getVaultTlsFingerprint = async (clientId: string, includeRoot = false): Promise<VaultTlsIdentity | null> => {
    const clientObj = devices[clientId]

    // Fetch device secret and MPSCerts in parallel — they are independent.
    const [existing, mpsCerts] = await Promise.all([
      this.configurator.secretsManager.getSecretAtPath(
        `devices/${clientObj.uuid}`
      ) as Promise<DeviceCredentials | null>,
      includeRoot || clientObj.tls?.mpsRootCertPEM == null
        ? this.configurator.secretsManager.getSecretAtPath('MPSCerts')
        : Promise.resolve(null)
    ])

    if (existing?.TLS_ISSUED_CERTIFICATE == null) {
      return null
    }

    // Stash MPS root CA so initializeTlsTunnelConnection can validate the post-TLS tunnel.
    if (mpsCerts != null) {
      this.stashMpsRootCa(clientObj, mpsCerts)
      if (clientObj.tls?.mpsRootCertPEM) {
        this.logger.debug(`Loaded MPS root CA from MPSCerts vault for device ${clientObj.uuid}`)
      } else {
        this.logger.warn(`MPSCerts/web_tls_config.ca not found — post-TLS tunnel will fall back to Intel ODCA`)
      }
    }

    const x509 = this.parseX509Certificate(existing.TLS_ISSUED_CERTIFICATE)
    const certs = mpsCerts as MpsCertificateSecret | null
    return {
      fingerprint: this.normalizeFingerprint(x509.fingerprint256),
      pem: existing.TLS_ISSUED_CERTIFICATE,
      root: certs == null ? undefined : this.selectMpsRootCa(certs, certs.root_key),
      rootKey: certs?.root_key
    }
  }

  private enumerateAndPull = async (
    input: ActivationContext,
    resource: { Enumerate: () => string; Pull: (context: string) => string }
  ): Promise<any> => {
    input.xmlMessage = resource.Enumerate()
    const enumResult: any = await invokeWsmanCall(input)
    input.xmlMessage = resource.Pull(enumResult.Envelope.Body?.EnumerateResponse?.EnumerationContext)
    return await invokeWsmanCall(input)
  }

  private evaluateLegacyLmsNonTlsOverride = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]
    if (clientObj == null) {
      return false
    }

    const currentMode: number = clientObj.ClientData?.payload?.currentMode ?? 0

    ;(clientObj as any).lmsNonTlsAllowed = false

    // Explicit --tls-tunnel request always keeps TLS path.
    if (clientObj.tlsTunnelActivation === true) {
      ;(clientObj as any).lmsNonTlsAllowed = false
      return true
    }

    // For activated/reconfigure paths, always evaluate LMS TLS settings so AMT
    // 18-and-below devices can stay on non-TLS when LMS explicitly allows it,
    // even if current routing starts as non-TLS.
    if (input.isActivated !== true && clientObj.tlsEnforced !== true) {
      ;(clientObj as any).lmsNonTlsAllowed = false
      return false
    }

    // Pre-provisioning mode (currentMode=0) does not provide stable/meaningful
    // LMS TLS settings for routing decisions. Skip AMT_TLSSettingData probe here.
    if (currentMode === 0) {
      clientObj.tlsEnforced = clientObj.tlsEnforced === true
      ;(clientObj as any).lmsNonTlsAllowed = false
      this.logger.debug(
        `Skipping LMS TLS setting probe for pre-provisioning device ${clientObj.uuid}; keeping tlsEnforced=${String(clientObj.tlsEnforced)}`
      )
      return clientObj.tlsEnforced === true
    }

    // AMT 19+ TLS-enforced devices must stay on the TLS tunnel route.
    // Do not force a temporary non-TLS probe here, otherwise RPS emits plain
    // wsman messages instead of tls_data on an already-TLS local endpoint.
    const firmwareVersion = Number.parseFloat(clientObj.ClientData?.payload?.ver ?? '0')
    const isAMT19OrNewer = Number.isFinite(firmwareVersion) && firmwareVersion >= 19
    if (clientObj.tlsEnforced === true && isAMT19OrNewer) {
      ;(clientObj as any).lmsNonTlsAllowed = false
      this.logger.debug(
        `Skipping legacy LMS non-TLS override probe for AMT ${clientObj.ClientData?.payload?.ver ?? 'unknown'} TLS-enforced device ${clientObj.uuid}; keeping TLS tunnel routing`
      )
      return true
    }

    const asBool = (value: unknown): boolean => {
      if (value === true) return true
      if (typeof value === 'number') return value === 1
      if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase()
        return normalized === 'true' || normalized === '1' || normalized === 'yes'
      }
      return false
    }
    const originalTlsEnforced = clientObj.tlsEnforced

    try {
      // Probe AMT_TLSSettingData via non-TLS first so we can decide whether e2e TLS
      // is actually required for local LMS routing.
      clientObj.tlsEnforced = false

      const tlsResult = await this.enumerateAndPull(input, input.amt.TLSSettingData)
      const tlsSettings = tlsResult?.Envelope?.Body?.PullResponse?.Items?.AMT_TLSSettingData
      const tlsEntries = Array.isArray(tlsSettings) ? tlsSettings : tlsSettings != null ? [tlsSettings] : []

      const lmsSetting = tlsEntries.find((entry) => {
        const elementName = `${entry?.ElementName ?? ''}`.toLowerCase()
        const instanceId = `${entry?.InstanceID ?? ''}`.toLowerCase()
        const elementHasLmsTls = elementName.includes('lms tls settings')
        const instanceHasLmsTls = instanceId.includes('lms tls settings')
        const looseElementMatch = elementName.includes('lms') && elementName.includes('tls')
        const looseInstanceMatch = instanceId.includes('lms') && instanceId.includes('tls')
        return elementHasLmsTls || instanceHasLmsTls || looseElementMatch || looseInstanceMatch
      })

      if (lmsSetting == null) {
        const observedEntries = tlsEntries
          .map((entry) => `${entry?.ElementName ?? 'unknown'}|${entry?.InstanceID ?? 'unknown'}`)
          .join(', ')
        this.logger.debug(
          `LMS TLS setting entry not found for device ${clientObj.uuid}; observed entries: [${observedEntries}]`
        )
        clientObj.tlsEnforced = originalTlsEnforced
        return originalTlsEnforced === true
      }

      const hasNonSecureSupportedFlag = lmsSetting.NonSecureConnectionsSupported != null
      const nonSecureSupported = asBool(lmsSetting.NonSecureConnectionsSupported)
      const acceptNonSecure = asBool(lmsSetting.AcceptNonSecureConnections)

      const allowLegacyNonSecure = !hasNonSecureSupportedFlag && acceptNonSecure
      const allowExplicitNonSecure = nonSecureSupported && acceptNonSecure

      this.logger.debug(
        `LMS TLS setting evaluation for device ${clientObj.uuid}: NonSecureConnectionsSupported=${String(
          lmsSetting.NonSecureConnectionsSupported
        )}, AcceptNonSecureConnections=${String(lmsSetting.AcceptNonSecureConnections)}, allowLegacy=${allowLegacyNonSecure}, allowExplicit=${allowExplicitNonSecure}`
      )

      if (allowExplicitNonSecure || allowLegacyNonSecure) {
        clientObj.tlsEnforced = false
        ;(clientObj as any).lmsNonTlsAllowed = true
        this.logger.info(
          `LMS TLS settings allow non-secure local provisioning for device ${clientObj.uuid}; using non-TLS path when --tls-tunnel is not set`
        )
        return false
      }

      clientObj.tlsEnforced = originalTlsEnforced
      ;(clientObj as any).lmsNonTlsAllowed = false
      return originalTlsEnforced === true
    } catch (err: unknown) {
      clientObj.tlsEnforced = originalTlsEnforced
      ;(clientObj as any).lmsNonTlsAllowed = false
      const errMsg = err instanceof globalThis.Error ? err.message : String(err)
      this.logger.warn(
        `Unable to evaluate LMS TLS settings for device ${clientObj.uuid}; keeping current TLS routing (${errMsg})`
      )
      return originalTlsEnforced === true
    }
  }

  private isLmsNonTlsAllowed = (clientId: string): boolean => {
    const clientObj = devices[clientId] as any
    if (clientObj == null) {
      return false
    }

    return clientObj.tlsTunnelActivation !== true && clientObj.lmsNonTlsAllowed === true
  }

  private shouldUseNonTlsActivatedPath = (clientId: string): boolean => {
    const clientObj = devices[clientId]
    if (clientObj == null) {
      return false
    }

    // Respect explicit --tls-tunnel requests. Otherwise, if routing was already
    // resolved to non-TLS, do not force a 16993 port switch for activated flows.
    return clientObj.tlsTunnelActivation !== true && clientObj.tlsEnforced !== true
  }

  private getAdminControlModeStatus = (clientId: string): string => {
    const currentMode = devices[clientId]?.ClientData?.payload?.currentMode

    if (currentMode === 1) {
      return 'Upgraded to admin control mode.'
    }

    if (currentMode === 0) {
      return 'Activated to admin control mode.'
    }

    return 'Admin control mode.'
  }

  private getActiveTlsCertificateFingerprints = async (
    input: ActivationContext
  ): Promise<{ fingerprints: string[]; snapshot?: TlsValidationSnapshot }> => {
    const cached = this.isTlsProbeSnapshotCurrent(input) ? input.tlsProbeSnapshot : undefined
    const credentialResult = cached ? undefined : await this.enumerateAndPull(input, input.amt.TLSCredentialContext)
    const credentialContexts =
      cached?.credentialContexts ??
      asArray<AMT.Models.TLSCredentialContext>(
        credentialResult?.Envelope?.Body?.PullResponse?.Items?.AMT_TLSCredentialContext
      )

    const activeHandles = new Set(
      credentialContexts
        .map((ctx) => this.selectorValue(ctx.ElementInContext?.ReferenceParameters?.SelectorSet?.Selector))
        .filter((handle): handle is string => handle != null && handle !== '')
    )

    if (activeHandles.size === 0) {
      return { fingerprints: [] }
    }

    const certificateResult = await this.enumerateAndPull(input, input.amt.PublicKeyCertificate)
    const publicCertificates = asArray<AMT.Models.PublicKeyCertificate>(
      certificateResult?.Envelope?.Body?.PullResponse?.Items?.AMT_PublicKeyCertificate
    )

    if (cached && !this.isTlsProbeSnapshotCurrent(input)) {
      throw new globalThis.Error('TLS session changed during certificate validation')
    }
    const snapshot =
      this.isTlsProbeSnapshotCurrent(input) && this.isCompletePull(certificateResult)
        ? {
            certificates: publicCertificates,
            activeHandles: [...activeHandles],
            sessionId: input.tlsProbeSnapshot.sessionId
          }
        : undefined

    // Best effort: cache active AMT trusted root cert for post-port-switch tunnel verification.
    this.stashActiveTlsRootCa(input.clientId, activeHandles, publicCertificates)

    return {
      fingerprints: publicCertificates
        .filter((cert) => activeHandles.has(cert.InstanceID) && !cert.TrustedRootCertficate)
        .map((cert) => this.fingerprintOf(cert.X509Certificate)),
      snapshot
    }
  }

  private stashActiveTlsRootCa(
    clientId: string,
    activeHandles: Set<string>,
    publicCertificates: AMT.Models.PublicKeyCertificate[]
  ): void {
    const clientObj = devices[clientId]
    const activeLeafs = publicCertificates.filter(
      (cert) => activeHandles.has(cert.InstanceID) && !cert.TrustedRootCertficate
    )

    if (activeLeafs.length === 0) {
      return
    }

    const issuers = new Set(activeLeafs.map((leaf) => leaf.Issuer).filter((issuer): issuer is string => issuer != null))
    const matchingRoot = publicCertificates.find(
      (cert) => cert.TrustedRootCertficate && issuers.has(cert.Subject) && cert.X509Certificate != null
    )

    if (matchingRoot?.X509Certificate) {
      if (!clientObj.tls) {
        clientObj.tls = {} as any
      }
      clientObj.tls.mpsRootCertPEM = ensurePemCertificate(matchingRoot.X509Certificate)
      this.logger.debug(`Loaded active AMT trusted root cert for device ${clientObj.uuid} from AMT certificate store`)
    }
  }

  validateDeviceTlsCert = async ({ input }: { input: ActivationContext }): Promise<boolean> =>
    (await this.getDeviceTlsValidation(input)).valid

  getDeviceTlsValidation = async (
    input: ActivationContext,
    includeRoot = false
  ): Promise<TlsCertificateValidationResult> => {
    const clientObj = devices[input.clientId]
    this.logger.info(`Validating live AMT TLS certificate for device ${clientObj.uuid}`)

    try {
      const identity = await this.getVaultTlsFingerprint(input.clientId, includeRoot)
      if (identity == null) {
        this.logger.info(`No TLS leaf cert stored in vault for device ${clientObj.uuid}, reprovisioning`)
        return { valid: false }
      }

      const { fingerprints: deviceFingerprints, snapshot } = await this.getActiveTlsCertificateFingerprints(input)
      if (deviceFingerprints.length === 0) {
        this.logger.info(`No active AMT TLS leaf cert found for device ${clientObj.uuid}, reprovisioning`)
        return { valid: false }
      }

      const isMatch = deviceFingerprints.includes(identity.fingerprint)
      if (isMatch) {
        this.logger.info(`Live AMT TLS leaf matches vault leaf for device ${clientObj.uuid}, skipping reprovision`)
      } else {
        this.logger.info(`Live AMT TLS leaf does not match vault leaf for device ${clientObj.uuid}, reprovisioning`)
        this.logger.debug(`  Vault fingerprint256: ${identity.fingerprint}`)
        for (const [index, fingerprint] of deviceFingerprints.entries()) {
          this.logger.debug(`  Device fingerprint256[${index}]: ${fingerprint}`)
        }
      }

      return { valid: isMatch, identity, snapshot }
    } catch (err: unknown) {
      const errMsg = err instanceof globalThis.Error ? err.message : String(err)
      this.logger.debug(`Error validating live AMT TLS cert for device ${clientObj.uuid}: ${errMsg}, reprovisioning`)
      return { valid: false }
    }
  }

  checkAmtTlsState = async ({ input }: { input: ActivationContext }): Promise<TlsProbeResult> => {
    const clientObj = devices[input.clientId]
    const sessionId = clientObj.tlsTunnelSessionId
    this.logger.info(`Checking AMT TLS state for device ${clientObj.uuid}`)

    try {
      const tlsResult = await this.enumerateAndPull(input, input.amt.TLSSettingData)
      const tlsSettings = tlsResult?.Envelope?.Body?.PullResponse?.Items?.AMT_TLSSettingData
      const tlsEntries = Array.isArray(tlsSettings) ? tlsSettings : tlsSettings != null ? [tlsSettings] : []
      const tlsEnabled = tlsEntries.some((entry) => entry?.Enabled === true || entry?.Enabled === 'true')

      if (!tlsEnabled) {
        this.logger.info(`TLS not enabled on device ${clientObj.uuid}`)
        return { tlsEnabled: false, hasCredentialContext: false }
      }

      const credResult = await this.enumerateAndPull(input, input.amt.TLSCredentialContext)
      const credentialContext = credResult?.Envelope?.Body?.PullResponse?.Items?.AMT_TLSCredentialContext
      const hasCredentialContext = Array.isArray(credentialContext)
        ? credentialContext.length > 0
        : credentialContext != null

      this.logger.info(
        `Device ${clientObj.uuid} TLS state: enabled=${tlsEnabled}, credentialContext=${hasCredentialContext}`
      )
      const snapshot =
        sessionId &&
        this.isTunnelStable(clientObj, sessionId) &&
        this.isCompletePull(tlsResult) &&
        this.isCompletePull(credResult)
          ? {
              settings: tlsEntries,
              credentialContexts: asArray<AMT.Models.TLSCredentialContext>(credentialContext),
              sessionId,
              capturedAt: Date.now()
            }
          : undefined
      return { tlsEnabled, hasCredentialContext, snapshot }
    } catch (err: unknown) {
      const errMsg = err instanceof globalThis.Error ? err.message : String(err)
      this.logger.error(`Failed to check TLS state for device ${clientObj.uuid}: ${errMsg}`)
      return { tlsEnabled: false, hasCredentialContext: false }
    }
  }

  private isCompletePull = (result: EnumerationResult | null | undefined): boolean => {
    const pull = result?.Envelope?.Body?.PullResponse
    return pull != null && (pull.EndOfSequence != null || pull.EnumerationContext == null)
  }

  private isTlsProbeSnapshotCurrent = (
    input: ActivationContext
  ): input is ActivationContext & { tlsProbeSnapshot: TlsProbeSnapshot } => {
    const device = devices[input.clientId]
    const snapshot = input.tlsProbeSnapshot
    const ageMs = snapshot == null ? undefined : Date.now() - snapshot.capturedAt
    return (
      snapshot != null &&
      device?.tlsEnforced === true &&
      this.isTunnelStable(device, snapshot.sessionId) &&
      ageMs != null &&
      ageMs >= 0 &&
      ageMs < tlsProbeMaxAgeMs
    )
  }

  validateActivatedTlsIdentity = async ({
    input
  }: {
    input: ActivationContext
  }): Promise<TlsIdentityValidationResult> => {
    const device = devices[input.clientId]
    const validation = await this.getDeviceTlsValidation(input, true).finally(() => {
      // A previous approval cannot survive a new validation that declines reuse or throws.
      if (device?.tls) delete device.tls.validatedCertPEM
    })
    if (!validation.valid) return { valid: false, reuseApproved: false }
    const { identity, snapshot } = validation
    const hostname = device.hostname ?? device.uuid
    const targetMode = input.profile.activation === ClientAction.ADMINCTLMODE ? adminControlMode : clientControlMode
    if (
      input.isActivated !== true ||
      device.ClientData.payload.currentMode !== targetMode ||
      !this.isTlsProbeSnapshotCurrent(input) ||
      snapshot == null ||
      identity == null ||
      hostname == null
    ) {
      return { valid: true, reuseApproved: false }
    }
    try {
      // The expected root was read from Vault in this validation pass, not from the live-store cache.
      const { root, rootKey, fingerprint } = identity
      if (!root || (rootKey && !this.certMatchesPrivateKey(root, rootKey))) {
        return { valid: true, reuseApproved: false }
      }
      const active = snapshot.certificates.find(
        (cert) =>
          snapshot.activeHandles.includes(cert.InstanceID) &&
          !cert.TrustedRootCertficate &&
          this.fingerprintOf(cert.X509Certificate) === fingerprint
      )
      const reuseApproved =
        active == null
          ? false
          : canReuseTlsIdentity(input.profile, input.tlsProbeSnapshot.settings, active.X509Certificate, root, hostname)
      if (reuseApproved && active != null) {
        device.tls.mpsRootCertPEM = root
        device.tls.validatedCertPEM = ensurePemCertificate(active.X509Certificate)
        this.logger.info('Existing TLS identity and settings satisfy the requested profile')
      }
      return {
        valid: true,
        reuseApproved,
        fingerprint: reuseApproved ? fingerprint : undefined,
        sessionId: reuseApproved ? snapshot.sessionId : undefined
      }
    } catch {
      return { valid: true, reuseApproved: false }
    }
  }

  verifyReusableTlsIdentity = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    // Cleanup/network work may reconnect or mutate device state. Revalidate immediately before skipping TLS.
    let verified = false
    try {
      const result = await this.checkAmtTlsState({ input })
      if (!result.tlsEnabled || !result.hasCredentialContext || !result.snapshot) return false
      const validation = await this.validateActivatedTlsIdentity({
        input: { ...input, tlsProbeSnapshot: result.snapshot }
      })
      verified = validation.reuseApproved && validation.fingerprint === input.tlsReuse?.fingerprint
      return verified
    } finally {
      // Even a newly validated certificate must be discarded if it differs from the approved identity.
      const device = devices[input.clientId]
      if (!verified && device?.tls) delete device.tls.validatedCertPEM
    }
  }

  saveTlsTunnelCerts = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]
    const isACMProfile = input.profile?.activation === ClientAction.ADMINCTLMODE
    if (clientObj.tls?.issuedCertPEM == null) {
      this.logger.error('TLS leaf cert missing in saveTlsTunnelCerts()')
      throw new globalThis.Error('Missing TLS issued certificate for vault save')
    }

    const existing = (await this.configurator.secretsManager.getSecretAtPath(
      `devices/${clientObj.uuid}`
    )) as DeviceCredentials | null

    const data: DeviceCredentials = {
      AMT_PASSWORD: clientObj.amtPassword ?? existing?.AMT_PASSWORD ?? null,
      MEBX_PASSWORD: isACMProfile ? clientObj.mebxPassword ?? existing?.MEBX_PASSWORD ?? null : null,
      TLS_ISSUED_CERTIFICATE: clientObj.tls.issuedCertPEM
    }

    requireConnectedClient(input.clientId) // the read above awaited; never write for a client that has gone
    const written = await this.configurator.secretsManager.writeSecretWithObject(`devices/${clientObj.uuid}`, data, {
      hostname: clientObj.hostname,
      ...consoleTenant(input.profile?.tenantId)
    })
    if (written == null) {
      throw new globalThis.Error('Failed to save device credentials to secret provider')
    }
    this.logger.info(`Stored TLS leaf cert in vault for device ${clientObj.uuid}`)
    return true
  }

  signalPortSwitch = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]
    const delaySeconds = Environment.Config.delay_tls_timer

    // If TLS is already enforced by the device/runtime path, AMT stays on 16993.
    // After cert provisioning we only need a settle delay for TLS service rollover,
    // not an explicit rpc-go port switch command.
    const alreadyOnTlsPort = clientObj.connectionParams?.port === 16993
    if (alreadyOnTlsPort && clientObj.tlsEnforced === true && clientObj.tlsTunnelActivation !== true) {
      const canSkipWait =
        input.tlsReuse != null && input.isActivated === true && this.isTunnelStable(clientObj, input.tlsReuse.sessionId)
      // The existing tunnel may be pre-rollover; close it so post-rollover steps create a fresh channel.
      clientObj.tlsTunnelManager?.close()
      clientObj.tlsTunnelManager = undefined
      clientObj.tlsTunnelSessionId = undefined
      clientObj.tlsTunnelNeedsReset = true
      clientObj.tlsResponseBuffer = undefined

      if (canSkipWait) {
        this.logger.info(
          'Validated unchanged TLS identity: skipping rollover wait; fresh verified tunnel still required'
        )
      } else {
        this.logger.info(
          `Skipping port_switch for device ${clientObj.uuid}: already using TLS path; waiting ${delaySeconds}s for AMT TLS rollover`
        )
        await sleepWhileConnected(input.clientId, delaySeconds * 1000)
      }

      if (clientObj.connectionParams != null) {
        clientObj.connectionParams.port = 16993
      }

      return true
    }

    const portSwitchPayload = JSON.stringify({
      port: '16993',
      delay: delaySeconds
    })

    this.logger.info(`Sending port_switch to rpc-go for device ${clientObj.uuid} (delay: ${delaySeconds}s)`)

    const responseMessage = ClientResponseMsg.get(input.clientId, portSwitchPayload, 'port_switch', 'ok')
    clientObj.ClientSocket?.send(JSON.stringify(responseMessage))

    // Wait for PORT_SWITCH_ACK from rpc-go
    const ackTimeout = (delaySeconds + 60) * 1000 // delay + 60s for connection retries
    await new Promise<void>((resolve, reject) => {
      clientObj.resolve = resolve
      clientObj.reject = reject
      clientObj.pendingPromise = new Promise(() => {})

      const timer = setTimeout(() => {
        reject(new globalThis.Error('PORT_SWITCH_ACK timeout'))
      }, ackTimeout)

      const origResolve = resolve
      clientObj.resolve = (value: unknown) => {
        clearTimeout(timer)
        origResolve(value as void)
      }
      const origReject = reject
      clientObj.reject = (value: unknown) => {
        clearTimeout(timer)
        origReject(value)
      }
    })

    this.logger.info(`PORT_SWITCH_ACK received for device ${clientObj.uuid}`)
    return true
  }

  initializeTlsTunnelConnection = async ({ input }: { input: ActivationContext }): Promise<boolean> => {
    const clientObj = devices[input.clientId]

    this.logger.info(`Initializing TLS tunnel connection for device ${clientObj.uuid}`)

    try {
      if (clientObj.tlsTunnelManager != null) {
        clientObj.tlsTunnelManager.close()
      }
      clientObj.tlsTunnelManager = undefined
      clientObj.tlsTunnelSessionId = undefined
      clientObj.tlsResponseBuffer = undefined
      clientObj.tlsTunnelNeedsReset = false

      // Post-CCM: the device presents the cert RPS just generated and uploaded. Pin
      // against issuedCertPEM (self-signed case). If the cert was signed by an MPS root
      // CA, mpsRootCertPEM holds that CA and wins.
      const { hasManagedIdentity, hasRetainedIdentity, caCert } = getTlsTrustMaterial(clientObj.tls)
      const hasTrustAnchor = caCert != null && caCert !== ''
      const inPostCcmTransitionSelfSignedPhase =
        clientObj.activationStatus === true && !hasManagedIdentity && hasTrustAnchor
      // Retained identities must authenticate the new handshake before reuse continues.
      const rejectUnauthorized = hasRetainedIdentity || Environment.Config.amt_post_tls_reject === true

      clientObj.tlsTunnelManager = new TLSTunnelManager(
        clientObj.ClientSocket,
        input.clientId,
        rejectUnauthorized,
        Environment.Config.amt_legacy_tls_compatibility === true,
        caCert,
        {
          allowPostCcmTransitionSelfSigned: inPostCcmTransitionSelfSignedPhase && rejectUnauthorized
        }
      )
      clientObj.tlsTunnelSessionId = clientObj.tlsTunnelManager.getSessionId()

      // Connect (initiates TLS handshake)
      await clientObj.tlsTunnelManager.connect()

      // Set up data handler to process responses
      const sessionId = clientObj.tlsTunnelSessionId
      clientObj.tlsTunnelManager.onData((data: Buffer) => {
        processTLSTunnelResponse(input.clientId, data, input.httpHandler, sessionId)
      })

      // Flip to TLS mode so all subsequent WSMAN calls route through the tunnel
      clientObj.tlsEnforced = true
      clientObj.amtReconfiguring = false

      this.logger.info(`TLS tunnel established for device ${clientObj.uuid} - switching to TLS mode`)
      return true
    } catch (err: unknown) {
      requireConnectedClient(input.clientId) // a closed tunnel after a disconnect is not a TLS failure
      const errMsg = err instanceof globalThis.Error ? err.message : String(err)
      this.logger.error(`Failed to establish TLS tunnel for device ${clientObj.uuid}: ${errMsg}`)
      clientObj.tlsTunnelManager = undefined
      clientObj.tlsTunnelSessionId = undefined
      clientObj.tlsTunnelNeedsReset = true
      throw err
    }
  }

  machine = setup({
    types: {} as {
      context: ActivationContext
      events: ActivationEvent
      input: ActivationContext
    },
    actors: {
      getAMTProfile: fromPromise(this.getAMTProfile.bind(this)),
      evaluateLegacyLmsNonTlsOverride: fromPromise(this.evaluateLegacyLmsNonTlsOverride.bind(this)),
      getDeviceFromMPS: fromPromise(this.getDeviceFromMPS.bind(this)),
      getAMTDomainCert: fromPromise(this.getAMTDomainCert.bind(this)),
      initializeTLSTunnel: fromPromise(this.initializeTLSTunnel.bind(this)),
      getGeneralSettings: fromPromise(this.getGeneralSettings.bind(this)),
      getHostBasedSetupService: fromPromise(this.getHostBasedSetupService.bind(this)),
      getNextCERTInChain: fromPromise(this.getNextCERTInChain.bind(this)),
      sendAdminSetup: fromPromise(this.sendAdminSetup.bind(this)),
      sendUpgradeClientToAdmin: fromPromise(this.sendUpgradeClientToAdmin.bind(this)),
      sendClientSetup: fromPromise(this.sendClientSetup.bind(this)),
      commitChanges: fromPromise(this.commitChanges),
      getActivationStatus: fromPromise(this.getActivationStatus.bind(this)),
      setMEBxPassword: fromPromise(this.setMEBxPassword.bind(this)),
      saveDeviceInfoToSecretProvider: fromPromise(this.saveDeviceInfoToSecretProvider.bind(this)),
      saveDeviceInfoToMPS: fromPromise(this.saveDeviceInfoToMPS.bind(this)),
      changeAMTPassword: fromPromise(this.changeAMTPassword.bind(this)),
      invokeUnprovision: fromPromise(this.invokeUnprovision),
      checkAmtTlsState: fromPromise<TlsProbeResult, ActivationContext>(this.checkAmtTlsState.bind(this)),
      validateDeviceTlsCert: fromPromise(this.validateDeviceTlsCert.bind(this)),
      validateActivatedTlsIdentity: fromPromise(this.validateActivatedTlsIdentity),
      verifyReusableTlsIdentity: fromPromise(this.verifyReusableTlsIdentity),
      fetchMPSRootKey: fromPromise(this.fetchMPSRootKey.bind(this)),
      saveTlsTunnelCerts: fromPromise(this.saveTlsTunnelCerts.bind(this)),
      signalPortSwitch: fromPromise(this.signalPortSwitch.bind(this)),
      initializeTlsTunnelConnection: fromPromise(this.initializeTlsTunnelConnection.bind(this)),
      tlsTunnelProvisioning: this.tls.machine,
      unconfiguration: this.unconfiguration.machine,
      networkConfiguration: this.networkConfiguration.machine,
      featuresConfiguration: this.featuresConfiguration.machine,
      cira: this.cira.machine,
      tls: this.tls.machine,
      timeSync: this.timeSync.machine,
      error: this.error.machine
    },
    delays: {
      DELAY_TIME_ACTIVATION_SYNC: () => Environment.Config.delay_activation_sync,
      DELAY_TIME_COMMIT_SYNC: () => (Environment.Config.delay_tls_timer ?? 15) * 1000
    },
    guards: {
      isTlsTunnelActivation: ({ context }) => {
        const clientObj = devices[context.clientId]
        return clientObj?.tlsTunnelActivation === true && clientObj?.tlsEnforced !== true
      },
      isAdminMode: ({ context }) =>
        context.profile != null ? context.profile.activation === ClientAction.ADMINCTLMODE : false,
      isTlsActivation: ({ context }) => {
        const device = devices[context.clientId]
        if (context.profile != null && device.ClientData?.payload != null) {
          return (
            context.profile.activation === ClientAction.ADMINCTLMODE &&
            device.ClientData.payload.tlsEnforced === true &&
            device.ClientData.payload.currentMode === 0 &&
            !context.tlsCCMComplete
          )
        }
        return false
      },
      isAMT19OrNewer: ({ context }) => {
        const device = devices[context.clientId]
        return device?.ClientData?.payload?.tlsEnforced === true
      },
      needsPostProvisioningTLS: ({ context }) => {
        const device = devices[context.clientId]
        if (device == null) return false
        if (this.isLmsNonTlsAllowed(context.clientId)) return false
        return (
          !device.tls?.issuedCertPEM &&
          (context.tlsNeedsProvisioning === true ||
            context.tlsCCMComplete === true ||
            device.ClientData?.payload?.tlsEnforced === true)
        )
      },
      isTlsACMPhase: ({ context }) => {
        return (
          context.tlsCCMComplete === true &&
          context.profile?.activation === ClientAction.ADMINCTLMODE &&
          !context.tlsACMComplete
        )
      },
      isTlsCCMComplete: ({ context }) => context.tlsCCMComplete === true,
      isTlsACMComplete: ({ context }) => context.tlsACMComplete === true,
      isTlsUpgradeSuccessful: ({ context }) =>
        context.tlsCCMComplete === true &&
        context.message.Envelope.Body?.UpgradeClientToAdmin_OUTPUT?.ReturnValue === 0,
      isCertExtracted: ({ context }) => context.certChainPfx != null,
      isValidCert: ({ context }) => devices[context.clientId].certObj != null,
      isProvisioningCertRejected: ({ context }) =>
        this.rejectedProvisioningCert(context.clientId, context.certChainPfx) != null,
      isDigestRealmInvalid: ({ context }) =>
        !this.validator.isDigestRealmValid(devices[context.clientId].ClientData.payload.digestRealm),
      maxCertLength: ({ context }) => {
        const device = devices[context.clientId]
        if (device.count != null && device.certObj != null) {
          return device.count <= device.certObj.certChain.length
        }
        return false
      },
      isDeviceAdminModeActivated: ({ context }) => context.message.Envelope.Body?.AdminSetup_OUTPUT?.ReturnValue === 0,
      isDeviceClientModeActivated: ({ context }) => context.message.Envelope.Body?.Setup_OUTPUT?.ReturnValue === 0,
      isDeviceActivatedInACM: ({ context }) =>
        context.message.Envelope.Body?.IPS_HostBasedSetupService?.CurrentControlMode === 2,
      isDeviceActivatedInCCM: ({ context }) =>
        context.message.Envelope.Body?.IPS_HostBasedSetupService?.CurrentControlMode === 1,
      isDeviceCommittedInCCM: ({ context }) => {
        return (
          context.message.Envelope.Body?.CommitChanges_OUTPUT?.ReturnValue === 0 &&
          context.profile?.activation === ClientAction.ADMINCTLMODE &&
          !context.tlsACMComplete
        )
      },
      hasIssuedTlsCert: ({ context }) => {
        const device = devices[context.clientId]
        return device?.tls?.issuedCertPEM != null && device.tls.issuedCertPEM !== ''
      },
      isDeviceCommittedInCCMMode: ({ context }) =>
        context.message.Envelope.Body?.CommitChanges_OUTPUT?.ReturnValue === 0,
      isCertNotAdded: ({ context }) => context.message.Envelope.Body.AddNextCertInChain_OUTPUT.ReturnValue !== 0,
      isGeneralSettings: ({ context }) => context.targetAfterError === 'GET_GENERAL_SETTINGS',
      isMebxPassword: ({ context }) => context.targetAfterError === 'SET_MEBX_PASSWORD',
      isCheckActivationOnAMT: ({ context }) => context.targetAfterError === 'CHECK_ACTIVATION_ON_AMT',
      isUpgraded: ({ context }) => context.message.Envelope.Body.UpgradeClientToAdmin_OUTPUT.ReturnValue === 0,
      hasCIRAProfile: ({ context }) => (context.profile != null ? context.profile.ciraConfigName != null : false),
      isActivated: ({ context }) => (context.isActivated != null ? context.isActivated : false),
      canActivate: ({ context }) => context.canActivate,
      hasToUpgrade: ({ context }) => (context.hasToUpgrade != null ? context.hasToUpgrade : false),
      canUpgrade: ({ context }) => {
        if (context.profile != null && context.isActivated != null) {
          return (
            (devices[context.clientId].ClientData.payload.currentMode === 1 ||
              context.tlsCCMComplete === true ||
              context.tlsTunnelCCMComplete === true) &&
            context.profile.activation === ClientAction.ADMINCTLMODE
          )
        }

        return false
      },
      shouldDeactivate: ({ context }) => {
        return (
          context.tlsCCMComplete === true &&
          context.tlsACMComplete !== true &&
          context.profile?.activation === ClientAction.ADMINCTLMODE
        )
      },
      isTLSEnforced: ({ context }) => {
        const isTlsEnforced = devices[context.clientId]?.tlsEnforced === true
        if (isTlsEnforced) {
          this.logger.info(
            `Skipping TLS configuration for TLS-enforced device ${devices[context.clientId]?.uuid} - TLS already enabled`
          )
        }
        return isTlsEnforced
      }
    },
    actions: {
      'Reset Unauth Count': ({ context }) => {
        devices[context.clientId].unauthCount = 0
      },
      'Read General Settings': this.readGeneralSettings.bind(this),
      'Read Host Based Setup Service': this.readHostBasedSetupService.bind(this),
      'Set activation status': this.setActivationStatus.bind(this),
      'Send Message to Device': this.sendMessageToDevice.bind(this),
      'Get Provisioning CertObj': this.GetProvisioningCertObj.bind(this),
      'Compare Domain Cert Hashes': this.compareCertHashes.bind(this),
      'Update AMT Credentials': this.updateCredentials.bind(this),
      'Send Progress': ({ context }, params: { label: string }) => {
        sendProgressToDevice(context.clientId, params.label)
      }
    }
  }).createMachine({
    context: ({ input }) => ({
      profile: input.profile,
      amtDomain: input.amtDomain,
      message: input.message,
      clientId: input.clientId,
      xmlMessage: input.xmlMessage,
      status: input.status,
      errorMessage: input.errorMessage,
      tenantId: input.tenantId,
      canActivate: input.canActivate,
      hasToUpgrade: input.hasToUpgrade,
      tlsCCMComplete: input.tlsCCMComplete,
      tlsACMComplete: input.tlsACMComplete,
      tlsTunnelCCMComplete: input.tlsTunnelCCMComplete,
      tlsNeedsProvisioning: false,
      tlsProbeSnapshot: undefined,
      tlsReuse: undefined,
      generalSettings: input.generalSettings,
      targetAfterError: input.targetAfterError,
      httpHandler: new HttpHandler(),
      isActivated: input.isActivated,
      certChainPfx: input.certChainPfx,
      amt: new AMT.Messages(),
      ips: new IPS.Messages(),
      cim: new CIM.Messages(),
      friendlyName: input.friendlyName
    }),
    id: 'activation-machine',
    initial: 'UNPROVISIONED',
    states: {
      UNPROVISIONED: {
        on: {
          ACTIVATION: {
            actions: [
              assign({
                clientId: ({ event }) => event.clientId,
                isActivated: () => false,
                tenantId: ({ event }) => event.tenantId,
                friendlyName: ({ event }) => event.friendlyName
              })
            ],
            target: 'GET_AMT_PROFILE'
          },
          ACTIVATED: {
            actions: [
              assign({
                clientId: ({ event }) => event.clientId,
                isActivated: () => true,
                tenantId: ({ event }) => event.tenantId,
                friendlyName: ({ event }) => event.friendlyName
              })
            ],
            target: 'GET_AMT_PROFILE'
          }
        }
      },
      GET_AMT_PROFILE: {
        entry: { type: 'Send Progress', params: { label: 'Starting provisioning' } },
        invoke: {
          src: 'getAMTProfile',
          input: ({ context }) => context,
          id: 'get-amt-profile',
          onDone: {
            actions: assign({ profile: ({ event }) => (event as any).output }),
            target: 'EVALUATE_LEGACY_LMS_NON_TLS_OVERRIDE'
          },
          onError: {
            actions: assign(
              failAt('GET_AMT_PROFILE', 'Activation', {
                code: 'RPS_DB_PROFILE_READ_FAILED',
                message: 'Failed to get amt profile from database',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      EVALUATE_LEGACY_LMS_NON_TLS_OVERRIDE: {
        invoke: {
          src: 'evaluateLegacyLmsNonTlsOverride',
          input: ({ context }) => context,
          id: 'evaluate-legacy-lms-non-tls-override',
          onDone: 'CHECK_PROFILE_TYPE',
          onError: 'CHECK_PROFILE_TYPE'
        }
      },
      CHECK_PROFILE_TYPE: {
        always: [
          {
            guard: 'isActivated',
            target: 'CHECK_TENANT_ACCESS',
            actions: { type: 'Send Progress', params: { label: 'Device already activated' } }
          },
          {
            // The device goes to CCM first, so the provisioning certificate for the ACM upgrade is checked now.
            guard: 'isTlsActivation',
            target: 'CHECK_TLS_PROVISIONING_CERT'
          },
          {
            // For --tls-tunnel activation: skip domain cert fetch, do CCM first, then ACM upgrade after tunnel
            guard: 'isTlsTunnelActivation',
            target: 'INIT_TLS_TUNNEL'
          },
          {
            guard: 'isAdminMode',
            target: 'GET_AMT_DOMAIN_CERT'
          },
          {
            target: 'INIT_TLS_TUNNEL'
          }
        ]
      },
      CHECK_TENANT_ACCESS: {
        invoke: {
          src: 'getDeviceFromMPS',
          input: ({ context }) => context,
          id: 'check-tenant-access',
          onDone: {
            actions: assign({ canActivate: ({ event }) => event.output as any }),
            target: 'DETERMINE_CAN_ACTIVATE'
          },
          onError: {
            target: 'INIT_TLS_TUNNEL'
          }
        }
      },
      DETERMINE_CAN_ACTIVATE: {
        always: [
          {
            guard: 'isTlsActivation',
            target: 'INIT_TLS_TUNNEL'
          },
          {
            guard: 'canUpgrade',
            actions: assign({ hasToUpgrade: () => true }),
            target: 'GET_AMT_DOMAIN_CERT'
          },
          {
            guard: 'canActivate',
            target: 'INIT_TLS_TUNNEL'
          },
          {
            actions: assign(
              failAt('CHECK_TENANT_ACCESS', 'Activation', {
                code: 'RPS_MPS_TENANT_MISMATCH',
                message: 'Device belongs to another tenant. Please unprovision and re-activate device.'
              })
            ),
            target: 'FAILED'
          }
        ]
      },
      GET_AMT_DOMAIN_CERT: {
        invoke: {
          src: 'getAMTDomainCert',
          input: ({ context }) => context,
          id: 'get-amt-domain',
          onDone: {
            actions: assign({ amtDomain: ({ event }) => event.output as any }),
            target: 'EXTRACT_DOMAIN_CERT'
          },
          onError: {
            actions: assign(
              failAt('GET_AMT_DOMAIN_CERT', 'Activation', {
                code: 'RPS_DB_DOMAIN_READ_FAILED',
                message: 'Failed to get amt domain certificate from database',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      EXTRACT_DOMAIN_CERT: {
        entry: 'Get Provisioning CertObj',
        always: [
          {
            guard: 'isCertExtracted',
            actions: ({ context }) => {
              devices[context.clientId].count = 1
            },
            target: 'COMPARE_DEVICE_HASHES'
          },
          {
            actions: assign((args) =>
              failAt('EXTRACT_DOMAIN_CERT', 'Activation', {
                code: args.context.amtDomain == null ? 'RPS_CERT_DOMAIN_SUFFIX_MISMATCH' : 'RPS_CERT_EXTRACT_FAILED',
                message: this.domainCertFailureMessage(args.context)
              })(args)
            ),
            target: 'FAILED'
          }
        ]
      },
      CHECK_TLS_PROVISIONING_CERT: {
        invoke: {
          src: 'getAMTDomainCert',
          input: ({ context }) => context,
          id: 'check-tls-provisioning-cert',
          onDone: {
            actions: assign({ amtDomain: ({ event }) => event.output as any }),
            target: 'CHECK_TLS_PROVISIONING_CERT_EXTRACT'
          },
          onError: {
            actions: assign(
              failAt('CHECK_TLS_PROVISIONING_CERT', 'Activation', {
                code: 'RPS_DB_DOMAIN_READ_FAILED',
                message: 'Failed to get amt domain certificate from database',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      CHECK_TLS_PROVISIONING_CERT_EXTRACT: {
        entry: 'Get Provisioning CertObj',
        always: [
          {
            guard: ({ context }) => context.certChainPfx == null,
            actions: assign((args) =>
              failAt('CHECK_TLS_PROVISIONING_CERT_EXTRACT', 'Activation', {
                code: args.context.amtDomain == null ? 'RPS_CERT_DOMAIN_SUFFIX_MISMATCH' : 'RPS_CERT_EXTRACT_FAILED',
                message: this.domainCertFailureMessage(args.context)
              })(args)
            ),
            target: 'FAILED'
          },
          {
            // Reject before the device enters CCM so an incompatible pair never starts provisioning.
            guard: 'isProvisioningCertRejected',
            actions: assign(
              failAt('CHECK_TLS_PROVISIONING_CERT_EXTRACT', 'Activation', {
                code: 'RPS_CERT_INVALID',
                message: ({ context }) => this.rejectedProvisioningCert(context.clientId, context.certChainPfx) ?? ''
              })
            ),
            target: 'FAILED'
          },
          { target: 'INIT_TLS_TUNNEL' }
        ]
      },
      COMPARE_DEVICE_HASHES: {
        entry: 'Compare Domain Cert Hashes',
        always: [
          {
            // Reject before any request is sent to the device, and before the trusted-root match.
            guard: 'isProvisioningCertRejected',
            actions: assign(
              failAt('COMPARE_DEVICE_HASHES', 'Activation', {
                code: 'RPS_CERT_INVALID',
                message: ({ context }) => this.rejectedProvisioningCert(context.clientId, context.certChainPfx) ?? ''
              })
            ),
            target: 'FAILED'
          },
          {
            guard: 'isValidCert',
            actions: ({ context }) => {
              devices[context.clientId].count = 1
            },
            target: 'INIT_TLS_TUNNEL'
          },
          {
            actions: assign(
              failAt('COMPARE_DEVICE_HASHES', 'Activation', {
                code: 'RPS_CERT_INVALID',
                message: 'Invalid domain certificate, hash does not exists in list of trusted root certificates on AMT'
              })
            ),
            target: 'FAILED'
          }
        ]
      },
      INIT_TLS_TUNNEL: {
        invoke: {
          src: 'initializeTLSTunnel',
          input: ({ context }) => context,
          id: 'init-tls-tunnel',
          onDone: {
            target: 'GET_GENERAL_SETTINGS'
          },
          onError: {
            actions: assign(
              failAt('INIT_TLS_TUNNEL', 'Activation', {
                code: 'RPS_TLS_TUNNEL_INIT_FAILED',
                message: ({ event }) => this.tlsTunnelFailureMessage(event.error, 'Failed to initialize TLS tunnel'),
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      GET_GENERAL_SETTINGS: {
        invoke: {
          src: 'getGeneralSettings',
          input: ({ context }) => context,
          id: 'send-generalsettings',
          onDone: {
            actions: [assign({ message: ({ event }) => event.output }), 'Reset Unauth Count'],
            target: 'READ_GENERAL_SETTINGS'
          },
          onError: {
            actions: assign({
              message: ({ event }) => event.error,
              targetAfterError: ({ event }) => 'GET_GENERAL_SETTINGS',
              failure: stepFailure('GET_GENERAL_SETTINGS', 'Activation')
            }),
            target: 'ERROR'
          }
        }
      },
      READ_GENERAL_SETTINGS: {
        entry: 'Read General Settings',
        always: {
          target: 'CHECK_DIGEST_REALM'
        }
      },
      CHECK_DIGEST_REALM: {
        always: [
          {
            guard: 'isDigestRealmInvalid',
            target: 'INVALID_DIGEST_REALM'
          },
          {
            // TLS activation Phase 2: this run already activated CCM over TLS, installed the
            // certificate and rebuilt the tunnel after the rollover. Peer verification on
            // this issued-identity path follows amt_post_tls_reject. Continue the ACM upgrade
            // without repeating completed TLS setup or the rollover wait.
            guard: 'isTlsACMPhase',
            actions: assign({ tlsNeedsProvisioning: () => false }),
            target: 'IPS_HOST_BASED_SETUP_SERVICE'
          },
          {
            // Already activated: check TLS state first so reconfigure flows (ACM->ACM,
            // CCM->CCM, CCM->ACM) can reuse valid TLS or mark provisioning when needed.
            guard: ({ context }) => context.isActivated === true,
            target: 'CHECK_AMT_TLS_STATE'
          },
          {
            guard: 'canUpgrade',
            target: 'IPS_HOST_BASED_SETUP_SERVICE'
          },
          {
            guard: 'isActivated',
            target: 'CHANGE_AMT_PASSWORD'
          },
          {
            guard: 'isTlsActivation',
            target: 'SETUP'
          },
          {
            // For --tls-tunnel activation: force CCM path first, ACM upgrade happens after tunnel
            guard: 'isTlsTunnelActivation',
            target: 'SETUP'
          },
          {
            guard: 'isAdminMode',
            target: 'IPS_HOST_BASED_SETUP_SERVICE'
          },
          {
            target: 'SETUP'
          }
        ]
      },
      IPS_HOST_BASED_SETUP_SERVICE: {
        invoke: {
          src: 'getHostBasedSetupService',
          input: ({ context }) => context,
          id: 'send-hostbasedsetup',
          onDone: [
            {
              // Device is already in ACM (e.g., retry after successful admin setup) — skip cert injection
              guard: ({ event }) =>
                (event.output as any)?.Envelope?.Body?.IPS_HostBasedSetupService?.CurrentControlMode === 2,
              actions: [
                assign({ message: ({ event }) => event.output, tlsACMComplete: () => true }),
                'Read Host Based Setup Service'
              ],
              target: 'CHANGE_AMT_PASSWORD'
            },
            {
              actions: [assign({ message: ({ event }) => event.output }), 'Read Host Based Setup Service'],
              target: 'ADD_NEXT_CERT_IN_CHAIN'
            }
          ],
          onError: {
            actions: assign({ failure: stepFailure('IPS_HOST_BASED_SETUP_SERVICE', 'Activation') }),
            target: 'ERROR'
          }
        }
      },
      ADD_NEXT_CERT_IN_CHAIN: {
        invoke: {
          src: 'getNextCERTInChain',
          input: ({ context }) => context,
          id: 'send-certificate',
          onDone: {
            actions: assign({ message: ({ event }) => event.output }),
            target: 'CHECK_CERT_CHAIN_RESPONSE'
          },
          onError: {
            actions: assign({ failure: stepFailure('ADD_NEXT_CERT_IN_CHAIN', 'Activation') }),
            target: 'ERROR'
          }
        }
      },
      CHECK_CERT_CHAIN_RESPONSE: {
        always: [
          {
            guard: 'isCertNotAdded',
            actions: assign(
              failAt('CHECK_CERT_CHAIN_RESPONSE', 'Activation', {
                message: ({ context }) =>
                  `Device ${devices[context.clientId].uuid} activation failed. Error while adding the certificates to AMT.`,
                returnValue: ({ context }) => returnValueOf(context.message, 'AddNextCertInChain'),
                table: 'ADD_NEXT_CERT_IN_CHAIN'
              })
            ),
            target: 'FAILED'
          },
          {
            guard: 'maxCertLength',
            target: 'ADD_NEXT_CERT_IN_CHAIN'
          },
          {
            guard: 'canUpgrade',
            target: 'UPGRADE_TO_ADMIN_SETUP'
          },
          {
            target: 'ADMIN_SETUP'
          }
        ]
      },
      ADMIN_SETUP: {
        entry: assign({ pendingTimeout: undefined }),
        invoke: {
          src: 'sendAdminSetup',
          input: ({ context }) => context,
          id: 'send-adminsetup',
          onDone: {
            actions: [assign({ message: ({ event }) => event.output }), 'Reset Unauth Count'],
            target: 'CHECK_ADMIN_SETUP'
          },
          onError: [
            {
              guard: ({ event }) => event.error instanceof DeviceSecretWriteError,
              target: 'SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE'
            },
            {
              // A rejected digest challenge can be retried before TLS ACM failure handling.
              guard: ({ event }) => hasStatusCode(event.error) && event.error.statusCode === 401,
              actions: assign({
                message: ({ event }) => event.error,
                targetAfterError: () => 'ADMIN_SETUP'
              }),
              target: 'ERROR'
            },
            {
              guard: ({ context, event }) =>
                event.error instanceof GATEWAY_TIMEOUT_ERROR &&
                context.tlsCCMComplete === true &&
                context.tlsACMComplete !== true &&
                context.profile?.activation === ClientAction.ADMINCTLMODE,
              actions: assign({ pendingTimeout: stepFailure('ADMIN_SETUP', 'Activation') }),
              target: 'CHECK_ACTIVATION_ON_AMT'
            },
            {
              guard: 'isTlsACMPhase',
              actions: assign(
                failAt('ADMIN_SETUP', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: ({ context }) => `TLS ACM setup failed for device ${devices[context.clientId].uuid}`,
                  error: ({ event }) => event.error
                })
              ),
              target: 'DEACTIVATION'
            },
            {
              guard: ({ event }) => event.error instanceof GATEWAY_TIMEOUT_ERROR,
              actions: assign({ pendingTimeout: stepFailure('ADMIN_SETUP', 'Activation') }),
              target: 'CHECK_ACTIVATION_ON_AMT'
            },
            {
              actions: assign({ failure: stepFailure('ADMIN_SETUP', 'Activation') }),
              target: 'ERROR'
            }
          ]
        }
      },
      CHECK_ADMIN_SETUP: {
        always: [
          {
            guard: 'isTlsCCMComplete',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = this.getAdminControlModeStatus(context.clientId)
              },
              'Set activation status'
            ],
            target: 'COMMIT_CHANGES'
          },
          {
            guard: 'isDeviceAdminModeActivated',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = this.getAdminControlModeStatus(context.clientId)
              },
              'Set activation status'
            ],
            target: 'DELAYED_TRANSITION'
          },
          {
            // AdminSetup timed out but actually succeeded — IPS response shows ACM
            guard: 'isDeviceActivatedInACM',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = this.getAdminControlModeStatus(context.clientId)
              },
              'Set activation status'
            ],
            target: 'DELAYED_TRANSITION'
          },
          {
            guard: 'shouldDeactivate',
            // Record why setup failed before deactivating; DEACTIVATION reports it as the cause.
            actions: assign({
              failure: afterActivationCheck(
                stepFailure('CHECK_ADMIN_SETUP', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  error: () => undefined,
                  returnValue: ({ context }) => returnValueOf(context.message, 'AdminSetup'),
                  table: 'HOST_BASED_SETUP'
                })
              )
            }),
            target: 'DEACTIVATION'
          },
          {
            actions: assign(
              afterActivationCheck(
                failAt('CHECK_ADMIN_SETUP', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: 'Failed to activate in admin control mode.',
                  returnValue: ({ context }) => returnValueOf(context.message, 'AdminSetup'),
                  table: 'HOST_BASED_SETUP'
                })
              )
            ),
            target: 'FAILED'
          }
        ]
      },
      UPGRADE_TO_ADMIN_SETUP: {
        entry: assign({ pendingTimeout: undefined }),
        invoke: {
          src: 'sendUpgradeClientToAdmin',
          input: ({ context }) => context,
          id: 'send-upgrade-to-admin',
          onDone: [
            {
              actions: [assign({ message: ({ event }) => event.output }), 'Reset Unauth Count'],
              target: 'CHECK_UPGRADE'
            }
          ],
          onError: [
            {
              // A rejected digest challenge can be retried before TLS ACM failure handling.
              guard: ({ event }) => hasStatusCode(event.error) && event.error.statusCode === 401,
              actions: assign({
                message: ({ event }) => event.error,
                targetAfterError: () => 'UPGRADE_TO_ADMIN_SETUP'
              }),
              target: 'ERROR'
            },
            {
              guard: ({ context, event }) =>
                event.error instanceof GATEWAY_TIMEOUT_ERROR &&
                context.tlsCCMComplete === true &&
                context.tlsACMComplete !== true &&
                context.profile?.activation === ClientAction.ADMINCTLMODE,
              actions: assign({ pendingTimeout: stepFailure('UPGRADE_TO_ADMIN_SETUP', 'Activation') }),
              target: 'CHECK_ACTIVATION_ON_AMT'
            },
            {
              guard: 'isTlsACMPhase',
              actions: assign(
                failAt('UPGRADE_TO_ADMIN_SETUP', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: ({ context }) => `TLS ACM setup failed for device ${devices[context.clientId].uuid}`,
                  error: ({ event }) => event.error
                })
              ),
              target: 'DEACTIVATION'
            },
            {
              guard: ({ event }) => event.error instanceof GATEWAY_TIMEOUT_ERROR,
              actions: assign({ pendingTimeout: stepFailure('UPGRADE_TO_ADMIN_SETUP', 'Activation') }),
              target: 'CHECK_ACTIVATION_ON_AMT'
            },
            {
              actions: assign({ failure: stepFailure('UPGRADE_TO_ADMIN_SETUP', 'Activation') }),
              target: 'ERROR'
            }
          ]
        }
      },
      CHECK_UPGRADE: {
        always: [
          {
            guard: 'isTlsUpgradeSuccessful',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = this.getAdminControlModeStatus(context.clientId)
              },
              'Set activation status'
            ],
            target: 'COMMIT_CHANGES'
          },
          {
            guard: 'isDeviceActivatedInACM',
            actions: [
              assign({ tlsACMComplete: () => true }),
              ({ context }) => {
                devices[context.clientId].status.Status = this.getAdminControlModeStatus(context.clientId)
              },
              'Set activation status'
            ],
            target: 'CHANGE_AMT_PASSWORD'
          },
          {
            guard: 'isUpgraded',
            actions: [
              assign({ tlsACMComplete: () => true }),
              ({ context }) => {
                devices[context.clientId].status.Status = this.getAdminControlModeStatus(context.clientId)
              },
              'Set activation status'
            ],
            target: 'CHANGE_AMT_PASSWORD'
          },
          {
            guard: 'shouldDeactivate',
            // Record why setup failed before deactivating; DEACTIVATION reports it as the cause.
            actions: assign({
              failure: afterActivationCheck(
                stepFailure('CHECK_UPGRADE', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  error: () => undefined,
                  returnValue: ({ context }) => returnValueOf(context.message, 'UpgradeClientToAdmin'),
                  table: 'HOST_BASED_SETUP'
                })
              )
            }),
            target: 'DEACTIVATION'
          },
          {
            actions: assign(
              afterActivationCheck(
                failAt('CHECK_UPGRADE', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: 'Failed to upgrade to admin control mode.',
                  returnValue: ({ context }) => returnValueOf(context.message, 'UpgradeClientToAdmin'),
                  table: 'HOST_BASED_SETUP'
                })
              )
            ),
            target: 'FAILED'
          }
        ]
      },
      SETUP: {
        entry: assign({ pendingTimeout: undefined }),
        invoke: {
          src: 'sendClientSetup',
          input: ({ context }) => context,
          id: 'send-setup',
          onDone: [
            {
              guard: 'isTlsActivation',
              actions: ['Update AMT Credentials'],
              target: 'COMMIT_CHANGES'
            },
            {
              guard: 'isAMT19OrNewer',
              actions: ['Update AMT Credentials'],
              target: 'COMMIT_CHANGES'
            },
            {
              actions: assign({ message: ({ event }) => event.output }),
              target: 'CHECK_SETUP'
            }
          ],
          onError: [
            {
              guard: ({ event }) => event.error instanceof DeviceSecretWriteError,
              target: 'SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE'
            },
            {
              guard: ({ event }) => event.error instanceof GATEWAY_TIMEOUT_ERROR,
              actions: assign({ pendingTimeout: stepFailure('SETUP', 'Activation') }),
              target: 'CHECK_ACTIVATION_ON_AMT'
            },
            {
              actions: assign({ failure: stepFailure('SETUP', 'Activation') }),
              target: 'ERROR'
            }
          ]
        }
      },
      COMMIT_CHANGES: {
        entry: assign({ pendingTimeout: undefined }),
        invoke: {
          src: 'commitChanges',
          input: ({ context }) => context,
          id: 'commit-changes',
          onDone: [
            {
              guard: 'isTlsCCMComplete',
              actions: [assign({ message: ({ event }) => event.output })],
              target: 'SET_MEBX_PASSWORD'
            },
            {
              guard: 'isTlsActivation',
              actions: [assign({ message: ({ event }) => event.output })],
              target: 'CHECK_SETUP'
            },
            {
              // CCM flow that uses commit: wait for AMT to apply commit, then verify activation
              actions: [assign({ message: ({ event }) => event.output })],
              target: 'WAIT_AFTER_COMMIT'
            }
          ],
          onError: [
            {
              guard: ({ event }) => event.error instanceof GATEWAY_TIMEOUT_ERROR,
              actions: assign({ pendingTimeout: stepFailure('COMMIT_CHANGES', 'Activation') }),
              target: 'CHECK_ACTIVATION_ON_AMT'
            },
            {
              actions: assign({ failure: stepFailure('COMMIT_CHANGES', 'Activation') }),
              target: 'ERROR'
            }
          ]
        }
      },
      WAIT_AFTER_COMMIT: {
        after: {
          DELAY_TIME_COMMIT_SYNC: { target: 'CHECK_SETUP' }
        }
      },
      CHECK_SETUP: {
        always: [
          {
            // For TLS-based CCM flow - check CommitChanges response
            guard: 'isDeviceCommittedInCCM',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = 'Client control mode (TLS activation Phase 1).'
                context.tlsCCMComplete = true
                context.isActivated = true
              },
              'Set activation status'
            ],
            target: 'DELAYED_TRANSITION'
          },
          {
            // For CCM after CommitChanges
            guard: 'isDeviceCommittedInCCMMode',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = 'Client control mode.'
                context.isActivated = true
              },
              'Set activation status'
            ],
            target: 'DELAYED_TRANSITION'
          },
          {
            // For regular CCM flow - check CurrentControlMode === 1
            guard: 'isDeviceActivatedInCCM',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = 'Client control mode.'
              },
              'Set activation status'
            ],
            target: 'DELAYED_TRANSITION'
          },
          {
            guard: 'isDeviceClientModeActivated',
            actions: [
              ({ context }) => {
                devices[context.clientId].status.Status = 'Client control mode.'
              },
              'Set activation status'
            ],
            target: 'DELAYED_TRANSITION'
          },
          {
            actions: assign(
              afterActivationCheck(
                failAt('CHECK_SETUP', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: 'Failed to activate in client control mode.',
                  returnValue: ({ context }) => returnValueOf(context.message, 'Setup'),
                  table: 'HOST_BASED_SETUP'
                })
              )
            ),
            target: 'FAILED'
          }
        ]
      },
      CHECK_ACTIVATION_ON_AMT: {
        invoke: {
          src: 'getActivationStatus',
          input: ({ context }) => context,
          id: 'get-activationstatus',
          onDone: [
            {
              guard: 'hasToUpgrade',
              actions: assign({ message: ({ event }) => event.output }),
              target: 'CHECK_UPGRADE'
            },
            {
              guard: 'isAdminMode',
              actions: assign({ message: ({ event }) => event.output }),
              target: 'CHECK_ADMIN_SETUP'
            },
            {
              actions: assign({ message: ({ event }) => event.output }),
              target: 'CHECK_SETUP'
            }
          ],
          onError: [
            {
              actions: assign({
                message: ({ event }) => event.error,
                targetAfterError: () => 'CHECK_ACTIVATION_ON_AMT',
                failure: stepFailure('CHECK_ACTIVATION_ON_AMT', 'Activation')
              }),
              target: 'ERROR'
            }
          ]
        }
      },
      DELAYED_TRANSITION: {
        after: {
          DELAY_TIME_ACTIVATION_SYNC: { target: 'UPDATE_CREDENTIALS' }
        }
      },
      UPDATE_CREDENTIALS: {
        entry: ['Update AMT Credentials'],
        always: [
          {
            // TLS activation: CCM done, generate DMT self-signed cert before upgrading to ACM
            // Skip if ACM upgrade already completed (retry scenario)
            guard: ({ context }) => context.tlsCCMComplete === true && context.tlsACMComplete !== true,
            actions: assign({ hasToUpgrade: () => true }),
            target: 'FETCH_POST_PROVISIONING_ROOT_KEY'
          },
          {
            // For --tls-tunnel: skip MEBx password now, it will be set after port switch during ACM upgrade
            guard: 'isTlsTunnelActivation',
            target: 'SAVE_DEVICE_TO_SECRET_PROVIDER'
          },
          {
            guard: 'isAdminMode',
            target: 'SET_MEBX_PASSWORD'
          },
          {
            target: 'SAVE_DEVICE_TO_SECRET_PROVIDER'
          }
        ]
      },
      SET_MEBX_PASSWORD: {
        invoke: {
          src: 'setMEBxPassword',
          input: ({ context }) => context,
          id: 'send-mebx-password',
          onDone: [
            {
              guard: 'isTlsCCMComplete',
              actions: [assign({ tlsACMComplete: () => true }), 'Reset Unauth Count'],
              target: 'SAVE_DEVICE_TO_SECRET_PROVIDER'
            },
            {
              actions: [assign({ message: ({ event }) => event.output }), 'Reset Unauth Count'],
              target: 'SAVE_DEVICE_TO_SECRET_PROVIDER'
            }
          ],
          onError: [
            {
              guard: ({ event }) => event.error instanceof DeviceSecretWriteError,
              target: 'SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE'
            },
            {
              // Recover a 401 through the bounded digest retry flow before TLS ACM failure handling.
              guard: ({ event }) => hasStatusCode(event.error) && event.error.statusCode === 401,
              actions: assign({
                message: ({ event }) => event.error,
                targetAfterError: () => 'SET_MEBX_PASSWORD'
              }),
              target: 'ERROR'
            },
            {
              guard: 'isTlsACMPhase',
              actions: assign(
                failAt('SET_MEBX_PASSWORD', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: ({ context }) => `TLS ACM setup failed for device ${devices[context.clientId].uuid}`,
                  error: ({ event }) => event.error
                })
              ),
              target: 'DEACTIVATION'
            },
            {
              actions: assign({
                message: ({ event }) => event.error,
                targetAfterError: () => 'SET_MEBX_PASSWORD',
                failure: stepFailure('SET_MEBX_PASSWORD', 'Activation')
              }),
              target: 'ERROR'
            }
          ]
        }
      },
      SAVE_DEVICE_TO_SECRET_PROVIDER: {
        invoke: {
          src: 'saveDeviceInfoToSecretProvider',
          input: ({ context }) => context,
          id: 'save-device-secret-provider',
          onDone: 'SAVE_DEVICE_TO_MPS',
          onError: 'SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE'
        }
      },
      SAVE_DEVICE_TO_MPS: {
        invoke: {
          src: 'saveDeviceInfoToMPS',
          input: ({ context }) => context,
          id: 'save-device-to-mps',
          onDone: [
            {
              // Trigger TLS provisioning when explicitly using tls-tunnel activation, or when
              // activated reconfigure flow detected TLS is missing/mismatched.
              // The RPC-reported mode identifies whether this request started unprovisioned;
              // isActivated may already be true after this run commits CCM setup.
              // tlsTunnelCCMComplete flips to true after the first INIT_TLS_TUNNEL_CONNECTION,
              // so this guard fires exactly once per activation and won't re-enter after the
              // post-upgrade SET_MEBX_PASSWORD pass through this state.
              guard: ({ context }) =>
                (devices[context.clientId]?.tlsTunnelActivation === true &&
                  !context.tlsTunnelCCMComplete &&
                  devices[context.clientId]?.ClientData.payload.currentMode === 0) ||
                (context.isActivated === true &&
                  context.tlsNeedsProvisioning === true &&
                  !this.isLmsNonTlsAllowed(context.clientId) &&
                  !this.shouldUseNonTlsActivatedPath(context.clientId)),
              target: 'FETCH_MPS_ROOT_KEY'
            },
            { target: 'UNCONFIGURATION' }
          ],
          onError: 'SAVE_DEVICE_TO_MPS_FAILURE'
        }
      },
      SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE: {
        entry: assign(
          failAt('SAVE_DEVICE_TO_SECRET_PROVIDER', 'Activation', {
            code: 'RPS_SECRETS_WRITE_FAILED',
            message: 'Failed to save device information to Secret Provider'
          })
        ),
        always: 'FAILED'
      },
      SAVE_DEVICE_TO_MPS_FAILURE: {
        entry: assign(
          failAt('SAVE_DEVICE_TO_MPS', 'Activation', {
            code: 'RPS_MPS_SAVE_DEVICE_FAILED',
            message: 'Failed to save device information to MPS'
          })
        ),
        always: 'FAILED'
      },
      CHECK_AMT_TLS_STATE: {
        invoke: {
          src: 'checkAmtTlsState',
          input: ({ context }) => context,
          id: 'check-amt-tls-state',
          onDone: [
            {
              // Non-TLS routing already selected based on LMS settings: skip TLS
              // validation/provisioning branches for activated flows.
              guard: ({ context }) =>
                this.isLmsNonTlsAllowed(context.clientId) || this.shouldUseNonTlsActivatedPath(context.clientId),
              actions: assign({ tlsNeedsProvisioning: () => false }),
              target: 'ROUTE_ACTIVATED_NON_TLS'
            },
            {
              // TLS is configured on AMT — validate cert before switching to 16993
              guard: ({ event }) => {
                const result = event.output
                return result?.tlsEnabled === true && result?.hasCredentialContext === true
              },
              actions: assign({
                tlsProbeSnapshot: ({ event }) => event.output?.snapshot,
                tlsReuse: () => undefined
              }),
              target: 'VALIDATE_ACTIVATED_DEVICE_TLS_CERT'
            },
            {
              // TLS not on AMT + CCM→ACM upgrade pending — run HBS over 16992; provisioning happens post-upgrade
              guard: 'canUpgrade',
              actions: assign({ tlsNeedsProvisioning: () => true }),
              target: 'IPS_HOST_BASED_SETUP_SERVICE'
            },
            {
              // TLS not on AMT — mark for deferred provisioning check (after MPS root key fetch)
              actions: assign({ tlsNeedsProvisioning: () => true }),
              target: 'CHANGE_AMT_PASSWORD'
            }
          ],
          onError: [
            {
              // Can't determine TLS state + upgrade pending — proceed with HBS over 16992
              guard: 'canUpgrade',
              actions: assign({ tlsNeedsProvisioning: () => true }),
              target: 'IPS_HOST_BASED_SETUP_SERVICE'
            },
            {
              // Can't determine TLS state — proceed without TLS (best effort)
              actions: assign({ tlsNeedsProvisioning: () => true }),
              target: 'CHANGE_AMT_PASSWORD'
            }
          ]
        }
      },
      VALIDATE_ACTIVATED_DEVICE_TLS_CERT: {
        exit: assign({ tlsProbeSnapshot: () => undefined }),
        invoke: {
          src: 'validateActivatedTlsIdentity',
          input: ({ context }) => context,
          id: 'validate-activated-device-tls-cert',
          onDone: [
            {
              // If activated routing is non-TLS, do not force 16993 switch even if
              // TLS validation actor was reached.
              guard: ({ context }) => this.shouldUseNonTlsActivatedPath(context.clientId),
              actions: [
                assign({ tlsNeedsProvisioning: () => false }),
                ({ context }) => {
                  devices[context.clientId].status.TLSConfiguration = 'Already configured'
                }
              ],
              target: 'ROUTE_ACTIVATED_NON_TLS'
            },
            {
              guard: ({ event }) => event.output?.valid === true,
              actions: [
                assign({
                  tlsNeedsProvisioning: () => false,
                  tlsReuse: ({ event }) =>
                    event.output?.reuseApproved === true
                      ? { fingerprint: event.output.fingerprint!, sessionId: event.output.sessionId! }
                      : undefined,
                  tlsProbeSnapshot: () => undefined
                }),
                ({ context }) => {
                  devices[context.clientId].status.TLSConfiguration = 'Already configured'
                }
              ],
              target: 'SIGNAL_ACTIVATED_PORT_SWITCH'
            },
            {
              // Cert mismatch — mark for re-provisioning; tls.ts will set TLSConfiguration after reprovisioning
              actions: assign({ tlsNeedsProvisioning: () => true }),
              target: 'SIGNAL_ACTIVATED_PORT_SWITCH'
            }
          ],
          onError: {
            // Cannot validate cert — proceed as best effort without forcing TLS when
            // local routing has already been resolved to non-TLS.
            actions: [
              assign({ tlsNeedsProvisioning: () => false }),
              ({ context }) => {
                devices[context.clientId].status.TLSConfiguration = 'Already configured'
              }
            ],
            target: 'ROUTE_ACTIVATED_NON_TLS'
          }
        }
      },
      ROUTE_ACTIVATED_NON_TLS: {
        entry: assign({
          tlsProbeSnapshot: () => undefined,
          tlsReuse: () => undefined
        }),
        always: [
          {
            guard: 'canUpgrade',
            target: 'IPS_HOST_BASED_SETUP_SERVICE'
          },
          {
            target: 'CHANGE_AMT_PASSWORD'
          }
        ]
      },
      SIGNAL_ACTIVATED_PORT_SWITCH: {
        invoke: {
          src: 'signalPortSwitch',
          input: ({ context }) => context,
          id: 'signal-activated-port-switch',
          onDone: 'INIT_ACTIVATED_TLS_TUNNEL',
          onError: [
            {
              // Port switch failed + upgrade pending — fall back to HBS over 16992
              guard: 'canUpgrade',
              target: 'IPS_HOST_BASED_SETUP_SERVICE'
            },
            {
              // Port switch failed — fall back to unencrypted
              target: 'CHANGE_AMT_PASSWORD'
            }
          ]
        }
      },
      INIT_ACTIVATED_TLS_TUNNEL: {
        invoke: {
          src: 'initializeTlsTunnelConnection',
          input: ({ context }) => context,
          id: 'init-activated-tls-tunnel',
          onDone: [
            {
              // Tunnel up on 16993 + CCM→ACM upgrade pending — run HBS over the TLS tunnel
              guard: 'canUpgrade',
              actions: ({ context }) => {
                const clientObj = devices[context.clientId]
                if (clientObj.connectionParams) {
                  clientObj.connectionParams.port = 16993
                }
              },
              target: 'IPS_HOST_BASED_SETUP_SERVICE'
            },
            {
              actions: ({ context }) => {
                const clientObj = devices[context.clientId]
                if (clientObj.connectionParams) {
                  clientObj.connectionParams.port = 16993
                }
              },
              target: 'CHANGE_AMT_PASSWORD'
            }
          ],
          onError: [
            {
              // TLS tunnel failed + upgrade pending — fall back to HBS over 16992
              guard: 'canUpgrade',
              target: 'IPS_HOST_BASED_SETUP_SERVICE'
            },
            {
              // TLS tunnel failed — fall back to unencrypted
              target: 'CHANGE_AMT_PASSWORD'
            }
          ]
        }
      },
      FETCH_MPS_ROOT_KEY: {
        invoke: {
          src: 'fetchMPSRootKey',
          input: ({ context }) => context,
          id: 'fetch-mps-root-key',
          onDone: 'VALIDATE_DEVICE_TLS_CERT',
          onError: {
            actions: assign(
              failAt('FETCH_MPS_ROOT_KEY', 'Activation', {
                code: 'RPS_SECRETS_MPS_ROOT_KEY',
                message: 'Failed to fetch MPS root key from vault',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      VALIDATE_DEVICE_TLS_CERT: {
        invoke: {
          src: 'validateDeviceTlsCert',
          input: ({ context }) => context,
          id: 'validate-device-tls-cert',
          onDone: [
            {
              guard: ({ event }) => (event as any).output === true,
              actions: assign({ tlsNeedsProvisioning: () => false }),
              target: 'SIGNAL_PORT_SWITCH'
            },
            {
              target: 'TLS_TUNNEL_PROVISIONING'
            }
          ],
          onError: {
            target: 'TLS_TUNNEL_PROVISIONING'
          }
        }
      },
      TLS_TUNNEL_PROVISIONING: {
        entry: sendTo('tls-tunnel-machine', { type: 'CONFIGURE_TLS' }),
        invoke: {
          src: 'tlsTunnelProvisioning',
          id: 'tls-tunnel-machine',
          input: ({ context }) => ({
            clientId: context.clientId,
            amtProfile: context.profile,
            httpHandler: context.httpHandler,
            message: context.message,
            xmlMessage: '',
            errorMessage: '',
            status: '',
            statusMessage: '',
            retryCount: 0,
            amt: context.amt,
            tlsSettingData: []
          }),
          onDone: [
            {
              guard: ({ event }) => (event.output as any)?.status === 'success',
              target: 'CHECK_TLS_TUNNEL_RESULT'
            },
            {
              actions: assign((args) => {
                const output = args.event.output as any
                const childFailure: ProvisioningFailure | undefined = output?.failure
                const result = failAt('TLS_TUNNEL_PROVISIONING', 'TLS', {
                  code: 'RPS_CERT_GENERATION_FAILED',
                  message: `TLS provisioning failed: ${output?.errorMessage ?? 'unknown error'}`
                })(args)
                // Prefer the child machine's own structured failure when it reported one.
                return childFailure != null ? { ...result, failure: childFailure } : result
              }),
              target: 'FAILED'
            }
          ],
          onError: {
            actions: assign(
              failAt('TLS_TUNNEL_PROVISIONING', 'TLS', {
                code: 'RPS_CERT_GENERATION_FAILED',
                message: 'Failed to provision TLS certificates for TLS tunnel activation',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      CHECK_TLS_TUNNEL_RESULT: {
        always: [
          {
            guard: ({ context }) => {
              const clientObj = devices[context.clientId]
              return clientObj?.tls?.issuedCertPEM != null
            },
            target: 'SAVE_TLS_TUNNEL_CERTS'
          },
          {
            actions: assign(
              failAt('CHECK_TLS_TUNNEL_RESULT', 'TLS', {
                code: 'RPS_CERT_GENERATION_FAILED',
                message: 'TLS provisioning failed - no certificates were generated'
              })
            ),
            target: 'FAILED'
          }
        ]
      },
      SAVE_TLS_TUNNEL_CERTS: {
        invoke: {
          src: 'saveTlsTunnelCerts',
          input: ({ context }) => context,
          id: 'save-tls-tunnel-certs',
          onDone: 'SIGNAL_PORT_SWITCH',
          onError: {
            actions: assign(
              failAt('SAVE_TLS_TUNNEL_CERTS', 'TLS', {
                code: 'RPS_SECRETS_WRITE_FAILED',
                message: 'Failed to save TLS certificates to vault',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      SIGNAL_PORT_SWITCH: {
        invoke: {
          src: 'signalPortSwitch',
          input: ({ context }) => context,
          id: 'signal-port-switch',
          onDone: 'INIT_TLS_TUNNEL_CONNECTION',
          onError: {
            actions: assign(
              failAt('SIGNAL_PORT_SWITCH', 'Activation', {
                code: 'RPS_TLS_PORT_SWITCH_FAILED',
                message: 'Failed to complete port switch to TLS',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      INIT_TLS_TUNNEL_CONNECTION: {
        invoke: {
          src: 'initializeTlsTunnelConnection',
          input: ({ context }) => context,
          id: 'init-tls-tunnel-connection',
          onDone: [
            {
              // TLS activation Phase 2: CCM complete, tunnel up, now do ACM upgrade over the encrypted channel
              guard: ({ context }) => context.hasToUpgrade === true,
              actions: assign({ tlsTunnelCCMComplete: () => true }),
              target: 'GET_AMT_DOMAIN_CERT'
            },
            {
              // Already-activated device: tunnel is established, continue remaining workflow.
              guard: ({ context }) => context.isActivated === true,
              actions: assign({ tlsNeedsProvisioning: () => false }),
              target: 'UNCONFIGURATION'
            },
            {
              // For ACM profiles: tunnel is up, now do ACM upgrade over the encrypted channel
              guard: 'isAdminMode',
              actions: assign({ tlsTunnelCCMComplete: () => true, hasToUpgrade: () => true }),
              target: 'GET_AMT_DOMAIN_CERT'
            },
            {
              // For CCM profiles: tunnel is up, continue to configuration
              target: 'UNCONFIGURATION'
            }
          ],
          onError: {
            actions: assign(
              failAt('INIT_TLS_TUNNEL_CONNECTION', 'Activation', {
                code: 'RPS_TLS_TUNNEL_INIT_FAILED',
                message: ({ event }) =>
                  this.tlsTunnelFailureMessage(event.error, 'Failed to establish TLS tunnel connection'),
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      CHANGE_AMT_PASSWORD: {
        invoke: {
          src: 'changeAMTPassword',
          input: ({ context }) => context,
          id: 'send-to-change-amt-password',
          onDone: [
            {
              guard: ({ event }) => returnValueOf(event.output, 'SetAdminAclEntryEx') !== 0,
              actions: assign({ message: ({ event }) => event.output }),
              target: 'CHANGE_AMT_PASSWORD_FAILED'
            },
            {
              actions: [assign({ message: ({ event }) => event.output }), 'Reset Unauth Count'],
              target: 'UPDATE_CREDENTIALS'
            }
          ],
          onError: [
            {
              guard: ({ event }) => event.error instanceof DeviceSecretWriteError,
              target: 'SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE'
            },
            {
              // A rejected digest challenge can be retried before TLS ACM failure handling.
              guard: ({ event }) => hasStatusCode(event.error) && event.error.statusCode === 401,
              actions: assign({
                message: ({ event }) => event.error,
                targetAfterError: () => 'CHANGE_AMT_PASSWORD'
              }),
              target: 'ERROR'
            },
            {
              guard: 'isTlsACMPhase',
              actions: assign(
                failAt('CHANGE_AMT_PASSWORD', 'Activation', {
                  code: 'RPS_ACTIVATION_FAILED',
                  message: ({ context }) => `TLS ACM setup failed for device ${devices[context.clientId].uuid}`,
                  error: ({ event }) => event.error
                })
              ),
              target: 'DEACTIVATION'
            },
            {
              actions: assign({
                message: ({ event }) => event.error,
                failure: stepFailure('CHANGE_AMT_PASSWORD', 'Activation')
              }),
              target: 'ERROR'
            }
          ]
        }
      },
      CHANGE_AMT_PASSWORD_FAILED: {
        entry: assign(
          failAt('CHANGE_AMT_PASSWORD', 'Activation', {
            code: 'RPS_ACTIVATION_FAILED',
            message: ({ context }) => `Failed to change the AMT password for device ${devices[context.clientId].uuid}`,
            returnValue: ({ context }) => returnValueOf(context.message, 'SetAdminAclEntryEx'),
            table: 'PT_STATUS'
          })
        ),
        always: [{ guard: 'isTlsACMPhase', target: 'DEACTIVATION' }, { target: 'FAILED' }]
      },
      UNCONFIGURATION: {
        entry: [
          { type: 'Send Progress', params: { label: 'Clearing previous configuration' } },
          sendTo('unconfiguration-machine', { type: 'REMOVECONFIG' })
        ],
        invoke: {
          src: 'unconfiguration',
          id: 'unconfiguration-machine',
          input: ({ context }) => ({
            clientId: context.clientId,
            profile: context.profile,
            httpHandler: context.httpHandler,
            retryCount: 0,
            privateCerts: [],
            tlsSettingData: [],
            publicKeyCertificates: [],
            amt: context.amt,
            ips: context.ips,
            cim: context.cim
          }),
          onDone: 'NETWORK_CONFIGURATION'
        }
      },
      NETWORK_CONFIGURATION: {
        entry: [
          { type: 'Send Progress', params: { label: 'Configuring network settings' } },
          sendTo('network-configuration-machine', { type: 'NETWORKCONFIGURATION' })
        ],
        invoke: {
          src: 'networkConfiguration',
          id: 'network-configuration-machine',
          input: ({ context }) => ({
            clientId: context.clientId,
            amtProfile: context.profile,
            generalSettings: context.generalSettings,
            httpHandler: context.httpHandler,
            message: context.message,
            retryCount: 0,
            amt: context.amt,
            ips: context.ips,
            cim: context.cim
          }),
          onDone: 'FEATURES_CONFIGURATION'
        }
      },
      FEATURES_CONFIGURATION: {
        entry: [
          { type: 'Send Progress', params: { label: 'Configuring AMT features' } },
          sendTo('features-configuration-machine', { type: 'CONFIGURE_FEATURES' })
        ],
        invoke: {
          src: 'featuresConfiguration',
          id: 'features-configuration-machine',
          input: ({ context }) => ({
            clientId: context.clientId,
            amtConfiguration: context.profile,
            httpHandler: context.httpHandler,
            isRedirectionChanged: false,
            isOptInServiceChanged: false,
            amt: context.amt,
            ips: context.ips,
            cim: context.cim
          }),
          onDone: [
            {
              guard: ({ context }) => context.tlsReuse != null && context.isActivated === true,
              target: 'VERIFY_REUSABLE_TLS_IDENTITY'
            },
            {
              // AMT 19+: add DMT self-signed cert post-provisioning (before CIRA).
              // Skipped for TLS-based activation — cert was already generated before the ACM upgrade.
              guard: 'needsPostProvisioningTLS',
              target: 'FETCH_POST_PROVISIONING_ROOT_KEY'
            },
            {
              guard: 'hasCIRAProfile',
              target: 'CIRA'
            },
            {
              // AMT <19 with --tls-tunnel: certs already provisioned during tunnel setup, skip.
              guard: 'isTLSEnforced',
              target: 'SYNC_ACTIVATION_TIME'
            },
            {
              // AMT <19 without --tls-tunnel: no post-provisioning TLS needed, stay on port 16992.
              target: 'SYNC_ACTIVATION_TIME'
            }
          ]
        }
      },
      VERIFY_REUSABLE_TLS_IDENTITY: {
        invoke: {
          src: 'verifyReusableTlsIdentity',
          input: ({ context }) => context,
          onDone: [
            {
              guard: ({ event }) => event.output === true,
              target: 'ROUTE_REUSED_TLS'
            },
            { target: 'FETCH_POST_PROVISIONING_ROOT_KEY' }
          ],
          onError: { target: 'FETCH_POST_PROVISIONING_ROOT_KEY' }
        }
      },
      ROUTE_REUSED_TLS: {
        entry: ({ context }) => {
          devices[context.clientId].status.TLSConfiguration = 'Already configured'
          recordComponentResult(context.clientId, 'TLS', { Result: 'Success', Details: 'Already configured' })
          this.logger.info('Reusing verified existing TLS identity after configuration')
        },
        always: [
          { guard: 'hasCIRAProfile', target: 'CIRA' },
          { target: 'SYNC_ACTIVATION_TIME' }
        ]
      },
      CIRA: {
        entry: [
          { type: 'Send Progress', params: { label: 'Configuring CIRA remote access' } },
          sendTo('cira-machine', { type: 'CONFIGURE_CIRA' })
        ],
        invoke: {
          src: 'cira',
          id: 'cira-machine',
          input: ({ context }) => ({
            clientId: context.clientId,
            profile: context.profile,
            httpHandler: context.httpHandler,
            message: context.message,
            amt: context.amt,
            tenantId: context.tenantId
          }),
          onDone: 'SYNC_ACTIVATION_TIME'
        }
      },
      FETCH_POST_PROVISIONING_ROOT_KEY: {
        invoke: {
          src: 'fetchMPSRootKey',
          input: ({ context }) => context,
          id: 'fetch-post-prov-root-key',
          onDone: 'TLS',
          onError: {
            actions: assign(
              failAt('FETCH_POST_PROVISIONING_ROOT_KEY', 'Activation', {
                code: 'RPS_SECRETS_MPS_ROOT_KEY',
                message: 'Failed to fetch MPS root key for post-provisioning TLS',
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      TLS: {
        entry: [
          { type: 'Send Progress', params: { label: 'Configuring TLS' } },
          sendTo('tls-machine', { type: 'CONFIGURE_TLS' })
        ],
        invoke: {
          src: 'tls',
          id: 'tls-machine',
          input: ({ context }) => ({
            clientId: context.clientId,
            amtProfile: context.profile,
            httpHandler: context.httpHandler,
            message: context.message,
            xmlMessage: '',
            errorMessage: '',
            status: '',
            statusMessage: '',
            retryCount: 0,
            amt: context.amt,
            tlsSettingData: []
          }),
          onDone: [
            {
              // Save issued DMT cert to vault when TLS provisioning generated one.
              guard: 'hasIssuedTlsCert',
              target: 'SAVE_POST_PROVISIONING_CERTS'
            },
            { target: 'SYNC_ACTIVATION_TIME' }
          ]
        }
      },
      SAVE_POST_PROVISIONING_CERTS: {
        invoke: {
          src: 'saveTlsTunnelCerts',
          input: ({ context }) => context,
          id: 'save-post-prov-certs',
          onDone: [
            {
              // TLS activation: cert generated, switch to TLS before ACM upgrade (E2E TLS)
              guard: 'hasToUpgrade',
              target: 'SIGNAL_PORT_SWITCH'
            },
            {
              // TLS done, continue to CIRA if needed
              guard: 'hasCIRAProfile',
              target: 'CIRA'
            },
            { target: 'SYNC_ACTIVATION_TIME' }
          ],
          onError: [
            {
              // Non-fatal: cert was added to AMT, vault save failed — still switch to TLS for ACM
              guard: 'hasToUpgrade',
              target: 'SIGNAL_PORT_SWITCH'
            },
            {
              guard: 'hasCIRAProfile',
              target: 'CIRA'
            },
            { target: 'SYNC_ACTIVATION_TIME' }
          ]
        }
      },
      DEACTIVATION: {
        invoke: {
          src: 'invokeUnprovision',
          input: ({ context }) => context,
          id: 'send-unprovision-message',
          onDone: {
            actions: assign((args) => {
              const { context } = args
              // Keep the original failure (the reason we are deactivating) when one was recorded.
              const result = failAt('DEACTIVATION', 'Activation', {
                code: 'RPS_ACTIVATION_DEACTIVATED_AFTER_FAILURE',
                message: `${context.errorMessage}.ACM activation failed.`
              })(args)
              return {
                ...result,
                status: 'error',
                deactivated: true,
                failure: context.failure ?? (result.failure as ProvisioningFailure)
              }
            }),
            target: 'FINAL'
          },
          onError: {
            actions: assign((args) => {
              const { context } = args
              const result = failAt('DEACTIVATION', 'Activation', {
                code: 'RPS_DEACTIVATION_FAILED',
                message: `Failed to deactivate device after ACM failure: ${context.errorMessage}`,
                error: ({ event }) => event.error
              })(args)
              return { ...result, failure: context.failure ?? (result.failure as ProvisioningFailure) }
            }),
            target: 'FINAL'
          }
        }
      },
      SYNC_ACTIVATION_TIME: {
        entry: this.logActivationTimeSyncDecision,
        invoke: {
          src: 'timeSync',
          id: 'activation-time-machine',
          input: ({ context }) => ({
            ...context,
            lmsInstalled: devices[context.clientId]?.ClientData?.payload?.lmsInstalled === true
          }),
          onDone: [
            {
              guard: ({ event }) => (event.output as any)?.status === 'success',
              target: 'REMOVE_ABANDONED_TLS_OBJECTS'
            },
            {
              actions: assign((args) => {
                const output = args.event.output as any
                const childFailure: ProvisioningFailure | undefined = output?.failure
                const result = failAt('SYNC_ACTIVATION_TIME', 'TimeSync', {
                  code: 'WSMAN_REQUEST_FAILED',
                  message: `Time synchronization failed: ${output?.errorMessage ?? 'unknown error'}`
                })(args)
                return childFailure != null ? { ...result, failure: childFailure } : result
              }),
              target: 'FAILED'
            }
          ],
          onError: {
            actions: assign(
              failAt('SYNC_ACTIVATION_TIME', 'TimeSync', {
                message: ({ event }) => `Time synchronization failed: ${String(event.error)}`,
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        },
        on: {
          ONFAILED: 'FAILED'
        }
      },
      // Every route reaches PROVISIONED through here, after the replacement identity has been saved.
      // Best effort: the cleanup logs its own failures and never fails the activation.
      REMOVE_ABANDONED_TLS_OBJECTS: {
        entry: sendTo('abandoned-tls-cleanup', { type: 'REMOVE_ABANDONED_TLS' }),
        invoke: {
          src: 'unconfiguration',
          id: 'abandoned-tls-cleanup',
          input: ({ context }) => ({
            clientId: context.clientId,
            profile: context.profile,
            httpHandler: context.httpHandler,
            retryCount: 0,
            privateCerts: [],
            tlsSettingData: [],
            publicKeyCertificates: [],
            amt: context.amt,
            ips: context.ips,
            cim: context.cim
          }),
          onDone: 'PROVISIONED',
          onError: 'PROVISIONED'
        }
      },
      PROVISIONED: {
        entry: [
          assign({ status: () => 'success' }),
          'Send Message to Device'
        ],
        type: 'final'
      },
      ERROR: {
        entry: sendTo('error-machine', { type: 'PARSE' }),
        invoke: {
          src: 'error',
          id: 'error-machine',
          input: ({ context }) => ({
            message: context.message,
            clientId: context.clientId
          }),
          // The error machine recovered (e.g. digest retry): the recorded failure no longer applies.
          onDone: { actions: assign({ failure: undefined }), target: 'NEXT_STATE' }
        },
        on: {
          ONFAILED: [
            {
              guard: 'shouldDeactivate',
              // Keep why we are deactivating; DEACTIVATION reports it as the cause.
              actions: assign({ failure: (args) => failureAfterErrorMachine('Activation', args) }),
              target: 'DEACTIVATION'
            },
            {
              actions: assign({
                errorMessage: (args) => messageAfterErrorMachine('Activation', args),
                failure: (args) => failureAfterErrorMachine('Activation', args)
              }),
              target: 'FAILED'
            }
          ]
        }
      },
      NEXT_STATE: {
        // Consume the retry target. It is set when a step enters ERROR and must not outlive this decision,
        // or a later 401 from a step that sets no target would be routed to an earlier, already recovered one.
        exit: assign({ targetAfterError: () => undefined }),
        always: [
          {
            // Retry recovered authentication challenges before TLS ACM failure handling.
            guard: 'isMebxPassword',
            target: 'SET_MEBX_PASSWORD'
          },
          {
            guard: ({ context }) => context.targetAfterError === 'ADMIN_SETUP',
            target: 'ADMIN_SETUP'
          },
          {
            guard: ({ context }) => context.targetAfterError === 'UPGRADE_TO_ADMIN_SETUP',
            target: 'UPGRADE_TO_ADMIN_SETUP'
          },
          {
            guard: ({ context }) => context.targetAfterError === 'CHANGE_AMT_PASSWORD',
            target: 'CHANGE_AMT_PASSWORD'
          },
          {
            guard: 'shouldDeactivate',
            target: 'DEACTIVATION'
          },
          {
            guard: 'isGeneralSettings',
            target: 'GET_GENERAL_SETTINGS'
          },
          {
            guard: 'isCheckActivationOnAMT',
            target: 'CHECK_ACTIVATION_ON_AMT'
          },
          {
            actions: assign(
              failAt('NEXT_STATE', 'Activation', { code: 'RPS_NO_VALID_NEXT_STATE', message: 'No valid next state' })
            ),
            target: 'FAILED'
          }
        ]
      },
      INVALID_DIGEST_REALM: {
        entry: assign(
          failAt('INVALID_DIGEST_REALM', 'Activation', {
            code: 'RPS_CONFIG_INVALID_DIGEST_REALM',
            message: 'Not a valid digest realm.'
          })
        ),
        always: {
          target: 'FAILED'
        }
      },
      FAILED: {
        always: [
          {
            guard: 'shouldDeactivate',
            target: 'DEACTIVATION'
          },
          {
            target: 'FINAL'
          }
        ]
      },
      FINAL: {
        entry: [
          assign({ status: () => 'error' }),
          'Send Message to Device'
        ],
        type: 'final'
      }
    }
  })

  service = createActor(this.machine, { input: {} as ActivationContext })

  constructor() {
    this.nodeForge = new NodeForge()
    this.certManager = new CertManager(new Logger('CertManager'), this.nodeForge)
    this.signatureHelper = new SignatureHelper(this.nodeForge)
    this.configurator = new Configurator()
    this.validator = new Validator(new Logger('Validator'), this.configurator)
    this.dbFactory = new DbCreatorFactory()
    this.logger = new Logger('Activation_State_Machine')
  }
}
