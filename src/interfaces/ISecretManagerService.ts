/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { type CertCreationResult } from '../models/index.js'

export interface DeviceCredentials {
  AMT_PASSWORD: string | null
  MPS_PASSWORD?: string // only required for CIRA
  MEBX_PASSWORD?: string | null
  TLS_ISSUED_CERTIFICATE?: string
  // Set on the device but not yet confirmed; kept until promoted so a lost answer can't lose it (#2990)
  PENDING_AMT_PASSWORD?: string | null
  PENDING_MEBX_PASSWORD?: string | null
  version?: string
}

export interface WifiCredentials {
  PSK_PASSPHRASE: string
  version?: string
}

export interface TLSCredentials {
  ISSUED_CERTIFICATE: CertCreationResult
  ROOT_CERTIFICATE: CertCreationResult
  version?: string
}

export interface CiraConfigSecrets {
  MPS_PASSWORD: string
}

// these credentials refer to the domain provisioning cert
export interface CertCredentials {
  CERT: string
  CERT_PASSWORD: string
  version?: string
}

// hostname is reported by the client (rpc): informational only, never use it for access decisions
export interface SecretMetadata {
  hostname?: string
  // Console mode only: the tenant a new device row is created under. The Vault and GCP providers ignore it.
  tenantId?: string
}

// localhost carries no information about the device, so it is never stored as metadata
export function isUsableHostname(hostname: unknown): hostname is string {
  return typeof hostname === 'string' && hostname !== '' && hostname.toLowerCase() !== 'localhost'
}

export interface ISecretManagerService {
  // tenantId: the tenant of the record a configuration secret belongs to. Only the console provider (console_mode)
  // reads it, to never answer another tenant's record of the same name; the Vault and GCP providers ignore it.
  getSecretFromKey: (path: string, key: string, tenantId?: string) => Promise<string | null>
  // null only when the secret is absent (404); transport/server errors throw.
  getSecretAtPath: (
    path: string,
    tenantId?: string
  ) => Promise<DeviceCredentials | WifiCredentials | TLSCredentials | CertCredentials | CiraConfigSecrets | null>
  writeSecretWithObject: (
    path: string,
    data: DeviceCredentials | WifiCredentials | TLSCredentials | CertCredentials | CiraConfigSecrets,
    metadata?: SecretMetadata
  ) => Promise<any>
  // never throws
  writeSecretMetadata?: (path: string, metadata: SecretMetadata) => Promise<void>
  deleteSecretAtPath: (path: string) => Promise<boolean>
  health: () => Promise<any>
}
