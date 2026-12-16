/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'
import Logger from '../Logger.js'
import { Environment } from '../utils/Environment.js'
import { SecretManagerCreatorFactory } from './SecretManagerCreatorFactory.js'
import { config } from '../test/helper/Config.js'
import { type ILogger } from '../interfaces/ILogger.js'
import { type ISecretManagerService } from '../interfaces/ISecretManagerService.js'

// A stand-in for the console provider, so this test checks only which module the factory loads.
const ConsoleSecretsStub = vi.hoisted(
  () =>
    class ConsoleSecretsStub {
      constructor(public logger: unknown) {}
    }
)
vi.mock('../secrets/console/index.js', () => ({ default: ConsoleSecretsStub }))

describe('Secret Manager Factory', () => {
  it('should pass with default test configuration', async () => {
    const logger = new Logger('SecretManagerFactoryTest')
    Environment.Config = config
    const factory = new SecretManagerCreatorFactory()
    const mgr1 = await factory.getSecretManager(logger)
    expect(mgr1).not.toBeNull()
    const mgr2 = await factory.getSecretManager(logger)
    expect(mgr2).not.toBeNull()
    const { default: Provider }: { default: new (logger: ILogger) => ISecretManagerService } = await import(
      `../secrets/${Environment.Config.secrets_provider}`
    )
    const mgr3 = new Provider(logger)
    expect(mgr3).not.toBeNull()
    expect(mgr1).toEqual(mgr2)
    expect(mgr1).not.toEqual(mgr3)
  })

  describe('provider selection', () => {
    const logger = new Logger('SecretManagerFactoryTest')
    beforeEach(() => {
      ;(SecretManagerCreatorFactory as any).instance = undefined
    })
    afterEach(() => {
      ;(SecretManagerCreatorFactory as any).instance = undefined
      Environment.Config = config
    })

    it('imports the module named by secrets_provider when console_mode is not set', async () => {
      Environment.Config = { ...config }
      const { default: VaultSecrets } = await import('../secrets/vault/index.js')
      const mgr = await new SecretManagerCreatorFactory().getSecretManager(logger)
      expect(mgr).toBeInstanceOf(VaultSecrets)
    })

    it('imports the module named by secrets_provider when console_mode is false', async () => {
      Environment.Config = { ...config, console_mode: false }
      const { default: VaultSecrets } = await import('../secrets/vault/index.js')
      const mgr = await new SecretManagerCreatorFactory().getSecretManager(logger)
      expect(mgr).toBeInstanceOf(VaultSecrets)
    })

    it('imports the module named by secrets_provider when console_mode is the number 1', async () => {
      Environment.Config = { ...config, console_mode: 1 as unknown as boolean }
      const { default: VaultSecrets } = await import('../secrets/vault/index.js')
      const mgr = await new SecretManagerCreatorFactory().getSecretManager(logger)
      expect(mgr).toBeInstanceOf(VaultSecrets)
    })

    it('imports the console module when console_mode is true', async () => {
      Environment.Config = { ...config, console_mode: true }
      const mgr = await new SecretManagerCreatorFactory().getSecretManager(logger)
      expect(mgr).toBeInstanceOf(ConsoleSecretsStub)
      expect((mgr as any).logger).toBe(logger)
    })
  })
})
