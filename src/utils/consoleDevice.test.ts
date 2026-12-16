/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'
import { ConsoleDevicesTable } from '../data/console/tables/devices.js'
import PostgresDb from '../data/postgres/index.js'
import { DbCreatorFactory } from '../factories/DbCreatorFactory.js'
import Logger from '../Logger.js'
import { config } from '../test/helper/Config.js'
import {
  consoleDevices,
  consoleTenant,
  consoleTlsFlags,
  deviceIPv4Address,
  finalCurrentMode,
  isActivatedMode,
  toConsoleDeviceInfo
} from './consoleDevice.js'
import { Environment } from './Environment.js'
import { TlsMode } from '../models/RCS.Config.js'

describe('consoleDevices', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('builds the devices table over the database DbCreatorFactory returns', async () => {
    const db = new PostgresDb('')
    const getDb = vi.spyOn(DbCreatorFactory.prototype, 'getDb').mockResolvedValue(db)
    const table = await consoleDevices()
    expect(table).toBeInstanceOf(ConsoleDevicesTable)
    expect((table as ConsoleDevicesTable).db).toBe(db)
    expect(getDb).toHaveBeenCalledTimes(1)
  })

  it('passes on an error from DbCreatorFactory unchanged', async () => {
    const failure = new Error('cannot load the db provider')
    vi.spyOn(DbCreatorFactory.prototype, 'getDb').mockRejectedValue(failure)
    await expect(consoleDevices()).rejects.toBe(failure)
  })
})

// The JSON names of console:internal/entity/dto/v1/device.go DeviceInfo.
const consoleDeviceInfoKeys = [
  'fwVersion',
  'fwBuild',
  'fwSku',
  'discovered',
  'firstDiscovered',
  'currentMode',
  'features',
  'ipAddress',
  'lastSynced',
  'lmsInstalled',
  'lmsVersion',
  'tlsMode',
  'upid',
  'amtEnabledInBIOS',
  'meInterfaceVersion',
  'dhcpEnabled',
  'certHashes',
  'osName',
  'osVersion',
  'osDistro',
  'dnsSuffixOS',
  'cpuModel',
  'serialNumber',
  'osIpAddress',
  'ethernetAdapterCount',
  'monitorConnected',
  'ieee8021xEnabled',
  'isElevated',
  'heciAvailable',
  'meNetwork',
  'osNetwork',
  'platformAdapters'
]

describe('toConsoleDeviceInfo', () => {
  const lastUpdated = new Date('2026-12-14T10:00:00.000Z')
  const rpsDeviceInfo = {
    fwVersion: '16.1.25',
    fwBuild: '2050',
    fwSku: '16392',
    currentMode: '2',
    features: 'AMT Pro Corporate',
    ipAddress: '192.168.1.20',
    osName: 'Ubuntu',
    osVersion: '24.04',
    osDistro: 'noble',
    serialNumber: 'SN1',
    upid: { csmeId: 'AA', oemId: 'BB' },
    status: { Activation: { Result: 'Success' } },
    activatedAt: new Date('2026-12-01T00:00:00.000Z'),
    lastProvisionedAt: new Date(),
    lastUpdated,
    hostname: 'DESKTOP-OS',
    AMT_PASSWORD: 'secret',
    password: 'secret',
    mpsPassword: 'secret',
    mebxPassword: 'secret'
  }

  it("keeps Console's fields under Console's names and types and drops the rest", () => {
    expect(toConsoleDeviceInfo(rpsDeviceInfo)).toStrictEqual({
      fwVersion: '16.1.25',
      fwBuild: '2050',
      fwSku: '16392',
      currentMode: 'admin control mode',
      features: 'AMT Pro Corporate',
      ipAddress: '192.168.1.20',
      osName: 'Ubuntu',
      osVersion: '24.04',
      osDistro: 'noble',
      serialNumber: 'SN1',
      upid: { csmeId: 'AA', oemId: 'BB' },
      lastSynced: '2026-12-14T10:00:00.000Z'
    })
  })

  it('emits only keys Console declares and no password-like key', () => {
    const keys = Object.keys(toConsoleDeviceInfo(rpsDeviceInfo))
    expect(keys.filter((key) => !consoleDeviceInfoKeys.includes(key))).toStrictEqual([])
    expect(keys.filter((key) => /pass/i.test(key))).toStrictEqual([])
  })

  it.each([
    [0, 'not activated'],
    ['0', 'not activated'],
    [1, 'client control mode'],
    ['1', 'client control mode'],
    [2, 'admin control mode'],
    [7, 'unknown control mode'],
    ['client control mode', 'client control mode']
  ])('writes the control mode %j in rpc-go spelling', (mode, expected) => {
    expect(toConsoleDeviceInfo({ currentMode: mode }).currentMode).toBe(expected)
  })

  it('joins a feature list into the string Console stores', () => {
    expect(toConsoleDeviceInfo({ features: ['AMT Pro', 'KVM'] }).features).toBe('AMT Pro, KVM')
  })

  it('drops values of the wrong type and absent values', () => {
    expect(
      toConsoleDeviceInfo({ fwVersion: 16, ipAddress: undefined, upid: 'x', lastUpdated: 'yesterday', features: 3 })
    ).toStrictEqual({})
  })
})

describe('finalCurrentMode', () => {
  const client = (activation: object | undefined, currentMode: number | undefined): any => ({
    status: { Components: activation == null ? {} : { Activation: activation } },
    ClientData: { payload: { currentMode } }
  })

  it.each([
    ['ACM', 'admin control mode'],
    ['CCM', 'client control mode']
  ])('is the mode activation reached (%s), not the mode reported before it', (mode, expected) => {
    expect(finalCurrentMode(client({ Result: 'Success', Mode: mode }, 0))).toBe(expected)
  })

  it.each([
    [0, 'not activated'],
    [1, 'client control mode'],
    [2, 'admin control mode']
  ])('is the reported mode %i when this flow did not activate the device', (reported, expected) => {
    expect(finalCurrentMode(client({ Result: 'Failure' }, reported))).toBe(expected)
    expect(finalCurrentMode(client(undefined, reported))).toBe(expected)
  })

  it('is not activated after the device was unprovisioned again', () => {
    expect(finalCurrentMode(client({ Result: 'Success', Mode: 'CCM' }, 0), { deactivated: true })).toBe('not activated')
  })
})

describe('deviceIPv4Address', () => {
  it.each([
    [
      { IPAddress: '10.1.2.3' },
      { IPAddress: '10.9.9.9' },
      '10.1.2.3'
    ],
    [
      { IPAddress: '0.0.0.0' },
      { IPAddress: '10.9.9.9' },
      '10.9.9.9'
    ],
    [
      { IPAddress: '' },
      { IPAddress: '10.9.9.9' },
      '10.9.9.9'
    ],
    [
      undefined,
      { IPAddress: '10.9.9.9' },
      '10.9.9.9'
    ],
    [
      { IPAddress: '256.1.1.1' },
      undefined,
      undefined
    ],
    [
      { IPAddress: '10.1.2' },
      { IPAddress: '0.0.0.0' },
      undefined
    ],
    [
      null,
      null,
      undefined
    ]
  ])('wired %j, wireless %j -> %j', (wired, wireless, expected) => {
    expect(deviceIPv4Address(wired, wireless)).toBe(expected)
  })
})

describe('isActivatedMode', () => {
  it.each([
    ['client control mode', true],
    ['admin control mode', true],
    ['not activated', false],
    ['unknown control mode', false],
    ['', false],
    [null, false],
    [undefined, false]
  ])('%j -> %j', (mode, expected) => {
    expect(isActivatedMode(mode)).toBe(expected)
  })
})

describe('consoleTlsFlags', () => {
  it.each([
    [undefined, false],
    [TlsMode.NONE, false],
    [TlsMode.SERVER_ONLY, true],
    [TlsMode.SERVER_ALLOW_NONTLS, true],
    [TlsMode.MUTUAL_ONLY, true],
    [TlsMode.MUTUAL_ALLOW_NONTLS, true]
  ])('sets useTLS and allowSelfSigned to %j -> %j as rpc-go does for the profile', (tlsMode, expected) => {
    expect(consoleTlsFlags({ tlsMode } as any)).toStrictEqual({ useTLS: expected, allowSelfSigned: expected })
  })

  it('is false/false without a profile', () => {
    expect(consoleTlsFlags(null)).toStrictEqual({ useTLS: false, allowSelfSigned: false })
  })

  // AMT 16.1 and later serve only the TLS port, whatever the profile says.
  it.each([
    ['11.8.50', false],
    ['15.0.45', false],
    ['16.0.9', false],
    ['16.1.25', true],
    ['16.10.0', true],
    ['18.1.18', true],
    ['19.0.0', true],
    [undefined, false],
    ['', false],
    ['unknown', false]
  ])('for a profile without TLS on AMT %j sets both flags to %j', (amtVersion, expected) => {
    expect(consoleTlsFlags({ tlsMode: TlsMode.NONE } as any, false, amtVersion)).toStrictEqual({
      useTLS: expected,
      allowSelfSigned: expected
    })
  })
})

describe('consoleTenant', () => {
  afterEach(() => {
    Environment.Config = config
  })

  it('adds nothing with console_mode off', () => {
    Environment.Config = { ...config, console_mode: false }
    expect(consoleTenant('tenant-a')).toStrictEqual({})
  })

  it('is the tenant, or empty when none, with console_mode on', () => {
    Environment.Config = { ...config, console_mode: true }
    expect(consoleTenant('tenant-a')).toStrictEqual({ tenantId: 'tenant-a' })
    expect(consoleTenant(undefined)).toStrictEqual({ tenantId: '' })
  })
})
