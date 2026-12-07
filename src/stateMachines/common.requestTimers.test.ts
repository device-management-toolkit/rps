/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { devices } from '../devices.js'
import { HttpHandler } from '../HttpHandler.js'
import Logger from '../Logger.js'
import { WSEnterpriseAssistantListener, promises } from '../WSEnterpriseAssistantListener.js'
import { config } from '../test/helper/Config.js'
import { Environment } from '../utils/Environment.js'
import { invokeEnterpriseAssistantCall, invokeWsmanCall } from './common.js'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve))
}

describe('request timeout cleanup', () => {
  let clientId: string

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    Environment.Config = { ...config, wsman_max_attempts: 1 }
    clientId = randomUUID()
    devices[clientId] = {
      disconnectController: new AbortController(),
      ClientId: clientId,
      ClientSocket: { send: vi.fn() },
      ClientData: { payload: {} },
      connectionParams: { guid: clientId, port: 16992 }
    } as any
  })

  afterEach(() => {
    delete devices[clientId]
    delete promises[clientId]
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it.each(['resolve', 'reject'] as const)('clears the WSMAN timeout when the request %ss', async (outcome) => {
    const pending = invokeWsmanCall({
      clientId,
      xmlMessage: '<a:Action>test</a:Action>',
      httpHandler: new HttpHandler()
    })
    const settled = pending.then(
      () => 'resolve',
      () => 'reject'
    )
    await flush()
    expect(vi.getTimerCount()).toBe(1)
    if (outcome === 'resolve') devices[clientId].resolve({})
    else devices[clientId].reject(new Error('request failed'))
    expect(await settled).toBe(outcome)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['resolve', 'reject'] as const)(
    'clears the Enterprise Assistant timeout when its reply %ss',
    async (outcome) => {
      new WSEnterpriseAssistantListener(new Logger('request timer test')).onClientConnected({
        send: vi.fn(),
        on: vi.fn()
      } as any)
      const pending = invokeEnterpriseAssistantCall({ clientId, message: {} })
      const settled = pending.then(
        () => 'resolve',
        () => 'reject'
      )
      await flush()
      expect(vi.getTimerCount()).toBe(1)
      if (outcome === 'resolve') promises[clientId].resolve({ nodeid: clientId })
      else promises[clientId].reject(new Error('assistant failed'))
      expect(await settled).toBe(outcome)
      expect(vi.getTimerCount()).toBe(0)
    }
  )
})
