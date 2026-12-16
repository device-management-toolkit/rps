/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'
import { once } from 'node:events'
import { type Server } from 'node:http'
import { type AddressInfo } from 'node:net'
import { type ISecretManagerService } from './interfaces/ISecretManagerService.js'
import { type IDB } from './interfaces/database/IDb.js'
import { config } from './test/helper/Config.js'

const backOffSpy = vi.hoisted(() => vi.fn())
const processServiceConfigsSpy = vi.hoisted(() => vi.fn().mockReturnValue(Promise.resolve()))
const waitForServiceManagerSpy = vi.hoisted(() => vi.fn().mockReturnValue(Promise.resolve(true)))
vi.mock('exponential-backoff', () => ({
  backOff: backOffSpy
}))
vi.mock('./serviceManager.js', () => ({
  processServiceConfigs: processServiceConfigsSpy,
  waitForServiceManager: waitForServiceManagerSpy
}))
vi.mock('./Configurator.js', () => ({
  Configurator: vi.fn().mockImplementation(function () {
    return { ready: Promise.resolve() }
  })
}))
// Keep a handle on each express app Index.ts creates so the mounted routes can be exercised.
const createdApps = vi.hoisted(() => [] as any[])
// Environment.ts replaces process.env with parsed values on import; a fresh import needs the raw strings.
const rawEnv = vi.hoisted(() => ({ ...process.env }))
vi.mock('express', async (importOriginal) => {
  const actual: any = await importOriginal()
  const createApp = actual.default
  const trackedCreateApp = Object.assign((...args: any[]) => {
    const app = createApp(...args)
    createdApps.push(app)
    return app
  }, createApp)
  return { ...actual, default: trackedCreateApp }
})
// Stand-ins for the full admin API and the health handler, so a response tells which one ran.
vi.mock('./routes/index.js', async () => {
  const { Router } = await vi.importActual<typeof import('express')>('express')
  const router = Router()
  router.get('/admin/profiles', (req, res) => {
    res.status(200).json({ source: 'all-routes' })
  })
  return { default: router }
})
vi.mock('./routes/admin/health/getHealth.js', () => ({
  getHealthCheck: (req: any, res: any): void => {
    res.status(200).json({ source: 'health', dbInjected: req.db != null })
  }
}))
// Each fresh Index import would otherwise log "MQTT is turned off".
vi.mock('./utils/MqttProvider.js', () => ({
  MqttProvider: class {
    static publishEvent(): void {}
    connectBroker(): void {}
  }
}))
vi.mock('./factories/DbCreatorFactory.js', () => ({
  DbCreatorFactory: class {
    async getDb(): Promise<unknown> {
      return { query: async () => null }
    }
  }
}))
const indexFile = await import('./Index.js')

describe('Index', () => {
  // const env = process.env
  afterEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    vi.resetAllMocks()
    // process.env = env
  })
  beforeEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
    vi.resetAllMocks()
    vi.resetModules()
    config.consul_enabled = false
    // process.env = { ...env }
    process.env.NODE_ENV = 'test'
    /*
    vi.mock('fs', () => ({
      existsSync: vi.fn(() => true),
      lstatSync: vi.fn(() => ({ isDirectory: () => true })),
      readdirSync: vi.fn(() => ['example.js'] as any)
    }))
    */
    // vi.mock('./middleware/custom/example', () => function (req, res, next) {})
  })

  /*
  it('should load custom middleware', async () => {
    const result = await indexFile.loadCustomMiddleware()
    expect(result.length).toBe(1)
  })
  */

  it('Should pass setupServiceManager', async () => {
    await indexFile.setupServiceManager(config)
    expect(processServiceConfigsSpy).toHaveBeenCalled()
    expect(waitForServiceManagerSpy).toHaveBeenCalled()
  })

  it('should wait for db', async () => {
    let shouldBeOk = false
    const dbMock: IDB = {
      query: vi.fn(() => {
        if (shouldBeOk) return null
        shouldBeOk = true
        throw new Error('error')
      })
    } as any
    await indexFile.waitForDB(dbMock)
    expect(backOffSpy).toHaveBeenCalled()
  })

  it('should wait for secret provider', async () => {
    let shouldBeOk = false
    const secretMock: ISecretManagerService = {
      health: vi.fn(() => {
        if (shouldBeOk) return null
        shouldBeOk = true
        throw new Error('error')
      })
    } as any
    await indexFile.waitForSecretsManager(secretMock)
    expect(backOffSpy).toHaveBeenCalled()
  })

  describe('REST routes', () => {
    let server: Server | undefined
    const parsedEnv = process.env

    // Index.ts wires its routes at import time, so each case loads a fresh copy with the flag set first.
    async function startIndex(consoleMode: boolean | undefined): Promise<string> {
      vi.resetModules()
      process.env = { ...rawEnv }
      const { Environment } = await import('./utils/Environment.js')
      Environment.Config.consul_enabled = false
      Environment.Config.console_mode = consoleMode
      createdApps.length = 0
      await import('./Index.js')
      const app = createdApps[0]
      server = app.listen(0, '127.0.0.1')
      await once(server as Server, 'listening')
      const { port } = (server as Server).address() as AddressInfo
      return `http://127.0.0.1:${port}/api/v1`
    }

    afterEach(async () => {
      process.env = parsedEnv
      if (server != null) {
        server.closeAllConnections()
        await new Promise((resolve) => server?.close(resolve))
        server = undefined
      }
    })

    it('mounts all routes when console_mode is false', async () => {
      const base = await startIndex(false)
      await vi.waitFor(async () => {
        const res = await fetch(`${base}/admin/profiles`)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ source: 'all-routes' })
      })
    })

    it('mounts all routes when console_mode is not set', async () => {
      const base = await startIndex(undefined)
      await vi.waitFor(async () => {
        const res = await fetch(`${base}/admin/profiles`)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ source: 'all-routes' })
      })
    })

    it('mounts all routes when console_mode is the number 1', async () => {
      const base = await startIndex(1 as unknown as boolean)
      await vi.waitFor(async () => {
        const res = await fetch(`${base}/admin/profiles`)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ source: 'all-routes' })
      })
    })

    it('mounts only health when console_mode is true', async () => {
      const base = await startIndex(true)
      await vi.waitFor(async () => {
        const res = await fetch(`${base}/admin/health`)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ source: 'health', dbInjected: true })
      })
      const profiles = await fetch(`${base}/admin/profiles`)
      expect(profiles.status).toBe(404)
    })
  })
})
