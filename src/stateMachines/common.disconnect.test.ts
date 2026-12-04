/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { devices } from '../devices.js'
import { setupTestClient } from '../test/helper/Config.js'
import { ClientDisconnectedError, mpsRequest, rejectOnDisconnect, sleepWhileConnected } from './common.js'

describe('disconnect wait cleanup', () => {
  let clientId: string
  beforeEach(() => {
    vi.useFakeTimers()
    clientId = setupTestClient()
  })
  afterEach(() => {
    delete devices[clientId]
    vi.useRealTimers()
  })

  it('removes the shared abort listener when disposed', () => {
    const signal = devices[clientId].disconnectController.signal
    const remove = vi.spyOn(signal, 'removeEventListener')
    const wait = rejectOnDisconnect(clientId)
    wait.dispose()
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
  })

  it('rejects a disconnected wait and releases its timer and listener', async () => {
    const controller = devices[clientId].disconnectController
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    const wait = sleepWhileConnected(clientId, 1000)
    const rejected = expect(wait).rejects.toBeInstanceOf(ClientDisconnectedError)
    controller.abort()
    await rejected
    expect(vi.getTimerCount()).toBe(0)
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
  })

  it('releases its listener after a successful wait', async () => {
    const remove = vi.spyOn(devices[clientId].disconnectController.signal, 'removeEventListener')
    const wait = sleepWhileConnected(clientId, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    await wait
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('refuses a wait when the controller is already aborted', async () => {
    devices[clientId].disconnectController.abort()
    await expect(sleepWhileConnected(clientId, 1000)).rejects.toBeInstanceOf(ClientDisconnectedError)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('MPS request error normalization', () => {
  it('preserves genuine request failures for a connected client', async () => {
    const clientId = setupTestClient()
    const error = new Error('MPS unavailable')
    try {
      await expect(
        mpsRequest(clientId, async () => {
          throw error
        })
      ).rejects.toBe(error)
    } finally {
      delete devices[clientId]
    }
  })

  it('normalizes an in-flight abort and passes the controller signal', async () => {
    const clientId = setupTestClient()
    const controller = devices[clientId].disconnectController
    try {
      await expect(
        mpsRequest(clientId, async ({ signal }) => {
          expect(signal).toBe(controller.signal)
          controller.abort()
          throw new Error('AbortError')
        })
      ).rejects.toBeInstanceOf(ClientDisconnectedError)
    } finally {
      delete devices[clientId]
    }
  })

  it('does not start an MPS request for a missing client', async () => {
    const request = vi.fn()
    await expect(mpsRequest('missing', request)).rejects.toBeInstanceOf(ClientDisconnectedError)
    expect(request).not.toHaveBeenCalled()
  })

  it('preserves the lifecycle-free validation request path', async () => {
    const request = vi.fn().mockResolvedValue('response')
    await expect(mpsRequest(undefined, request)).resolves.toBe('response')
    expect(request).toHaveBeenCalledWith({})
  })
})
