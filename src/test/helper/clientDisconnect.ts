/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { randomUUID } from 'node:crypto'
import { vi } from 'vitest'
import { DataProcessor } from '../../DataProcessor.js'
import { WebSocketListener } from '../../WebSocketListener.js'
import { devices } from '../../devices.js'
import Logger from '../../Logger.js'
import { Environment } from '../../utils/Environment.js'
import { config } from './Config.js'

export const deferred = <T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } => {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve))
}

export const createDisconnectFixture = (): any => {
  Environment.Config = { ...config, delay_tls_timer: 0.05 }
  const clientId = randomUUID()
  const logger = new Logger('disconnect test')
  const send = vi.fn()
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
  const validator = {
    parseClientMsg: vi.fn(),
    validateActivationMsg: vi.fn(),
    validateDeactivationMsg: vi.fn(),
    validateMaintenanceMsg: vi.fn()
  }
  const processor = new DataProcessor(logger, validator)
  const listener = new WebSocketListener(logger, processor)
  return { clientId, logger, send, validator, processor, listener }
}
