/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { type AMT } from '@device-management-toolkit/wsman-messages'
import { type DigestChallenge } from '@device-management-toolkit/wsman-messages/models/common.js'
import type Server from 'ws'
import { type AMTConfiguration, type AMTDomain, type ProvisioningCertObj } from './index.js'
import { type TLSTunnelManager } from '../TLSTunnelManager.js'
import { type AnyActorRef } from 'xstate'

export interface WebSocketConfig {
  WebSocketPort: number
}
export interface WirelessConfig {
  profileName: string
  authenticationMethod: number
  encryptionMethod: number
  ssid: string
  pskValue: number
  pskPassphrase: string
  linkPolicy: string[]
  tenantId: string
  ieee8021xProfileName: string
  ieee8021xProfileObject?: Ieee8021xConfig
  version?: string | null
}
export interface ProfileWifiConfigs {
  priority: number
  profileName: string
  tenantId: string
}

export interface Ieee8021xConfig {
  profileName: string
  authenticationProtocol: number
  serverName?: string
  domain?: string
  username?: string
  password?: string
  roamingIdentity?: string
  activeInS0?: boolean
  pxeTimeout: number
  wiredInterface: boolean
  tenantId: string
  version?: string | null
}

/*
- AddMpServer Method:

address: IP or FQDN of MPS server(MaxLen 256)
Port (number)
Username (16 alphanumeric characters)
Password (16 characters)
CN (common name used when address is IP address)

Additional information that we need to provide when configuring MPS:

- AddMpServer Method:

InfoFormat IPv4 (3), IPv6 (4), FQDN (201)
AuthMethod Mutual Auth (1), Username/Password (2) (We only support 2)
Certificate (Not required)
*/
export interface CIRAConfig {
  configName: string
  mpsServerAddress: string
  mpsPort: number
  username: string
  password?: string
  commonName: string
  serverAddressFormat: AMT.Types.MPServer.InfoFormat // IPv4 (3), IPv6 (4), FQDN (201)
  authMethod: AMT.Types.MPServer.AuthMethod // Mutual Auth (1), Username/Password (2) (We only support 2)
  mpsRootCertificate: string // Assumption is Root Cert for MPS. Need to validate.
  proxyDetails: string
  tenantId: string
  /** Flag to regenerate a random password when editing a cira config */
  regeneratePassword?: boolean
  version?: string
}

export interface RemoteConfig {
  Name: string
  Description: string
  WSConfiguration: WebSocketConfig
  AMTConfigurations: AMTConfiguration[]
  AMTDomains: AMTDomain[]
}

/**
 * Per-component activation outcome. Additive structured detail that rides alongside the
 * legacy flat status strings in the WebSocket `message` field (see issue #2665). Older
 * clients that do not understand `Components` simply ignore it.
 */
export type ComponentResultStatus = 'Success' | 'Failure' | 'NotApplicable'

/** Clean machine-readable mode enum for a component result. Prose belongs in Details. */
export type ComponentMode = 'ACM' | 'CCM' | 'LocalProfileSync'

export interface ComponentResult {
  Result: ComponentResultStatus
  Mode?: ComponentMode
  /** Human-readable, sentence-case note (no trailing period). On failure this carries the reason. */
  Details?: string
  /** Failure code from the error catalog (utils/errorCatalog.ts). Present only on Failure. */
  Code?: string
  /** State machine step that failed. Present only on Failure. */
  Step?: string
  /** Raw method ReturnValue when the failure came from a method response. */
  AmtReturnValue?: number
  /** Human-readable description of Code. Present only on Failure. */
  Reason?: string
  /** HTTP status when the failure came from an HTTP-level WSMAN response. */
  HttpStatus?: number
  /** WSMAN call the device was answering, as Class.Method. Present when the device is what failed. */
  WsmanCall?: string
  /** Underlying error text; sent only for device-origin codes (see toWireFailure). */
  Detail?: string
}

export interface ComponentResults {
  Activation?: ComponentResult
  WiredNetwork?: ComponentResult
  WirelessNetwork?: ComponentResult
  TLS?: ComponentResult
  CIRAProxy?: ComponentResult
  CIRAConnection?: ComponentResult
  /**
   * Shared network setup (general settings, ethernet port discovery) that runs before RPS knows
   * which interfaces the device has. Present only when the step failed.
   */
  Network?: ComponentResult
  /** AMT features (KVM / SOL / IDER / user consent). Present only when the step failed. */
  Features?: ComponentResult
  /** Removal of the previous configuration. Present only when the step failed. */
  Unconfiguration?: ComponentResult
}

/**
 * Which part of the flow a failure belongs to. Mirrors the ComponentResults keys and adds the
 * phases that have no component entry of their own.
 */
export type FailureComponent =
  | keyof ComponentResults
  | 'Features'
  | 'Unconfiguration'
  | 'Deactivation'
  | 'Maintenance'
  | 'TimeSync'

/**
 * Structured description of a provisioning failure. Built by `failAt` in stateMachines/common.ts
 * from the error catalog (utils/errorCatalog.ts) and carried on machine context as `failure`.
 * Additive wire shape: serialized alongside the legacy flat status strings.
 */
export interface ProvisioningFailure {
  /** Stable machine-readable code, e.g. AMT_METHOD_FAILED, WSMAN_TIMEOUT, RPS_DB_PROFILE_READ_FAILED */
  Code: string
  Component: FailureComponent
  /** State machine step (state name) that failed, e.g. ADD_WIFI_SETTINGS */
  Step: string
  /** Human-readable description of the code */
  Reason: string
  /** Raw method ReturnValue when the failure came from a method response */
  AmtReturnValue?: number
  /** HTTP status when the failure came from an HTTP-level WSMAN response */
  HttpStatus?: number
  /** WSMAN call the device was answering, as Class.Method, e.g. AMT_WiFiPortConfigurationService.AddWiFiSettings */
  WsmanCall?: string
  /**
   * Underlying error text when it adds information beyond Reason. Sent to the device only for
   * device-origin codes; for RPS-side codes it stays in the RPS logs (see toWireFailure).
   */
  Detail?: string
}

export interface Status {
  Status?: string
  Network?: string
  CIRAConnection?: string
  TLSConfiguration?: string
  // Additive structured per-component results (issue #2665). The legacy flat fields above are
  // always populated for backwards compatibility; Components carries the granular per-component breakdown.
  Components?: ComponentResults
  // Additive structured description of the failure that ended the flow: code, component, step and
  // reason. Present only when the flow failed. Older clients ignore it.
  Error?: ProvisioningFailure
}

/** Transport-level diagnostics captured when a WSMAN call exhausts its attempts. */
export interface WsmanDiagnostics {
  attempts: number
  retriesUsed: number
  errorType: string
  errorMessage?: string
  tunnelState: 'present' | 'none'
  sessionId: string
  tunnelNeedsReset: boolean
  amtReconfiguring: boolean
}
export interface ClientObject {
  ClientId: string
  /** State machines running for this connection; stopped when the client disconnects. */
  operationActors?: AnyActorRef[]
  /** Aborted on disconnect, so waits for this client end early. */
  disconnectController: AbortController
  action?: ClientAction
  uuid?: string
  hostname?: string
  ClientSocket: Server
  ClientData?: any
  count?: number
  payload?: any
  certObj?: ProvisioningCertObj | null
  readyState?: number
  activationStatus?: boolean
  // Provisioning-status persistence to MPS (issue #2665).
  activatedAt?: Date // write-once: when RPS itself activated the device this session
  existingDeviceInfo?: any // deviceInfo last stored in MPS, read at tenant check (carries activatedAt forward)
  registeredInMPS?: boolean // true once the device is known to MPS (found at tenant check or registered this run)
  consoleDeviceAddress?: string // console mode: the device's IPv4 address from AMT_EthernetPortSettings
  delayEndTime?: number
  amtPassword: string | null
  mebxPassword?: string | null
  ciraconfig?: CIRAConfigFlow
  nonce?: Buffer
  signature?: string
  mpsUsername?: string
  mpsPassword?: string
  network?: NetworkConfigFlow
  tls: TLSConfigFlow
  status: Status
  unauthCount: number
  connectionParams: connectionParams
  messageId?: number
  trustedRootCertificate?: string
  trustedRootCertificateResponse?: any
  pendingPromise?: Promise<any>
  resolve: (value: unknown) => void
  reject: (value: unknown) => void
  tlsEnforced?: boolean
  tlsTunnelActivation?: boolean
  tlsTunnelManager?: TLSTunnelManager
  tlsTunnelNeedsReset?: boolean
  tlsTunnelSessionId?: string // Current TLS session ID for filtering stale data
  amtReconfiguring?: boolean // Set when connection_reset received - AMT may be reconfiguring TLS
  tunnelResetPromise?: Promise<void>
  resolveTunnelReset?: () => void
  tlsResponseBuffer?: Buffer // Buffer for accumulating HTTP response data across TLS records
  wsmanDiagnostics?: WsmanDiagnostics // WSMAN attempt-exhaustion context of the call that just failed; cleared by the next successful call
  lastWsmanCall?: string // Most recent WSMAN call sent to the device, as Class.Method
  wsmanCallFailed?: boolean // True while the most recent WSMAN call is the one that failed; reset by the next call
}

export interface CIRAConfigFlow {
  policyRuleUserInitiate?: boolean
  policyRuleAlert?: boolean
  policyRulePeriodic?: boolean
  mpsRemoteSAP?: boolean
  mpsRemoteSAPEnumerate?: boolean
  mpsRemoteSAPDelete?: boolean
  mpsRemoteSAPGet?: boolean
  mpsPublicCertDelete?: boolean
  publicCerts?: any
  privateCerts?: any
  addTrustedRootCert?: boolean
  addMPSServer?: boolean
  setMpsType?: boolean
  addRemoteAccessPolicyRule?: boolean
  userInitConnectionService?: boolean
  getENVSettingData?: boolean
  setENVSettingData?: boolean
  getENVSettingDataCIRA?: boolean
  setENVSettingDataCIRA?: boolean
  TLSSettingData?: any
}

export interface NetworkConfigFlow {
  getWiFiPortCapabilities?: boolean
  WiFiPortCapabilities?: any
  isWiFiConfigsDeleted?: boolean
  getGeneralSettings?: boolean
  setEthernetPortSettings?: boolean
  WirelessObj?: AMT.Models.EthernetPortSettings
  setWiFiPort?: boolean
  setWiFiPortResponse?: boolean
  getWiFiPortConfigurationService?: boolean
  count?: number
}

export interface TLSConfigFlow {
  getPublicKeyCertificate?: boolean
  addTrustedRootCert?: boolean
  createdTrustedRootCert?: boolean
  checkPublicKeyCertificate?: boolean
  confirmPublicKeyCertificate?: boolean
  getPublicPrivateKeyPair?: boolean
  generateKeyPair?: boolean
  generatedPublicPrivateKeyPair?: boolean
  createdPublicPrivateKeyPair?: boolean
  checkPublicPrivateKeyPair?: boolean
  confirmPublicPrivateKeyPair?: boolean
  addCert?: boolean
  getTLSSettingData?: boolean
  getTLSCredentialContext?: boolean
  PublicKeyCertificate?: any[]
  PublicPrivateKeyPair?: any[]
  TLSSettingData?: any
  TLSCredentialContext?: any
  setRemoteTLS?: boolean
  setLocalTLS?: boolean
  putRemoteTLS?: boolean
  putLocalTLS?: boolean
  addCredentialContext?: boolean
  resCredentialContext?: boolean
  commitRemoteTLS?: boolean
  commitLocalTLS?: boolean
  getTimeSynch?: boolean
  setTimeSynch?: boolean
  rootCertKey?: any
  issuedCertPEM?: string
  /** Existing leaf approved by live/Vault and requested-profile verification. */
  validatedCertPEM?: string
  mpsRootCertPEM?: string
}

export interface mpsServer {
  address: any
  InfoFormat: number
  Port: number
  AuthMethod: number
  Username: string
  Password: string
  CommonName?: string
}

export interface ClientMsg {
  method: string
  apiKey: string
  appVersion: string
  protocolVersion?: string
  status: string
  message: string
  payload: any
  tenantId: string
  tlsSessionId?: string
  streamClosed?: boolean
}

// Host inventory reported by rpc-go on activation and syncdeviceinfo. Every field is optional:
// older rpc-go builds omit them all, and newer builds omit a value the platform cannot provide.
export interface HostInventory {
  osName?: string
  osVersion?: string
  osDistro?: string
  serialNumber?: string
  upid?: UPIDInfo
}

// Intel Unique Platform ID as reported by rpc-go (IDs are uppercase hex).
export interface UPIDInfo {
  csmeId?: string
  oemId?: string
  oemPlatformIdType?: string
}

export interface Payload extends HostInventory {
  ver: string
  build: string
  modes?: any
  fqdn?: string
  digestRealm?: string
  fwNonce?: Buffer
  password?: string
  currentMode?: number
  hostname?: string
  certHashes?: string[]
  sku?: string
  uuid?: any
  username?: string
  client: string
  profile?: any
  tlsEnforced?: boolean
  tlsTunnel?: boolean
  // Reported by rpc-go from the firmware; omitted by older rpc-go builds.
  weakAlgorithmsRemoved?: boolean
  lmsInstalled?: boolean
}

export interface ConnectionObject {
  socket: any
  state: number
  write?: any
  close?: any
  onStateChange?: any
}

export enum ClientAction {
  INVALID = 'invalid',
  ADMINCTLMODE = 'acmactivate',
  CLIENTCTLMODE = 'ccmactivate',
  DEACTIVATE = 'deactivate',
  CIRACONFIG = 'ciraconfig',
  NETWORKCONFIG = 'networkConfig',
  TLSCONFIG = 'tlsConfig',
  MAINTENANCE = 'maintenance'
}

export enum ClientMethods {
  INVALID = 'invalid',
  WSMAN = 'wsman',
  RESPONSE = 'response',
  ACTIVATION = 'activate',
  DEACTIVATION = 'deactivate',
  CIRACONFIG = 'ciraconfig',
  HEARTBEAT = 'heartbeat_response',
  MAINTENANCE = 'maintenance',
  TLS_DATA = 'tls_data',
  CONNECTION_RESET = 'connection_reset',
  PORT_SWITCH = 'port_switch',
  PORT_SWITCH_ACK = 'port_switch_ack'
}

export interface apiResponse {
  data?: any
  error?: string
  message?: string
}

export interface HealthCheck {
  db: HealthCheckStatus
  secretStore: HealthCheckStatus
}
export interface HealthCheckStatus {
  name: string
  status: any
}

export enum TlsMode {
  INVALID = -1,
  NONE = 0,
  SERVER_ONLY = 1,
  SERVER_ALLOW_NONTLS = 2,
  MUTUAL_ONLY = 3,
  MUTUAL_ALLOW_NONTLS = 4
}

export enum TlsSigningAuthority {
  SELF_SIGNED = 'SelfSigned',
  MICROSOFT_CA = 'MicrosoftCA'
}

export interface connectionParams {
  port: number
  guid: string
  username: string
  password: string
  nonce?: string
  nonceCounter?: number
  consoleNonce?: string
  digestChallenge?: DigestChallenge
}

export interface ProxyConfig {
  name: string
  address: string // IP address or FQDN of the server
  infoFormat: AMT.Types.MPServer.InfoFormat // IPv4 (3), IPv6 (4), FQDN (201)
  port: number
  networkDnsSuffix: string // Domain name of the network to which this proxy belongs
  tenantId: string
}

export interface ProfileProxyConfigs {
  priority: number
  name: string
  tenantId: string
}
