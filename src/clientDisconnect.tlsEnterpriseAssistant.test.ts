/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { TLSTunnelManager } from './TLSTunnelManager.js'
import Logger from './Logger.js'
import { Activation } from './stateMachines/activation.js'
import { WSEnterpriseAssistantListener, promises } from './WSEnterpriseAssistantListener.js'
import { invokeEnterpriseAssistantCall } from './stateMachines/common.js'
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

describe('client disconnects: tlsEnterpriseAssistant', () => {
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

  it('rejects a TLS handshake that is still pending when the tunnel is closed', async () => {
    const tunnel = new TLSTunnelManager({ send: vi.fn() } as any, clientId, false)
    const pending = tunnel.connect()
    const rejected = expect(pending).rejects.toThrow('TLS tunnel closed')
    tunnel.close()
    await rejected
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
