/*********************************************************************
 * Copyright (c) Intel Corporation 2024
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi, type Mock } from 'vitest'
import { randomUUID } from 'node:crypto'
import { devices } from '../devices.js'
import { HttpHandler } from '../HttpHandler.js'
import { Environment } from '../utils/Environment.js'
import { config } from '../test/helper/Config.js'

import { CONNECTION_RESET_ERROR, TLS_TUNNEL_ERROR } from '../utils/constants.js'

Environment.Config = config

// Mock TLSTunnelManager so retry path can create a new tunnel
const mockConnect = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const mockOnData = vi.hoisted(() => vi.fn())
const mockClose = vi.hoisted(() => vi.fn())
let mockSend = vi.fn().mockResolvedValue(undefined)

vi.mock('../TLSTunnelManager.js', () => ({
  TLSTunnelManager: vi.fn().mockImplementation(function () {
    return {
      connect: mockConnect,
      send: (data: any) => mockSend(data),
      onData: mockOnData,
      close: mockClose,
      getSessionId: () => 'mock-session'
    }
  })
}))

const { invokeWsmanCall } = await import('./common.js')

describe('invokeWsmanCall CONNECTION_RESET_ERROR retry', () => {
  const clientId = randomUUID()
  let context: any
  let originalDelayTlsTimer: number

  beforeEach(() => {
    originalDelayTlsTimer = Environment.Config.delay_tls_timer
    // Use minimal delays for real-timer tests
    Environment.Config.delay_tls_timer = 0.01 // 10ms

    mockConnect.mockReset()
    mockConnect.mockResolvedValue(undefined)
    mockOnData.mockClear()
    mockClose.mockClear()

    mockSend = vi.fn<any>().mockResolvedValue(undefined)

    const initialTunnelManager = {
      close: vi.fn(),
      connect: vi.fn<any>().mockResolvedValue(undefined),
      send: vi.fn<any>().mockResolvedValue(undefined),
      onData: vi.fn(),
      getSessionId: () => 'initial-session'
    }

    devices[clientId] = {
      disconnectController: new AbortController(),
      ClientSocket: { send: vi.fn() } as any,
      connectionParams: { guid: clientId, port: 16992, digestChallenge: null },
      tlsEnforced: true,
      tlsTunnelManager: initialTunnelManager as any,
      tlsTunnelSessionId: 'initial-session',
      tlsTunnelNeedsReset: false
    } as any

    context = {
      clientId,
      xmlMessage: '<test/>',
      httpHandler: new HttpHandler()
    }
  })

  afterEach(() => {
    Environment.Config.delay_tls_timer = originalDelayTlsTimer
    delete devices[clientId]
  })

  it('should retry once on CONNECTION_RESET_ERROR and succeed', async () => {
    // First call: initial tunnel's send triggers CONNECTION_RESET_ERROR
    const initialTunnel = devices[clientId].tlsTunnelManager!
    ;(initialTunnel.send as Mock).mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].reject(new CONNECTION_RESET_ERROR())
      })
    })

    // Retry call: mocked TLSTunnelManager's send triggers success
    mockSend = vi.fn().mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].resolve({ retried: true })
      })
    })

    const result = await invokeWsmanCall(context)
    expect(result).toEqual({ retried: true })
    expect(devices[clientId].amtReconfiguring).not.toBe(true)
  })

  it('should throw CONNECTION_RESET_ERROR on second consecutive reset', async () => {
    // Both calls trigger CONNECTION_RESET_ERROR
    const initialTunnel = devices[clientId].tlsTunnelManager!
    ;(initialTunnel.send as Mock).mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].reject(new CONNECTION_RESET_ERROR())
      })
    })

    mockSend = vi.fn().mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].reject(new CONNECTION_RESET_ERROR())
      })
    })

    await expect(invokeWsmanCall(context)).rejects.toBeInstanceOf(CONNECTION_RESET_ERROR)
  })

  it('should clean up TLS tunnel before retrying on CONNECTION_RESET_ERROR', async () => {
    const initialTunnel = devices[clientId].tlsTunnelManager!
    const initialCloseSpy = initialTunnel.close as Mock
    ;(initialTunnel.send as Mock).mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].reject(new CONNECTION_RESET_ERROR())
      })
    })

    // Retry succeeds
    mockSend = vi.fn().mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].resolve({ success: true })
      })
    })

    await invokeWsmanCall(context)

    // Original tunnel was closed during cleanup
    expect(initialCloseSpy).toHaveBeenCalled()
    // New tunnel was created on retry
    expect(mockConnect).toHaveBeenCalled()
  })

  it('should retry TLS tunnel connect failures while AMT is still reconfiguring', async () => {
    devices[clientId].tlsTunnelManager = undefined
    devices[clientId].tlsTunnelSessionId = undefined
    devices[clientId].tlsTunnelNeedsReset = true
    devices[clientId].amtReconfiguring = true

    mockConnect.mockRejectedValueOnce(new Error('AMT TLS stack not ready'))
    mockConnect.mockResolvedValueOnce(undefined)
    mockSend = vi.fn<any>().mockImplementation(async () => {
      queueMicrotask(() => {
        devices[clientId].resolve({ retried: 'after-connect-failure' })
      })
    })

    const result = await invokeWsmanCall(context)

    expect(result).toEqual({ retried: 'after-connect-failure' })
    expect(mockConnect).toHaveBeenCalledTimes(2)
    expect(devices[clientId].amtReconfiguring).toBe(false)
  })

  it('should stop retrying TLS tunnel connect failures after the retry budget is exhausted', async () => {
    devices[clientId].tlsTunnelManager = undefined
    devices[clientId].tlsTunnelSessionId = undefined
    devices[clientId].tlsTunnelNeedsReset = true
    devices[clientId].amtReconfiguring = true

    mockConnect.mockRejectedValue(new Error('AMT TLS stack not ready'))

    await expect(invokeWsmanCall(context)).rejects.toBeInstanceOf(TLS_TUNNEL_ERROR)
    expect(mockConnect).toHaveBeenCalledTimes(3)
  })
})
