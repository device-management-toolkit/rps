/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Every MPS device call RPS makes, side by side: with console_mode off, the exact method, URL and body
// sent today (pinned before console mode existed); with it on, the devices table call that replaces it.

import { vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createActor, fromPromise, waitFor } from 'xstate'
import { devices } from '../devices.js'
import { Environment } from '../utils/Environment.js'
import { config } from '../test/helper/Config.js'
import { ClientAction } from '../models/RCS.Config.js'
import Logger from '../Logger.js'
import ConsoleSecretManagerService from '../secrets/console/index.js'
import {
  type ConsoleDevice,
  ConsoleDeviceNotFoundError,
  ConsoleDeviceTenantError,
  ConsoleDevicesTable
} from '../data/console/tables/devices.js'
import { SecretManagerCreatorFactory } from '../factories/SecretManagerCreatorFactory.js'
import { ConsoleDecryptError } from '../utils/consoleCrypto.js'
import { createFakeConsoleDevicesTable, type FakeConsoleDevicesTable } from '../test/helper/fakeConsoleDevicesTable.js'

const gotMock = vi.hoisted(() => {
  const fn: any = vi.fn()
  fn.get = vi.fn()
  fn.post = vi.fn()
  fn.patch = vi.fn()
  fn.delete = vi.fn()
  // VaultService (inside the console secrets provider) builds its client with got.extend at construction.
  fn.extend = vi.fn(() => fn)
  return fn
})
vi.mock('got', () => ({ default: gotMock }))
// The devices table every console-mode branch reaches through consoleDevices(); replaced per test.
const table = vi.hoisted(() => ({ current: null as any }))
vi.mock('../utils/consoleDevice.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/consoleDevice.js')>()),
  consoleDevices: vi.fn(async () => table.current)
}))
const invokeWsmanCallSpy = vi.hoisted(() => vi.fn<any>())
vi.mock('./common.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./common.js')>()),
  invokeWsmanCall: invokeWsmanCallSpy
}))
vi.mock('../Configurator.js', () => ({
  Configurator: function () {
    return {
      ready: Promise.resolve(),
      secretsManager: {
        getSecretAtPath: vi.fn(async () => null),
        writeSecretWithObject: vi.fn(async () => true),
        deleteSecretAtPath: vi.fn(async () => true)
      },
      profileManager: {},
      domainCredentialManager: {}
    }
  }
}))
vi.mock('../factories/DbCreatorFactory.js', () => ({
  DbCreatorFactory: function () {
    return { getDb: async () => ({}) }
  }
}))

const { Activation } = await import('./activation.js')
const { CIRAConfiguration } = await import('./ciraConfiguration.js')
const { Deactivation } = await import('./deactivation.js')
const { ChangePassword } = await import('./maintenance/changePassword.js')
const { SyncDeviceInfo } = await import('./maintenance/syncDeviceInfo.js')
const { SyncHostName } = await import('./maintenance/syncHostName.js')
const { SyncIP } = await import('./maintenance/syncIP.js')
const { Validator } = await import('../Validator.js')
const { NetworkConfiguration } = await import('./networkConfiguration.js')

const MPS = config.mps_server
const GUID = '4c4c4544-004b-4210-8033-b6c04f504633'
const TENANT = 'tenant-a'
const signal = expect.any(AbortSignal)

let clientId: string

function newClient(): void {
  clientId = randomUUID()
  devices[clientId] = {
    ClientId: clientId,
    disconnectController: new AbortController(),
    ClientSocket: { send: vi.fn() } as any,
    unauthCount: 0,
    uuid: GUID,
    hostname: 'DESKTOP-OS',
    amtPassword: 'amt-pw',
    status: { Components: { Activation: { Result: 'Success', Mode: 'ACM', Details: 'Admin control mode.' } } },
    activatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ClientData: {
      tenantId: TENANT,
      payload: {
        ver: '16.1.25',
        build: '2050',
        sku: '16392',
        currentMode: 0,
        features: 'AMT Pro Corporate',
        fqdn: 'vprodemo.com',
        hostname: 'DESKTOP-OS',
        ipConfiguration: { ipAddress: '192.168.1.20' }
      }
    }
  } as any
}

const profile = (): any => ({
  profileName: 'acm',
  activation: ClientAction.ADMINCTLMODE,
  tags: ['a', 'b'],
  tenantId: TENANT
})

beforeEach(() => {
  Environment.Config = { ...config }
  vi.clearAllMocks()
  newClient()
})
afterEach(() => {
  Environment.Config = config
  delete devices[clientId]
})

describe('flag off: MPS requests are unchanged', () => {
  it('the activation tenant-check read GETs the device with the profile tenant', async () => {
    gotMock.mockResolvedValue({ body: '' })
    await new Activation().getDeviceFromMPS({ input: { clientId, profile: profile() } as any })
    expect(gotMock.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices/${GUID}?tenantId=${TENANT}`, { signal, method: 'GET' }]
    ])
  })

  it('the orphan-check read GETs the device with the encoded profile tenant', async () => {
    Environment.Config.prevent_orphaned_devices = true
    gotMock.mockResolvedValue({ body: '' })
    const validator = new Validator({ debug: vi.fn() } as any, {} as any)
    await validator.verifyDeviceNotAlreadyRegistered(
      { payload: { uuid: GUID } } as any,
      { tenantId: 'a b' } as any,
      clientId
    )
    expect(gotMock.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices/${GUID}?tenantId=a%20b`, { signal, method: 'GET' }]
    ])
  })

  it('the profile tags write PATCHes the tags of the device', async () => {
    gotMock.mockResolvedValue({})
    const validator = new Validator({ debug: vi.fn() } as any, {} as any)
    await validator.updateTags(GUID, profile(), clientId)
    expect(gotMock.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices`, { signal, method: 'PATCH', json: { guid: GUID, tags: ['a', 'b'] } }]
    ])
  })

  const mpsDeviceInfo = {
    fwVersion: '16.1.25',
    fwBuild: '2050',
    fwSku: '16392',
    currentMode: '0',
    features: 'AMT Pro Corporate',
    ipAddress: '192.168.1.20',
    status: { Activation: { Result: 'Success', Mode: 'ACM', Details: 'Admin control mode.' } },
    activatedAt: new Date('2026-12-01T00:00:00.000Z'),
    lastProvisionedAt: expect.any(Date),
    lastUpdated: expect.any(Date)
  }
  const mpsDevice = {
    guid: GUID,
    hostname: 'DESKTOP-OS',
    mpsusername: undefined,
    tags: ['a', 'b'],
    tenantId: TENANT,
    dnsSuffix: 'vprodemo.com',
    deviceInfo: mpsDeviceInfo
  }

  it('the device registration write POSTs the device after the secret write', async () => {
    gotMock.post.mockResolvedValue({})
    await new Activation().saveDeviceInfoToMPS({
      input: { clientId, profile: profile(), friendlyName: 'Friendly' } as any
    })
    expect(gotMock.post.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices`, { signal, json: { ...mpsDevice, friendlyName: 'Friendly' } }]
    ])
  })

  it('the final status write POSTs the device with a 10 s bound', async () => {
    gotMock.post.mockResolvedValue({})
    await new Activation().persistProvisioningStatusToMPS({ clientId, profile: profile(), success: true })
    expect(gotMock.post.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices`, { timeout: { request: 10000 }, json: mpsDevice }]
    ])
  })

  it('the final status write is sent by the final reply to the device after a success', async () => {
    gotMock.post.mockResolvedValue({})
    vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
    new Activation().sendMessageToDevice({
      context: { clientId, status: 'success', profile: profile(), friendlyName: null }
    })
    await vi.waitFor(() => {
      expect(gotMock.post).toHaveBeenCalledTimes(1)
    })
    expect(gotMock.post.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices`, { timeout: { request: 10000 }, json: mpsDevice }]
    ])
    vi.restoreAllMocks()
  })

  it('the CIRA username write POSTs the device with the CIRA username', async () => {
    gotMock.mockResolvedValue({})
    await new CIRAConfiguration().saveDeviceToMPS({
      input: { clientId, profile: profile(), ciraConfig: { username: 'admin', tenantId: TENANT } } as any
    })
    expect(gotMock.mock.calls).toStrictEqual([
      [
        `${MPS}/api/v1/devices`,
        {
          signal,
          method: 'POST',
          json: { guid: GUID, hostname: 'DESKTOP-OS', mpsusername: 'admin', tags: ['a', 'b'], tenantId: TENANT }
        }
      ]
    ])
  })

  it('the device delete on deactivation DELETEs the device with the message tenant', async () => {
    gotMock.mockResolvedValue({})
    await new Deactivation().removeDeviceFromMPS({ input: { clientId, tenantId: TENANT } as any })
    expect(gotMock.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices/${GUID}?tenantId=${TENANT}`, { signal, method: 'DELETE' }]
    ])
  })

  it('the refresh after a password change DELETEs the refresh route', async () => {
    gotMock.delete.mockResolvedValue({})
    await new ChangePassword().refreshMPS({ input: { clientId } as any })
    expect(gotMock.delete.mock.calls).toStrictEqual([[`${MPS}/api/v1/devices/refresh/${GUID}`, { signal }]])
  })

  it('the device-info sync GETs the device, then PATCHes its deviceInfo', async () => {
    gotMock.get.mockResolvedValue({ body: JSON.stringify({ deviceInfo: { status: 'kept' } }) })
    gotMock.patch.mockResolvedValue({ statusCode: 200 })
    const sync = new SyncDeviceInfo()
    const existing = await sync.getDeviceFromMPS({ input: { clientId } as any })
    await sync.saveToMPS({
      input: {
        clientId,
        existingDeviceInfo: existing,
        deviceInfo: { ver: '16.1.25', build: '2050', sku: '16392', currentMode: '2', features: 'AMT Pro Corporate' }
      } as any
    })
    expect(gotMock.get.mock.calls).toStrictEqual([[`${MPS}/api/v1/devices/${GUID}?tenantId=${TENANT}`, { signal }]])
    expect(gotMock.patch.mock.calls).toStrictEqual([
      [
        `${MPS}/api/v1/devices`,
        {
          signal,
          json: {
            guid: GUID,
            deviceInfo: {
              status: 'kept',
              fwVersion: '16.1.25',
              fwBuild: '2050',
              fwSku: '16392',
              currentMode: '2',
              features: 'AMT Pro Corporate',
              lastUpdated: expect.any(Date)
            }
          }
        }
      ]
    ])
  })

  it('the host-name sync PATCHes the hostname and DNS suffix', async () => {
    gotMock.patch.mockResolvedValue({ statusCode: 200 })
    await new SyncHostName().saveToMPS({
      input: { clientId, hostNameInfo: { hostname: 'new-host', dnsSuffixOS: 'corp.example' } } as any
    })
    expect(gotMock.patch.mock.calls).toStrictEqual([
      [`${MPS}/api/v1/devices`, { signal, json: { guid: GUID, hostname: 'new-host', dnsSuffix: 'corp.example' } }]
    ])
  })
})

function seedRow(fields: Partial<ConsoleDevice> = {}): ConsoleDevice {
  const row: ConsoleDevice = {
    guid: GUID,
    tenantId: TENANT,
    hostname: '192.168.1.20',
    friendlyName: 'DESKTOP-OS',
    dnsSuffix: 'vprodemo.com',
    tags: [],
    mpsUsername: '',
    useTLS: false,
    allowSelfSigned: false,
    currentMode: 'admin control mode',
    deviceInfo: { fwVersion: '16.1.25', osName: 'Ubuntu' },
    credentials: { AMT_PASSWORD: 'old-amt', MEBX_PASSWORD: 'old-mebx' },
    ...fields
  }
  fake.rows.set(GUID, row)
  return row
}

let fake: FakeConsoleDevicesTable

describe('console mode: the device row replaces every MPS call', () => {
  beforeEach(() => {
    Environment.Config = { ...config, console_mode: true }
    fake = createFakeConsoleDevicesTable()
    table.current = fake
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {})
    vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    table.current = null
  })

  // Everything any logger level received, as in the console secrets provider tests: neither the error object
  // nor its message was logged.
  const expectNotLogged = (failure: Error): void => {
    const levels = [
      'debug',
      'info',
      'warn',
      'error',
      'verbose',
      'silly'
    ] as const
    const logged = levels.flatMap((level) => vi.mocked(Logger.prototype[level]).mock.calls.flat())
    expect(logged).not.toContain(failure)
    expect(JSON.stringify(logged)).not.toContain(failure.message)
  }

  const expectNoMpsCall = (): void => {
    expect(gotMock).not.toHaveBeenCalled()
    expect(gotMock.get).not.toHaveBeenCalled()
    expect(gotMock.post).not.toHaveBeenCalled()
    expect(gotMock.patch).not.toHaveBeenCalled()
    expect(gotMock.delete).not.toHaveBeenCalled()
  }

  describe('the activation tenant-check read', () => {
    const check = async (): Promise<boolean> =>
      await new Activation().getDeviceFromMPS({ input: { clientId, profile: profile() } as any })

    it('lets a device with no row proceed', async () => {
      expect(await check()).toBe(true)
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
      expect(devices[clientId].registeredInMPS).toBeUndefined()
      expectNoMpsCall()
    })

    it('blocks a device whose row belongs to another tenant, as the empty MPS answer does', async () => {
      seedRow({ tenantId: 'tenant-b' })
      expect(await check()).toBe(false)
      expect(devices[clientId].existingDeviceInfo).toBeUndefined()
      expectNoMpsCall()
    })

    it('lets a device of this tenant proceed and stashes its deviceInfo', async () => {
      seedRow()
      expect(await check()).toBe(true)
      expect(devices[clientId].existingDeviceInfo).toStrictEqual({ fwVersion: '16.1.25', osName: 'Ubuntu' })
      expect(devices[clientId].registeredInMPS).toBe(true)
      expectNoMpsCall()
    })

    it.each([
      ['the leftover row of a failed first attempt', { currentMode: '' }],
      ['a discovered row', { currentMode: 'not activated', deviceInfo: { discovered: true } }],
      ['a row with an unknown mode', { currentMode: 'unknown control mode' }]
    ])('does not count %s as registered', async (_name, fields) => {
      seedRow(fields)
      expect(await check()).toBe(true)
      expect(devices[clientId].registeredInMPS).toBe(false)
    })

    it.each(['client control mode', 'admin control mode'])('counts a row in %s as registered', async (mode) => {
      seedRow({ currentMode: mode })
      expect(await check()).toBe(true)
      expect(devices[clientId].registeredInMPS).toBe(true)
    })

    it('stops when the client disconnects during the read, stashing nothing', async () => {
      seedRow()
      fake.getByGuid = vi.fn(async (guid: string) => {
        devices[clientId].disconnectController.abort()
        return structuredClone(fake.rows.get(guid) ?? null)
      })
      await expect(check()).rejects.toThrow(`Client ${clientId} disconnected`)
      expect(devices[clientId].existingDeviceInfo).toBeUndefined()
      expect(devices[clientId].registeredInMPS).toBeUndefined()
    })

    it('logs a missing profile without naming MPS and reads no row', async () => {
      const error = vi.mocked(Logger.prototype.error)
      expect(await new Activation().getDeviceFromMPS({ input: { clientId, profile: null } as any })).toBe(false)
      expect(error.mock.calls).toStrictEqual([['Null object in the Console device lookup: no AMT profile']])
      expect(fake.getByGuid).not.toHaveBeenCalled()
    })
  })

  describe('the orphan-check read', () => {
    const verify = async (): Promise<void> => {
      await new Validator({ debug: vi.fn() } as any, {} as any).verifyDeviceNotAlreadyRegistered(
        { payload: { uuid: GUID } } as any,
        profile(),
        clientId
      )
    }
    beforeEach(() => {
      Environment.Config.prevent_orphaned_devices = true
    })

    it.each(['client control mode', 'admin control mode'])(
      'blocks a device whose row of this tenant is in %s',
      async (mode) => {
        seedRow({ currentMode: mode })
        await expect(verify()).rejects.toThrow(`Device ${GUID} already has a device record in Console`)
        expectNoMpsCall()
      }
    )

    it.each([
      ['the leftover row of a failed first attempt', { currentMode: '' }],
      ['a discovered row', { currentMode: 'not activated', deviceInfo: { discovered: true } }],
      ['a row with an unknown mode', { currentMode: 'unknown control mode' }],
      ['a row of another tenant', { tenantId: 'tenant-b' }]
    ])('does not block on %s', async (_name, fields) => {
      seedRow(fields)
      await expect(verify()).resolves.toBeUndefined()
      expectNoMpsCall()
    })

    it('does not block a device with no row', async () => {
      await expect(verify()).resolves.toBeUndefined()
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
    })

    it('reads nothing with prevent_orphaned_devices off', async () => {
      Environment.Config.prevent_orphaned_devices = false
      await verify()
      expect(fake.getByGuid).not.toHaveBeenCalled()
    })

    // The check asks only for the row's tenant and mode, so a stored credential that no longer decrypts (a key
    // mismatch) cannot make the lookup fail and let the activation through.
    it('blocks an activated row of this tenant whose credentials do not decrypt', async () => {
      const row = {
        guid: GUID,
        tenantid: TENANT,
        currentmode: 'admin control mode',
        deviceinfo: '',
        password: 'not-a-console-ciphertext',
        mebxpassword: 'not-a-console-ciphertext'
      }
      const query = vi.fn(async () => ({ rows: [row], rowCount: 1 }))
      table.current = new ConsoleDevicesTable({ query } as any)
      await expect(verify()).rejects.toThrow(`Device ${GUID} already has a device record in Console`)
    })
  })

  it('the profile tags write updates the tags of the row', async () => {
    seedRow()
    await new Validator({ debug: vi.fn() } as any, {} as any).updateTags(GUID, profile(), clientId)
    expect(fake.update).toHaveBeenCalledWith(GUID, TENANT, { tags: ['a', 'b'] })
    expectNoMpsCall()
  })

  const consoleDeviceInfo = {
    fwVersion: '16.1.25',
    fwBuild: '2050',
    fwSku: '16392',
    currentMode: 'admin control mode',
    features: 'AMT Pro Corporate',
    ipAddress: '192.168.1.20',
    lastSynced: expect.any(String)
  }

  describe('the device registration write', () => {
    it('upserts the row with the IP address, the final mode and Console deviceInfo', async () => {
      const activation = new Activation()
      expect(
        await activation.saveDeviceInfoToMPS({
          input: { clientId, profile: profile(), friendlyName: 'Friendly' } as any
        })
      ).toBe(true)
      expect(fake.upsert.mock.calls).toStrictEqual([
        [
          {
            guid: GUID,
            tenantId: TENANT,
            hostname: '192.168.1.20',
            friendlyName: 'Friendly',
            dnsSuffix: 'vprodemo.com',
            tags: ['a', 'b'],
            // AMT 16.1.25: serves only its TLS port, though the profile has no TLS.
            useTLS: true,
            allowSelfSigned: true,
            mpsUsername: '',
            deviceInfo: consoleDeviceInfo,
            currentMode: 'admin control mode'
          }
        ]
      ])
      expect(devices[clientId].registeredInMPS).toBe(true)
      expectNoMpsCall()
    })

    it('leaves the CIRA username to CIRA configuration for a CIRA profile', async () => {
      await new Activation().saveDeviceInfoToMPS({
        input: { clientId, profile: { ...profile(), ciraConfigName: 'cira' } } as any
      })
      expect(fake.upsert.mock.calls[0][0]).not.toHaveProperty('mpsUsername')
    })

    it('clears the CIRA username when a device moves from a CIRA profile to one without CIRA', async () => {
      const ciraProfile = { ...profile(), ciraConfigName: 'cira' }
      await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: ciraProfile } as any })
      await new CIRAConfiguration().saveDeviceToMPS({
        input: { clientId, profile: ciraProfile, ciraConfig: { username: 'ciraUser', tenantId: TENANT } } as any
      })
      expect(fake.rows.get(GUID)?.mpsUsername).toBe('ciraUser')
      await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })
      expect(fake.rows.get(GUID)?.mpsUsername).toBe('')
    })

    it('names the device after its OS host and marks TLS for a TLS profile', async () => {
      await new Activation().saveDeviceInfoToMPS({
        input: { clientId, profile: { ...profile(), tlsMode: 1 }, friendlyName: null } as any
      })
      expect(fake.upsert.mock.calls[0][0]).toMatchObject({
        friendlyName: 'DESKTOP-OS',
        useTLS: true,
        allowSelfSigned: true
      })
    })

    it.each([
      ['an empty address', { ipAddress: '' }],
      ['0.0.0.0', { ipAddress: '0.0.0.0' }],
      ['a malformed address', { ipAddress: '192.168.1' }],
      ['no ipConfiguration', undefined]
    ])('leaves the hostname out, never the OS host name, for %s', async (_name, ipConfiguration) => {
      devices[clientId].ClientData.payload.ipConfiguration = ipConfiguration
      await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })
      expect(fake.upsert.mock.calls[0][0]).not.toHaveProperty('hostname')
      expect(fake.rows.get(GUID)?.hostname).toBe('')
    })

    it('keeps an address stored by an earlier run when this registration finds none', async () => {
      seedRow({ hostname: '10.0.0.5' })
      devices[clientId].ClientData.payload.ipConfiguration = { ipAddress: '' }
      await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })
      expect(fake.rows.get(GUID)?.hostname).toBe('10.0.0.5')
    })

    it('handles a failed write as a failed MPS registration is handled today', async () => {
      seedRow({ tenantId: 'tenant-b' })
      expect(await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })).toBe(false)
      expect(devices[clientId].registeredInMPS).not.toBe(true)
    })
  })

  describe('the final status write', () => {
    const finish = (status: 'success' | 'error', extra: object = {}): void => {
      new Activation().sendMessageToDevice({
        context: { clientId, status, profile: profile(), friendlyName: null, errorMessage: 'failed', ...extra }
      })
    }

    it('upserts the row with the final mode after a success', async () => {
      finish('success')
      await vi.waitFor(() => {
        expect(fake.upsert).toHaveBeenCalledTimes(1)
      })
      expect(fake.upsert.mock.calls[0][0]).toMatchObject({
        guid: GUID,
        tenantId: TENANT,
        currentMode: 'admin control mode'
      })
      expectNoMpsCall()
    })

    it('writes nothing after a failure of a device that was never registered', async () => {
      devices[clientId].status = {}
      devices[clientId].activationStatus = false
      const activation = new Activation()
      await activation.persistProvisioningStatusToMPS({ clientId, profile: profile(), success: false })
      expect(fake.upsert).not.toHaveBeenCalled()
      expectNoMpsCall()
    })

    it('records not activated for a registered device unprovisioned after a failed upgrade', async () => {
      devices[clientId].registeredInMPS = true
      devices[clientId].activationStatus = true
      finish('error', { deactivated: true })
      await vi.waitFor(() => {
        expect(fake.upsert).toHaveBeenCalledTimes(1)
      })
      expect(fake.upsert.mock.calls[0][0].currentMode).toBe('not activated')
    })

    it('writes the device address read from AMT_EthernetPortSettings as the hostname', async () => {
      seedRow({ hostname: '' })
      devices[clientId].consoleDeviceAddress = '10.0.0.7'
      await new Activation().persistProvisioningStatusToMPS({ clientId, profile: profile(), success: true })
      expect(fake.upsert.mock.calls[0][0].hostname).toBe('10.0.0.7')
      expect(fake.rows.get(GUID)?.hostname).toBe('10.0.0.7')
    })

    it('leaves the hostname out without a device address: a stored one is kept, a new row gets empty', async () => {
      seedRow({ hostname: '10.0.0.5' })
      await new Activation().persistProvisioningStatusToMPS({ clientId, profile: profile(), success: true })
      expect(fake.upsert.mock.calls[0][0]).not.toHaveProperty('hostname')
      expect(fake.rows.get(GUID)?.hostname).toBe('10.0.0.5')
      fake.rows.clear()
      await new Activation().persistProvisioningStatusToMPS({ clientId, profile: profile(), success: true })
      expect(fake.rows.get(GUID)?.hostname).toBe('')
    })
  })

  describe('the TLS flags of the row follow the TLS RPS configured, not only the profile', () => {
    const flags = (): object => {
      const { useTLS, allowSelfSigned } = fake.upsert.mock.calls.at(-1)[0]
      return { useTLS, allowSelfSigned }
    }
    const on = { useTLS: true, allowSelfSigned: true }
    const off = { useTLS: false, allowSelfSigned: false }
    const persist = async (extra: object = {}, tlsProfile: object = {}): Promise<void> => {
      await new Activation().persistProvisioningStatusToMPS({
        clientId,
        profile: { ...profile(), ...tlsProfile },
        success: true,
        ...extra
      })
    }

    // Before AMT 16.1 the device still serves its non-TLS port.
    const olderFirmware = (): void => {
      devices[clientId].ClientData.payload.ver = '15.0.45'
    }

    it('records TLS off for a plain activation without TLS before AMT 16.1', async () => {
      olderFirmware()
      await persist()
      expect(flags()).toStrictEqual(off)
    })

    it('records TLS on for AMT 16.1 or later whose profile has no TLS: the device serves only its TLS port', async () => {
      await persist()
      expect(flags()).toStrictEqual(on)
      devices[clientId].ClientData.payload.ver = '18.1.18'
      await persist()
      expect(flags()).toStrictEqual(on)
    })

    it('records TLS on for a profile that configures TLS', async () => {
      await persist({}, { tlsMode: 2 })
      expect(flags()).toStrictEqual(on)
    })

    it('records TLS on for a TLS-enforced (AMT 19+) device whose profile has no TLS', async () => {
      devices[clientId].ClientData.payload.tlsEnforced = true
      await persist()
      expect(flags()).toStrictEqual(on)
    })

    it('records TLS on for a --tls-tunnel activation, before and after its certificate is issued', async () => {
      devices[clientId].tlsTunnelActivation = true
      await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })
      expect(flags()).toStrictEqual(on)
      devices[clientId].tls = { issuedCertPEM: 'PEM' } as any
      await persist()
      expect(flags()).toStrictEqual(on)
    })

    it('records TLS on when RPS issued the device a TLS certificate in this flow', async () => {
      devices[clientId].tls = { issuedCertPEM: 'PEM' } as any
      await persist()
      expect(flags()).toStrictEqual(on)
    })

    it('takes the TLS path decision from the flow context of the final write', async () => {
      new Activation().sendMessageToDevice({
        context: { clientId, status: 'success', profile: profile(), friendlyName: null, tlsNeedsProvisioning: true }
      })
      await vi.waitFor(() => {
        expect(fake.upsert).toHaveBeenCalledTimes(1)
      })
      expect(flags()).toStrictEqual(on)
    })

    it('records TLS off when the device stays on its non-TLS port (legacy LMS override) before AMT 16.1', async () => {
      olderFirmware()
      ;(devices[clientId] as any).lmsNonTlsAllowed = true
      await persist({ tlsNeedsProvisioning: true })
      expect(flags()).toStrictEqual(off)
    })

    it('records TLS on for AMT 16.1 or later even when the legacy LMS override keeps the local port non-TLS', async () => {
      ;(devices[clientId] as any).lmsNonTlsAllowed = true
      await persist()
      expect(flags()).toStrictEqual(on)
    })
  })

  describe('the device address from AMT_EthernetPortSettings', () => {
    const read = (items: object[]): void => {
      new NetworkConfiguration().readEthernetPortSettings({
        context: {
          clientId,
          message: { Envelope: { Body: { PullResponse: { Items: { AMT_EthernetPortSettings: items } } } } }
        } as any
      })
    }
    const wired = (IPAddress?: string): object => ({ InstanceID: 'Intel(r) AMT Ethernet Port Settings 0', IPAddress })
    const wireless = (IPAddress?: string): object => ({
      InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
      IPAddress
    })

    it.each([
      [
        'the wired address',
        [wired('192.168.1.30'), wireless('192.168.1.31')],
        '192.168.1.30'
      ],
      [
        'the wireless address when the wired one is 0.0.0.0',
        [wired('0.0.0.0'), wireless('192.168.1.31')],
        '192.168.1.31'
      ],
      [
        'the wireless address when the wired one is absent',
        [wired(), wireless('192.168.1.31')],
        '192.168.1.31'
      ],
      [
        'nothing when neither is a valid address',
        [wired(''), wireless('0.0.0.0')],
        undefined
      ],
      [
        'nothing for a malformed address',
        [wired('300.1.1.1'), wireless('fe80::1')],
        undefined
      ]
    ])('keeps %s', (_name, items, expected) => {
      read(items)
      expect(devices[clientId].consoleDeviceAddress).toBe(expected)
    })

    it('keeps nothing with console_mode off', () => {
      Environment.Config.console_mode = false
      read([wired('192.168.1.30')])
      expect(devices[clientId]).not.toHaveProperty('consoleDeviceAddress')
    })
  })

  it('the CIRA username write upserts the row with the CIRA username', async () => {
    await new CIRAConfiguration().saveDeviceToMPS({
      input: { clientId, profile: profile(), ciraConfig: { username: 'admin', tenantId: TENANT } } as any
    })
    expect(fake.upsert.mock.calls).toStrictEqual([
      [{ guid: GUID, tenantId: TENANT, mpsUsername: 'admin', tags: ['a', 'b'] }]
    ])
    expectNoMpsCall()
  })

  describe('CIRA failure clears the CIRA username and MPS password', () => {
    const run = async (cira: InstanceType<typeof CIRAConfiguration>, actors: Record<string, any>): Promise<void> => {
      const actor = createActor(cira.machine.provide({ actors }), {
        input: {
          clientId,
          profile: profile(),
          tenantId: TENANT,
          retryCount: 0,
          statusMessage: '',
          errorMessage: '',
          xmlMessage: '',
          message: '',
          httpHandler: {} as any,
          status: 'success'
        } as any
      })
      actor.start()
      actor.send({ type: 'CONFIGURE_CIRA', clientId } as any)
      await waitFor(actor, (snapshot) => snapshot.status === 'done')
    }

    it('reaches every failure through the one FAILURE state', () => {
      const finals = Object.entries(new CIRAConfiguration().machine.config.states ?? {})
        .filter(([, state]: [string, any]) => state.type === 'final')
        .map(([name]) => name)
      expect(finals).toStrictEqual(['FAILURE', 'SUCCESS'])
    })

    it('clears the row after a failure that follows the CIRA username write', async () => {
      const row = seedRow()
      const cira = new CIRAConfiguration()
      cira.configurator.secretsManager = new ConsoleSecretManagerService(new Logger('test'))
      await run(cira, {
        getCIRAConfig: fromPromise(async () => ({ configName: 'cira', username: 'admin', tenantId: TENANT })),
        // Console's CIRA config has no static MPS password: RPS generates one.
        getMPSPassword: fromPromise(async () => null),
        addTrustedRootCertificate: fromPromise(async () => ({})),
        addMPS: fromPromise(async () => {
          throw new Error('AddMPS failed')
        })
      })
      await vi.waitFor(() => {
        expect(fake.clearCira).toHaveBeenCalledWith(GUID, TENANT)
      })
      expect(row.mpsUsername).toBe('')
      expect(row.credentials.MPS_PASSWORD).toBeUndefined()
      expect(row.credentials.AMT_PASSWORD).toBe('amt-pw')
    })

    it('clears after an early failure too and swallows the not-found of a missing row', async () => {
      const notFound = new ConsoleDeviceNotFoundError(GUID)
      fake.clearCira = vi.fn(async () => {
        throw notFound
      })
      vi.spyOn(Logger.prototype, 'verbose').mockImplementation(() => {})
      vi.spyOn(Logger.prototype, 'silly').mockImplementation(() => {})
      await run(new CIRAConfiguration(), {
        getCIRAConfig: fromPromise(async () => {
          throw new Error('db down')
        })
      })
      await vi.waitFor(() => {
        expect(fake.clearCira).toHaveBeenCalled()
      })
      // The clear is fire-and-forget: one macrotask lets its catch run before the logger is read.
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(fake.clearCira.mock.calls).toStrictEqual([[GUID, TENANT]])
      expectNotLogged(notFound)
    })

    // The clear is fire-and-forget, so a console-mode failure with a sentinel tenant is run last: once its
    // clear has landed, any clear the earlier call started would have landed before it.
    it.each([
      [
        'after a success',
        true,
        'Configured'
      ],
      [
        'with console_mode off',
        false,
        'Failed'
      ]
    ])('clears nothing %s', async (_name, consoleMode, statusMessage) => {
      const update = new CIRAConfiguration().machine.implementations.actions['Update Configuration Status'] as any
      Environment.Config.console_mode = consoleMode
      update({ context: { clientId, statusMessage, tenantId: TENANT } })
      Environment.Config.console_mode = true
      update({ context: { clientId, statusMessage: 'Failed', tenantId: 'sentinel' } })
      await vi.waitFor(() => {
        expect(fake.clearCira).toHaveBeenCalledWith(GUID, 'sentinel')
      })
      expect(fake.clearCira.mock.calls).toStrictEqual([[GUID, 'sentinel']])
    })
  })

  describe('the device delete on deactivation', () => {
    const deactivate = async (): Promise<void> => {
      const deactivation = new Deactivation()
      const actor = createActor(
        deactivation.machine.provide({ actors: { invokeUnprovision: fromPromise(async () => ({})) } }),
        {
          input: { clientId, tenantId: TENANT, status: 'success', message: '', errorMessage: '', xmlMessage: '' } as any
        }
      )
      actor.start()
      actor.send({ type: 'UNPROVISION', clientId, tenantId: TENANT } as any)
      await waitFor(actor, (snapshot) => snapshot.status === 'done')
    }

    it('deletes the row of this tenant after the secret delete', async () => {
      seedRow()
      const deactivation = new Deactivation()
      expect(await deactivation.removeDeviceFromMPS({ input: { clientId, tenantId: TENANT } as any })).toBe(true)
      expect(fake.delete).toHaveBeenCalledWith(GUID, TENANT)
      expect(fake.rows.size).toBe(0)
      expectNoMpsCall()
    })

    it('ends a missing row like the MPS 404 today: Deactivated', async () => {
      await deactivate()
      expect(fake.delete).toHaveBeenCalledWith(GUID, TENANT)
      expect(devices[clientId].status.Status).toBe('Deactivated')
      Environment.Config.console_mode = false
      gotMock.mockRejectedValue(Object.assign(new Error('Response code 404 (Not Found)'), { name: 'HTTPError' }))
      devices[clientId].status = {} as any
      await deactivate()
      expect(devices[clientId].status.Status).toBe('Deactivated')
    })
  })

  it('the refresh after a password change refreshes nothing', async () => {
    expect(await new ChangePassword().refreshMPS({ input: { clientId } as any })).toBe(true)
    expect(fake.getByGuid).not.toHaveBeenCalled()
    expectNoMpsCall()
  })

  describe('the device-info sync', () => {
    it('reads the deviceInfo of the row of this tenant only', async () => {
      const sync = new SyncDeviceInfo()
      expect(await sync.getDeviceFromMPS({ input: { clientId } as any })).toBeNull()
      seedRow({ tenantId: 'tenant-b' })
      expect(await sync.getDeviceFromMPS({ input: { clientId } as any })).toBeNull()
      seedRow()
      expect(await sync.getDeviceFromMPS({ input: { clientId } as any })).toStrictEqual({
        fwVersion: '16.1.25',
        osName: 'Ubuntu'
      })
      expectNoMpsCall()
    })

    it('updates the row deviceInfo in Console names', async () => {
      seedRow()
      await new SyncDeviceInfo().saveToMPS({
        input: {
          clientId,
          existingDeviceInfo: { osName: 'Ubuntu', status: 'dropped' },
          deviceInfo: { ver: '16.1.26', build: '2051', sku: '16392', currentMode: 2, features: 'AMT Pro Corporate' }
        } as any
      })
      expect(fake.update.mock.calls).toStrictEqual([
        [
          GUID,
          TENANT,
          {
            deviceInfo: {
              fwVersion: '16.1.26',
              fwBuild: '2051',
              fwSku: '16392',
              currentMode: 'admin control mode',
              features: 'AMT Pro Corporate',
              osName: 'Ubuntu',
              lastSynced: expect.any(String)
            }
          }
        ]
      ])
      expectNoMpsCall()
    })
  })

  it('the host-name sync writes the OS host name as friendlyName and the suffix, never the hostname column', async () => {
    seedRow({ friendlyName: 'Operator name' })
    const hostname = await new SyncHostName().saveToMPS({
      input: { clientId, hostNameInfo: { hostname: 'new-host', dnsSuffixOS: 'corp.example' } } as any
    })
    expect(hostname).toBe('new-host')
    expect(fake.update.mock.calls).toStrictEqual([
      [
        GUID,
        TENANT,
        { friendlyName: 'new-host', dnsSuffix: 'corp.example', deviceInfo: { dnsSuffixOS: 'corp.example' } }
      ]
    ])
    const row = fake.rows.get(GUID)
    expect(row?.hostname).toBe('192.168.1.20')
    expect(row?.friendlyName).toBe('new-host')
    expect(row?.deviceInfo).not.toHaveProperty('hostname')
    expectNoMpsCall()
  })

  it('the host-name sync refuses a missing host name before writing the row', async () => {
    seedRow()
    await expect(
      new SyncHostName().saveToMPS({ input: { clientId, hostNameInfo: { dnsSuffixOS: 'corp.example' } } as any })
    ).rejects.toThrow('Hostname can not be null/undefined')
    expect(fake.update).not.toHaveBeenCalled()
  })

  describe('the IP sync writes the new static address to the hostname column', () => {
    const NEW_ADDRESS = '192.168.1.100'
    const wired = (fields: Record<string, unknown> = {}): any => ({
      InstanceID: 'Intel(r) AMT Ethernet Port Settings 0',
      MACAddress: '70-b5-e8-61-f5-20',
      DHCPEnabled: false,
      IPAddress: '192.168.1.20',
      SubnetMask: '255.255.255.0',
      ...fields
    })
    // Runs the whole syncip machine; the device answers enumerate, pull (with `settings`) and put (with `put`).
    const syncIP = async (settings: any = wired(), put: () => Promise<any> = async () => settings): Promise<any> => {
      // A once-answer a failed run left unconsumed must not reach another run.
      invokeWsmanCallSpy.mockReset()
      invokeWsmanCallSpy
        .mockResolvedValueOnce({ Envelope: { Body: { EnumerateResponse: { EnumerationContext: 'ctx' } } } })
        .mockResolvedValueOnce({
          Envelope: { Body: { PullResponse: { Items: { AMT_EthernetPortSettings: settings } } } }
        })
        .mockImplementationOnce(put)
      const actor = createActor(new SyncIP().machine, {
        input: { clientId, taskName: 'syncip', httpHandler: {} as any, parseErrorCount: 0 } as any
      })
      actor.start()
      actor.send({
        type: 'SYNC_IP',
        clientId,
        targetIPConfig: { ipAddress: NEW_ADDRESS, netmask: '', gateway: '', primaryDns: '', secondaryDns: '' }
      })
      return (await waitFor(actor, (snapshot) => snapshot.status === 'done')).output
    }
    const expectNoTableCall = (): void => {
      expect(fake.getByGuid).not.toHaveBeenCalled()
      expect(fake.update).not.toHaveBeenCalled()
      expect(fake.upsert).not.toHaveBeenCalled()
      expect(fake.setCredentials).not.toHaveBeenCalled()
    }
    afterEach(() => {
      invokeWsmanCallSpy.mockReset()
    })

    it('writes only the new address, for the guid and tenant, after the device took it', async () => {
      const row = structuredClone(seedRow())
      const output = await syncIP()
      expect(output.status).toBe('SUCCESS')
      expect(fake.update.mock.calls).toStrictEqual([[
          GUID,
          TENANT,
          { hostname: NEW_ADDRESS }
        ]])
      expect(fake.rows.get(GUID)).toStrictEqual({ ...row, hostname: NEW_ADDRESS })
      expectNoMpsCall()
    })

    it('makes no devices table call with console_mode off', async () => {
      Environment.Config.console_mode = false
      seedRow()
      expect((await syncIP()).status).toBe('SUCCESS')
      expectNoTableCall()
      expect(fake.rows.get(GUID)?.hostname).toBe('192.168.1.20')
    })

    it('writes nothing for a device on DHCP, whose address the task does not set', async () => {
      seedRow()
      expect((await syncIP(wired({ DHCPEnabled: true }))).status).toBe('SUCCESS')
      expectNoTableCall()
    })

    it('writes nothing when the address is already synchronized', async () => {
      seedRow()
      expect((await syncIP(wired({ IPAddress: NEW_ADDRESS }))).status).toBe('FAILED')
      expectNoTableCall()
    })

    it('writes nothing when the device refuses the new settings', async () => {
      seedRow()
      const output = await syncIP(wired(), async () => {
        throw new Error('bad request')
      })
      expect(output.status).toBe('FAILED')
      expectNoTableCall()
      expect(fake.rows.get(GUID)?.hostname).toBe('192.168.1.20')
    })

    it.each([
      ['no row, creating none', undefined],
      ['a row of another tenant, leaving it unchanged', 'tenant-b']
    ])('fails the task, as the host-name sync does, for %s', async (_name, tenantId) => {
      if (tenantId != null) seedRow({ tenantId })
      const output = await syncIP()
      expect(output.status).toBe('FAILED')
      expect(output.failure).toMatchObject({ Code: 'RPS_MPS_SAVE_DEVICE_FAILED', Step: 'SAVE_TO_CONSOLE' })
      expect(fake.upsert).not.toHaveBeenCalled()
      expect(fake.rows.get(GUID)?.hostname).toBe(tenantId == null ? undefined : '192.168.1.20')
    })
  })

  describe('the tenant goes with every credential save that can create the row', () => {
    const save = async (activation: InstanceType<typeof Activation>, which: string): Promise<unknown> => {
      const input = { clientId, profile: profile() } as any
      if (which === 'the store before Setup') return await activation.storeAmtPassword(clientId)
      if (which === 'the final secret save') return await activation.saveDeviceInfoToSecretProvider({ input })
      return await activation.saveTlsTunnelCerts({ input })
    }
    const saves = [
      'the store before Setup',
      'the final secret save',
      'the TLS tunnel save'
    ]
    beforeEach(() => {
      devices[clientId].tls = { issuedCertPEM: 'PEM' } as any
    })

    it.each(saves)('passes the tenant with console_mode on: %s', async (which) => {
      const activation = new Activation()
      const write = vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockResolvedValue(true)
      await save(activation, which)
      expect(write.mock.calls[0][2]).toStrictEqual({ hostname: 'DESKTOP-OS', tenantId: TENANT })
    })

    it.each(saves)('passes exactly today’s metadata with console_mode off: %s', async (which) => {
      Environment.Config.console_mode = false
      const activation = new Activation()
      const write = vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockResolvedValue(true)
      await save(activation, which)
      expect(write.mock.calls[0][2]).toStrictEqual({ hostname: 'DESKTOP-OS' })
    })

    it('says what Console needs when its root certificate is missing', async () => {
      await expect(new Activation().fetchMPSRootKey({ input: { clientId } as any })).rejects.toThrow(
        "Console's root certificate was not found in Vault. Console creates it only with CIRA enabled " +
          '(APP_DISABLE_CIRA=false); enable CIRA in Console and restart it.'
      )
    })

    it('keeps today’s message for a missing MPS root key with console_mode off', async () => {
      Environment.Config.console_mode = false
      await expect(new Activation().fetchMPSRootKey({ input: { clientId } as any })).rejects.toThrow(
        'MPS root key not found in vault at MPSCerts'
      )
    })

    it('creates the row with an empty mode before Setup; the mode comes only from registration', async () => {
      const activation = new Activation()
      activation.configurator.secretsManager = new ConsoleSecretManagerService(new Logger('test'))
      devices[clientId].amtPassword = 'new-amt'
      await activation.storeAmtPassword(clientId)
      expect(fake.rows.get(GUID)).toMatchObject({
        tenantId: TENANT,
        currentMode: '',
        credentials: { AMT_PASSWORD: 'new-amt' }
      })
      await activation.saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })
      expect(fake.rows.get(GUID)?.currentMode).toBe('admin control mode')
    })
  })

  describe('pending passwords against the device row', () => {
    let provider: InstanceType<typeof ConsoleSecretManagerService>
    let activation: InstanceType<typeof Activation>
    const accepted = { Envelope: { Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: 0 } } } }
    const input = (): any => ({
      clientId,
      profile: profile(),
      amt: { AuthorizationService: { SetAdminACLEntryEx: vi.fn() } }
    })

    beforeEach(() => {
      provider = new ConsoleSecretManagerService(new Logger('test'))
      seedRow()
      activation = new Activation()
      activation.configurator.secretsManager = provider
      vi.spyOn(activation, 'getPassword').mockResolvedValue('00ff')
      devices[clientId].amtPassword = 'new-amt'
    })

    it('promotes the new AMT password once the device accepts it', async () => {
      invokeWsmanCallSpy.mockResolvedValue(accepted)
      await activation.changeAMTPassword({ input: input() })
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'new-amt', MEBX_PASSWORD: 'old-mebx' })
    })

    it('keeps the old and the pending password after a lost answer; a reconnect with it promotes it', async () => {
      invokeWsmanCallSpy.mockRejectedValue(new Error('no answer'))
      await expect(activation.changeAMTPassword({ input: input() })).rejects.toThrow('no answer')
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({
        AMT_PASSWORD: 'old-amt',
        MEBX_PASSWORD: 'old-mebx',
        PENDING_AMT_PASSWORD: 'new-amt'
      })
      const validator = new Validator(new Logger('test'), { secretsManager: provider } as any)
      await validator.verifyDevicePassword({ uuid: GUID, password: 'new-amt' } as any, clientId)
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'new-amt', MEBX_PASSWORD: 'old-mebx' })
    })

    it('keeps the old MEBx password until the final save, which clears the pending one', async () => {
      devices[clientId].mebxPassword = 'new-mebx'
      invokeWsmanCallSpy.mockRejectedValueOnce(new Error('no answer'))
      await expect(activation.setMEBxPassword({ input: input() })).rejects.toThrow('no answer')
      expect(fake.rows.get(GUID)?.credentials).toMatchObject({
        MEBX_PASSWORD: 'old-mebx',
        PENDING_MEBX_PASSWORD: 'new-mebx'
      })
      invokeWsmanCallSpy.mockResolvedValue({})
      await activation.setMEBxPassword({ input: input() })
      await activation.saveDeviceInfoToSecretProvider({ input: { clientId, profile: profile() } as any })
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'new-amt', MEBX_PASSWORD: 'new-mebx' })
    })
  })

  describe('maintenance refuses a device row of another tenant', () => {
    const maintenanceMsg = (tenantId: string): any => ({
      tenantId,
      payload: { uuid: GUID, task: 'changepassword', currentMode: 1, password: 'old-amt' }
    })
    let getSecret: ReturnType<typeof vi.fn>
    let validator: InstanceType<typeof Validator>
    beforeEach(() => {
      getSecret = vi.fn(async () => ({ AMT_PASSWORD: 'old-amt' }))
      validator = new Validator(new Logger('test'), { secretsManager: { getSecretAtPath: getSecret } } as any)
    })

    it('refuses before the stored password is read and before any maintenance message exists', async () => {
      seedRow({ tenantId: 'tenant-b' })
      devices[clientId].ClientData = undefined
      await expect(validator.validateMaintenanceMsg(maintenanceMsg(TENANT), clientId)).rejects.toThrow(
        `Device ${GUID} belongs to another tenant and cannot be maintained by this request`
      )
      expect(getSecret).not.toHaveBeenCalled()
      expect(devices[clientId].ClientData).toBeUndefined()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    })

    it.each([
      ['a row of this tenant', true],
      ['no row', false]
    ])('lets a request for %s proceed', async (_name, withRow) => {
      if (withRow) seedRow()
      await validator.validateMaintenanceMsg(maintenanceMsg(TENANT), clientId)
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
      expect(getSecret).toHaveBeenCalled()
    })

    it('reads no row with console_mode off', async () => {
      Environment.Config.console_mode = false
      seedRow({ tenantId: 'tenant-b' })
      await validator.validateMaintenanceMsg(maintenanceMsg(TENANT), clientId)
      expect(fake.getByGuid).not.toHaveBeenCalled()
    })

    describe('the change-password save', () => {
      const save = async (): Promise<boolean> =>
        await new ChangePassword().saveToSecretProvider({ input: { clientId, updatedPassword: 'new-amt' } as any })

      it('passes the tenant, so a row of another tenant throws instead of being rewritten', async () => {
        const row = seedRow({ tenantId: 'tenant-b' })
        vi.spyOn(SecretManagerCreatorFactory.prototype, 'getSecretManager').mockResolvedValue(
          new ConsoleSecretManagerService(new Logger('test'))
        )
        await expect(save()).rejects.toThrow(ConsoleDeviceTenantError)
        expect(row.credentials).toStrictEqual({ AMT_PASSWORD: 'old-amt', MEBX_PASSWORD: 'old-mebx' })
      })

      it('writes the new password to the row of the tenant with console_mode on, not through the provider', async () => {
        seedRow()
        const write = vi.fn(async () => true)
        vi.spyOn(SecretManagerCreatorFactory.prototype, 'getSecretManager').mockResolvedValue({
          writeSecretWithObject: write
        } as any)
        expect(await save()).toBe(true)
        expect(vi.mocked(fake.update).mock.calls).toStrictEqual([
          [
            GUID,
            TENANT,
            { credentials: { AMT_PASSWORD: 'new-amt', PENDING_AMT_PASSWORD: null } }
          ]
        ])
        expect(write).not.toHaveBeenCalled()
      })

      it('calls the provider with console_mode off as pinned', async () => {
        Environment.Config.console_mode = false
        const write = vi.fn(async () => true)
        vi.spyOn(SecretManagerCreatorFactory.prototype, 'getSecretManager').mockResolvedValue({
          getSecretAtPath: async () => ({ AMT_PASSWORD: 'old-amt' }),
          writeSecretWithObject: write
        } as any)
        expect(await save()).toBe(true)
        expect(write.mock.calls).toStrictEqual([[`devices/${GUID}`, { AMT_PASSWORD: 'new-amt' }]])
      })
    })
  })

  describe('maintenance change-password stores the new password as pending before the device gets it', () => {
    const settings = {
      Envelope: { Body: { AMT_GeneralSettings: { DigestRealm: 'Digest:ABCDEF0123456789ABCDEF0123456789' } } }
    }
    const answer = (returnValue: number): any => ({
      Envelope: { Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: returnValue } } }
    })
    const oldCredentials = { AMT_PASSWORD: 'old-amt', MEBX_PASSWORD: 'old-mebx' }
    let sentWith: unknown

    beforeEach(() => {
      seedRow()
      sentWith = undefined
      vi.spyOn(SecretManagerCreatorFactory.prototype, 'getSecretManager').mockResolvedValue(
        new ConsoleSecretManagerService(new Logger('test'))
      )
    })

    // Runs the whole maintenance machine; the device's answer to the password message comes from deviceAnswer.
    const changePassword = async (deviceAnswer: () => Promise<any>): Promise<any> => {
      invokeWsmanCallSpy.mockResolvedValueOnce(settings).mockImplementationOnce(async () => {
        sentWith = structuredClone(fake.rows.get(GUID)?.credentials)
        return await deviceAnswer()
      })
      const actor = createActor(new ChangePassword().machine, {
        input: { clientId, httpHandler: {} as any, taskName: 'changepassword' } as any
      })
      actor.start()
      actor.send({ type: 'CHANGE_PASSWORD', clientId, newStaticPassword: 'new-amt' })
      return (await waitFor(actor, (snapshot) => snapshot.status === 'done')).output
    }

    it('writes the pending password before the device message is built', async () => {
      const input: any = { clientId, newStaticPassword: 'new-amt', generalSettings: settings }
      const write = fake.update
      let messageAtWrite: unknown = 'not written'
      fake.update = vi.fn(async (...args: Parameters<typeof write>) => {
        messageAtWrite = input.xmlMessage
        await write(...args)
      })
      invokeWsmanCallSpy.mockResolvedValueOnce(answer(0))
      await new ChangePassword().setAdminACLEntry({ input })
      expect(messageAtWrite).toBeUndefined()
      expect(input.xmlMessage).toContain('SetAdminAclEntryEx')
    })

    it('stores the password as pending when it is sent, then promotes it once the device accepts it', async () => {
      const output = await changePassword(async () => answer(0))
      expect(sentWith).toStrictEqual({ ...oldCredentials, PENDING_AMT_PASSWORD: 'new-amt' })
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'new-amt', MEBX_PASSWORD: 'old-mebx' })
      expect(output.status).toBe('SUCCESS')
    })

    it('removes the pending password and keeps the stored one when the device refuses it', async () => {
      const output = await changePassword(async () => answer(1))
      expect(sentWith).toStrictEqual({ ...oldCredentials, PENDING_AMT_PASSWORD: 'new-amt' })
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual(oldCredentials)
      expect(output.status).toBe('FAILED')
    })

    it('sends nothing to the device when the pending write fails', async () => {
      fake.update = vi.fn(async () => {
        throw new Error('connection refused')
      })
      const input: any = { clientId, newStaticPassword: 'new-amt', generalSettings: settings }
      await expect(new ChangePassword().setAdminACLEntry({ input })).rejects.toThrow('connection refused')
      expect(input.xmlMessage).toBeUndefined()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual(oldCredentials)
    })

    it('leaves the pending password after a lost answer; a reconnect with it promotes it', async () => {
      const output = await changePassword(async () => {
        throw new Error('no answer')
      })
      expect(output.status).toBe('FAILED')
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ ...oldCredentials, PENDING_AMT_PASSWORD: 'new-amt' })
      const validator = new Validator(new Logger('test'), {
        secretsManager: new ConsoleSecretManagerService(new Logger('test'))
      } as any)
      await validator.verifyDevicePassword({ uuid: GUID, password: 'new-amt' } as any, clientId)
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'new-amt', MEBX_PASSWORD: 'old-mebx' })
    })

    it('reads and writes no credentials before the device message with console_mode off', async () => {
      Environment.Config.console_mode = false
      invokeWsmanCallSpy.mockResolvedValueOnce(answer(0))
      const input: any = { clientId, newStaticPassword: 'new-amt', generalSettings: settings }
      expect(await new ChangePassword().setAdminACLEntry({ input })).toBe('new-amt')
      expect(SecretManagerCreatorFactory.prototype.getSecretManager).not.toHaveBeenCalled()
      expect(fake.setCredentials).not.toHaveBeenCalled()
    })

    // A forced change skips the password check, so the Validator lets a device through whose row Console deleted,
    // never had, or keeps under another tenant. Maintenance edits a device row; it never creates or revives one.
    describe('refuses, before the device is asked, a device without a live row of the tenant', () => {
      afterEach(() => {
        invokeWsmanCallSpy.mockReset()
      })

      const expectRefused = async (): Promise<void> => {
        const output = await changePassword(async () => answer(0))
        expect(output.status).toBe('FAILED')
        expect(sentWith).toBeUndefined()
        expect(invokeWsmanCallSpy).toHaveBeenCalledTimes(1) // AMT_GeneralSettings only
        expect(fake.setCredentials).not.toHaveBeenCalled()
        expect(fake.upsert).not.toHaveBeenCalled()
      }

      it('with no row', async () => {
        fake.rows.clear()
        fake.lifecycle.clear()
        await expectRefused()
        expect(fake.rows.size).toBe(0)
      })

      it('with a row Console soft-deleted', async () => {
        fake.softDelete(GUID)
        await expectRefused()
        expect(fake.lifecycle.get(GUID)?.isdeleted).toBe(true)
        expect(fake.rows.get(GUID)?.credentials).toStrictEqual({})
      })

      it("with another tenant's row", async () => {
        fake.rows.get(GUID)!.tenantId = 'tenant-b'
        await expectRefused()
        expect(fake.rows.get(GUID)?.credentials).toStrictEqual(oldCredentials)
      })
    })
  })

  // Console soft-deletes a device on DELETE (APP_SOFT_DELETE_DEVICES=true): the row stays, flagged, and every
  // Console read ignores it. To RPS it is no device until RPS registers the guid again, which restores the row
  // with its Console id and creation date.
  describe('a row Console soft-deleted', () => {
    const softDeleted = (fields: Partial<ConsoleDevice> = {}): void => {
      seedRow(fields)
      fake.lifecycle.set(GUID, {
        id: 'console-id',
        createddate: '2026-01-02T03:04:05.000000000Z',
        lastupdated: '2026-01-02T03:04:05.000000000Z',
        connectiontype: 'Direct',
        isdeleted: false,
        deleteddate: '',
        discovered: false
      })
      fake.softDelete(GUID)
    }

    it('does not count for the activation tenant check, even of another tenant', async () => {
      softDeleted({ tenantId: 'tenant-b' })
      expect(await new Activation().getDeviceFromMPS({ input: { clientId, profile: profile() } as any })).toBe(true)
      expect(devices[clientId].registeredInMPS).toBeUndefined()
    })

    it('does not block the orphan check', async () => {
      Environment.Config.prevent_orphaned_devices = true
      softDeleted({ currentMode: 'admin control mode' })
      await expect(
        new Validator({ debug: vi.fn() } as any, {} as any).verifyDeviceNotAlreadyRegistered(
          { payload: { uuid: GUID } } as any,
          profile(),
          clientId
        )
      ).resolves.toBeUndefined()
    })

    it('does not trip the deactivation tenant guard and gives no stored password', async () => {
      softDeleted({ tenantId: 'tenant-b', credentials: { AMT_PASSWORD: 'old-amt' } })
      const validator = new Validator(new Logger('test'), {
        secretsManager: new ConsoleSecretManagerService(new Logger('test'))
      } as any)
      devices[clientId].ClientData = undefined
      await expect(
        validator.validateDeactivationMsg(
          { tenantId: TENANT, payload: { uuid: GUID, currentMode: 2, password: 'old-amt' } } as any,
          clientId
        )
      ).rejects.toThrow('AMT password DOES NOT match stored version')
    })

    it('is restored by an activation of the same tenant, keeping its id and creation date', async () => {
      softDeleted({ credentials: { AMT_PASSWORD: 'old-amt', PENDING_AMT_PASSWORD: 'stale' } })
      const activation = new Activation()
      activation.configurator.secretsManager = new ConsoleSecretManagerService(new Logger('test'))
      devices[clientId].amtPassword = 'new-amt'
      await activation.storeAmtPassword(clientId)
      expect(await activation.saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })).toBe(true)
      expect(fake.lifecycle.get(GUID)).toMatchObject({
        id: 'console-id',
        createddate: '2026-01-02T03:04:05.000000000Z',
        isdeleted: false,
        deleteddate: ''
      })
      expect(fake.rows.get(GUID)).toMatchObject({
        currentMode: 'admin control mode',
        credentials: { AMT_PASSWORD: 'new-amt' }
      })
      expect(fake.rows.get(GUID)?.credentials).not.toHaveProperty('PENDING_AMT_PASSWORD')
    })

    it('of another tenant fails the registration, as Console refuses to add it', async () => {
      softDeleted({ tenantId: 'tenant-b' })
      expect(await new Activation().saveDeviceInfoToMPS({ input: { clientId, profile: profile() } as any })).toBe(false)
      expect(fake.lifecycle.get(GUID)?.isdeleted).toBe(true)
    })
  })

  describe('deactivation and activation refuse a device row of another tenant', () => {
    const msg = (currentMode: number, password = 'old-amt'): any => ({
      tenantId: TENANT,
      payload: { uuid: GUID, currentMode, password, ver: '16.1.25', build: '2050', sku: '16392' }
    })
    let validator: InstanceType<typeof Validator>
    beforeEach(() => {
      // Credential reads and promotions go through the console provider to the same fake row.
      validator = new Validator(new Logger('test'), {
        secretsManager: new ConsoleSecretManagerService(new Logger('test'))
      } as any)
      devices[clientId].ClientData = undefined
      devices[clientId].status = {} as any
    })
    const expectNoCredentialAccess = (): void => {
      expect(fake.getCredentials).not.toHaveBeenCalled()
      expect(fake.setCredentials).not.toHaveBeenCalled()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    }

    it('refuses a deactivation before any credential read, promotion or unprovision message', async () => {
      seedRow({ tenantId: 'tenant-b', credentials: { AMT_PASSWORD: 'old-amt', PENDING_AMT_PASSWORD: 'p' } })
      await expect(validator.validateDeactivationMsg(msg(2, 'p'), clientId)).rejects.toThrow(
        `Device ${GUID} belongs to another tenant and cannot be deactivated by this request`
      )
      expectNoCredentialAccess()
      expect(devices[clientId].ClientData).toBeUndefined()
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'old-amt', PENDING_AMT_PASSWORD: 'p' })
    })

    it.each([
      ['a row of this tenant', true],
      ['no row', false]
    ])('lets a deactivation for %s proceed to the password check', async (_name, withRow) => {
      if (withRow) seedRow()
      const validation = validator.validateDeactivationMsg(msg(2), clientId)
      if (withRow) await validation
      else await expect(validation).rejects.toThrow('AMT password DOES NOT match stored version')
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
      expect(fake.getCredentials).toHaveBeenCalledWith(GUID)
    })

    it('reads no row for a deactivation with console_mode off', async () => {
      Environment.Config.console_mode = false
      const off = new Validator(new Logger('test'), {
        secretsManager: { getSecretAtPath: async () => ({ AMT_PASSWORD: 'old-amt' }) }
      } as any)
      await off.validateDeactivationMsg(msg(2), clientId)
      expect(fake.getByGuid).not.toHaveBeenCalled()
    })

    it('refuses an activation of an activated device before its credentials are read or promoted', async () => {
      seedRow({ tenantId: 'tenant-b', credentials: { AMT_PASSWORD: 'old-amt', PENDING_AMT_PASSWORD: 'p' } })
      await expect(validator.verifyCurrentModeForActivation(msg(2, 'p'), profile(), clientId)).rejects.toThrow(
        `Device ${GUID} belongs to another tenant and cannot be activated by this request`
      )
      expectNoCredentialAccess()
      expect(devices[clientId].activationStatus).toBeUndefined()
    })

    it('lets an activation of an activated device of this tenant proceed', async () => {
      seedRow()
      const request = msg(2)
      request.payload.profile = profile()
      await validator.verifyCurrentModeForActivation(request, profile(), clientId)
      expect(fake.getCredentials).toHaveBeenCalledWith(GUID)
      expect(devices[clientId].activationStatus).toBe(true)
    })

    it('refuses a fresh activation of a device whose row belongs to another tenant, reading no credentials', async () => {
      seedRow({ tenantId: 'tenant-b' })
      await expect(validator.verifyCurrentModeForActivation(msg(0), profile(), clientId)).rejects.toThrow(
        `Device ${GUID} belongs to another tenant and cannot be activated by this request`
      )
      expectNoCredentialAccess()
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
    })

    it.each([
      ['a row of this tenant', true],
      ['no row', false]
    ])('lets a fresh activation with %s proceed', async (_name, withRow) => {
      if (withRow) seedRow({ currentMode: '' })
      await validator.verifyCurrentModeForActivation(msg(0), profile(), clientId)
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
    })

    it('reads no row for a fresh activation with console_mode off', async () => {
      Environment.Config.console_mode = false
      seedRow({ tenantId: 'tenant-b' })
      await validator.verifyCurrentModeForActivation(msg(0), profile(), clientId)
      expect(fake.getByGuid).not.toHaveBeenCalled()
    })
  })

  describe('the tenant guard reads no credentials, so an undecryptable row does not block it', () => {
    const msg = (extra: Record<string, unknown> = {}): any => ({
      tenantId: TENANT,
      payload: {
        uuid: GUID,
        currentMode: 2,
        password: 'old-amt',
        ver: '16.1.25',
        build: '2050',
        sku: '16392',
        ...extra
      }
    })
    // What the real table does for a row whose stored ciphertext no longer decrypts: only the credential read fails.
    const undecryptable = async (): Promise<never> => {
      throw new ConsoleDecryptError()
    }
    let validator: InstanceType<typeof Validator>
    beforeEach(() => {
      fake.getCredentials = vi.fn(undecryptable)
      validator = new Validator(new Logger('test'), {
        secretsManager: new ConsoleSecretManagerService(new Logger('test'))
      } as any)
      devices[clientId].ClientData = undefined
      devices[clientId].status = {} as any
    })

    it('lets a forced deactivation of this tenant through', async () => {
      seedRow()
      await validator.validateDeactivationMsg(msg({ force: true }), clientId)
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
      expect(devices[clientId].ClientData).toBeDefined()
    })

    it('lets a forced maintenance request of this tenant through', async () => {
      seedRow()
      await validator.validateMaintenanceMsg(msg({ force: true, currentMode: 1, task: 'syncip' }), clientId)
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
      expect(devices[clientId].ClientData).toBeDefined()
    })

    it('still refuses a forced deactivation of another tenant', async () => {
      seedRow({ tenantId: 'tenant-b' })
      await expect(validator.validateDeactivationMsg(msg({ force: true }), clientId)).rejects.toThrow(
        `Device ${GUID} belongs to another tenant and cannot be deactivated by this request`
      )
      expect(devices[clientId].ClientData).toBeUndefined()
    })
  })

  describe('the tenant guard fails closed when the device row read fails', () => {
    const msg = (currentMode: number, extra: Record<string, unknown> = {}): any => ({
      tenantId: TENANT,
      payload: { uuid: GUID, currentMode, password: 'old-amt', ver: '16.1.25', build: '2050', sku: '16392', ...extra }
    })
    let validator: InstanceType<typeof Validator>
    beforeEach(() => {
      seedRow({ credentials: { AMT_PASSWORD: 'old-amt', PENDING_AMT_PASSWORD: 'p' } })
      fake.getByGuid = vi.fn(async () => {
        throw new Error('connection refused')
      })
      validator = new Validator(new Logger('test'), {
        secretsManager: new ConsoleSecretManagerService(new Logger('test'))
      } as any)
      devices[clientId].ClientData = undefined
      devices[clientId].status = {} as any
    })
    const expectNothingTouched = (): void => {
      expect(fake.getByGuid).toHaveBeenCalledWith(GUID)
      expect(fake.getCredentials).not.toHaveBeenCalled()
      expect(fake.setCredentials).not.toHaveBeenCalled()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
      expect(devices[clientId].ClientData).toBeUndefined()
      expect(fake.rows.get(GUID)?.credentials).toStrictEqual({ AMT_PASSWORD: 'old-amt', PENDING_AMT_PASSWORD: 'p' })
    }

    it('refuses a deactivation', async () => {
      await expect(validator.validateDeactivationMsg(msg(2), clientId)).rejects.toThrow('connection refused')
      expectNothingTouched()
    })

    it('refuses a maintenance request', async () => {
      await expect(validator.validateMaintenanceMsg(msg(1, { task: 'changepassword' }), clientId)).rejects.toThrow(
        'connection refused'
      )
      expectNothingTouched()
    })

    it('refuses an activation of an activated device', async () => {
      await expect(validator.verifyCurrentModeForActivation(msg(2), profile(), clientId)).rejects.toThrow(
        'connection refused'
      )
      expectNothingTouched()
      expect(devices[clientId].activationStatus).toBeUndefined()
    })
  })
})
