/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import http from 'node:http'
import { type AddressInfo, type Socket } from 'node:net'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataProcessor } from './DataProcessor.js'
import { WebSocketListener } from './WebSocketListener.js'
import { Validator } from './Validator.js'
import { devices } from './devices.js'
import Logger from './Logger.js'
import { Environment } from './utils/Environment.js'
import { config } from './test/helper/Config.js'
import { MqttProvider } from './utils/MqttProvider.js'
import { ClientDisconnectedError } from './stateMachines/common.js'
import { Activation } from './stateMachines/activation.js'
import { Deactivation } from './stateMachines/deactivation.js'
import { CIRAConfiguration } from './stateMachines/ciraConfiguration.js'
import { ChangePassword } from './stateMachines/maintenance/changePassword.js'
import { SyncHostName } from './stateMachines/maintenance/syncHostName.js'
import { SyncDeviceInfo } from './stateMachines/maintenance/syncDeviceInfo.js'

// The machines create a Configurator; keep it from starting database initialization.
vi.mock('./Configurator.js', () => ({
  Configurator: function () {
    return { ready: Promise.resolve() }
  }
}))

const delay = async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))

// A stand-in for MPS: it either never answers or keeps answering 503, and records every request it receives.
let mode: 'hang' | 'fail' | 'slow'
const requests: string[] = []
const sockets = new Set<Socket>()
let server: http.Server
let mpsUrl: string

beforeAll(async () => {
  server = http.createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`)
    if (mode === 'fail') {
      response.statusCode = 503
      response.end()
    } else if (mode === 'slow') {
      setTimeout(() => response.end('{}'), 200)
    }
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  mpsUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  sockets.forEach((socket) => socket.destroy())
  await new Promise((resolve) => server.close(resolve))
})

describe('MPS requests when the client disconnects', () => {
  const logger = new Logger('mps cancellation test')
  let clientId: string
  let listener: WebSocketListener

  beforeEach(() => {
    Environment.Config = { ...config, mps_server: mpsUrl, prevent_orphaned_devices: true }
    requests.length = 0
    clientId = randomUUID()
    devices[clientId] = {
      ClientId: clientId,
      uuid: clientId,
      disconnectController: new AbortController(),
      ClientData: { payload: {} },
      status: {},
      tls: {}
    } as any
    listener = new WebSocketListener(logger, new DataProcessor(logger, {} as any))
  })

  afterEach(() => {
    listener.onClientDisconnected(clientId)
    sockets.forEach((socket) => socket.destroy())
  })

  const validator = new Validator(logger, {} as any)
  const cases: { name: string; run: () => Promise<unknown> }[] = [
    {
      name: 'deactivation removeDeviceFromMPS',
      run: async () => await new Deactivation().removeDeviceFromMPS({ input: { clientId, tenantId: 't' } as any })
    },
    {
      name: 'activation getDeviceFromMPS',
      run: async () =>
        await new Activation().getDeviceFromMPS({ input: { clientId, profile: { tenantId: 't' } } as any })
    },
    {
      name: 'activation saveDeviceInfoToMPS',
      run: async () => await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: { tags: [] } } as any })
    },
    {
      name: 'CIRA saveDeviceToMPS',
      run: async () =>
        await new CIRAConfiguration().saveDeviceToMPS({ input: { clientId, ciraConfig: {}, profile: {} } as any })
    },
    {
      name: 'changePassword refreshMPS',
      run: async () => await new ChangePassword().refreshMPS({ input: { clientId } as any })
    },
    {
      name: 'syncHostName saveToMPS',
      run: async () =>
        await new SyncHostName().saveToMPS({
          input: { clientId, hostNameInfo: { hostname: 'host', dnsSuffixOS: 'example.com' } } as any
        })
    },
    {
      name: 'syncDeviceInfo getDeviceFromMPS',
      run: async () => await new SyncDeviceInfo().getDeviceFromMPS({ input: { clientId } as any })
    },
    {
      name: 'syncDeviceInfo saveToMPS',
      run: async () =>
        await new SyncDeviceInfo().saveToMPS({ input: { clientId, deviceInfo: {}, existingDeviceInfo: null } as any })
    },
    {
      name: 'Validator updateTags',
      run: async () => await validator.updateTags(clientId, { tags: ['tag'] } as any, clientId)
    },
    {
      name: 'Validator verifyDeviceNotAlreadyRegistered',
      run: async () =>
        await validator.verifyDeviceNotAlreadyRegistered(
          { payload: { uuid: clientId } } as any,
          { tenantId: 't' } as any,
          clientId
        )
    }
  ]

  const waitForRequests = async (count: number): Promise<void> => {
    for (let waited = 0; requests.length < count && waited < 2000; waited += 10) await delay(10)
    expect(requests.length).toBeGreaterThanOrEqual(count)
  }

  // These calls catch request errors, so a cancellation must not be mistaken for an MPS failure.
  const endsAsDisconnected = [
    'activation getDeviceFromMPS',
    'activation saveDeviceInfoToMPS',
    'changePassword refreshMPS',
    'Validator updateTags',
    'Validator verifyDeviceNotAlreadyRegistered'
  ]

  it.each(cases)('$name stops waiting for MPS once the client has disconnected', async ({ name, run }) => {
    mode = 'hang' // MPS accepts the request and never answers; got has no timeout of its own
    const publishEvent = vi.spyOn(MqttProvider, 'publishEvent')
    const logError = vi.spyOn(Logger.prototype, 'error')
    const outcome = run().then(
      () => ({ settled: true, error: undefined as unknown }),
      (error: unknown) => ({ settled: true, error })
    )
    await waitForRequests(1)
    listener.onClientDisconnected(clientId)
    const result = await Promise.race([outcome, delay(2000).then(() => ({ settled: false, error: undefined }))])
    expect(result.settled).toBe(true)
    if (endsAsDisconnected.includes(name)) expect(result.error).toBeInstanceOf(ClientDisconnectedError)
    else expect(result.error).toBeDefined()
    // A cancelled request is not an MPS failure: no failure event, no error log.
    expect(publishEvent).not.toHaveBeenCalled()
    expect(logError.mock.calls.map(([message]) => String(message)).join('\n')).not.toMatch(
      /unable to (register|persist)/
    )
  })

  // got retries GET and DELETE on a 503 after about a second; none of those may be sent after the disconnect.
  it.each(cases.filter(({ name }) => /^(deactivation|activation getDeviceFromMPS)/.test(name)))(
    '$name sends no further request after disconnect while MPS keeps failing',
    async ({ run }) => {
      mode = 'fail'
      const outcome = run().then(
        () => 'finished',
        () => 'finished'
      )
      await waitForRequests(1)
      const sentBeforeDisconnect = requests.length
      listener.onClientDisconnected(clientId)
      await outcome
      await delay(1500)
      expect(requests.length).toBe(sentBeforeDisconnect)
    }
  )

  // rpc-go closes the socket on the terminal reply, just before this write: it must still complete.
  it('persists the final status even when the client disconnects while the write is pending', async () => {
    mode = 'slow'
    const clientObj = devices[clientId]
    const outcome = new Activation().persistProvisioningStatusToMPS({
      clientId,
      profile: { tags: [] } as any,
      success: true
    })
    await waitForRequests(1)
    listener.onClientDisconnected(clientId)
    await outcome
    expect(requests).toEqual(['POST /api/v1/devices'])
    expect(clientObj.registeredInMPS).toBe(true)
  })

  it('keeps retrying a failing MPS while the client stays connected', async () => {
    mode = 'fail'
    void cases[0].run().catch(() => {}) // afterEach disconnects, which ends it
    await waitForRequests(2) // the retry that the disconnect tests must not see
    expect(requests.length).toBeGreaterThan(1)
  })
})
