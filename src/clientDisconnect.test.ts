/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createActor, createMachine, fromPromise } from 'xstate'
import { DataProcessor } from './DataProcessor.js'
import { Validator } from './Validator.js'
import { TLSTunnelManager } from './TLSTunnelManager.js'
import { WebSocketListener } from './WebSocketListener.js'
import { devices } from './devices.js'
import Logger from './Logger.js'
import { Environment } from './utils/Environment.js'
import { CONNECTION_RESET_ERROR } from './utils/constants.js'
import { config } from './test/helper/Config.js'
import { HttpHandler } from './HttpHandler.js'
import { ClientMethods, type ClientMsg } from './models/RCS.Config.js'
import { Activation } from './stateMachines/activation.js'
import { Deactivation } from './stateMachines/deactivation.js'
import { Maintenance } from './stateMachines/maintenance/maintenance.js'
import { ChangePassword } from './stateMachines/maintenance/changePassword.js'
import { SyncHostName } from './stateMachines/maintenance/syncHostName.js'
import { CIRAConfiguration } from './stateMachines/ciraConfiguration.js'
import { WSEnterpriseAssistantListener, promises } from './WSEnterpriseAssistantListener.js'
import {
  ClientDisconnectedError,
  invokeEnterpriseAssistantCall,
  invokeWsmanCall,
  requireConnectedClient
} from './stateMachines/common.js'

// Every machine constructor creates a Configurator; keep it from starting database initialization.
vi.mock('./Configurator.js', () => ({
  Configurator: function () {
    return { ready: Promise.resolve() }
  }
}))
// The maintenance functions create their own secret manager; let a test decide what it returns.
const secrets = vi.hoisted(() => ({ getManager: async (): Promise<any> => ({}) }))
vi.mock('./factories/SecretManagerCreatorFactory.js', () => ({
  SecretManagerCreatorFactory: class {
    getSecretManager = async () => await secrets.getManager()
  }
}))

const deferred = <T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } => {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve))
}

describe('client disconnects while its operation is running', () => {
  const logger = new Logger('disconnect test')
  let clientId: string
  let validator: any
  let processor: DataProcessor
  let listener: WebSocketListener
  let send: ReturnType<typeof vi.fn>

  beforeEach(() => {
    Environment.Config = { ...config, delay_tls_timer: 0.05 }
    clientId = randomUUID()
    send = vi.fn()
    devices[clientId] = {
      ClientId: clientId,
      uuid: clientId,
      disconnectController: new AbortController(),
      ClientSocket: { send },
      ClientData: { payload: {} },
      connectionParams: { guid: clientId, port: 16992 },
      status: {},
      unauthCount: 0,
      tls: {}
    } as any
    validator = {
      parseClientMsg: vi.fn(),
      validateActivationMsg: vi.fn(),
      validateDeactivationMsg: vi.fn(),
      validateMaintenanceMsg: vi.fn()
    }
    processor = new DataProcessor(logger, validator)
    listener = new WebSocketListener(logger, processor)
  })

  afterEach(() => {
    listener.onClientDisconnected(clientId)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it.each(
    [
      'activation',
      'deactivation',
      'maintenance'
    ].flatMap((kind) => ['resolve', 'reject'].map((outcome) => ({ kind, outcome })))
  )('stops $kind before a pending invocation can $outcome', async ({ kind, outcome }) => {
    const pending = deferred<any>()
    const nextStep = vi.fn(async () => true)
    const message = { payload: { uuid: clientId, task: 'synctime' }, tenantId: '' } as ClientMsg
    let actor
    let run: Promise<void>
    if (kind === 'activation') {
      actor = createActor(
        new Activation().machine.provide({
          actors: {
            getAMTProfile: fromPromise(() => pending.promise),
            evaluateLegacyLmsNonTlsOverride: fromPromise(nextStep)
          }
        }),
        { input: {} as any }
      )
      run = processor.activateDevice(message, clientId, { service: actor } as any)
    } else if (kind === 'deactivation') {
      actor = createActor(
        new Deactivation().machine.provide({
          actors: {
            invokeUnprovision: fromPromise(() => pending.promise),
            removeDeviceFromSecretProvider: fromPromise(nextStep),
            removeDeviceFromMPS: fromPromise(nextStep)
          }
        }),
        { input: {} as any }
      )
      run = processor.deactivateDevice(message, clientId, { service: actor } as any)
    } else {
      actor = createActor(
        new Maintenance().machine.provide({ actors: { syncTime: fromPromise(() => pending.promise) } }),
        {
          input: {} as any
        }
      )
      actor.subscribe(nextStep)
      run = processor.maintainDevice(message, clientId, { service: actor } as any)
    }
    const actorError = vi.fn()
    actor.subscribe({ error: actorError })
    await run
    expect(devices[clientId].operationActors).toContain(actor)
    expect(Object.keys(actor.getSnapshot().children).length).toBeGreaterThan(0)

    const info = vi.spyOn(logger, 'info')
    listener.onClientDisconnected(clientId)
    expect(actor.getSnapshot().status).toBe('stopped')
    expect(devices[clientId]).toBeUndefined()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('Stopped 1 operation(s) for disconnected client'))

    nextStep.mockClear()
    if (outcome === 'resolve') pending.resolve({ status: 'SUCCESS' })
    else pending.reject(new Error('late failure'))
    await flush()
    expect(nextStep).not.toHaveBeenCalled()
    expect(actorError).not.toHaveBeenCalled()
  })

  it.each([
    'Activation',
    'Deactivation',
    'Maintenance'
  ] as const)('does not start %s when the client disconnects during validation', async (kind) => {
    const pending = deferred<void>()
    validator[`validate${kind}Msg`].mockReturnValue(pending.promise)
    const machine = { service: { start: vi.fn(), send: vi.fn(), subscribe: vi.fn() } } as any
    const message = { payload: { uuid: clientId, task: 'synctime' } } as ClientMsg
    const run =
      kind === 'Activation'
        ? processor.activateDevice(message, clientId, machine)
        : kind === 'Deactivation'
          ? processor.deactivateDevice(message, clientId, machine)
          : processor.maintainDevice(message, clientId, machine)
    const rejected = expect(run).rejects.toBeInstanceOf(ClientDisconnectedError)
    listener.onClientDisconnected(clientId)
    pending.resolve()
    await rejected
    expect(machine.service.start).not.toHaveBeenCalled()
  })

  it('treats a disconnect during validation as expected, not as an error', async () => {
    const pending = deferred<void>()
    validator.parseClientMsg.mockReturnValue({ method: ClientMethods.ACTIVATION, payload: { uuid: clientId } })
    validator.validateActivationMsg.mockReturnValue(pending.promise)
    const error = vi.spyOn(logger, 'error')
    const run = processor.processData('message', clientId)
    listener.onClientDisconnected(clientId)
    pending.resolve()
    expect(await run).toBeNull()
    expect(error).not.toHaveBeenCalled()
  })

  it('ignores a response that arrives after the client has gone', async () => {
    listener.onClientDisconnected(clientId)
    await expect(processor.handleResponse({ payload: '' } as any, clientId)).resolves.toBeUndefined()
  })

  it('treats a client whose connection was aborted as disconnected, even before its entry is removed', () => {
    expect(requireConnectedClient(clientId)).toBe(devices[clientId])
    devices[clientId].disconnectController?.abort()
    expect(() => requireConnectedClient(clientId)).toThrow(ClientDisconnectedError)
  })

  it('closes the TLS tunnel and drops the client entry', () => {
    const close = vi.fn()
    devices[clientId].tlsTunnelManager = { close } as any
    listener.onClientDisconnected(clientId)
    expect(close).toHaveBeenCalledTimes(1)
    expect(devices[clientId]).toBeUndefined()
  })

  describe('WS-Man requests', () => {
    const request = (retries = 0): Promise<unknown> =>
      invokeWsmanCall({ clientId, xmlMessage: '<a:Action>test</a:Action>', httpHandler: new HttpHandler() }, retries)

    it('are not sent for a client that is already gone', async () => {
      delete devices[clientId]
      await expect(request()).rejects.toBeInstanceOf(ClientDisconnectedError)
      expect(send).not.toHaveBeenCalled()
    })

    it('release a pending request at once instead of waiting for its timeout', async () => {
      const pending = request()
      const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush()
      expect(send).toHaveBeenCalledTimes(1)
      const disconnectedAt = Date.now()
      listener.onClientDisconnected(clientId)
      await rejected
      // The request timeout is one second; a released request settles far sooner.
      expect(Date.now() - disconnectedAt).toBeLessThan(Environment.Config.delay_timer * 1000 * 0.5)
    })

    it('are not retried once the client has gone', async () => {
      const pending = request(2)
      const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush()
      expect(send).toHaveBeenCalledTimes(1)
      // A retryable failure leaves the request waiting to be sent again; the client disconnects meanwhile.
      const device = devices[clientId]
      device.reject(new CONNECTION_RESET_ERROR())
      delete devices[clientId]
      await rejected
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(send).toHaveBeenCalledTimes(1)
      devices[clientId] = device // let afterEach clean up
    })

    it('leave no request timeout running once a request is released', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const pending = request()
      const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush()
      expect(vi.getTimerCount()).toBe(1) // the request timeout is armed
      listener.onClientDisconnected(clientId)
      await rejected
      expect(vi.getTimerCount()).toBe(0)
    })

    // Fake timers: a wait that is not ended by the disconnect would never finish, and a timer left armed shows up.
    it('end a retry delay as soon as the client disconnects, leaving no timer behind', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      Environment.Config.delay_tls_timer = 30
      const pending = request(2)
      const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush()
      devices[clientId].reject(new CONNECTION_RESET_ERROR())
      await flush() // the request is now sleeping out the 30 second retry delay
      expect(vi.getTimerCount()).toBeGreaterThan(0)
      listener.onClientDisconnected(clientId)
      await rejected
      expect(vi.getTimerCount()).toBe(0)
      expect(send).toHaveBeenCalledTimes(1)
    })

    it('end the wait for AMT reconfiguration as soon as the client disconnects, leaving no timer behind', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      Environment.Config.delay_tls_timer = 30
      devices[clientId].amtReconfiguring = true
      const pending = request()
      const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush()
      expect(send).not.toHaveBeenCalled() // still waiting, nothing sent yet
      expect(vi.getTimerCount()).toBe(1)
      listener.onClientDisconnected(clientId)
      await rejected
      expect(vi.getTimerCount()).toBe(0)
      expect(send).not.toHaveBeenCalled()
    })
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

  it('stops tracking an actor that errors, and still reports its error', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const failing = createActor(
      createMachine({
        initial: 'running',
        states: {
          running: {
            entry: () => {
              throw new Error('boom inside machine')
            }
          }
        }
      })
    )
    const message = { payload: { uuid: clientId, task: 'synctime' }, tenantId: '' } as ClientMsg
    await processor.maintainDevice(message, clientId, { service: failing } as any)
    expect(devices[clientId].operationActors).toEqual([])
    // xstate reports an unhandled actor error asynchronously, by throwing from a timer.
    expect(() => vi.runOnlyPendingTimers()).toThrow('boom inside machine')
  })

  it('rejects a TLS handshake that is still pending when the tunnel is closed', async () => {
    const tunnel = new TLSTunnelManager({ send: vi.fn() } as any, clientId, false)
    const pending = tunnel.connect()
    const rejected = expect(pending).rejects.toThrow('TLS tunnel closed')
    tunnel.close()
    await rejected
  })

  it('does not track an actor for a maintenance request that cannot be built', async () => {
    const actor = createActor(new Maintenance().machine, { input: {} as any })
    const message = { payload: { uuid: clientId, task: 'unknowntask' }, tenantId: '' } as ClientMsg
    await expect(processor.maintainDevice(message, clientId, { service: actor } as any)).rejects.toThrow()
    expect(devices[clientId].operationActors ?? []).toEqual([])
  })

  it('reports a disconnect, not a TLS failure, when a pending handshake is closed', async () => {
    devices[clientId].tlsEnforced = true
    devices[clientId].ClientSocket = { send: vi.fn() } as any
    const error = vi.spyOn(Logger.prototype, 'error')
    const pending = new Activation().initializeTLSTunnel({ input: { clientId } as any })
    const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
    listener.onClientDisconnected(clientId)
    await rejected
    expect(error.mock.calls.map(([message]) => String(message)).join('\n')).not.toMatch(/TLS tunnel/)
  })

  describe('an Enterprise Assistant request', () => {
    const connectAssistant = (): void => {
      new WSEnterpriseAssistantListener(logger).onClientConnected({ send: vi.fn(), on: vi.fn() } as any)
    }
    afterEach(() => {
      delete promises[clientId]
    })

    it('ends its wait when the client disconnects, clearing its timer and promise entry', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      connectAssistant()
      const pending = invokeEnterpriseAssistantCall({ clientId, message: {} })
      const rejected = expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError)
      await flush()
      expect(promises[clientId]).toBeDefined()
      expect(vi.getTimerCount()).toBe(1) // the reply timeout is armed
      listener.onClientDisconnected(clientId)
      await rejected
      expect(promises[clientId]).toBeUndefined()
      expect(vi.getTimerCount()).toBe(0)
    })

    it('still returns the reply, and clears its timeout, while the client is connected', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      connectAssistant()
      const pending = invokeEnterpriseAssistantCall({ clientId, message: {} })
      await flush()
      promises[clientId].resolve({ nodeid: clientId })
      await expect(pending).resolves.toEqual({ nodeid: clientId })
      expect(vi.getTimerCount()).toBe(0)
    })
  })
})
