/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Contract test: RPS's console-mode code against a real Console, PostgreSQL and Vault (run.sh starts them;
// README.md says what each test proves). Data goes in through one side and is read through the other:
// Console's REST API -> RPS's postgres tables (DbCreatorFactory in console mode) and RPS's console secrets
// provider, and RPS's devices table -> Console's API.
// Every test uses its own guid, names and tenant, so the suite can run again against the same stack.

import { randomBytes, randomUUID } from 'node:crypto'
import forge from 'node-forge'
import { afterAll, describe, expect, inject, it } from 'vitest'
import type PostgresDb from '../../src/data/postgres/index.js'
import { type ConsoleDevice, ConsoleDeviceTenantError } from '../../src/data/console/tables/devices.js'
import { DomainCredentialManager } from '../../src/DomainCredentialManager.js'
import { DbCreatorFactory } from '../../src/factories/DbCreatorFactory.js'
import { type DeviceCredentials } from '../../src/interfaces/ISecretManagerService.js'
import Logger from '../../src/Logger.js'
import { type ClientObject } from '../../src/models/RCS.Config.js'
import { NodeForge } from '../../src/NodeForge.js'
import ConsoleSecretManagerService from '../../src/secrets/console/index.js'
import { ensurePemCertificate } from '../../src/utils/certHelpers.js'
import { consoleKeyBytes } from '../../src/utils/consoleCrypto.js'
import { consoleDevices, finalCurrentMode, toConsoleDeviceInfo } from '../../src/utils/consoleDevice.js'
import { getConsoleKey } from '../../src/utils/consoleKey.js'
import { Environment } from '../../src/utils/Environment.js'

const consoleUrl = inject('consoleUrl')
// The database RPS itself uses in console mode (run.sh also sets RPS_CONSOLE_MODE=true): the postgres provider on
// RPS_CONNECTION_STRING, and Console's devices table over it. The secrets provider reads through the same database.
Environment.Config.console_mode = true
const db = (await new DbCreatorFactory().getDb()) as PostgresDb
const devices = await consoleDevices()
const secrets = new ConsoleSecretManagerService(new Logger('contract'))

afterAll(async () => {
  await db.pool.end()
})

const hex = (bytes = 4): string => randomBytes(bytes).toString('hex')
const newTenant = (): string => `ct-${hex()}`
// Meets Console's AMT password rules: 8-32 characters with a lower, an upper, a digit and one of !@#$%^&*.
const newPassword = (): string => `Aa1!${hex(6)}`

interface ApiResponse {
  status: number
  body: any
}

// One call to Console's REST API (auth is disabled in the compose file); the tenant goes in x-tenant-id.
async function api(method: string, path: string, tenantId: string, body?: unknown): Promise<ApiResponse> {
  const headers: Record<string, string> = { 'x-tenant-id': tenantId }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const rsp = await fetch(`${consoleUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await rsp.text()
  let parsed: unknown = text
  try {
    parsed = text === '' ? null : JSON.parse(text)
  } catch {
    // Not JSON: kept as text for the failure message.
  }
  return { status: rsp.status, body: parsed }
}

async function created(method: string, path: string, tenantId: string, body: unknown): Promise<any> {
  const rsp = await api(method, path, tenantId, body)
  expect(rsp.status, `${method} ${path}: ${JSON.stringify(rsp.body)}`).toBe(201)
  return rsp.body
}

// A self-signed PFX (base64 DER, 3DES as Console's PKCS#12 decoder reads it) whose CN is the suffix.
function newPfx(commonName: string, password: string): string {
  const keys = forge.pki.rsa.generateKeyPair(2048)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = `01${hex(8)}`
  cert.validity.notBefore = new Date(Date.now() - 60_000)
  cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 3600 * 1000)
  const subject = [{ name: 'commonName', value: commonName }]
  cert.setSubject(subject)
  cert.setIssuer(subject)
  cert.sign(keys.privateKey, forge.md.sha256.create())
  const pfx = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: '3des' })
  return forge.util.encode64(forge.asn1.toDer(pfx).getBytes())
}

// The mode and deviceInfo RPS's final device write sends after an ACM activation, built with RPS's own
// mapping from an RPS deviceInfo (features as a list, the UPID, lastUpdated as a Date).
const activatedClient = { status: { Components: { Activation: { Result: 'Success', Mode: 'ACM' } } } }
const currentMode = finalCurrentMode(activatedClient as unknown as ClientObject)
const upid = { csmeId: 'csme-contract', oemId: 'oem-contract', oemPlatformIdType: 'Binary' }
const deviceInfo = (): Record<string, unknown> =>
  toConsoleDeviceInfo({
    fwVersion: '16.1.25',
    fwBuild: '2050',
    fwSku: '16392',
    currentMode: '2',
    features: ['AMT Pro Corporate', 'KVM'],
    ipAddress: '192.168.1.20',
    upid,
    lastUpdated: new Date(),
    activatedAt: new Date()
  })

// The currentmode and discovered columns, which Console's device lists filter on, read from PostgreSQL.
async function modeColumns(guid: string): Promise<{ currentmode: string | null; discovered: boolean | null }> {
  const result = await db.query<{ currentmode: string | null; discovered: boolean | null }>(
    'SELECT currentmode, discovered FROM devices WHERE guid = $1',
    [guid]
  )
  return result.rows[0]
}

// A device row as RPS writes it before activation completes, plus the given fields.
async function upsertDevice(guid: string, tenantId: string, fields: Partial<ConsoleDevice> = {}): Promise<void> {
  await devices.upsert({
    guid,
    tenantId,
    hostname: '192.168.1.20',
    friendlyName: 'DESKTOP-OS',
    dnsSuffix: 'vprodemo.com',
    tags: [],
    mpsUsername: '',
    useTLS: false,
    allowSelfSigned: false,
    deviceInfo: deviceInfo(),
    currentMode,
    ...fields
  })
}

describe('RPS console mode against a real Console', () => {
  it('reads the encryption key Console wrote to Vault', async () => {
    expect(await getConsoleKey()).toStrictEqual(consoleKeyBytes(inject('encryptionKey')))
  })

  it('reads a CIRA config, a wireless config and a profile created through Console, and their secrets', async () => {
    const tenantId = newTenant()
    const cira = {
      configName: `cira-${hex()}`,
      mpsServerAddress: '192.168.1.10',
      mpsPort: 4433,
      username: `mps${hex()}`,
      password: newPassword(),
      commonName: '192.168.1.10',
      serverAddressFormat: 3,
      authMethod: 2,
      mpsRootCertificate: 'contract-root-certificate',
      proxyDetails: '',
      generateRandomPassword: false
    }
    const wifi = {
      profileName: `wifi-${hex()}`,
      authenticationMethod: 6,
      encryptionMethod: 4,
      ssid: `ssid-${hex()}`,
      pskPassphrase: `psk-${hex(8)}`,
      linkPolicy: [14, 16]
    }
    const profile = {
      profileName: `profile-${hex()}`,
      activation: 'acmactivate',
      amtPassword: newPassword(),
      mebxPassword: newPassword(),
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      ciraConfigName: cira.configName,
      tags: ['a', 'b'],
      dhcpEnabled: true,
      wifiConfigs: [{ profileName: wifi.profileName, priority: 1 }],
      tlsMode: 0,
      userConsent: 'None',
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true
    }
    await created('POST', '/api/v1/admin/ciraconfigs', tenantId, cira)
    await created('POST', '/api/v1/admin/wirelessconfigs', tenantId, wifi)
    await created('POST', '/api/v1/admin/profiles', tenantId, profile)

    const readCira = await db.ciraConfigs.getByName(cira.configName, tenantId)
    expect(readCira).toMatchObject({ configName: cira.configName, username: cira.username })
    expect(await secrets.getSecretAtPath(`CIRAConfigs/${cira.configName}`, tenantId)).toStrictEqual({
      MPS_PASSWORD: cira.password
    })
    const readWifi = await db.wirelessProfiles.getByName(wifi.profileName, tenantId)
    expect(readWifi).toMatchObject({ ssid: wifi.ssid, authenticationMethod: 6 })
    expect(await secrets.getSecretAtPath(`Wireless/${wifi.profileName}`, tenantId)).toStrictEqual({
      PSK_PASSPHRASE: wifi.pskPassphrase
    })
    const readProfile = await db.profiles.getByName(profile.profileName, tenantId)
    expect(readProfile).toMatchObject({
      tags: ['a', 'b'],
      ciraConfigName: cira.configName,
      wifiConfigs: [{ profileName: wifi.profileName, priority: 1 }],
      proxyConfigs: []
    })
    const profilePath = `profiles/${profile.profileName}`
    expect(await secrets.getSecretFromKey(profilePath, 'AMT_PASSWORD', tenantId)).toBe(profile.amtPassword)
    expect(await secrets.getSecretFromKey(profilePath, 'MEBX_PASSWORD', tenantId)).toBe(profile.mebxPassword)

    // Another tenant never reads these records, through the tables or the secrets provider.
    const otherTenant = newTenant()
    expect(await db.profiles.getByName(profile.profileName, otherTenant)).toBeNull()
    expect(await secrets.getSecretFromKey(profilePath, 'AMT_PASSWORD', otherTenant)).toBeNull()
    expect(await secrets.getSecretAtPath(`CIRAConfigs/${cira.configName}`, otherTenant)).toBeNull()
    await expect(secrets.getSecretAtPath(`Wireless/${wifi.profileName}`, otherTenant)).rejects.toThrow(/not found/)
  })

  it('answers no MPS password for a CIRA config created with password generation on', async () => {
    const tenantId = newTenant()
    const cira = {
      configName: `cira-${hex()}`,
      mpsServerAddress: '192.168.1.10',
      mpsPort: 4433,
      username: `mps${hex()}`,
      commonName: '192.168.1.10',
      serverAddressFormat: 3,
      authMethod: 2,
      mpsRootCertificate: 'contract-root-certificate',
      proxyDetails: '',
      generateRandomPassword: true
    }
    await created('POST', '/api/v1/admin/ciraconfigs', tenantId, cira)

    const readCira = await db.ciraConfigs.getByName(cira.configName, tenantId)
    expect(readCira).toMatchObject({ username: cira.username })
    expect(await secrets.getSecretAtPath(`CIRAConfigs/${cira.configName}`, tenantId)).toBeNull()
  })

  it('reads a profile created through Console with tags [] as []', async () => {
    const tenantId = newTenant()
    const profile = {
      profileName: `profile-${hex()}`,
      activation: 'ccmactivate',
      amtPassword: newPassword(),
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      tags: [],
      dhcpEnabled: true,
      tlsMode: 0
    }
    await created('POST', '/api/v1/admin/profiles', tenantId, profile)
    expect((await db.profiles.getByName(profile.profileName, tenantId))?.tags).toStrictEqual([])
  })

  // The postgres profile query joins profiles_proxyconfigs; Console must have the proxy tables for it to run.
  it('reads a profile created through Console with no wireless config and no proxy', async () => {
    const tenantId = newTenant()
    const profile = {
      profileName: `profile-${hex()}`,
      activation: 'ccmactivate',
      amtPassword: newPassword(),
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      tags: ['x'],
      dhcpEnabled: true,
      tlsMode: 0
    }
    await created('POST', '/api/v1/admin/profiles', tenantId, profile)
    expect(await db.profiles.getByName(profile.profileName, tenantId)).toMatchObject({
      profileName: profile.profileName,
      activation: 'ccmactivate',
      tags: ['x'],
      wifiConfigs: [],
      proxyConfigs: []
    })
  })

  it('answers no secret where Console leaves one unset: random AMT and MEBx passwords, an 802.1X Wi-Fi PSK', async () => {
    const tenantId = newTenant()
    const ieee8021x = {
      profileName: `ieee${hex()}`,
      authenticationProtocol: 0,
      pxeTimeout: 120,
      wiredInterface: false
    }
    const wifi = {
      profileName: `wifi-${hex()}`,
      authenticationMethod: 7,
      encryptionMethod: 4,
      ssid: `ssid-${hex()}`,
      linkPolicy: [14],
      ieee8021xProfileName: ieee8021x.profileName
    }
    const profile = {
      profileName: `profile-${hex()}`,
      activation: 'acmactivate',
      generateRandomPassword: true,
      generateRandomMEBxPassword: true,
      tags: [],
      dhcpEnabled: true,
      wifiConfigs: [{ profileName: wifi.profileName, priority: 1 }],
      tlsMode: 0,
      userConsent: 'None'
    }
    await created('POST', '/api/v1/admin/ieee8021xconfigs', tenantId, ieee8021x)
    await created('POST', '/api/v1/admin/wirelessconfigs', tenantId, wifi)
    await created('POST', '/api/v1/admin/profiles', tenantId, profile)

    const readIeee8021x = await db.ieee8021xProfiles.getByName(ieee8021x.profileName, tenantId)
    expect(readIeee8021x).toMatchObject({ profileName: ieee8021x.profileName, authenticationProtocol: 0 })
    const readWifi = await db.wirelessProfiles.getByName(wifi.profileName, tenantId)
    expect(readWifi).toMatchObject({ ssid: wifi.ssid, ieee8021xProfileName: ieee8021x.profileName })
    expect(await secrets.getSecretAtPath(`Wireless/${wifi.profileName}`, tenantId)).toStrictEqual({
      PSK_PASSPHRASE: null
    })
    const readProfile = await db.profiles.getByName(profile.profileName, tenantId)
    expect(readProfile).toMatchObject({ generateRandomPassword: true, generateRandomMEBxPassword: true })
    expect(await secrets.getSecretAtPath(`profiles/${profile.profileName}`, tenantId)).toStrictEqual({
      AMT_PASSWORD: null,
      MEBX_PASSWORD: null
    })
  })

  it('reads a domain created through Console with its PFX and password, as activation reads it', async () => {
    const tenantId = newTenant()
    const suffix = `d${hex()}.contract.test`
    const password = `pfx-${hex(6)}`
    const pfx = newPfx(suffix, password)
    const name = `domain-${hex()}`
    await created('POST', '/api/v1/admin/domains', tenantId, {
      profileName: name,
      domainSuffix: suffix,
      provisioningCert: pfx,
      provisioningCertStorageFormat: 'string',
      provisioningCertPassword: password
    })

    // Activation's path: the device's FQDN, matched by suffix, then the certificate through the secrets provider.
    const manager = new DomainCredentialManager(new Logger('contract'), db.domains, secrets)
    const domain = await manager.getProvisioningCert(`host.${suffix}`, tenantId)
    expect(domain?.profileName).toBe(name)
    expect(domain?.provisioningCertPassword).toBe(password)
    expect(Buffer.from(domain?.provisioningCert ?? '', 'base64')).toStrictEqual(Buffer.from(pfx, 'base64'))
    expect(await manager.getProvisioningCert(`host.${suffix}`, newTenant())).toBeNull()
  })

  it("shows a device RPS upserted in Console's get and list endpoints", async () => {
    const tenantId = newTenant()
    const guid = randomUUID()
    await upsertDevice(guid, tenantId, { tags: ['x', 'y'], mpsUsername: '' })

    const rsp = await api('GET', `/api/v1/devices/${guid}`, tenantId)
    expect(rsp.status).toBe(200)
    expect(rsp.body).toMatchObject({ guid, hostname: '192.168.1.20', tags: ['x', 'y'], mpsusername: '' })
    expect(rsp.body.deviceInfo).toMatchObject({
      discovered: false,
      currentMode: 'admin control mode',
      features: 'AMT Pro Corporate, KVM',
      upid
    })
    expect(Number.isNaN(Date.parse(rsp.body.deviceInfo.lastSynced))).toBe(false)
    expect(await modeColumns(guid)).toStrictEqual({ currentmode: 'admin control mode', discovered: false })
    const list = await api('GET', '/api/v1/devices', tenantId)
    expect(list.status).toBe(200)
    expect(list.body.map((device: { guid: string }) => device.guid)).toContain(guid)
  })

  it('shows the CIRA username of a row written the way a CIRA activation writes it', async () => {
    const tenantId = newTenant()
    const guid = randomUUID()
    const mpsUsername = `mps${hex()}`
    await upsertDevice(guid, tenantId, { mpsUsername })
    await devices.setCredentials(
      guid,
      { AMT_PASSWORD: newPassword(), MEBX_PASSWORD: newPassword(), MPS_PASSWORD: newPassword() } as DeviceCredentials,
      tenantId
    )

    const rsp = await api('GET', `/api/v1/devices/${guid}`, tenantId)
    expect(rsp.status).toBe(200)
    expect(rsp.body.mpsusername).toBe(mpsUsername)
  })

  it('keeps every password, pending value and the TLS certificate after a Console PATCH of friendlyName', async () => {
    const tenantId = newTenant()
    const guid = randomUUID()
    const credentials = {
      AMT_PASSWORD: newPassword(),
      MEBX_PASSWORD: newPassword(),
      MPS_PASSWORD: newPassword(),
      PENDING_AMT_PASSWORD: newPassword(),
      PENDING_MEBX_PASSWORD: newPassword(),
      TLS_ISSUED_CERTIFICATE: `-----BEGIN CERTIFICATE-----\n${hex(24)}\n-----END CERTIFICATE-----`
    } as DeviceCredentials
    await upsertDevice(guid, tenantId)
    await devices.setCredentials(guid, credentials, tenantId)

    // Console's PATCH decrypts the password, MPS password and MEBx password columns RPS wrote and encrypts
    // them again, so a 200 means Console decrypted RPS's MPS password as its CIRA login does. Console's API
    // never returns a password, so the values are read back through RPS.
    const rsp = await api('PATCH', '/api/v1/devices', tenantId, { guid, friendlyName: 'renamed-in-console' })
    expect(rsp.status, JSON.stringify(rsp.body)).toBe(200)
    expect((await api('GET', `/api/v1/devices/${guid}`, tenantId)).body.friendlyName).toBe('renamed-in-console')
    expect(await devices.getCredentials(guid)).toStrictEqual(credentials)
    expect(await modeColumns(guid)).toStrictEqual({ currentmode: 'admin control mode', discovered: false })
  })

  it('has the three new columns, and a Console password change keeps the pending values RPS wrote', async () => {
    const columns = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
    WHERE table_name = 'devices' AND column_name = ANY($1) ORDER BY column_name`,
      [[
          'pendingmebxpassword',
          'pendingpassword',
          'tlsissuedcert'
        ]]
    )
    expect(columns.rows.map((row) => row.column_name)).toStrictEqual([
      'pendingmebxpassword',
      'pendingpassword',
      'tlsissuedcert'
    ])

    const tenantId = newTenant()
    const guid = randomUUID()
    const pending = {
      PENDING_AMT_PASSWORD: newPassword(),
      TLS_ISSUED_CERTIFICATE: `-----BEGIN CERTIFICATE-----\n${hex(24)}\n-----END CERTIFICATE-----`
    }
    await upsertDevice(guid, tenantId)
    await devices.setCredentials(guid, { AMT_PASSWORD: newPassword(), ...pending } as DeviceCredentials, tenantId)

    const consolePassword = newPassword()
    const rsp = await api('PATCH', '/api/v1/devices', tenantId, { guid, password: consolePassword })
    expect(rsp.status, JSON.stringify(rsp.body)).toBe(200)
    expect(await devices.getCredentials(guid)).toStrictEqual({ AMT_PASSWORD: consolePassword, ...pending })
  })

  it('keeps the fields of a device created through Console that an RPS upsert does not send', async () => {
    const tenantId = newTenant()
    const guid = randomUUID()
    const amtPassword = newPassword()
    const serialNumber = `SN-${hex()}`
    await created('POST', '/api/v1/devices', tenantId, {
      guid,
      hostname: '10.0.0.5',
      friendlyName: 'created-by-rpc-go',
      tags: ['c'],
      mpsusername: '',
      username: 'admin',
      password: amtPassword,
      useTLS: false,
      allowSelfSigned: false,
      deviceInfo: {
        fwVersion: '15.0.0',
        fwBuild: '1000',
        fwSku: '16392',
        currentMode: 'client control mode',
        features: 'AMT Pro Corporate',
        ipAddress: '10.0.0.5',
        osName: 'Ubuntu',
        serialNumber,
        cpuModel: 'Contract CPU'
      }
    })

    await devices.upsert({ guid, tenantId, hostname: '192.168.1.20', deviceInfo: deviceInfo() })

    const rsp = await api('GET', `/api/v1/devices/${guid}`, tenantId)
    expect(rsp.status).toBe(200)
    expect(rsp.body).toMatchObject({ hostname: '192.168.1.20', friendlyName: 'created-by-rpc-go', tags: ['c'] })
    expect(rsp.body.deviceInfo).toMatchObject({
      fwVersion: '16.1.25',
      fwBuild: '2050',
      currentMode: 'admin control mode',
      features: 'AMT Pro Corporate, KVM',
      ipAddress: '192.168.1.20',
      osName: 'Ubuntu',
      serialNumber,
      cpuModel: 'Contract CPU'
    })
    expect((await devices.getCredentials(guid))?.AMT_PASSWORD).toBe(amtPassword)
  })

  it("reads Console's CIRA root through RPS's secrets provider as a certificate and its matching key", async () => {
    const mpsCerts = (await secrets.getSecretAtPath('MPSCerts')) as any
    expect(mpsCerts?.root_key).toEqual(expect.any(String))
    expect(mpsCerts?.web_tls_config?.ca).toEqual(expect.any(String))

    // The parsers RPS's activation (root key) and TLS configuration (root certificate) use.
    const nodeForge = new NodeForge()
    const key = nodeForge.privateKeyFromPem(mpsCerts.root_key) as forge.pki.rsa.PrivateKey
    const cert = nodeForge.certificateFromPem(ensurePemCertificate(mpsCerts.web_tls_config.ca))
    const publicKey = cert.publicKey as forge.pki.rsa.PublicKey
    expect(publicKey.n.equals(key.n)).toBe(true)
    expect(publicKey.e.equals(key.e)).toBe(true)
  })

  it('refuses an upsert of a device of tenant t1 under tenant t2 and leaves the row unchanged', async () => {
    const guid = randomUUID()
    await upsertDevice(guid, 't1', { hostname: '192.168.1.21' })
    const before = await devices.getByGuid(guid)

    await expect(upsertDevice(guid, 't2', { hostname: '192.168.1.22' })).rejects.toBeInstanceOf(
      ConsoleDeviceTenantError
    )
    expect(await devices.getByGuid(guid)).toStrictEqual(before)
    expect((await api('GET', `/api/v1/devices/${guid}`, 't1')).body.hostname).toBe('192.168.1.21')
    expect((await api('GET', `/api/v1/devices/${guid}`, 't2')).status).toBe(404)
  })

  it('deletes the row, after which Console answers 404 for the guid', async () => {
    const tenantId = newTenant()
    const guid = randomUUID()
    await upsertDevice(guid, tenantId)
    expect((await api('GET', `/api/v1/devices/${guid}`, tenantId)).status).toBe(200)

    expect(await devices.delete(guid, tenantId)).toBe(true)
    expect((await api('GET', `/api/v1/devices/${guid}`, tenantId)).status).toBe(404)
    expect(await devices.getByGuid(guid)).toBeNull()
  })

  // Console's device identity and lifecycle (console:internal/usecase/devices/repo.go Insert, Update, Delete,
  // restoreDeleted; the compose file turns soft delete on).
  describe("Console's device identity and soft delete", () => {
    // google/uuid's String() of a v4 uuid, and entity.Timestamp's RFC 3339 UTC with nine fraction digits.
    const CONSOLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    const CONSOLE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{9}Z$/
    const getDevice = async (guid: string, tenantId: string): Promise<ApiResponse> =>
      await api('GET', `/api/v1/devices/${guid}`, tenantId)
    const listed = async (guid: string, tenantId: string): Promise<boolean> => {
      const list = await api('GET', '/api/v1/devices', tenantId)
      expect(list.status).toBe(200)
      return list.body.some((device: { guid: string }) => device.guid === guid)
    }
    // RPS's registration of a device: the credential save before Setup, then the device write.
    const register = async (guid: string, tenantId: string): Promise<void> => {
      await devices.setCredentials(guid, { AMT_PASSWORD: newPassword() } as DeviceCredentials, tenantId)
      await upsertDevice(guid, tenantId)
    }

    it('shows a device RPS inserts with an id, createdDate and lastUpdated of the form Console writes', async () => {
      const tenantId = newTenant()
      const guid = randomUUID()
      await register(guid, tenantId)
      const rsp = await getDevice(guid, tenantId)
      expect(rsp.status).toBe(200)
      expect(rsp.body.id).toMatch(CONSOLE_ID)
      expect(rsp.body.createdDate).toMatch(CONSOLE_TIME)
      expect(rsp.body.lastUpdated).toMatch(CONSOLE_TIME)
      expect(rsp.body.lastUpdated >= rsp.body.createdDate).toBe(true)
      expect(rsp.body.connectionType).toBe('Direct')
    })

    it('refreshes lastUpdated on an RPS edit and keeps the id and createdDate', async () => {
      const tenantId = newTenant()
      const guid = randomUUID()
      await register(guid, tenantId)
      const before = (await getDevice(guid, tenantId)).body
      await new Promise((resolve) => setTimeout(resolve, 5))
      await devices.update(guid, tenantId, { friendlyName: 'renamed-by-rps', mpsUsername: `mps${hex()}` })
      const after = (await getDevice(guid, tenantId)).body
      expect(after).toMatchObject({ id: before.id, createdDate: before.createdDate, connectionType: 'CIRA' })
      expect(after.lastUpdated > before.lastUpdated).toBe(true)
    })

    it('treats a device deleted through Console as no device, and restores it with its id when RPS registers it', async () => {
      const tenantId = newTenant()
      const guid = randomUUID()
      await register(guid, tenantId)
      const before = (await getDevice(guid, tenantId)).body

      const deleted = await api('DELETE', `/api/v1/devices/${guid}`, tenantId)
      expect(deleted.status, JSON.stringify(deleted.body)).toBe(204)
      expect((await getDevice(guid, tenantId)).status).toBe(404)
      expect(await listed(guid, tenantId)).toBe(false)
      // The row is still there, flagged: Console soft-deleted it.
      const flagged = await db.query<{ isdeleted: boolean }>('SELECT isdeleted FROM devices WHERE guid = $1', [guid])
      expect(flagged.rows).toStrictEqual([{ isdeleted: true }])
      expect(await devices.getByGuid(guid)).toBeNull()
      expect(await devices.getCredentials(guid)).toBeNull()

      await register(guid, tenantId)
      const restored = await getDevice(guid, tenantId)
      expect(restored.status).toBe(200)
      expect(restored.body).toMatchObject({ id: before.id, createdDate: before.createdDate })
      expect(await listed(guid, tenantId)).toBe(true)
      expect((await devices.getByGuid(guid))?.tenantId).toBe(tenantId)
    })

    it('refuses, as Console does, a guid another tenant deleted', async () => {
      const owner = newTenant()
      const other = newTenant()
      const guid = randomUUID()
      await register(guid, owner)
      expect((await api('DELETE', `/api/v1/devices/${guid}`, owner)).status).toBe(204)

      const consoleAdd = await api('POST', '/api/v1/devices', other, {
        guid,
        hostname: '10.0.0.5',
        username: 'admin',
        password: newPassword(),
        useTLS: false,
        allowSelfSigned: false
      })
      expect(consoleAdd.status).not.toBe(201)
      await expect(upsertDevice(guid, other)).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
      await expect(
        devices.setCredentials(guid, { AMT_PASSWORD: newPassword() } as DeviceCredentials, other)
      ).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
      expect((await getDevice(guid, other)).status).toBe(404)
    })
  })
})
