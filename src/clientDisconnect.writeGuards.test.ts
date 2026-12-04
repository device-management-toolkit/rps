/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { Validator } from './Validator.js'
import { Activation } from './stateMachines/activation.js'
import { CIRAConfiguration } from './stateMachines/ciraConfiguration.js'
import { ChangePassword } from './stateMachines/maintenance/changePassword.js'
import { SyncHostName } from './stateMachines/maintenance/syncHostName.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { devices } from './devices.js'
import { createDisconnectFixture, deferred, flush } from './test/helper/clientDisconnect.js'
import { ClientDisconnectedError } from './stateMachines/common.js'

const secrets = vi.hoisted(() => ({ getManager: async (): Promise<any> => ({}) }))
vi.mock('./factories/SecretManagerCreatorFactory.js', () => ({
  SecretManagerCreatorFactory: class {
    getSecretManager = async () => await secrets.getManager()
  }
}))

// Every machine constructor creates a Configurator; avoid database initialization.
vi.mock('./Configurator.js', () => ({
  Configurator: function () {
    return { ready: Promise.resolve() }
  }
}))

describe('client disconnects: writeGuards', () => {
  let fixture: ReturnType<typeof createDisconnectFixture>
  let clientId: string
  let logger: any
  let listener: any

  beforeEach(() => {
    fixture = createDisconnectFixture()
    clientId = fixture.clientId
    logger = fixture.logger
    listener = fixture.listener
  })

  afterEach(() => {
    listener.onClientDisconnected(clientId)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  // These run the real functions, so they catch a write that starts after an await inside the function.
  describe('a write that follows a read', () => {
    const write = vi.fn(async () => ({}))
    const withSecrets = (pending: Promise<any>): any => ({
      getSecretAtPath: async () => await pending,
      writeSecretWithObject: write
    })
    const cases: {
      name: string
      start: (pending: Promise<any>) => Promise<unknown>
      resolveWith: unknown
    }[] = [
      {
        name: 'saveDeviceInfoToSecretProvider',
        resolveWith: {},
        start: async (pending) => {
          const activation = new Activation()
          activation.configurator.secretsManager = withSecrets(pending)
          devices[clientId].amtPassword = 'password'
          return await activation.saveDeviceInfoToSecretProvider({ input: { clientId, profile: {} } as any })
        }
      },
      {
        name: 'saveTlsTunnelCerts',
        resolveWith: {},
        start: async (pending) => {
          const activation = new Activation()
          activation.configurator.secretsManager = withSecrets(pending)
          devices[clientId].tls = { issuedCertPEM: 'pem' } as any
          return await activation.saveTlsTunnelCerts({ input: { clientId, profile: {} } as any })
        }
      },
      {
        name: 'saveMPSPasswordToSecretProvider',
        resolveWith: {},
        start: async (pending) => {
          const cira = new CIRAConfiguration()
          cira.configurator.secretsManager = withSecrets(pending)
          return await cira.saveMPSPasswordToSecretProvider({ input: { clientId, profile: {}, ciraConfig: {} } as any })
        }
      },
      {
        name: 'changePassword saveToSecretProvider',
        resolveWith: { AMT_PASSWORD: 'old', MEBX_PASSWORD: '' },
        start: async (pending) => {
          secrets.getManager = async () => withSecrets(pending)
          return await new ChangePassword().saveToSecretProvider({ input: { clientId, updatedPassword: 'new' } as any })
        }
      },
      {
        name: 'syncHostName saveSecretMetadata',
        resolveWith: { writeSecretMetadata: write },
        start: async (pending) => {
          secrets.getManager = async () => await pending
          return await new SyncHostName().saveSecretMetadata({
            input: { clientId, hostNameInfo: { hostname: 'host' } } as any
          })
        }
      },
      {
        name: 'Validator setNextStepsForConfiguration (tags update)',
        resolveWith: { AMT_PASSWORD: 'password' },
        start: async (pending) => {
          const checker = new Validator(logger, {
            secretsManager: { getSecretAtPath: async () => await pending }
          } as any)
          vi.spyOn(checker, 'updateTags').mockImplementation(write)
          return await checker.setNextStepsForConfiguration(
            { payload: { uuid: clientId, password: 'password', profile: {} } } as any,
            clientId
          )
        }
      }
    ]

    it.each(cases)('$name writes while the client is still connected', async ({ start, resolveWith }) => {
      write.mockClear()
      const pending = deferred<any>()
      const run = start(pending.promise)
      await flush()
      pending.resolve(resolveWith)
      await run
      expect(write).toHaveBeenCalled()
    })

    it.each(cases)('$name does not write once the client has disconnected', async ({ start, resolveWith }) => {
      write.mockClear()
      const pending = deferred<any>()
      const run = start(pending.promise)
      const rejected = expect(run).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush() // the function is now waiting on its read
      listener.onClientDisconnected(clientId)
      pending.resolve(resolveWith)
      await rejected
      expect(write).not.toHaveBeenCalled()
    })
  })
})
