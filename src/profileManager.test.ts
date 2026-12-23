/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { type AMTConfiguration } from './models/index.js'
import { ProfileManager } from './ProfileManager.js'
import { type ILogger } from './interfaces/ILogger.js'
import Logger from './Logger.js'
import { type IProfilesTable } from './interfaces/database/IProfilesDb.js'
import { type CIRAConfig, ClientAction, type Ieee8021xConfig, TlsSigningAuthority } from './models/RCS.Config.js'
import { config } from './test/helper/Config.js'
import { Environment } from './utils/Environment.js'
import { ConsoleDecryptError, consoleEncrypt } from './utils/consoleCrypto.js'
import { DbCreatorFactory } from './factories/DbCreatorFactory.js'
import ConsoleSecretManagerService from './secrets/console/index.js'
import { vi } from 'vitest'

const consoleKeyMock = vi.hoisted(() => ({ getConsoleKey: vi.fn() }))
vi.mock('./utils/consoleKey.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/consoleKey.js')>()),
  ...consoleKeyMock
}))

Environment.Config = config
const logger: ILogger = new Logger('ProfileManagerTests')

const ciraConfigurations: CIRAConfig[] = [
  {
    configName: 'ciraconfig1',
    mpsServerAddress: 'localhost',
    mpsPort: 4433,
    username: 'admin',
    password: 'P@ssw0rd',
    commonName: 'localhost',
    serverAddressFormat: 201, // IPv4 (3), IPv6 (4), FQDN (201)
    authMethod: 2, // Mutual Auth (1), Username/Password (2) (We only support 2)
    mpsRootCertificate: 'rootcert', // Assumption is Root Cert for MPS. Need to validate.
    proxyDetails: '',
    tenantId: ''
  },
  {
    configName: 'ciraconfig2',
    mpsServerAddress: 'localhost',
    mpsPort: 4433,
    username: 'admin',
    password: 'P@ssw0rd',
    commonName: 'localhost',
    serverAddressFormat: 201, // IPv4 (3), IPv6 (4), FQDN (201)
    authMethod: 2, // Mutual Auth (1), Username/Password (2) (We only support 2)
    mpsRootCertificate: 'rootcert', // Assumption is Root Cert for MPS. Need to validate.
    proxyDetails: '',
    tenantId: ''
  }
]

const ieee8021xConfigurations: Ieee8021xConfig[] = [
  {
    profileName: 'p1',
    authenticationProtocol: 0,
    pxeTimeout: 120,
    wiredInterface: true,
    tenantId: ''
  },
  {
    profileName: 'p2',
    authenticationProtocol: 0,
    pxeTimeout: 120,
    wiredInterface: false,
    tenantId: ''
  }
]

const amtConfigurations: AMTConfiguration[] = [
  {
    profileName: 'profile 1',
    amtPassword: '<StrongPassword1!>',
    mebxPassword: 'P@ssw0rd',
    generateRandomPassword: false,
    generateRandomMEBxPassword: false,
    activation: ClientAction.CLIENTCTLMODE,
    ciraConfigName: 'ciraconfig1',
    ciraConfigObject: ciraConfigurations[0],
    tlsMode: 1,
    tenantId: ''
  },
  {
    profileName: 'profile 2',
    amtPassword: '<StrongPassword2!>',
    mebxPassword: 'P@ssw0rd',
    generateRandomPassword: false,
    generateRandomMEBxPassword: false,
    activation: ClientAction.ADMINCTLMODE,
    ciraConfigName: 'ciraconfig1',
    ciraConfigObject: ciraConfigurations[0],
    tenantId: ''
  }
]
const profileStub: IProfilesTable = {
  getCount: async () => 2,
  getByName: async (name) => amtConfigurations.find((c) => c.profileName === name) as any,
  get: async (top, skip) => amtConfigurations,
  getCiraConfigForProfile: async (ciraConfigName) =>
    ciraConfigurations.find((c) => c.configName === ciraConfigName) as any,
  get8021XConfigForProfile: async (profileName) =>
    ieee8021xConfigurations.find((p) => p.profileName === profileName) as any,
  delete: async (profileName) => true,
  insert: async (amtConfig: AMTConfiguration) => {
    amtConfigurations.push(amtConfig)
    return amtConfig
  },
  update: async (amtConfig) => {
    const index = amtConfigurations.findIndex((item): boolean => item.profileName === amtConfig.profileName)
    if (index >= 0) {
      amtConfigurations.splice(index, 1)
      amtConfigurations.push(amtConfig)
      return amtConfig
    }
    return null
  }
}
test('test if profile exists', () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub)

  const actual = profileManager.doesProfileExist('profile 1', '')
  expect(actual).toBeTruthy()
})

test('test if profile does not exists', async () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub)

  const actual = await profileManager.doesProfileExist('profile 5', '')
  expect(actual).toBeFalsy()
})

test('retrieve activation based on profile', async () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub)

  const expected = ClientAction.ADMINCTLMODE
  const actual = await profileManager.getActivationMode('profile 2', '')
  expect(actual).toEqual(expected)
})

test('retrieve activation based on profile', async () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub, Environment.Config)

  const expected = ClientAction.CLIENTCTLMODE
  const actual = await profileManager.getActivationMode('profile 1', '')
  expect(actual).toEqual(expected)
})

test('retrieve configuration for cira', async () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub, Environment.Config)

  const expected = 'ciraconfig1'
  const actual: any = await profileManager.getCiraConfiguration('profile 2', '')
  expect(actual.configName).toEqual(expected)
})

test('retrieve amt password', async () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub)

  const expected = '<StrongPassword1!>'
  const profile = 'profile 1'
  const actual = await profileManager.getAmtPassword(profile, '')

  expect(actual).toEqual(expected)
})

test('retrieve amt password auto generated', async () => {
  const profileManager: ProfileManager = new ProfileManager(logger, null as any, profileStub, Environment.Config)

  const profile = 'profile 2'
  const expected = '<StrongPassword2!>'
  const actual = await profileManager.getAmtPassword(profile, '')
  expect(actual).toBe(expected)
})

describe('profile secrets', () => {
  const tlsProfile = (overrides: Partial<AMTConfiguration> = {}): AMTConfiguration => ({
    profileName: 'tls profile',
    amtPassword: 'row-amt',
    mebxPassword: 'row-mebx',
    generateRandomPassword: false,
    generateRandomMEBxPassword: false,
    activation: ClientAction.ADMINCTLMODE,
    ciraConfigName: 'ciraconfig1',
    ieee8021xProfileName: 'p1',
    tlsMode: 1,
    tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
    tenantId: '',
    ...overrides
  })
  const stubFor = (profile: AMTConfiguration, overrides: Partial<IProfilesTable> = {}): IProfilesTable =>
    ({
      getByName: async () => profile,
      getCiraConfigForProfile: async () => ciraConfigurations[0],
      get8021XConfigForProfile: async () => ieee8021xConfigurations[0],
      ...overrides
    }) as unknown as IProfilesTable
  const decryptFailure = async (): Promise<never> => {
    throw new ConsoleDecryptError()
  }
  let secrets: { getSecretFromKey: ReturnType<typeof vi.fn>; getSecretAtPath: ReturnType<typeof vi.fn> }
  let quietLogger: ILogger

  beforeEach(() => {
    secrets = {
      getSecretFromKey: vi.fn(async () => 'vault-secret'),
      getSecretAtPath: vi.fn(async () => ({ ROOT_CERTIFICATE: { certbin: 'root' } }))
    }
    quietLogger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), verbose: vi.fn() } as any
  })
  afterEach(() => {
    Environment.Config = config
    vi.restoreAllMocks()
  })

  describe('with console_mode off', () => {
    beforeEach(() => {
      Environment.Config = { ...config, console_mode: false }
    })

    test('reads the AMT password from profiles/<name> AMT_PASSWORD, passing the tenant on', async () => {
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile({ tenantId: 't1' })))
      await expect(manager.getAmtPassword('tls profile', 't1')).resolves.toBe('vault-secret')
      expect(secrets.getSecretFromKey).toHaveBeenCalledWith('profiles/tls profile', 'AMT_PASSWORD', 't1')
    })

    test('reads the MEBx password from profiles/<name> MEBX_PASSWORD, passing the tenant on', async () => {
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile({ tenantId: 't1' })))
      await expect(manager.getMEBxPassword('tls profile', 't1')).resolves.toBe('vault-secret')
      expect(secrets.getSecretFromKey).toHaveBeenCalledWith('profiles/tls profile', 'MEBX_PASSWORD', 't1')
    })

    test('reads the TLS certificates from TLS/<profile>', async () => {
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile()))
      const profile = await manager.getAmtProfile('tls profile', '')
      expect(secrets.getSecretAtPath).toHaveBeenCalledWith('TLS/tls profile')
      expect(profile?.tlsCerts).toEqual({ ROOT_CERTIFICATE: { certbin: 'root' } })
    })

    test('turns any failing profile lookup into null, as today', async () => {
      const manager = new ProfileManager(
        quietLogger,
        secrets as any,
        stubFor(tlsProfile(), { getByName: decryptFailure })
      )
      await expect(manager.getAmtProfile('tls profile', '')).resolves.toBeNull()
    })
  })

  // The profile secrets come through the secrets provider, as with the flag off: the console provider reads and
  // decrypts Console's columns for the given tenant (src/secrets/console/index.test.ts).
  describe('with console_mode on', () => {
    beforeEach(() => {
      Environment.Config = { ...config, console_mode: true }
    })

    test.each([
      [
        'AMT',
        'getAmtPassword',
        'AMT_PASSWORD'
      ],
      [
        'MEBx',
        'getMEBxPassword',
        'MEBX_PASSWORD'
      ]
    ] as const)('reads the %s password through the secrets provider with the tenant', async (_name, method, key) => {
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile({ tenantId: 't1' })))
      await expect(manager[method]('tls profile', 't1')).resolves.toBe('vault-secret')
      expect(secrets.getSecretFromKey).toHaveBeenCalledWith('profiles/tls profile', key, 't1')
    })

    // rpc-go before v2.6.0 sends no tenantId: the postgres lookup defaults it to '' and finds the default-tenant
    // profile, so its passwords must be read for that record's tenant, with the real console provider.
    test.each([
      [
        'AMT',
        'getAmtPassword',
        'AMT_PASSWORD',
        'AmtP@ss1'
      ],
      [
        'MEBx',
        'getMEBxPassword',
        'MEBX_PASSWORD',
        'MebxP@ss1'
      ]
    ] as const)(
      "reads the default tenant's %s password when the request carries no tenant",
      async (_name, method, key, expected) => {
        const consoleKey = Buffer.alloc(32, 3)
        consoleKeyMock.getConsoleKey.mockResolvedValue(consoleKey)
        vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
        vi.spyOn(DbCreatorFactory.prototype, 'getDb').mockResolvedValue({
          query: async (_sql: string, params: unknown[]) => ({
            rows:
              params[0] === 'tls profile' && params[1] === ''
                ? [
                    {
                      amtPassword: consoleEncrypt('AmtP@ss1', consoleKey),
                      mebxPassword: consoleEncrypt('MebxP@ss1', consoleKey),
                      generateRandomPassword: false,
                      generateRandomMEBxPassword: false
                    }
                  ]
                : []
          })
        } as any)
        const provider = new ConsoleSecretManagerService(quietLogger)
        const getSecretFromKey = vi.spyOn(provider, 'getSecretFromKey')
        const table = {
          ...stubFor(tlsProfile()),
          // The postgres lookup's default tenant.
          getByName: async (_profileName: string, tenantId = '') => tlsProfile({ tenantId })
        } as unknown as IProfilesTable
        const manager = new ProfileManager(quietLogger, provider, table)
        await expect(manager[method]('tls profile', undefined as any)).resolves.toBe(expected)
        expect(getSecretFromKey).toHaveBeenCalledWith('profiles/tls profile', key, '')
      }
    )

    test.each([
      [
        'AMT',
        'getAmtPassword',
        'password cannot be blank'
      ],
      [
        'MEBx',
        'getMEBxPassword',
        'mebx password cannot be blank'
      ]
    ] as const)('fails with the blank error when the provider has no %s password', async (_name, method, message) => {
      secrets.getSecretFromKey.mockResolvedValue(null)
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile()))
      await expect(manager[method]('tls profile', 't1')).rejects.toThrow(message)
    })

    test('still generates a random AMT password for a random profile', async () => {
      const manager = new ProfileManager(
        quietLogger,
        secrets as any,
        stubFor(tlsProfile({ generateRandomPassword: true, amtPassword: null as any }))
      )
      const password = await manager.getAmtPassword('tls profile', '')
      expect(password).toEqual(expect.any(String))
      expect(password).not.toBe('')
      expect(secrets.getSecretFromKey).not.toHaveBeenCalled()
    })

    test('lets a ConsoleDecryptError from the provider fail both password reads', async () => {
      secrets.getSecretFromKey.mockImplementation(decryptFailure)
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile()))
      await expect(manager.getAmtPassword('tls profile', 't1')).rejects.toBeInstanceOf(ConsoleDecryptError)
      await expect(manager.getMEBxPassword('tls profile', 't1')).rejects.toBeInstanceOf(ConsoleDecryptError)
    })

    test("takes the provider's null for TLS/<profile> and keeps the CIRA and 802.1x lookups", async () => {
      secrets.getSecretAtPath.mockResolvedValue(null)
      const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile()))
      const profile = await manager.getAmtProfile('tls profile', '')
      expect(secrets.getSecretAtPath).toHaveBeenCalledWith('TLS/tls profile')
      expect(profile?.tlsCerts).toBeNull()
      expect(profile?.ciraConfigObject).toBe(ciraConfigurations[0])
      expect(profile?.ieee8021xProfileObject).toBe(ieee8021xConfigurations[0])
    })

    test('turns a failing lookup into null, as today', async () => {
      const manager = new ProfileManager(
        quietLogger,
        secrets as any,
        stubFor(tlsProfile(), {
          getByName: async () => {
            throw new Error('connection refused')
          }
        })
      )
      await expect(manager.getAmtProfile('tls profile', '')).resolves.toBeNull()
    })

    const missingProfile = {
      'the profile row is gone': { getByName: async () => null },
      'the lookup fails': {
        getByName: async () => {
          throw new Error('connection refused')
        }
      }
    }

    test.each(Object.entries(missingProfile))(
      'fails the AMT password instead of returning null when %s',
      async (_name, overrides) => {
        const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile(), overrides))
        await expect(manager.getAmtPassword('tls profile', '')).rejects.toThrow(
          'unable to find amtPassword for profile tls profile in the Console database'
        )
        expect(secrets.getSecretFromKey).not.toHaveBeenCalled()
      }
    )

    test.each(Object.entries(missingProfile))(
      'fails the MEBx password instead of returning null when %s',
      async (_name, overrides) => {
        const manager = new ProfileManager(quietLogger, secrets as any, stubFor(tlsProfile(), overrides))
        await expect(manager.getMEBxPassword('tls profile', '')).rejects.toThrow(
          'unable to find mebxPassword for profile tls profile in the Console database'
        )
        expect(secrets.getSecretFromKey).not.toHaveBeenCalled()
      }
    )
  })

  describe('with console_mode off, a missing profile', () => {
    beforeEach(() => {
      Environment.Config = { ...config, console_mode: false }
    })

    test('still returns null for both passwords, as today', async () => {
      const manager = new ProfileManager(
        quietLogger,
        secrets as any,
        stubFor(tlsProfile(), { getByName: async () => null })
      )
      await expect(manager.getAmtPassword('tls profile', '')).resolves.toBeNull()
      await expect(manager.getMEBxPassword('tls profile', '')).resolves.toBeNull()
    })
  })
})
