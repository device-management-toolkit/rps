/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Startup in console mode checks that the database is Console's (verifyConsoleSchema) after the
// database wait and before anything listens; with the flag off the check is never made.

import { vi } from 'vitest'

const listen = vi.hoisted(() => vi.fn())
const wsConnect = vi.hoisted(() => vi.fn())
const eaConnect = vi.hoisted(() => vi.fn())
const logError = vi.hoisted(() => vi.fn())
const db = vi.hoisted(() => ({ query: vi.fn(), verifySchema: vi.fn() }))
// Environment.ts replaces process.env with parsed values on import; a fresh import needs the raw strings.
const rawEnv = vi.hoisted(() => ({ ...process.env }))

vi.mock('./data/console/tables/devices.js', () => ({
  verifyConsoleSchema: async (checked: unknown) => {
    expect(checked).toBe(db)
    await db.verifySchema()
  }
}))

vi.mock('exponential-backoff', () => ({
  backOff: async (fn: () => Promise<unknown>) => await fn()
}))
vi.mock('./Configurator.js', () => ({
  Configurator: function () {
    return { ready: Promise.resolve(), secretsManager: { health: async () => ({}) }, dataProcessor: {} }
  }
}))
vi.mock('./WebSocketListener.js', () => ({
  WebSocketListener: class {
    connect = wsConnect
  }
}))
vi.mock('./WSEnterpriseAssistantListener.js', () => ({
  WSEnterpriseAssistantListener: class {
    connect = eaConnect
  }
}))
vi.mock('./utils/MqttProvider.js', () => ({
  MqttProvider: class {
    static publishEvent(): void {}
    connectBroker(): void {}
  }
}))
vi.mock('./factories/DbCreatorFactory.js', () => ({
  DbCreatorFactory: class {
    async getDb(): Promise<unknown> {
      return db
    }
  }
}))
vi.mock('./Logger.js', () => ({
  default: class {
    error = logError
    info = vi.fn()
    debug = vi.fn()
    warn = vi.fn()
    silly = vi.fn()
    verbose = vi.fn()
  }
}))
vi.mock('express', async (importOriginal) => {
  const actual: any = await importOriginal()
  const createApp = actual.default
  const stubbedCreateApp = Object.assign((...args: any[]) => {
    const app = createApp(...args)
    app.listen = listen
    return app
  }, createApp)
  return { ...actual, default: stubbedCreateApp }
})

describe('startup check that the database is Console', () => {
  const parsedEnv = process.env
  let exit: ReturnType<typeof vi.spyOn>

  async function startUp(consoleMode: boolean): Promise<void> {
    vi.resetModules()
    process.env = { ...rawEnv }
    const { Environment } = await import('./utils/Environment.js')
    Environment.Config.consul_enabled = false
    Environment.Config.console_mode = consoleMode
    process.env.node_env = 'production' // the startup chain is skipped under 'test'
    await import('./Index.js')
  }

  beforeEach(() => {
    vi.clearAllMocks()
    db.query.mockResolvedValue({ rows: [] })
    db.verifySchema.mockResolvedValue(undefined)
    exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as any)
  })
  afterEach(() => {
    process.env = parsedEnv
    exit.mockRestore()
  })

  it('fails startup through the usual failure path when the probe rejects, and nothing listens', async () => {
    const failure = new Error('not a Console database')
    db.verifySchema.mockRejectedValue(failure)
    await startUp(true)
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(0)
    })
    expect(db.query).toHaveBeenCalledWith('SELECT 1')
    expect(db.verifySchema).toHaveBeenCalledTimes(1)
    expect(logError).toHaveBeenCalledWith(failure)
    expect(listen).not.toHaveBeenCalled()
    expect(wsConnect).not.toHaveBeenCalled()
    expect(eaConnect).not.toHaveBeenCalled()
  })

  it('starts when the probe resolves, after the database wait', async () => {
    await startUp(true)
    await vi.waitFor(() => {
      expect(listen).toHaveBeenCalledTimes(1)
    })
    expect(db.query.mock.invocationCallOrder[0]).toBeLessThan(db.verifySchema.mock.invocationCallOrder[0])
    expect(db.verifySchema.mock.invocationCallOrder[0]).toBeLessThan(listen.mock.invocationCallOrder[0])
    expect(wsConnect).toHaveBeenCalledTimes(1)
    expect(eaConnect).toHaveBeenCalledTimes(1)
    expect(exit).not.toHaveBeenCalled()
  })

  it('never calls the probe with console_mode off', async () => {
    await startUp(false)
    await vi.waitFor(() => {
      expect(listen).toHaveBeenCalledTimes(1)
    })
    expect(db.verifySchema).not.toHaveBeenCalled()
    expect(exit).not.toHaveBeenCalled()
  })
})
