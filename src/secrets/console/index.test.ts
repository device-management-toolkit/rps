/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi, type MockInstance } from 'vitest'
import { type ILogger } from '../../interfaces/ILogger.js'
import { type DeviceCredentials } from '../../interfaces/ISecretManagerService.js'
import { config } from '../../test/helper/Config.js'
import { Environment } from '../../utils/Environment.js'
import { ConsoleDecryptError, consoleEncrypt } from '../../utils/consoleCrypto.js'
import PostgresDb from '../../data/postgres/index.js'
import { DbCreatorFactory } from '../../factories/DbCreatorFactory.js'
import Logger from '../../Logger.js'
import ConsoleSecretManagerService from './index.js'

const consoleKeyMock = vi.hoisted(() => ({ getConsoleKey: vi.fn(), readConsoleVaultSecret: vi.fn() }))
vi.mock('../../utils/consoleKey.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/consoleKey.js')>()),
  ...consoleKeyMock
}))
const { UnsafeVaultPathError } = await import('../../utils/consoleKey.js')

const devicesTable = vi.hoisted(() => ({
  getByGuid: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  setCredentials: vi.fn(),
  getCredentials: vi.fn(),
  clearCira: vi.fn(),
  delete: vi.fn()
}))
const consoleDeviceMock = vi.hoisted(() => ({ consoleDevices: vi.fn() }))
vi.mock('../../utils/consoleDevice.js', () => consoleDeviceMock)

const GUID = '4C4C4544-0045-4410-8030-B7C04F4C4D32'
const CREDENTIALS: DeviceCredentials = {
  AMT_PASSWORD: 'AmtP@ss1',
  MEBX_PASSWORD: 'MebxP@ss1',
  MPS_PASSWORD: 'MpsP@ss1',
  TLS_ISSUED_CERTIFICATE: '-----BEGIN CERTIFICATE-----\nMIIleaf\n-----END CERTIFICATE-----'
}
const ROOT_CERT = '-----BEGIN CERTIFICATE-----\nMIIroot\n-----END CERTIFICATE-----\n'
const ROOT_KEY = '-----BEGIN RSA PRIVATE KEY-----\nMIIkey\n-----END RSA PRIVATE KEY-----\n'
// Paths Console has no secret for: read as absent.
const OTHER_PATHS = [
  'TLS/acm-r1',
  '8021x/ieee1',
  'keys',
  'profiles',
  'certs/domains/t1/corp',
  'devices',
  'devices/',
  `devices/${GUID}/extra`,
  `devices//${GUID}`
]
// RPS's configuration secret paths, answered from Console's configuration tables.
const CONFIG_PATHS = [
  'profiles/acm-r1',
  'CIRAConfigs/cira1',
  'Wireless/office',
  'certs/example.com'
]

function stubLogger(): ILogger {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), verbose: vi.fn(), silly: vi.fn() }
}

function loggedArgs(logger: ILogger): unknown[] {
  return Object.values(logger).flatMap((fn: MockInstance) => fn.mock.calls.flat())
}

// Every secret value the tests hand to the provider: each password, the TLS certificate body, the root key body.
const SECRET_VALUES = [
  'AmtP@ss1',
  'MebxP@ss1',
  'MpsP@ss1',
  'MIIleaf',
  'MIIkey'
]

// Everything the logger received at any level, serialized, contains none of the secret values.
function expectNoSecretLogged(logger: ILogger): void {
  const logged = JSON.stringify(loggedArgs(logger))
  for (const secret of SECRET_VALUES) {
    expect(logged).not.toContain(secret)
  }
}

describe('console secrets provider', () => {
  let logger: ILogger
  let provider: ConsoleSecretManagerService

  beforeEach(() => {
    Environment.Config = { ...config, console_mode: true }
    consoleDeviceMock.consoleDevices.mockResolvedValue(devicesTable)
    consoleKeyMock.getConsoleKey.mockResolvedValue(Buffer.alloc(32))
    logger = stubLogger()
    provider = new ConsoleSecretManagerService(logger)
  })
  afterEach(() => {
    vi.resetAllMocks()
    vi.restoreAllMocks()
    Environment.Config = config
  })

  describe('devices/<guid>', () => {
    it('getSecretAtPath returns the credentials of the row, looked up by the guid as given', async () => {
      devicesTable.getCredentials.mockResolvedValue(CREDENTIALS)
      expect(await provider.getSecretAtPath(`devices/${GUID}`)).toEqual(CREDENTIALS)
      expect(devicesTable.getCredentials).toHaveBeenCalledWith(GUID)
      expectNoSecretLogged(logger)
    })

    it('getSecretAtPath returns null when no row matches', async () => {
      devicesTable.getCredentials.mockResolvedValue(null)
      expect(await provider.getSecretAtPath(`devices/${GUID}`)).toBeNull()
    })

    it('getSecretFromKey returns one field of the credentials', async () => {
      devicesTable.getCredentials.mockResolvedValue(CREDENTIALS)
      expect(await provider.getSecretFromKey(`devices/${GUID}`, 'MEBX_PASSWORD')).toBe('MebxP@ss1')
      expect(devicesTable.getCredentials).toHaveBeenCalledWith(GUID)
      expectNoSecretLogged(logger)
    })

    it('getSecretFromKey returns null for an absent field and for a missing row', async () => {
      devicesTable.getCredentials.mockResolvedValueOnce({ AMT_PASSWORD: 'AmtP@ss1' })
      expect(await provider.getSecretFromKey(`devices/${GUID}`, 'MPS_PASSWORD')).toBeNull()
      devicesTable.getCredentials.mockResolvedValueOnce(null)
      expect(await provider.getSecretFromKey(`devices/${GUID}`, 'AMT_PASSWORD')).toBeNull()
    })

    it('writeSecretWithObject sets the credentials with the tenant from the metadata', async () => {
      const written = await provider.writeSecretWithObject(`devices/${GUID}`, CREDENTIALS, {
        hostname: 'h',
        tenantId: 't'
      })
      expect(devicesTable.setCredentials).toHaveBeenCalledWith(GUID, CREDENTIALS, 't')
      expect(devicesTable.setCredentials).toHaveBeenCalledTimes(1)
      // callers treat a null or falsy result as a failed write
      expect(written).toBeTruthy()
      expectNoSecretLogged(logger)
    })

    it('writeSecretWithObject passes no tenant without metadata or without a tenant in it', async () => {
      await provider.writeSecretWithObject(`devices/${GUID}`, CREDENTIALS)
      await provider.writeSecretWithObject(`devices/${GUID}`, CREDENTIALS, { hostname: 'h' })
      expect(devicesTable.setCredentials.mock.calls).toEqual([
        [
          GUID,
          CREDENTIALS,
          undefined
        ],
        [
          GUID,
          CREDENTIALS,
          undefined
        ]
      ])
    })

    it('deleteSecretAtPath resolves true without touching the row', async () => {
      expect(await provider.deleteSecretAtPath(`devices/${GUID}`)).toBe(true)
      expect(consoleDeviceMock.consoleDevices).not.toHaveBeenCalled()
      for (const method of Object.values(devicesTable)) {
        expect(method).not.toHaveBeenCalled()
      }
    })

    it('writeSecretMetadata does nothing', async () => {
      await expect(provider.writeSecretMetadata(`devices/${GUID}`, { hostname: 'h' })).resolves.toBeUndefined()
      expect(consoleDeviceMock.consoleDevices).not.toHaveBeenCalled()
      expect(consoleKeyMock.readConsoleVaultSecret).not.toHaveBeenCalled()
    })

    it.each([
      ['getSecretAtPath', async (p: ConsoleSecretManagerService) => await p.getSecretAtPath(`devices/${GUID}`)],
      [
        'getSecretFromKey',
        async (p: ConsoleSecretManagerService) => await p.getSecretFromKey(`devices/${GUID}`, 'AMT_PASSWORD')
      ]
    ])('%s passes an error from the devices table on unchanged and logs neither it nor a secret', async (_, call) => {
      const failure = new Error('Console device row cannot be decrypted')
      devicesTable.getCredentials.mockRejectedValue(failure)
      await expect(call(provider)).rejects.toBe(failure)
      expect(loggedArgs(logger)).not.toContain(failure)
    })

    it('writeSecretWithObject passes an error from the devices table on unchanged and logs no secret', async () => {
      const failure = new Error('Console device belongs to another tenant')
      devicesTable.setCredentials.mockRejectedValue(failure)
      await expect(provider.writeSecretWithObject(`devices/${GUID}`, CREDENTIALS, { tenantId: 't' })).rejects.toBe(
        failure
      )
      const logged = loggedArgs(logger)
      expect(logged).not.toContain(failure)
      expect(JSON.stringify(logged)).not.toMatch(/P@ss1|MIIleaf/)
    })

    it('passes an error from the accessor on unchanged', async () => {
      const failure = new Error('The devices table is only available from the console database provider')
      consoleDeviceMock.consoleDevices.mockRejectedValue(failure)
      await expect(provider.getSecretAtPath(`devices/${GUID}`)).rejects.toBe(failure)
      await expect(provider.writeSecretWithObject(`devices/${GUID}`, CREDENTIALS)).rejects.toBe(failure)
    })
  })

  describe('MPSCerts', () => {
    it('builds the MPSCerts object from certs/root: root_key from key, web_tls_config.ca from cert', async () => {
      consoleKeyMock.readConsoleVaultSecret.mockResolvedValue({ cert: ROOT_CERT, key: ROOT_KEY })
      expect(await provider.getSecretAtPath('MPSCerts')).toEqual({
        root_key: ROOT_KEY,
        web_tls_config: { ca: ROOT_CERT }
      })
      expect(consoleKeyMock.readConsoleVaultSecret).toHaveBeenCalledWith('certs/root')
      expect(consoleDeviceMock.consoleDevices).not.toHaveBeenCalled()
      expectNoSecretLogged(logger)
    })

    it('returns null when Console has no certs/root entry', async () => {
      consoleKeyMock.readConsoleVaultSecret.mockResolvedValue(null)
      expect(await provider.getSecretAtPath('MPSCerts')).toBeNull()
    })

    it.each([
      [{ cert: ROOT_CERT }, { web_tls_config: { ca: ROOT_CERT } }],
      [{ key: ROOT_KEY, cert: '' }, { root_key: ROOT_KEY }],
      [{}, {}]
    ])('returns only what certs/root holds: %j', async (stored, expected) => {
      consoleKeyMock.readConsoleVaultSecret.mockResolvedValue(stored)
      expect(await provider.getSecretAtPath('MPSCerts')).toEqual(expected)
    })

    it('getSecretFromKey returns root_key from certs/root', async () => {
      consoleKeyMock.readConsoleVaultSecret.mockResolvedValue({ cert: ROOT_CERT, key: ROOT_KEY })
      expect(await provider.getSecretFromKey('MPSCerts', 'root_key')).toBe(ROOT_KEY)
      expectNoSecretLogged(logger)
    })

    it('passes an error from the Vault read on unchanged', async () => {
      const failure = new Error('Reading Vault secret secret/data/certs/root failed: connect ECONNREFUSED')
      consoleKeyMock.readConsoleVaultSecret.mockRejectedValue(failure)
      await expect(provider.getSecretAtPath('MPSCerts')).rejects.toBe(failure)
      expect(loggedArgs(logger)).not.toContain(failure)
    })
  })

  // RPS's existing secret paths for its configuration, answered from Console's encrypted columns. The fake
  // database holds rows per table, name and tenant and answers a query only for the name and tenant it is given.
  describe('configuration secrets', () => {
    const KEY = Buffer.alloc(32)
    const OTHER_KEY = Buffer.alloc(32, 9)
    type Rows = Record<string, Record<string, unknown>>
    let tables: Record<'profiles' | 'ciraconfigs' | 'wirelessconfigs' | 'domains', Rows>
    let querySpy: MockInstance
    let warnSpy: MockInstance

    const put = (table: keyof typeof tables, name: string, tenantId: string, row: Record<string, unknown>): void => {
      tables[table][`${name}|${tenantId}`] = { tenantId, ...row }
    }

    beforeEach(() => {
      tables = { profiles: {}, ciraconfigs: {}, wirelessconfigs: {}, domains: {} }
      // PostgresDb's constructor logs its SSL setup; keep that line out of the test output.
      vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
      const db = new PostgresDb('')
      querySpy = vi.spyOn(db, 'query').mockImplementation(async (sql: string, params: unknown[]) => {
        const table = (Object.keys(tables) as (keyof typeof tables)[]).find((t) => new RegExp(`FROM ${t}\\b`).test(sql))
        const rowsOf = table == null ? [] : Object.entries(tables[table])
        // As PostgreSQL would: the tenant restricts the rows only when the statement filters on it. A statement
        // without the filter matches the name in every tenant, so the cross-tenant tests catch it.
        const tenantFiltered = sql.toLowerCase().includes('tenant_id = $2')
        const rows = rowsOf
          .filter(([key]) => {
            const [name, tenantId] = key.split('|')
            return name === params[0] && (!tenantFiltered || tenantId === params[1])
          })
          .map(([, row]) => row)
        return { rows, rowCount: rows.length } as any
      })
      vi.spyOn(DbCreatorFactory.prototype, 'getDb').mockResolvedValue(db)
      warnSpy = logger.warn as unknown as MockInstance
      consoleKeyMock.getConsoleKey.mockResolvedValue(KEY)
    })

    it.each(CONFIG_PATHS)('%s is never read without a tenant', async (path) => {
      await expect(provider.getSecretAtPath(path)).rejects.toThrow(/tenant/)
      await expect(provider.getSecretFromKey(path, 'AMT_PASSWORD')).rejects.toThrow(/tenant/)
      expect(querySpy).not.toHaveBeenCalled()
    })

    describe('profiles/<name>', () => {
      const profile = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
        amtPassword: consoleEncrypt('AmtP@ss1', KEY),
        mebxPassword: consoleEncrypt('MebxP@ss1', KEY),
        generateRandomPassword: false,
        generateRandomMEBxPassword: false,
        ...overrides
      })

      it('answers the AMT and MEBx passwords of the profile of the given tenant', async () => {
        put('profiles', 'acm-r1', 't1', profile())
        put('profiles', 'acm-r1', 't2', profile({ amtPassword: consoleEncrypt('OtherTenant1', KEY) }))
        expect(await provider.getSecretFromKey('profiles/acm-r1', 'AMT_PASSWORD', 't1')).toBe('AmtP@ss1')
        expect(await provider.getSecretFromKey('profiles/acm-r1', 'MEBX_PASSWORD', 't1')).toBe('MebxP@ss1')
        expect(await provider.getSecretFromKey('profiles/acm-r1', 'AMT_PASSWORD', 't2')).toBe('OtherTenant1')
        expect(await provider.getSecretFromKey('profiles/acm-r1', 'AMT_PASSWORD', 't3')).toBeNull()
        expectNoSecretLogged(logger)
      })

      it('answers null for a password Console generates at random', async () => {
        put('profiles', 'p', 't1', profile({ generateRandomPassword: true, generateRandomMEBxPassword: true }))
        expect(await provider.getSecretAtPath('profiles/p', 't1')).toEqual({ AMT_PASSWORD: null, MEBX_PASSWORD: null })
      })

      it.each([
        ['the ciphertext of an empty string', consoleEncrypt('', KEY)],
        ['NULL', null],
        ['an empty string', '']
      ])('answers null for a password stored as %s', async (_name, stored) => {
        put('profiles', 'p', 't1', profile({ amtPassword: stored, mebxPassword: stored }))
        expect(await provider.getSecretAtPath('profiles/p', 't1')).toEqual({ AMT_PASSWORD: null, MEBX_PASSWORD: null })
      })

      it('fails with ConsoleDecryptError for a password that does not decrypt', async () => {
        put('profiles', 'p', 't1', profile({ amtPassword: consoleEncrypt('AmtP@ss1', OTHER_KEY) }))
        await expect(provider.getSecretFromKey('profiles/p', 'AMT_PASSWORD', 't1')).rejects.toBeInstanceOf(
          ConsoleDecryptError
        )
      })
    })

    describe('CIRAConfigs/<name>', () => {
      const cira = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
        password: consoleEncrypt('MpsP@ss1', KEY),
        generateRandomPassword: 'false',
        ...overrides
      })

      it('answers the static MPS password of the CIRA config of the given tenant', async () => {
        put('ciraconfigs', 'cira1', 't1', cira())
        expect(await provider.getSecretAtPath('CIRAConfigs/cira1', 't1')).toEqual({ MPS_PASSWORD: 'MpsP@ss1' })
        expect(await provider.getSecretAtPath('CIRAConfigs/cira1', 't2')).toBeNull()
        expectNoSecretLogged(logger)
      })

      it.each([
        'true',
        'TRUE',
        'True',
        't',
        'T',
        '1'
      ])('answers null when generate_random_password is %j, so RPS generates one', async (flag) => {
        put('ciraconfigs', 'cira1', 't1', cira({ generateRandomPassword: flag }))
        expect(await provider.getSecretAtPath('CIRAConfigs/cira1', 't1')).toBeNull()
      })

      it.each([
        ['false', 'false'],
        ['NULL', null],
        ['an unparsable value', 'yes']
      ])('keeps the static password when generate_random_password is %s', async (_name, flag) => {
        put('ciraconfigs', 'cira1', 't1', cira({ generateRandomPassword: flag }))
        expect(await provider.getSecretAtPath('CIRAConfigs/cira1', 't1')).toEqual({ MPS_PASSWORD: 'MpsP@ss1' })
      })

      it.each([
        ['the ciphertext of an empty string', consoleEncrypt('', KEY)],
        ['NULL', null]
      ])('answers null for a static password stored as %s', async (_name, stored) => {
        put('ciraconfigs', 'cira1', 't1', cira({ password: stored }))
        expect(await provider.getSecretAtPath('CIRAConfigs/cira1', 't1')).toBeNull()
      })
    })

    describe('Wireless/<name>', () => {
      const wifi = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
        profileName: 'office',
        authenticationMethod: 6,
        pskPassphrase: consoleEncrypt('PskP@ss1', KEY),
        ...overrides
      })

      it('answers the PSK passphrase of the wireless config of the given tenant', async () => {
        put('wirelessconfigs', 'office', 't1', wifi())
        expect(await provider.getSecretAtPath('Wireless/office', 't1')).toEqual({ PSK_PASSPHRASE: 'PskP@ss1' })
        expectNoSecretLogged(logger)
      })

      // The caller read the row a moment before; a row gone for this tenant must fail, never leave the row's
      // ciphertext in place as the passphrase.
      it('fails naming the profile and tenant when the tenant has no such wireless config', async () => {
        put('wirelessconfigs', 'office', 't1', wifi())
        await expect(provider.getSecretAtPath('Wireless/office', 't2')).rejects.toThrow(
          "Wireless profile office not found in the Console database for tenant 't2'"
        )
      })

      it.each([5, 7])('answers no passphrase for 802.1x authentication method %d', async (authenticationMethod) => {
        put('wirelessconfigs', 'office', 't1', wifi({ authenticationMethod, pskPassphrase: consoleEncrypt('', KEY) }))
        expect(await provider.getSecretAtPath('Wireless/office', 't1')).toEqual({ PSK_PASSPHRASE: null })
      })

      it.each([
        ['the ciphertext of an empty string', consoleEncrypt('', KEY)],
        ['NULL', null],
        ['an empty string', '']
      ])('fails for a PSK method whose passphrase is %s, so no row value reaches AMT', async (_name, stored) => {
        put('wirelessconfigs', 'office', 't1', wifi({ authenticationMethod: 4, pskPassphrase: stored }))
        await expect(provider.getSecretAtPath('Wireless/office', 't1')).rejects.toThrow(
          'Wireless profile office has no PSK passphrase in the Console database'
        )
      })

      it('fails with ConsoleDecryptError for a passphrase that does not decrypt', async () => {
        put('wirelessconfigs', 'office', 't1', wifi({ pskPassphrase: consoleEncrypt('PskP@ss1', OTHER_KEY) }))
        await expect(provider.getSecretAtPath('Wireless/office', 't1')).rejects.toBeInstanceOf(ConsoleDecryptError)
      })
    })

    describe('certs/<domain name>', () => {
      const PFX = 'MIIKpfxbase64=='
      const domain = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
        profileName: 'corp',
        provisioningCert: PFX,
        provisioningCertPassword: consoleEncrypt('PfxP@ss1', KEY),
        ...overrides
      })
      const warnings = (): string => JSON.stringify(warnSpy.mock.calls)

      it('answers the PFX and its decrypted password from the row of the given tenant', async () => {
        put('domains', 'corp', 't1', domain())
        expect(await provider.getSecretAtPath('certs/corp', 't1')).toEqual({ CERT: PFX, CERT_PASSWORD: 'PfxP@ss1' })
        expect(consoleKeyMock.readConsoleVaultSecret).not.toHaveBeenCalled()
        expectNoSecretLogged(logger)
      })

      it('answers an empty password when Console stored the ciphertext of an empty string', async () => {
        put('domains', 'corp', 't1', domain({ provisioningCertPassword: consoleEncrypt('', KEY) }))
        expect(await provider.getSecretAtPath('certs/corp', 't1')).toEqual({ CERT: PFX, CERT_PASSWORD: '' })
      })

      it('answers null when the tenant has no such domain', async () => {
        put('domains', 'corp', 't1', domain())
        expect(await provider.getSecretAtPath('certs/corp', 't2')).toBeNull()
        expect(consoleKeyMock.readConsoleVaultSecret).not.toHaveBeenCalled()
      })

      it.each([
        ['encrypted with another key', consoleEncrypt('PfxP@ss1', OTHER_KEY)],
        ['plaintext', 'PfxP@ss1']
      ])('fails naming the domain when the password is %s, never using it as stored', async (_name, stored) => {
        put('domains', 'corp', 't1', domain({ provisioningCertPassword: stored }))
        const error = await provider.getSecretAtPath('certs/corp', 't1').catch((e: unknown) => e as Error)
        expect(error).toBeInstanceOf(ConsoleDecryptError)
        expect(error.message).toContain('corp')
        expect(error.message).toMatch(/re-save the domain's certificate in Console/)
        expect(error.message).not.toContain(stored)
      })

      describe("Console's legacy Vault entry when the row has no PFX", () => {
        it.each([
          [
            '',
            '',
            'certs/domains/corp'
          ],
          [
            '',
            null,
            'certs/domains/corp'
          ],
          [
            't1',
            '',
            'certs/domains/t1/corp'
          ]
        ])('reads tenant %j (PFX column %j) from %s', async (tenantId, column, path) => {
          put('domains', 'corp', tenantId, domain({ provisioningCert: column, provisioningCertPassword: '' }))
          consoleKeyMock.readConsoleVaultSecret.mockResolvedValueOnce({ cert: 'VAULTPFX', password: 'VaultP@ss' })
          expect(await provider.getSecretAtPath('certs/corp', tenantId)).toEqual({
            CERT: 'VAULTPFX',
            CERT_PASSWORD: 'VaultP@ss'
          })
          expect(consoleKeyMock.readConsoleVaultSecret).toHaveBeenCalledWith(path)
          expect(consoleKeyMock.getConsoleKey).not.toHaveBeenCalled()
        })

        it('answers an empty password when the entry has none', async () => {
          put('domains', 'corp', 't1', domain({ provisioningCert: '', provisioningCertPassword: '' }))
          consoleKeyMock.readConsoleVaultSecret.mockResolvedValueOnce({ cert: 'VAULTPFX', password: '' })
          expect(await provider.getSecretAtPath('certs/corp', 't1')).toEqual({ CERT: 'VAULTPFX', CERT_PASSWORD: '' })
        })

        it.each([
          ['the entry is absent', null],
          ['the entry has no cert field', { password: 'VaultP@ss' }]
        ])('answers null and warns once naming domain and tenant when %s', async (_name, entry) => {
          put('domains', 'corp', 't1', domain({ provisioningCert: '', provisioningCertPassword: '' }))
          consoleKeyMock.readConsoleVaultSecret.mockResolvedValueOnce(entry)
          expect(await provider.getSecretAtPath('certs/corp', 't1')).toBeNull()
          expect(warnSpy).toHaveBeenCalledTimes(1)
          expect(warnings()).toContain('corp')
          expect(warnings()).toContain("'t1'")
          expect(warnings()).toContain('no provisioning certificate')
          expect(warnings()).not.toContain('VaultP@ss')
        })

        it('answers null and warns when the name cannot form a Vault path', async () => {
          put('domains', 'bad name', 't1', domain({ profileName: 'bad name', provisioningCert: '' }))
          consoleKeyMock.readConsoleVaultSecret.mockRejectedValueOnce(
            new UnsafeVaultPathError('certs/domains/t1/bad name')
          )
          expect(await provider.getSecretAtPath('certs/bad name', 't1')).toBeNull()
          expect(warnSpy).toHaveBeenCalledTimes(1)
          expect(warnings()).toContain('bad name')
        })

        it('passes a Vault transport error on', async () => {
          put('domains', 'corp', 't1', domain({ provisioningCert: '' }))
          consoleKeyMock.readConsoleVaultSecret.mockRejectedValueOnce(new Error('Reading Vault secret failed: 503'))
          await expect(provider.getSecretAtPath('certs/corp', 't1')).rejects.toThrow(/503/)
        })
      })
    })
  })

  describe('any other path', () => {
    it.each(OTHER_PATHS)('getSecretAtPath and getSecretFromKey return null for %s', async (path) => {
      const getDb = vi.spyOn(DbCreatorFactory.prototype, 'getDb')
      expect(await provider.getSecretAtPath(path, 't1')).toBeNull()
      expect(await provider.getSecretFromKey(path, 'AMT_PASSWORD', 't1')).toBeNull()
      expect(consoleDeviceMock.consoleDevices).not.toHaveBeenCalled()
      expect(consoleKeyMock.readConsoleVaultSecret).not.toHaveBeenCalled()
      expect(getDb).not.toHaveBeenCalled()
    })

    it.each([...OTHER_PATHS, ...CONFIG_PATHS])(
      'writeSecretWithObject and deleteSecretAtPath throw for %s',
      async (path) => {
        await expect(provider.writeSecretWithObject(path, CREDENTIALS, { tenantId: 't' })).rejects.toThrow(
          new Error('not available in console mode')
        )
        await expect(provider.deleteSecretAtPath(path)).rejects.toThrow(new Error('not available in console mode'))
        expect(consoleDeviceMock.consoleDevices).not.toHaveBeenCalled()
      }
    )
  })

  describe('health', () => {
    const vaultHealth = { initialized: true, sealed: false, standby: false, version: '1.15.0' }

    it("resolves with Vault's sys/health answer, requested as the Vault provider requests it", async () => {
      const get = vi
        .spyOn(provider.vault.gotClient, 'get')
        .mockImplementation(() => ({ json: vi.fn(async () => vaultHealth) }) as any)
      expect(await provider.health()).toEqual(vaultHealth)
      expect(get).toHaveBeenCalledWith('sys/health?standbyok=true', {
        prefixUrl: `${Environment.Config.vault_address}/v1/`
      })
      expect(consoleKeyMock.getConsoleKey).toHaveBeenCalledTimes(1)
    })

    it('rejects with the error when Vault does not answer', async () => {
      const failure = new Error('connect ECONNREFUSED 127.0.0.1:8200')
      vi.spyOn(provider.vault.gotClient, 'get').mockImplementation(
        () => ({ json: vi.fn(async () => await Promise.reject(failure)) }) as any
      )
      await expect(provider.health()).rejects.toBe(failure)
    })

    it('rejects with the error when the Console key cannot be read', async () => {
      vi.spyOn(provider.vault.gotClient, 'get').mockImplementation(
        () => ({ json: vi.fn(async () => vaultHealth) }) as any
      )
      const failure = new Error('Vault secret secret/data/keys has no field default-security-key')
      consoleKeyMock.getConsoleKey.mockRejectedValue(failure)
      await expect(provider.health()).rejects.toBe(failure)
      expect(loggedArgs(logger)).not.toContain(failure)
    })
  })
})
