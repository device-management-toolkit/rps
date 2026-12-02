/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { HttpHandler } from './HttpHandler.js'
import { Environment } from './utils/Environment.js'
import { CONNECTION_RESET_ERROR } from './utils/constants.js'
import { invokeWsmanCall } from './stateMachines/common.js'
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

describe('client disconnects: wsman', () => {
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
})
