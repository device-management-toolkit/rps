/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { createActor, createMachine, fromPromise } from 'xstate'
import { ClientMethods, type ClientMsg } from './models/RCS.Config.js'
import { Activation } from './stateMachines/activation.js'
import { Deactivation } from './stateMachines/deactivation.js'
import { Maintenance } from './stateMachines/maintenance/maintenance.js'
import { requireConnectedClient } from './stateMachines/common.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { devices } from './devices.js'
import { createDisconnectFixture, deferred, flush } from './test/helper/clientDisconnect.js'
import { ClientDisconnectedError } from './stateMachines/common.js'

// Every machine constructor creates a Configurator; avoid database initialization.
vi.mock('./Configurator.js', () => ({
  Configurator: function () {
    return { ready: Promise.resolve() }
  }
}))

describe('client disconnects: actorLifecycle', () => {
  let fixture: ReturnType<typeof createDisconnectFixture>
  let clientId: string
  let logger: any
  let send: ReturnType<typeof vi.fn>
  let validator: any
  let processor: any
  let listener: any

  beforeEach(() => {
    fixture = createDisconnectFixture()
    ;({ clientId, logger, send, validator, processor, listener } = fixture)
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

  it('does not track an actor for a maintenance request that cannot be built', async () => {
    const actor = createActor(new Maintenance().machine, { input: {} as any })
    const message = { payload: { uuid: clientId, task: 'unknowntask' }, tenantId: '' } as ClientMsg
    await expect(processor.maintainDevice(message, clientId, { service: actor } as any)).rejects.toThrow()
    expect(devices[clientId].operationActors ?? []).toEqual([])
  })
})
