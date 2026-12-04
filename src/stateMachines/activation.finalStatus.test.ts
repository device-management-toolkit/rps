/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import http from 'node:http'
import { type AddressInfo, type Socket } from 'node:net'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { devices } from '../devices.js'
import Logger from '../Logger.js'
import { config } from '../test/helper/Config.js'
import { Environment } from '../utils/Environment.js'
import { Activation } from './activation.js'

vi.mock('../Configurator.js', () => ({
  Configurator: function () {
    return { ready: Promise.resolve() }
  }
}))

describe('final provisioning status persistence', () => {
  let server: http.Server
  let clientId: string
  let mode: 'slow' | 'hang'
  const sockets = new Set<Socket>()
  const requests: string[] = []

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`)
      if (mode === 'slow') setTimeout(() => response.end('{}'), 200)
    })
    server.on('connection', (socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  })

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve))
  })

  beforeEach(() => {
    Environment.Config = {
      ...config,
      mps_server: `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    }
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
  })

  afterEach(() => {
    delete devices[clientId]
    sockets.forEach((socket) => socket.destroy())
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const waitForRequest = async (): Promise<void> => {
    for (let attempt = 0; requests.length === 0 && attempt < 1000; attempt++) {
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
    expect(requests).toEqual(['POST /api/v1/devices'])
  }

  it('finishes a final write when RPC disconnects after the terminal reply', async () => {
    mode = 'slow'
    const clientObj = devices[clientId]
    const outcome = new Activation().persistProvisioningStatusToMPS({
      clientId,
      profile: { tags: [] } as any,
      success: true
    })
    await waitForRequest()
    clientObj.disconnectController?.abort()
    delete devices[clientId]
    await outcome
    expect(requests).toEqual(['POST /api/v1/devices'])
    expect(clientObj.registeredInMPS).toBe(true)
  })

  it('ends a hung final write after ten seconds without retrying or failing activation', async () => {
    mode = 'hang'
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const error = vi.spyOn(Logger.prototype, 'error')
    const outcome = new Activation().persistProvisioningStatusToMPS({
      clientId,
      profile: { tags: [] } as any,
      success: true
    })
    await waitForRequest()
    await vi.advanceTimersByTimeAsync(10001)
    await expect(outcome).resolves.toBeUndefined()
    expect(requests).toEqual(['POST /api/v1/devices'])
    expect(error).toHaveBeenCalledWith('unable to persist provisioning status to MPS', expect.any(Error))
    expect(devices[clientId].registeredInMPS).not.toBe(true)
  })
})
