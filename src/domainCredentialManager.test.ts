/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'
import { DomainCredentialManager } from './DomainCredentialManager.js'
import { type ILogger } from './interfaces/ILogger.js'
import Logger from './Logger.js'
import { type AMTDomain } from './models/index.js'
import { DomainsTable } from './data/postgres/tables/domains.js'
import type Db from './data/postgres/index.js'
import { Environment } from './utils/Environment.js'
import { config } from './test/helper/Config.js'
import { ConsoleDecryptError } from './utils/consoleCrypto.js'
import { DbCreatorFactory } from './factories/DbCreatorFactory.js'
import ConsoleSecretManagerService from './secrets/console/index.js'

const logger: ILogger = new Logger('DomainCredentialManagerTests')
describe('Domain Credential Manager Tests', () => {
  let creator: Db
  let domainCredentialManager: DomainCredentialManager
  beforeEach(() => {
    creator = {
      query: (query, params) => {
        if (query.indexOf('SELECT') >= 0) {
          // Simulate exact-match DB query; suffix stripping is handled by DomainCredentialManager
          const input = params?.[0] as string
          if (input === 'd2.com') {
            return {
              rowCount: 1,
              rows: [
                {
                  name: '',
                  domainSuffix: 'd2.com',
                  provisioningCert: ' ',
                  provisioningCertStorageFormat: '',
                  provisioningCertPassword: ''
                }
              ]
            }
          }
          return { rowCount: 0, rows: [] }
        }
      }
    } as any
    domainCredentialManager = new DomainCredentialManager(logger, new DomainsTable(creator), {
      getSecretAtPath: vi.fn().mockImplementation(() => ({ CERT: 'd2.pfx', CERT_PASSWORD: 'password' }))
    } as any)
  })
  test('retrieve provisioning cert based on domain', async () => {
    const expectedProvisioningCert = 'd2.pfx'
    const domain: AMTDomain | null = await domainCredentialManager.getProvisioningCert('d2.com', '')
    expect(domain?.provisioningCert).toEqual(expectedProvisioningCert)
    expect(domain?.provisioningCertPassword).toEqual('password')
  })
  test('does domain exist should return domain object', async () => {
    const result = await domainCredentialManager.doesDomainExist('d2.com', '')
    expect(result).not.toBeNull()
    expect(result?.domainSuffix).toEqual('d2.com')
  })

  describe('suffix matching', () => {
    test('doesDomainExist should match when device FQDN has extra leading segments', async () => {
      // Device reports foo.d2.com, DB has d2.com
      const result = await domainCredentialManager.doesDomainExist('foo.d2.com', '')
      expect(result).not.toBeNull()
    })

    test('doesDomainExist should match with multiple extra leading segments', async () => {
      // Device reports bar.foo.d2.com, DB has d2.com
      const result = await domainCredentialManager.doesDomainExist('bar.foo.d2.com', '')
      expect(result).not.toBeNull()
    })

    test('doesDomainExist should return null when no suffix matches', async () => {
      const noMatchCreator = {
        query: () => ({ rowCount: 0, rows: [] })
      } as any
      const mgr = new DomainCredentialManager(logger, new DomainsTable(noMatchCreator))
      const result = await mgr.doesDomainExist('other.com', '')
      expect(result).toBeNull()
    })

    test('getProvisioningCert should match when device FQDN has extra leading segments', async () => {
      // Device reports foo.d2.com, DB has d2.com
      const domain = await domainCredentialManager.getProvisioningCert('foo.d2.com', '')
      expect(domain?.provisioningCert).toEqual('d2.pfx')
    })
  })

  describe('domain certificate secrets', () => {
    const ROW_CERT = 'Um93Q2VydGlmaWNhdGVQZng='
    const ROW_PASSWORD = 'row-pfx-password'
    let rowDomain: AMTDomain | null
    let lookup: ReturnType<typeof vi.fn>
    let secrets: { getSecretAtPath: ReturnType<typeof vi.fn> }
    let spyLogger: {
      debug: ReturnType<typeof vi.fn>
      info: ReturnType<typeof vi.fn>
      warn: ReturnType<typeof vi.fn>
      error: ReturnType<typeof vi.fn>
      verbose: ReturnType<typeof vi.fn>
    }
    let manager: DomainCredentialManager

    const loggedText = (): string =>
      Object.values(spyLogger)
        .flatMap((fn) => fn.mock.calls)
        .map((args) => args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '))
        .join('\n')

    beforeEach(() => {
      rowDomain = {
        profileName: 'domain1',
        domainSuffix: 'd2.com',
        provisioningCert: ROW_CERT,
        provisioningCertStorageFormat: 'string',
        provisioningCertPassword: ROW_PASSWORD,
        expirationDate: new Date('2030-01-01T00:00:00Z'),
        tenantId: ''
      }
      lookup = vi.fn(async (suffix: string) => (suffix === 'd2.com' ? rowDomain : null))
      secrets = { getSecretAtPath: vi.fn(async () => ({ CERT: 'vault.pfx', CERT_PASSWORD: 'vault-password' })) }
      spyLogger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), verbose: vi.fn() }
      manager = new DomainCredentialManager(
        spyLogger as any,
        { getDomainByDomainSuffix: lookup } as any,
        secrets as any
      )
    })
    afterEach(() => {
      Environment.Config = config
      vi.restoreAllMocks()
    })

    describe('with console_mode off', () => {
      beforeEach(() => {
        Environment.Config = { ...config, console_mode: false }
      })

      test('reads the certificate from certs/<domain name>', async () => {
        const domain = await manager.getProvisioningCert('d2.com', '')
        expect(secrets.getSecretAtPath).toHaveBeenCalledWith('certs/domain1')
        expect(domain?.provisioningCert).toBe('vault.pfx')
        expect(domain?.provisioningCertPassword).toBe('vault-password')
      })

      test('keeps the existing debug line with the domain object', async () => {
        const expected = `domain : ${JSON.stringify(rowDomain)}`
        await manager.getProvisioningCert('d2.com', '')
        expect(spyLogger.debug).toHaveBeenCalledWith(expected)
      })
    })

    // The certificate comes through the secrets provider, which reads Console's row (or its legacy Vault entry)
    // for the given tenant. It is asked for every domain found, also when the row has no PFX.
    describe('with console_mode on', () => {
      const PROVIDER_CERT = 'UHJvdmlkZXJQZng='
      const PROVIDER_PASSWORD = 'provider-pfx-password'

      beforeEach(() => {
        Environment.Config = { ...config, console_mode: true }
        secrets.getSecretAtPath.mockResolvedValue({ CERT: PROVIDER_CERT, CERT_PASSWORD: PROVIDER_PASSWORD })
        // The row the tenant's lookup finds carries that tenant.
        rowDomain!.tenantId = 't1'
      })

      // rpc-go before v2.6.0 sends no tenantId: the postgres lookup defaults it to '' and finds the default-tenant
      // domain, so the certificate must be read for that record's tenant, with the real console provider.
      test("reads the default tenant's certificate when the request carries no tenant", async () => {
        rowDomain = { ...rowDomain!, tenantId: '', provisioningCertPassword: '' }
        const domainsTable = new DomainsTable({
          query: async (_sql: string, params: unknown[]) =>
            params[0] === 'd2.com' && params[1] === '' ? { rowCount: 1, rows: [rowDomain] } : { rowCount: 0, rows: [] }
        } as any)
        vi.spyOn(DbCreatorFactory.prototype, 'getDb').mockResolvedValue({
          domains: {
            getByName: async (name: string, tenantId: string) =>
              name === 'domain1' && tenantId === '' ? rowDomain : null
          }
        } as any)
        const provider = new ConsoleSecretManagerService(spyLogger as any)
        const getSecretAtPath = vi.spyOn(provider, 'getSecretAtPath')
        const noTenant = new DomainCredentialManager(spyLogger as any, domainsTable, provider)
        const domain = await noTenant.getProvisioningCert('host.d2.com', undefined as any)
        expect(getSecretAtPath).toHaveBeenCalledWith('certs/domain1', '')
        expect(domain?.provisioningCert).toBe(ROW_CERT)
        expect(domain?.provisioningCertPassword).toBe('')
      })

      test('returns the certificate and password the provider answers for the domain name and tenant', async () => {
        const domain = await manager.getProvisioningCert('foo.d2.com', 't1')
        expect(secrets.getSecretAtPath).toHaveBeenCalledWith('certs/domain1', 't1')
        expect(domain?.provisioningCert).toBe(PROVIDER_CERT)
        expect(domain?.provisioningCertPassword).toBe(PROVIDER_PASSWORD)
      })

      test('asks the provider also when the row has no certificate (legacy Vault entry)', async () => {
        rowDomain!.provisioningCert = undefined
        const domain = await manager.getProvisioningCert('d2.com', 't1')
        expect(secrets.getSecretAtPath).toHaveBeenCalledWith('certs/domain1', 't1')
        expect(domain?.provisioningCert).toBe(PROVIDER_CERT)
      })

      test('passes an empty password on', async () => {
        secrets.getSecretAtPath.mockResolvedValue({ CERT: PROVIDER_CERT, CERT_PASSWORD: '' })
        const domain = await manager.getProvisioningCert('d2.com', 't1')
        expect(domain?.provisioningCertPassword).toBe('')
      })

      test('treats a domain the provider has no certificate for as no domain found', async () => {
        secrets.getSecretAtPath.mockResolvedValue(null)
        await expect(manager.getProvisioningCert('d2.com', 't1')).resolves.toBeNull()
        expect(spyLogger.error).toHaveBeenCalledWith('unable to find provisioning cert for profile d2.com')
      })

      test('returns null when no domain matches, without asking the provider', async () => {
        await expect(manager.getProvisioningCert('other.com', 't1')).resolves.toBeNull()
        expect(secrets.getSecretAtPath).not.toHaveBeenCalled()
      })

      test('lets a ConsoleDecryptError from the provider propagate', async () => {
        secrets.getSecretAtPath.mockRejectedValueOnce(new ConsoleDecryptError())
        await expect(manager.getProvisioningCert('d2.com', 't1')).rejects.toBeInstanceOf(ConsoleDecryptError)
      })

      test.each([
        ['with a certificate', (): void => {}],
        [
          'without a certificate in the row',
          (): void => {
            rowDomain!.provisioningCert = undefined
          }
        ],
        [
          'without a certificate anywhere',
          (): void => {
            secrets.getSecretAtPath.mockResolvedValue(null)
          }
        ]
      ])('never logs the domain, its password or its certificate (%s)', async (_name, arrange) => {
        arrange()
        await manager.getProvisioningCert('d2.com', 't1')
        const text = loggedText()
        for (const secret of [
          ROW_PASSWORD,
          ROW_CERT,
          PROVIDER_PASSWORD,
          PROVIDER_CERT
        ]) {
          expect(text).not.toContain(secret)
        }
        expect(text).not.toContain('provisioningCert')
        expect(text).not.toContain('"profileName"')
      })
    })
  })
})
