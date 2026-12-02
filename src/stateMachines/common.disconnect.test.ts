/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { devices } from '../devices.js'
import { setupTestClient } from '../test/helper/Config.js'
import { ClientDisconnectedError, rejectOnDisconnect, sleepWhileConnected } from './common.js'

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
