/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// The secrets provider of console mode. It answers RPS's existing secret paths from Console: per-device secrets
// from Console's devices table; the configuration secrets (profiles/, CIRAConfigs/, Wireless/, certs/) from the
// encrypted columns of Console's configuration tables, always of the given tenant; MPSCerts from Console's CIRA
// root in Vault. The only Vault entries read are Console's own (its key, certs/root and the legacy domain
// certificates). Errors from the database and the Vault helpers reach the caller unchanged. Never log an error
// object, a secret or a row from here.

import {
  type CertCredentials,
  type CiraConfigSecrets,
  type DeviceCredentials,
  type ISecretManagerService,
  type SecretMetadata,
  type TLSCredentials,
  type WifiCredentials
} from '../../interfaces/ISecretManagerService.js'
import { type ILogger } from '../../interfaces/ILogger.js'
import { decryptConsoleColumn } from '../../data/console/tables/devices.js'
import { DbCreatorFactory } from '../../factories/DbCreatorFactory.js'
import { ConsoleDecryptError } from '../../utils/consoleCrypto.js'
import { consoleDevices } from '../../utils/consoleDevice.js'
import { UnsafeVaultPathError, getConsoleKey, readConsoleVaultSecret } from '../../utils/consoleKey.js'
import { RPSError } from '../../utils/RPSError.js'
import { VaultService } from '../vault/index.js'

const NOT_AVAILABLE = 'not available in console mode'
const MPS_CERTS_PATH = 'MPSCerts'
const CONSOLE_ROOT_CERT_SECRET = 'certs/root'

// The spellings Go's strconv.ParseBool reads as true. Console treats NULL, a parse error and every other value of
// ciraconfigs.generate_random_password as false (console:internal/usecase/sqldb/ciraconfig.go).
const GO_TRUE = /^(1|t|T|TRUE|true|True)$/

// The 802.1x Wi-Fi authentication methods, for which AMT gets no passphrase.
const IEEE8021X_WIFI_METHODS = [5, 7]

type Secret = DeviceCredentials | TLSCredentials | WifiCredentials | CertCredentials | CiraConfigSecrets

// "devices/<guid>" with exactly one non-empty segment after the prefix; the guid is returned as given.
function deviceGuid(path: string): string | null {
  const match = /^devices\/([^/]+)$/.exec(path)
  return match == null ? null : match[1]
}

// RPS's configuration secret paths: "<kind>/<record name>".
function configPath(path: string): { kind: string; name: string } | null {
  const match = /^(profiles|CIRAConfigs|Wireless|certs)\/([^/]+)$/.exec(path)
  return match == null ? null : { kind: match[1], name: match[2] }
}

function present(value: string | null | undefined): value is string {
  return typeof value === 'string' && value !== ''
}

export default class ConsoleSecretManagerService implements ISecretManagerService {
  logger: ILogger
  // Only its health check is used: Vault's sys/health is requested as the Vault provider requests it.
  vault: VaultService

  constructor(logger: ILogger) {
    this.logger = logger
    this.vault = new VaultService(logger)
  }

  async getSecretFromKey(path: string, key: string, tenantId?: string): Promise<string | null> {
    const secret = (await this.getSecretAtPath(path, tenantId)) as Record<string, unknown> | null
    const value = secret?.[key]
    return typeof value === 'string' && value !== '' ? value : null
  }

  async getSecretAtPath(path: string, tenantId?: string): Promise<Secret | null> {
    const guid = deviceGuid(path)
    if (guid != null) {
      return await (await consoleDevices()).getCredentials(guid)
    }
    if (path === MPS_CERTS_PATH) {
      return await this.mpsCerts()
    }
    const config = configPath(path)
    if (config == null) {
      this.logger.debug(`secret ${path} is ${NOT_AVAILABLE}`)
      return null
    }
    if (tenantId == null) {
      // Names are unique per tenant only: without the tenant the record cannot be told apart.
      throw new Error(`secret ${path} is read in console mode only with the tenant of its record`)
    }
    switch (config.kind) {
      case 'profiles':
        return await this.profilePasswords(config.name, tenantId)
      case 'CIRAConfigs':
        return await this.mpsPassword(config.name, tenantId)
      case 'Wireless':
        return await this.pskPassphrase(config.name, tenantId)
      default:
        return await this.domainCertificate(config.name, tenantId)
    }
  }

  async writeSecretWithObject(path: string, data: any, metadata?: SecretMetadata): Promise<any> {
    const guid = deviceGuid(path)
    if (guid == null) {
      throw new Error(NOT_AVAILABLE)
    }
    await (await consoleDevices()).setCredentials(guid, data as DeviceCredentials, metadata?.tenantId)
    // Callers treat null or a falsy result as a failed write; a failed write throws here instead.
    return true
  }

  // The hostname is not stored in console mode: Console's hostname column holds the device's IP address.
  async writeSecretMetadata(_path: string, _metadata: SecretMetadata): Promise<void> {}

  // The row is deleted together with the device, not with its secrets.
  async deleteSecretAtPath(path: string): Promise<boolean> {
    if (deviceGuid(path) == null) {
      throw new Error(NOT_AVAILABLE)
    }
    return true
  }

  // Vault's sys/health answer, which the health route reads (initialized, sealed), once the Console key is
  // also readable. Rejects when Vault does not answer healthy or the key cannot be read.
  async health(): Promise<any> {
    const status = await this.vault.health()
    await getConsoleKey()
    return status
  }

  // A password Console generates at random has no stored secret: null, and RPS generates one.
  private async profilePasswords(name: string, tenantId: string): Promise<DeviceCredentials | null> {
    const row = await this.firstRow<{
      amtPassword: string | null
      mebxPassword: string | null
      generateRandomPassword: boolean
      generateRandomMEBxPassword: boolean
    }>(
      `
    SELECT amt_password as "amtPassword", mebx_password as "mebxPassword",
      generate_random_password as "generateRandomPassword",
      generate_random_mebx_password as "generateRandomMEBxPassword"
    FROM profiles
    WHERE profile_name = $1 and tenant_id = $2`,
      [name, tenantId]
    )
    if (row == null) {
      return null
    }
    return {
      AMT_PASSWORD: row.generateRandomPassword ? null : await decryptConsoleColumn(row.amtPassword),
      MEBX_PASSWORD: row.generateRandomMEBxPassword ? null : await decryptConsoleColumn(row.mebxPassword)
    }
  }

  // null (RPS generates a random MPS password) unless the CIRA config has a static one.
  private async mpsPassword(name: string, tenantId: string): Promise<CiraConfigSecrets | null> {
    const row = await this.firstRow<{ password: string | null; generateRandomPassword: string | null }>(
      `
    SELECT password as "password", generate_random_password as "generateRandomPassword"
    FROM ciraconfigs
    WHERE cira_config_name = $1 and tenant_id = $2`,
      [name, tenantId]
    )
    if (row == null || (row.generateRandomPassword != null && GO_TRUE.test(row.generateRandomPassword))) {
      return null
    }
    const password = await decryptConsoleColumn(row.password)
    return password == null ? null : { MPS_PASSWORD: password }
  }

  // An 802.1x config has no passphrase: null replaces the row's ciphertext. A PSK config without one fails, so
  // nothing but a decrypted passphrase can reach AMT.
  private async pskPassphrase(name: string, tenantId: string): Promise<WifiCredentials> {
    const wifi = await (await this.db()).wirelessProfiles.getByName(name, tenantId)
    if (wifi == null) {
      // The caller has just read this row; without it here its ciphertext would stay in place as the passphrase.
      throw new RPSError(`Wireless profile ${name} not found in the Console database for tenant '${tenantId}'`)
    }
    if (IEEE8021X_WIFI_METHODS.includes(wifi.authenticationMethod)) {
      return { PSK_PASSPHRASE: null as unknown as string }
    }
    const passphrase = await decryptConsoleColumn(wifi.pskPassphrase)
    if (passphrase == null) {
      throw new RPSError(`Wireless profile ${name} has no PSK passphrase in the Console database`)
    }
    return { PSK_PASSPHRASE: passphrase }
  }

  // The PFX with its decrypted password ('' when Console stored an empty one). A domain whose row has no PFX was
  // saved by Console to its Vault entry certs/domains/[<tenant>/]<name>; with none there, null and a warning.
  private async domainCertificate(name: string, tenantId: string): Promise<CertCredentials | null> {
    const domain = await (await this.db()).domains.getByName(name, tenantId)
    if (domain == null) {
      return null
    }
    if (present(domain.provisioningCert)) {
      let password: string | null
      try {
        password = await decryptConsoleColumn(domain.provisioningCertPassword)
      } catch (error) {
        if (error instanceof ConsoleDecryptError) {
          error.message = `Domain ${name} (tenant '${tenantId}'): ${error.message}; re-save the domain's certificate in Console`
        }
        throw error
      }
      return { CERT: domain.provisioningCert, CERT_PASSWORD: password ?? '' }
    }
    const path = tenantId === '' ? `certs/domains/${name}` : `certs/domains/${tenantId}/${name}`
    let entry: Record<string, string> | null
    try {
      entry = await readConsoleVaultSecret(path)
    } catch (error) {
      if (!(error instanceof UnsafeVaultPathError)) {
        throw error
      }
      return this.noCertificate(name, tenantId, 'its name or tenant cannot form a Vault path')
    }
    if (entry == null || !present(entry.cert)) {
      return this.noCertificate(name, tenantId, `no certificate in the database or in Vault at ${path}`)
    }
    return { CERT: entry.cert, CERT_PASSWORD: entry.password ?? '' }
  }

  private noCertificate(name: string, tenantId: string, reason: string): null {
    this.logger.warn(`Domain ${name} (tenant '${tenantId}') has no provisioning certificate: ${reason}`)
    return null
  }

  // The database DbCreatorFactory returns: in console mode, the postgres provider on Console's database.
  private async db(): Promise<Awaited<ReturnType<DbCreatorFactory['getDb']>>> {
    return await new DbCreatorFactory().getDb()
  }

  private async firstRow<T>(text: string, params: string[]): Promise<T | null> {
    const result = await (await this.db()).query(text, params)
    return (result.rows[0] as T | undefined) ?? null
  }

  // The members of the MPSCerts entry that RPS reads (root_key and the first CA candidate of activation's
  // selectMpsRootCa), from Console's CIRA root: certs/root holds the certificate and its key as PEM, each kept only
  // when present. Untyped, as the Vault provider returns this entry.
  private async mpsCerts(): Promise<any> {
    const root = await readConsoleVaultSecret(CONSOLE_ROOT_CERT_SECRET)
    if (root == null) {
      return null
    }
    return {
      ...(present(root.key) ? { root_key: root.key } : {}),
      ...(present(root.cert) ? { web_tls_config: { ca: root.cert } } : {})
    }
  }
}
