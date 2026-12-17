/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi, type MockInstance } from 'vitest'
import Logger from '../../../Logger.js'
import { type DeviceCredentials } from '../../../interfaces/ISecretManagerService.js'
import { ConsoleDecryptError, consoleDecrypt, consoleEncrypt } from '../../../utils/consoleCrypto.js'
import PostgresDb from '../../postgres/index.js'
import {
  type ConsoleDevice,
  ConsoleDeviceNotFoundError,
  ConsoleDeviceTenantError,
  ConsoleDevicesTable,
  decryptConsoleColumn,
  verifyConsoleSchema
} from './devices.js'

const TEST_KEY = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8')
const consoleKeyMock = vi.hoisted(() => ({ getConsoleKey: vi.fn(), readConsoleVaultSecret: vi.fn() }))
vi.mock('../../../utils/consoleKey.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/consoleKey.js')>()),
  ...consoleKeyMock
}))

const GUID = '4c4c4544-0045-4410-8030-b7c04f4c4d32'
const NEVER_WRITTEN = [
  'connectionstatus',
  'lastconnected',
  'lastseen',
  'lastdisconnected',
  'certhash'
]

interface Scenario {
  // the row returned by the locking SELECT; undefined means no row
  stored?: Record<string, unknown>
  // rowCount of the INSERT or UPDATE
  writeRowCount?: number
}

interface FakeClient {
  query: MockInstance
  release: MockInstance
}

function fakeClient(scenario: Scenario): FakeClient {
  const query = vi.fn(async (sql: string) => {
    if (/^\s*SELECT/i.test(sql)) {
      const rows = scenario.stored == null ? [] : [scenario.stored]
      return { rows, rowCount: rows.length }
    }
    if (/^\s*(INSERT|UPDATE)/i.test(sql)) {
      return { rows: [], rowCount: scenario.writeRowCount ?? 1 }
    }
    return { rows: [], rowCount: null }
  })
  return { query, release: vi.fn() }
}

function sqlCalls(client: FakeClient): string[] {
  return client.query.mock.calls.map((call) => (call[0] as string).trim().split(/\s+/)[0].toUpperCase())
}

function writeCall(client: FakeClient): [string, unknown[]] {
  const call = client.query.mock.calls.find((c) => /^\s*(INSERT|UPDATE)/i.test(c[0] as string))
  if (call == null) {
    throw new Error('no INSERT or UPDATE was issued')
  }
  return [call[0] as string, (call[1] ?? []) as unknown[]]
}

// Column -> value of an INSERT INTO devices (cols) VALUES ($1, ..., $n).
function insertValues(sql: string, params: unknown[]): Record<string, unknown> {
  const match = /INSERT INTO devices\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/i.exec(sql)
  if (match == null) {
    throw new Error('not an INSERT INTO devices')
  }
  const columns = match[1].split(',').map((c) => c.trim())
  const values = match[2].split(',').map((v) => v.trim())
  expect(values).toHaveLength(columns.length)
  return Object.fromEntries(columns.map((column, i) => [column, params[Number(values[i].slice(1)) - 1]]))
}

// Column -> value of a SET clause: "col = $n", "col = EXCLUDED.col" or a literal.
function setValues(sql: string, params: unknown[]): Record<string, unknown> {
  const match = /\bSET\s+([\s\S]*?)(?:\s+WHERE\b|$)/i.exec(sql)
  if (match == null) {
    throw new Error('no SET clause')
  }
  const excluded = /^\s*INSERT/i.test(sql) ? insertValues(sql, params) : {}
  const result: Record<string, unknown> = {}
  for (const assignment of match[1].split(',')) {
    const [column, value] = assignment.split('=').map((part) => part.trim())
    if (value.startsWith('$')) {
      result[column] = params[Number(value.slice(1)) - 1]
    } else if (/^EXCLUDED\./i.test(value)) {
      result[column] = excluded[value.slice('EXCLUDED.'.length)]
    } else if (value === 'NULL') {
      result[column] = null
    } else if (value === 'false' || value === 'true') {
      result[column] = value === 'true'
    } else {
      result[column] = value
    }
  }
  return result
}

function decrypt(value: unknown): string {
  return consoleDecrypt(value as string, TEST_KEY)
}

function storedRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    guid: GUID,
    tenantid: '',
    tags: 'a,b',
    hostname: '10.0.0.5',
    friendlyname: 'desk',
    dnssuffix: 'example.com',
    mpsusername: 'mpsuser',
    usetls: true,
    allowselfsigned: true,
    currentmode: 'admin control mode',
    deviceinfo: '{"fwVersion":"16.1","osName":"linux","discovered":true}',
    password: consoleEncrypt('AmtP@ss1', TEST_KEY),
    mpspassword: consoleEncrypt('MpsP@ss1', TEST_KEY),
    mebxpassword: consoleEncrypt('MebxP@ss1', TEST_KEY),
    pendingpassword: consoleEncrypt('NewAmtP@ss1', TEST_KEY),
    pendingmebxpassword: consoleEncrypt('NewMebxP@ss1', TEST_KEY),
    tlsissuedcert: '-----BEGIN CERTIFICATE-----\nMIIx\n-----END CERTIFICATE-----',
    ...overrides
  }
}

describe('console devices table', () => {
  let db: PostgresDb
  let table: ConsoleDevicesTable
  let querySpy: MockInstance
  let client: FakeClient

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
    consoleKeyMock.getConsoleKey.mockResolvedValue(TEST_KEY)
    db = new PostgresDb('')
    table = new ConsoleDevicesTable(db)
    querySpy = vi.spyOn(db, 'query')
    useClient({})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  function useClient(scenario: Scenario): void {
    client = fakeClient(scenario)
    vi.spyOn(db.pool, 'connect').mockImplementation(async () => client as any)
  }

  function returnRows(rows: Record<string, unknown>[], rowCount = rows.length): void {
    querySpy.mockResolvedValueOnce({ rows, command: '', fields: null, rowCount, oid: 0 })
  }

  it('performs no I/O on construction', () => {
    expect(table).toBeInstanceOf(ConsoleDevicesTable)
    expect(querySpy).not.toHaveBeenCalled()
    expect(consoleKeyMock.getConsoleKey).not.toHaveBeenCalled()
  })

  describe('verifyConsoleSchema', () => {
    const message =
      'console_mode is on, but the database at the configured connection_string is not a Console database ' +
      'with the remote-provisioning columns (devices.pendingpassword, pendingmebxpassword, tlsissuedcert), ' +
      'the device identity and lifecycle columns (devices.id, createddate, lastupdated, producttype, ' +
      'connectiontype, isdeleted, deleteddate) and the proxy tables (proxyconfigs, profiles_proxyconfigs). ' +
      'Check connection_string and that Console has run its database migrations.'

    it('probes the devices columns and both proxy tables in one query that reads no row', async () => {
      returnRows([])
      await expect(verifyConsoleSchema(db)).resolves.toBeUndefined()
      expect(querySpy).toHaveBeenCalledTimes(1)
      const [sql, params] = querySpy.mock.calls[0]
      expect(params).toBeUndefined()
      for (const expected of [
        'd.pendingpassword',
        'd.pendingmebxpassword',
        'd.tlsissuedcert',
        'd.id',
        'd.createddate',
        'd.lastupdated',
        'd.producttype',
        'd.connectiontype',
        'd.isdeleted',
        'd.deleteddate',
        'devices d',
        'proxyconfigs pc',
        'profiles_proxyconfigs ppc',
        'LIMIT 0'
      ]) {
        expect(sql).toContain(expected)
      }
    })

    it.each([
      ['an RPS database', 'relation "devices" does not exist'],
      ['a Console without the new devices columns', 'column d.pendingpassword does not exist'],
      ['a Console without the device lifecycle columns', 'column d.isdeleted does not exist'],
      ['a Console without the proxy tables', 'relation "proxyconfigs" does not exist'],
      ['a Console without the proxy link table', 'relation "profiles_proxyconfigs" does not exist']
    ])('rejects %s with a plain message and no connection details', async (_name, reason) => {
      const secretDb = new PostgresDb('postgresql://rpsuser:s3cret@db-host:5432/rpsdb')
      vi.spyOn(secretDb, 'query').mockRejectedValue(new Error(reason))
      const error: Error = await verifyConsoleSchema(secretDb).then(
        () => {
          throw new Error('expected a rejection')
        },
        (err: Error) => err
      )
      expect(error.message).toBe(message)
      expect(error.cause).toBeUndefined()
      expect(JSON.stringify({ message: error.message, stack: error.stack })).not.toMatch(/s3cret|rpsuser|db-host|rpsdb/)
    })
  })

  describe('upsert', () => {
    it('inserts a minimal device with every column in Console format', async () => {
      await table.upsert({ guid: GUID.toUpperCase(), tenantId: '' })
      const [sql, params] = writeCall(client)
      const values = insertValues(sql, params)
      expect(decrypt(values.password)).toBe('')
      expect(values.id).toEqual(expect.any(String))
      expect(values.createddate).toEqual(expect.any(String))
      expect(values.lastupdated).toBe(values.createddate)
      expect({ ...values, password: 'checked', id: 'checked', createddate: 'checked', lastupdated: 'checked' }).toEqual(
        {
          guid: GUID,
          tenantid: '',
          tags: '',
          hostname: '',
          friendlyname: '',
          dnssuffix: '',
          mpsinstance: '',
          username: 'admin',
          password: 'checked',
          mebxpassword: null,
          mpspassword: null,
          mpsusername: '',
          connectionstatus: false,
          usetls: false,
          allowselfsigned: false,
          certhash: null,
          deviceinfo: '',
          currentmode: '',
          discovered: false,
          pendingpassword: null,
          pendingmebxpassword: null,
          tlsissuedcert: null,
          id: 'checked',
          createddate: 'checked',
          lastupdated: 'checked',
          producttype: '',
          connectiontype: 'Direct',
          isdeleted: false,
          deleteddate: ''
        }
      )
    })

    it('inserts given fields, tags joined with a comma and no space, passwords encrypted', async () => {
      await table.upsert({
        guid: GUID,
        tenantId: 't1',
        hostname: '10.0.0.5',
        friendlyName: 'desk',
        dnsSuffix: 'example.com',
        tags: ['a', 'b c'],
        mpsUsername: 'mpsuser',
        useTLS: true,
        allowSelfSigned: true,
        currentMode: 'admin control mode',
        credentials: {
          AMT_PASSWORD: 'AmtP@ss1',
          MPS_PASSWORD: 'MpsP@ss1',
          MEBX_PASSWORD: 'MebxP@ss1',
          PENDING_AMT_PASSWORD: 'NewAmtP@ss1',
          PENDING_MEBX_PASSWORD: 'NewMebxP@ss1',
          TLS_ISSUED_CERTIFICATE: 'PEM'
        }
      })
      const [sql, params] = writeCall(client)
      const values = insertValues(sql, params)
      expect(values.tenantid).toBe('t1')
      expect(values.tags).toBe('a,b c')
      expect(values.hostname).toBe('10.0.0.5')
      expect(values.friendlyname).toBe('desk')
      expect(values.dnssuffix).toBe('example.com')
      expect(values.mpsusername).toBe('mpsuser')
      expect(values.usetls).toBe(true)
      expect(values.allowselfsigned).toBe(true)
      expect(values.currentmode).toBe('admin control mode')
      expect(decrypt(values.password)).toBe('AmtP@ss1')
      expect(decrypt(values.mpspassword)).toBe('MpsP@ss1')
      expect(decrypt(values.mebxpassword)).toBe('MebxP@ss1')
      expect(decrypt(values.pendingpassword)).toBe('NewAmtP@ss1')
      expect(decrypt(values.pendingmebxpassword)).toBe('NewMebxP@ss1')
      expect(values.tlsissuedcert).toBe('PEM')
    })

    it('never puts a password in the SQL text', async () => {
      await table.upsert({ guid: GUID, tenantId: '', credentials: { AMT_PASSWORD: 'AmtP@ss1' } })
      for (const call of client.query.mock.calls) {
        expect(call[0]).not.toContain('AmtP@ss1')
      }
    })

    it('runs in a transaction: BEGIN, locking SELECT by guid, INSERT, COMMIT, then releases', async () => {
      await table.upsert({ guid: GUID, tenantId: '' })
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'INSERT',
        'COMMIT'
      ])
      const [selectSql, selectParams] = client.query.mock.calls[1]
      expect(selectSql).toMatch(/FROM devices\s+WHERE guid = \$1\s+FOR UPDATE/)
      expect(selectParams).toEqual([GUID])
      expect(client.release).toHaveBeenCalledTimes(1)
    })

    it('conflicts on guid and updates only when the stored tenant matches', async () => {
      await table.upsert({ guid: GUID, tenantId: 't1', hostname: '10.0.0.5' })
      const [sql] = writeCall(client)
      expect(sql).toMatch(/ON CONFLICT \(guid\) DO UPDATE SET [\s\S]+ WHERE devices\.tenantid = EXCLUDED\.tenantid/)
    })

    it('on an existing row sets only the given fields plus discovered false, the merged deviceinfo and the edit stamp', async () => {
      useClient({ stored: { tenantid: 't1', deviceinfo: '', connectiontype: 'Direct' } })
      await table.upsert({ guid: GUID, tenantId: 't1', hostname: '10.0.0.5', tags: ['x'] })
      const [sql, params] = writeCall(client)
      expect(Object.keys(setValues(sql, params)).sort()).toEqual([
        'deviceinfo',
        'discovered',
        'hostname',
        'lastupdated',
        'tags'
      ])
      expect(setValues(sql, params)).toMatchObject({ hostname: '10.0.0.5', tags: 'x', discovered: false })
    })

    it('on an existing row updates only the credential members that are given', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '', connectiontype: 'Direct' } })
      await table.upsert({
        guid: GUID,
        tenantId: '',
        credentials: { AMT_PASSWORD: 'AmtP@ss1', MPS_PASSWORD: 'MpsP@ss1' }
      })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(Object.keys(set).sort()).toEqual([
        'deviceinfo',
        'discovered',
        'lastupdated',
        'mpspassword',
        'password',
        'username'
      ])
      expect(decrypt(set.password)).toBe('AmtP@ss1')
      expect(decrypt(set.mpspassword)).toBe('MpsP@ss1')
    })

    // Console creates the row of a discovered device without a username, and signs in to AMT with the stored one.
    it('gives a row Console created for a discovered device the AMT username with the AMT password', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"discovered":true}' } })
      await table.upsert({ guid: GUID, tenantId: '', credentials: { AMT_PASSWORD: 'AmtP@ss1' } })
      const [sql, params] = writeCall(client)
      expect(setValues(sql, params)).toMatchObject({ username: 'admin', discovered: false })
    })

    it('leaves the username of an existing row alone when no AMT password is given', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' } })
      await table.upsert({ guid: GUID, tenantId: '', credentials: { MPS_PASSWORD: 'MpsP@ss1' } })
      const [sql, params] = writeCall(client)
      expect(setValues(sql, params)).not.toHaveProperty('username')
    })

    it('never sets the columns Console and its CIRA server own', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' } })
      await table.upsert({
        guid: GUID,
        tenantId: '',
        hostname: 'h',
        friendlyName: 'f',
        dnsSuffix: 'd',
        tags: ['t'],
        mpsUsername: 'm',
        useTLS: true,
        allowSelfSigned: true,
        currentMode: 'client control mode',
        deviceInfo: { fwVersion: '16' },
        credentials: { AMT_PASSWORD: 'p' }
      })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      for (const column of NEVER_WRITTEN) {
        expect(set).not.toHaveProperty(column)
      }
    })

    it('throws ConsoleDeviceTenantError and rolls back when the stored row has another tenant', async () => {
      useClient({ stored: { tenantid: 'other', deviceinfo: '' } })
      const result = table.upsert({ guid: GUID, tenantId: 't1' })
      await expect(result).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
      await expect(result).rejects.toThrow(GUID)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'ROLLBACK'
      ])
      expect(client.release).toHaveBeenCalledTimes(1)
    })

    it('throws ConsoleDeviceTenantError and rolls back when the write affects zero rows', async () => {
      useClient({ writeRowCount: 0 })
      await expect(table.upsert({ guid: GUID, tenantId: 't1' })).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'INSERT',
        'ROLLBACK'
      ])
      expect(client.release).toHaveBeenCalledTimes(1)
    })

    it('merges deviceInfo over the stored JSON, keeping keys RPS did not send and forcing discovered false', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"fwVersion":"16.1","osName":"linux","discovered":true}' } })
      await table.upsert({ guid: GUID, tenantId: '', deviceInfo: { fwVersion: '17.0', fwSku: '16392' } })
      const [sql, params] = writeCall(client)
      expect(JSON.parse(setValues(sql, params).deviceinfo as string)).toEqual({
        fwVersion: '17.0',
        fwSku: '16392',
        osName: 'linux',
        discovered: false
      })
    })

    it('sets discovered false in the stored JSON on conflict even without deviceInfo', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"osName":"linux","discovered":true}' } })
      await table.upsert({ guid: GUID, tenantId: '', hostname: '10.0.0.5' })
      const [sql, params] = writeCall(client)
      expect(JSON.parse(setValues(sql, params).deviceinfo as string)).toEqual({ osName: 'linux', discovered: false })
    })

    it('copies currentMode into the deviceInfo JSON, which Console treats as the source of the column', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"currentMode":"not activated"}' } })
      await table.upsert({ guid: GUID, tenantId: '', currentMode: 'admin control mode' })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(set.currentmode).toBe('admin control mode')
      expect(JSON.parse(set.deviceinfo as string)).toEqual({ currentMode: 'admin control mode', discovered: false })
    })

    it('sets the currentmode column from a currentMode inside deviceInfo on conflict', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"currentMode":"not activated"}' } })
      await table.upsert({ guid: GUID, tenantId: '', deviceInfo: { currentMode: 'admin control mode' } })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(set.currentmode).toBe('admin control mode')
      expect(JSON.parse(set.deviceinfo as string)).toEqual({ currentMode: 'admin control mode', discovered: false })
    })

    it('inserts the currentmode column from a currentMode inside deviceInfo when no row exists', async () => {
      await table.upsert({ guid: GUID, tenantId: '', deviceInfo: { currentMode: 'admin control mode' } })
      const [sql, params] = writeCall(client)
      const values = insertValues(sql, params)
      expect(values.currentmode).toBe('admin control mode')
      expect(JSON.parse(values.deviceinfo as string)).toEqual({ currentMode: 'admin control mode', discovered: false })
    })

    it('writes the top-level currentMode to the column and the JSON when deviceInfo has another', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' } })
      await table.upsert({
        guid: GUID,
        tenantId: '',
        currentMode: 'client control mode',
        deviceInfo: { currentMode: 'admin control mode' }
      })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(set.currentmode).toBe('client control mode')
      expect(JSON.parse(set.deviceinfo as string)).toEqual({ currentMode: 'client control mode', discovered: false })
    })

    it.each([
      [''],
      [null],
      ['not json'],
      ['[1,2]'],
      ['"text"']
    ])('treats a stored deviceinfo of %j as an empty object', async (stored) => {
      useClient({ stored: { tenantid: '', deviceinfo: stored } })
      await table.upsert({ guid: GUID, tenantId: '', deviceInfo: { fwVersion: '17.0' } })
      const [sql, params] = writeCall(client)
      expect(JSON.parse(setValues(sql, params).deviceinfo as string)).toEqual({ fwVersion: '17.0', discovered: false })
    })

    it('inserts deviceInfo with discovered false when no row exists', async () => {
      await table.upsert({ guid: GUID, tenantId: '', deviceInfo: { fwVersion: '17.0', discovered: true } })
      const [sql, params] = writeCall(client)
      expect(JSON.parse(insertValues(sql, params).deviceinfo as string)).toEqual({
        fwVersion: '17.0',
        discovered: false
      })
    })
  })

  describe('update', () => {
    it('updates only the given fields of the row matched by guid and tenant', async () => {
      useClient({ stored: { tenantid: 't1', deviceinfo: '', connectiontype: 'Direct' } })
      await table.update(GUID, 't1', { hostname: '10.0.0.9', friendlyName: 'lab' })
      const [sql, params] = writeCall(client)
      expect(sql).toMatch(/^\s*UPDATE devices SET/)
      expect(sql).toMatch(/WHERE guid = \$\d+ AND tenantid = \$\d+/)
      expect(params).toContain(GUID)
      expect(params).toContain('t1')
      expect(setValues(sql, params)).toEqual({
        hostname: '10.0.0.9',
        friendlyname: 'lab',
        lastupdated: expect.any(String)
      })
    })

    it('never mentions the columns Console and its CIRA server own', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' } })
      await table.update(GUID, '', {
        hostname: 'h',
        friendlyName: 'f',
        dnsSuffix: 'd',
        tags: ['t'],
        mpsUsername: 'm',
        useTLS: true,
        allowSelfSigned: true,
        currentMode: 'admin control mode',
        deviceInfo: { fwVersion: '16' },
        credentials: { AMT_PASSWORD: 'p' }
      })
      const [sql] = writeCall(client)
      for (const column of NEVER_WRITTEN) {
        expect(sql.toLowerCase()).not.toContain(column)
      }
    })

    it('merges deviceInfo and keeps the column and the JSON copy of discovered false', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"osName":"linux","discovered":true}' } })
      await table.update(GUID, '', { deviceInfo: { fwVersion: '17.0' } })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(set.discovered).toBe(false)
      expect(JSON.parse(set.deviceinfo as string)).toEqual({ osName: 'linux', fwVersion: '17.0', discovered: false })
    })

    it('sets the currentmode column from a currentMode inside deviceInfo', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '{"currentMode":"not activated"}' } })
      await table.update(GUID, '', { deviceInfo: { currentMode: 'admin control mode' } })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(set.currentmode).toBe('admin control mode')
      expect(JSON.parse(set.deviceinfo as string)).toEqual({ currentMode: 'admin control mode', discovered: false })
    })

    it('leaves the currentmode column alone for a non-string currentMode inside deviceInfo', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' } })
      await table.update(GUID, '', { deviceInfo: { currentMode: 2 } })
      const [sql, params] = writeCall(client)
      expect(setValues(sql, params)).not.toHaveProperty('currentmode')
    })

    it('writes the top-level currentMode to the column and the JSON when deviceInfo has another', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' } })
      await table.update(GUID, '', {
        currentMode: 'client control mode',
        deviceInfo: { currentMode: 'admin control mode' }
      })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(set.currentmode).toBe('client control mode')
      expect(JSON.parse(set.deviceinfo as string)).toEqual({ currentMode: 'client control mode', discovered: false })
    })

    it('throws ConsoleDeviceNotFoundError and writes nothing when the row is missing', async () => {
      useClient({})
      const result = table.update(GUID, '', { hostname: 'h' })
      await expect(result).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
      await expect(result).rejects.toThrow(GUID)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'ROLLBACK'
      ])
    })

    it('throws ConsoleDeviceTenantError and writes nothing when the row has another tenant', async () => {
      useClient({ stored: { tenantid: 'other', deviceinfo: '' } })
      await expect(table.update(GUID, 't1', { hostname: 'h' })).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'ROLLBACK'
      ])
    })

    it('throws ConsoleDeviceNotFoundError when the UPDATE affects zero rows', async () => {
      useClient({ stored: { tenantid: '', deviceinfo: '' }, writeRowCount: 0 })
      await expect(table.update(GUID, '', { hostname: 'h' })).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'UPDATE',
        'ROLLBACK'
      ])
    })
  })

  describe('setCredentials', () => {
    const allSix: DeviceCredentials = {
      AMT_PASSWORD: 'AmtP@ss1',
      MPS_PASSWORD: 'MpsP@ss1',
      MEBX_PASSWORD: 'MebxP@ss1',
      PENDING_AMT_PASSWORD: 'NewAmtP@ss1',
      PENDING_MEBX_PASSWORD: 'NewMebxP@ss1',
      TLS_ISSUED_CERTIFICATE: 'PEM'
    }

    it('updates exactly the six credential columns of an existing row, with the edit stamp', async () => {
      useClient({ stored: { tenantid: 't1', connectiontype: 'Direct' } })
      await table.setCredentials(GUID, allSix)
      const [sql, params] = writeCall(client)
      expect(sql).toMatch(/^\s*UPDATE devices SET/)
      const set = setValues(sql, params)
      expect(Object.keys(set).sort()).toEqual([
        'lastupdated',
        'mebxpassword',
        'mpspassword',
        'password',
        'pendingmebxpassword',
        'pendingpassword',
        'tlsissuedcert',
        'username'
      ])
      expect(set.username).toBe('admin')
      expect(decrypt(set.password)).toBe('AmtP@ss1')
      expect(decrypt(set.mpspassword)).toBe('MpsP@ss1')
      expect(decrypt(set.mebxpassword)).toBe('MebxP@ss1')
      expect(decrypt(set.pendingpassword)).toBe('NewAmtP@ss1')
      expect(decrypt(set.pendingmebxpassword)).toBe('NewMebxP@ss1')
      expect(set.tlsissuedcert).toBe('PEM')
    })

    it('clears a member absent from the object, and writes the ciphertext of an empty AMT password', async () => {
      useClient({ stored: { tenantid: '' } })
      await table.setCredentials(GUID, { AMT_PASSWORD: null })
      const [sql, params] = writeCall(client)
      const set = setValues(sql, params)
      expect(decrypt(set.password)).toBe('')
      expect(set).not.toHaveProperty('username')
      expect(set).toMatchObject({
        mpspassword: null,
        mebxpassword: null,
        pendingpassword: null,
        pendingmebxpassword: null,
        tlsissuedcert: null
      })
    })

    it('sets pendingpassword to NULL without PENDING_AMT_PASSWORD', async () => {
      useClient({ stored: { tenantid: '' } })
      await table.setCredentials(GUID, { AMT_PASSWORD: 'AmtP@ss1', MEBX_PASSWORD: 'MebxP@ss1' })
      const [sql, params] = writeCall(client)
      expect(setValues(sql, params).pendingpassword).toBeNull()
    })

    it('matches by guid only when no tenant is given', async () => {
      useClient({ stored: { tenantid: 'whatever' } })
      await table.setCredentials(GUID, allSix)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'UPDATE',
        'COMMIT'
      ])
    })

    it('throws ConsoleDeviceTenantError and writes nothing when the given tenant differs', async () => {
      useClient({ stored: { tenantid: 'other' } })
      const result = table.setCredentials(GUID, allSix, 't1')
      await expect(result).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
      await expect(result).rejects.toThrow(GUID)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'ROLLBACK'
      ])
    })

    it('inserts a full row when no row exists and a tenant is given', async () => {
      useClient({})
      await table.setCredentials(GUID, { AMT_PASSWORD: 'AmtP@ss1', MEBX_PASSWORD: 'MebxP@ss1' }, 't1')
      const [sql, params] = writeCall(client)
      const values = insertValues(sql, params)
      expect(decrypt(values.password)).toBe('AmtP@ss1')
      expect(decrypt(values.mebxpassword)).toBe('MebxP@ss1')
      expect(values).toMatchObject({
        guid: GUID,
        tenantid: 't1',
        currentmode: '',
        username: 'admin',
        hostname: '',
        tags: '',
        mpsusername: '',
        mpspassword: null,
        connectionstatus: false,
        discovered: false,
        deviceinfo: ''
      })
    })

    it('throws ConsoleDeviceNotFoundError when no row exists and no tenant is given', async () => {
      useClient({})
      const result = table.setCredentials(GUID, allSix)
      await expect(result).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
      await expect(result).rejects.toThrow(GUID)
      expect(sqlCalls(client)).toEqual([
        'BEGIN',
        'SELECT',
        'ROLLBACK'
      ])
    })

    it('never puts a secret in an error message', async () => {
      const errorFrom = async (scenario: Scenario, write: () => Promise<void>): Promise<Error> => {
        useClient(scenario)
        const error = await write().catch((e: Error) => e)
        expect(error).toBeInstanceOf(Error)
        return error as Error
      }
      const errors = [
        await errorFrom({ stored: { tenantid: 'other' } }, async () => await table.setCredentials(GUID, allSix, 't1')),
        await errorFrom(
          { stored: { tenantid: 'other', deviceinfo: '' } },
          async () => await table.upsert({ guid: GUID, tenantId: 't1', credentials: allSix })
        ),
        await errorFrom(
          { writeRowCount: 0 },
          async () => await table.upsert({ guid: GUID, tenantId: 't1', credentials: allSix })
        ),
        await errorFrom({}, async () => await table.update(GUID, 't1', { credentials: allSix })),
        await errorFrom(
          { stored: { tenantid: 'other', deviceinfo: '' } },
          async () => await table.update(GUID, 't1', { credentials: allSix })
        ),
        await errorFrom(
          { stored: { tenantid: 't1', deviceinfo: '' }, writeRowCount: 0 },
          async () => await table.update(GUID, 't1', { credentials: allSix })
        )
      ]
      for (const error of errors) {
        expect(error.message).not.toMatch(/P@ss1|PEM/)
      }
    })
  })

  describe('getCredentials', () => {
    it('selects the six credential columns of the live row by guid only', async () => {
      returnRows([storedRow()])
      await table.getCredentials(GUID.toUpperCase())
      const [sql, params] = querySpy.mock.calls[0]
      expect(sql).toMatch(/FROM devices\s+WHERE guid = \$1 AND isdeleted IS NOT TRUE\s*$/)
      expect(sql).not.toContain('tenantid =')
      expect(params).toEqual([GUID])
    })

    it('maps and decrypts all six fields', async () => {
      returnRows([storedRow()])
      expect(await table.getCredentials(GUID)).toEqual({
        AMT_PASSWORD: 'AmtP@ss1',
        MPS_PASSWORD: 'MpsP@ss1',
        MEBX_PASSWORD: 'MebxP@ss1',
        PENDING_AMT_PASSWORD: 'NewAmtP@ss1',
        PENDING_MEBX_PASSWORD: 'NewMebxP@ss1',
        TLS_ISSUED_CERTIFICATE: '-----BEGIN CERTIFICATE-----\nMIIx\n-----END CERTIFICATE-----'
      })
    })

    it('returns undefined members for NULL columns and for the ciphertext of an empty string', async () => {
      returnRows([
        storedRow({
          password: consoleEncrypt('', TEST_KEY),
          mpspassword: null,
          mebxpassword: null,
          pendingpassword: null,
          pendingmebxpassword: '',
          tlsissuedcert: null
        })
      ])
      const credentials = await table.getCredentials(GUID)
      expect(credentials).not.toBeNull()
      expect(credentials?.AMT_PASSWORD).toBeUndefined()
      expect(credentials?.MPS_PASSWORD).toBeUndefined()
      expect(credentials?.MEBX_PASSWORD).toBeUndefined()
      expect(credentials?.PENDING_AMT_PASSWORD).toBeUndefined()
      expect(credentials?.PENDING_MEBX_PASSWORD).toBeUndefined()
      expect(credentials?.TLS_ISSUED_CERTIFICATE).toBeUndefined()
    })

    it('throws ConsoleDecryptError for a column that does not decrypt', async () => {
      returnRows([storedRow({ mpspassword: 'not-ciphertext' })])
      await expect(table.getCredentials(GUID)).rejects.toBeInstanceOf(ConsoleDecryptError)
    })

    it('returns null when no row matches', async () => {
      returnRows([])
      expect(await table.getCredentials(GUID)).toBeNull()
    })
  })

  describe('getByGuid', () => {
    it('selects the tenant, mode and deviceinfo of the live row by guid, with no tenant filter', async () => {
      returnRows([storedRow()])
      await table.getByGuid(GUID.toUpperCase())
      const [sql, params] = querySpy.mock.calls[0]
      expect(sql).toMatch(
        /^\s*SELECT tenantid, currentmode, deviceinfo\s+FROM devices\s+WHERE guid = \$1 AND isdeleted IS NOT TRUE\s*$/
      )
      expect(params).toEqual([GUID])
    })

    it('maps the row to its tenant, mode and device info', async () => {
      returnRows([storedRow({ tenantid: 't1' })])
      expect(await table.getByGuid(GUID)).toEqual({
        tenantId: 't1',
        currentMode: 'admin control mode',
        deviceInfo: { fwVersion: '16.1', osName: 'linux', discovered: true }
      })
    })

    it('maps a NULL mode to an empty string and empty or invalid deviceinfo to null', async () => {
      returnRows([storedRow({ currentmode: null, deviceinfo: 'not json' })])
      expect(await table.getByGuid(GUID)).toMatchObject({ currentMode: '', deviceInfo: null })
    })

    it('answers for a row whose credentials do not decrypt, without reading the key', async () => {
      returnRows([storedRow({ tenantid: 't1', password: 'not-ciphertext', mpspassword: 'not-ciphertext' })])
      expect((await table.getByGuid(GUID))?.tenantId).toBe('t1')
      expect(consoleKeyMock.getConsoleKey).not.toHaveBeenCalled()
    })

    it('returns null when no row matches', async () => {
      returnRows([])
      expect(await table.getByGuid(GUID)).toBeNull()
    })

    it('passes a query failure through', async () => {
      const failure = new Error('connection refused')
      querySpy.mockRejectedValueOnce(failure)
      await expect(table.getByGuid(GUID)).rejects.toBe(failure)
    })
  })

  describe('clearCira', () => {
    it("sets mpsusername to '' and mpspassword to NULL for the guid and tenant", async () => {
      useClient({ stored: { tenantid: 't1', deviceinfo: '', mpsusername: '', connectiontype: 'Direct' } })
      await table.clearCira(GUID, 't1')
      const [sql, params] = writeCall(client)
      expect(sql).toMatch(/^\s*UPDATE devices SET/)
      expect(sql).toMatch(/WHERE guid = \$\d+ AND tenantid = \$\d+/)
      expect(setValues(sql, params)).toEqual({ mpsusername: '', mpspassword: null, lastupdated: expect.any(String) })
      expect(params).toContain(GUID)
      expect(params).toContain('t1')
    })

    it('throws ConsoleDeviceNotFoundError when no row matches', async () => {
      useClient({})
      await expect(table.clearCira(GUID, 't1')).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
    })
  })

  // Console's device identity and lifecycle rules (console:internal/usecase/devices/repo.go Insert/Update/
  // restoreDeleted, console:internal/usecase/sqldb/device.go liveWhere/Restore). Fixed clock: Console's
  // entity.Timestamp is RFC 3339 UTC with nine fraction digits.
  describe('identity and lifecycle', () => {
    const NOW = '2026-12-16T01:02:03.456000000Z'
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    const deleted = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
      tenantid: 't1',
      deviceinfo: '{"osName":"linux","discovered":false}',
      isdeleted: true,
      id: 'kept-id',
      createddate: '2025-01-02T03:04:05.000000000Z',
      mpsusername: '',
      connectiontype: 'Direct',
      discovered: false,
      ...overrides
    })

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-16T01:02:03.456Z'))
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    describe('a new guid', () => {
      it('inserts the id, createddate and lastupdated as Console does, live and Direct without CIRA', async () => {
        await table.upsert({ guid: GUID, tenantId: 't1' })
        const [sql, params] = writeCall(client)
        const values = insertValues(sql, params)
        expect(values.id).toMatch(UUID)
        expect(values).toMatchObject({
          createddate: NOW,
          lastupdated: NOW,
          producttype: '',
          connectiontype: 'Direct',
          isdeleted: false,
          deleteddate: ''
        })
      })

      it('inserts connectiontype CIRA when the row gets a CIRA username', async () => {
        await table.upsert({ guid: GUID, tenantId: 't1', mpsUsername: 'admin' })
        const [sql, params] = writeCall(client)
        expect(insertValues(sql, params).connectiontype).toBe('CIRA')
      })

      it('gives every inserted row its own id', async () => {
        await table.upsert({ guid: GUID, tenantId: 't1' })
        const first = insertValues(...writeCall(client)).id
        useClient({})
        await table.upsert({ guid: GUID, tenantId: 't1' })
        expect(insertValues(...writeCall(client)).id).not.toBe(first)
      })

      it('inserts the identity columns when setCredentials creates the row', async () => {
        await table.setCredentials(GUID, { AMT_PASSWORD: 'AmtP@ss1' }, 't1')
        const values = insertValues(...writeCall(client))
        expect(values.id).toMatch(UUID)
        expect(values).toMatchObject({ createddate: NOW, lastupdated: NOW, isdeleted: false, deleteddate: '' })
      })

      it('on a concurrent insert updates only a live row of the same tenant, refreshing lastupdated', async () => {
        await table.upsert({ guid: GUID, tenantId: 't1', hostname: 'h' })
        const [sql, params] = writeCall(client)
        expect(sql).toMatch(/WHERE devices\.tenantid = EXCLUDED\.tenantid AND devices\.isdeleted IS NOT TRUE\s*$/)
        const set = setValues(sql, params)
        expect(set.lastupdated).toBe(NOW)
        for (const column of [
          'id',
          'createddate',
          'isdeleted',
          'deleteddate'
        ]) {
          expect(set).not.toHaveProperty(column)
        }
      })
    })

    describe('a soft-deleted row is no device to every read', () => {
      it.each([
        ['getByGuid', async () => await table.getByGuid(GUID)],
        ['getCredentials', async () => await table.getCredentials(GUID)]
      ])('%s reads live rows only', async (_name, read) => {
        returnRows([])
        await read()
        expect(querySpy.mock.calls[0][0]).toMatch(/WHERE guid = \$1 AND isdeleted IS NOT TRUE\s*$/)
      })

      it('update, clearCira and setCredentials without a tenant find no row', async () => {
        useClient({ stored: deleted() })
        await expect(table.update(GUID, 't1', { hostname: 'h' })).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
        useClient({ stored: deleted() })
        await expect(table.clearCira(GUID, 't1')).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
        useClient({ stored: deleted() })
        await expect(table.setCredentials(GUID, { AMT_PASSWORD: 'p' })).rejects.toBeInstanceOf(
          ConsoleDeviceNotFoundError
        )
        expect(sqlCalls(client)).toEqual([
          'BEGIN',
          'SELECT',
          'ROLLBACK'
        ])
      })
    })

    describe('registering a guid whose row is soft-deleted restores it, as Console Restore does', () => {
      it('writes the new details over the row in one guarded UPDATE, keeping its id and createddate', async () => {
        useClient({ stored: deleted() })
        await table.upsert({ guid: GUID, tenantId: 't1', hostname: '10.0.0.7', mpsUsername: 'admin' })
        expect(sqlCalls(client)).toEqual([
          'BEGIN',
          'SELECT',
          'UPDATE',
          'COMMIT'
        ])
        const [sql, params] = writeCall(client)
        expect(sql).toMatch(/WHERE guid = \$\d+ AND tenantid = \$\d+ AND isdeleted IS TRUE\s*$/)
        const set = setValues(sql, params)
        expect(set).toMatchObject({
          isdeleted: false,
          deleteddate: '',
          id: 'kept-id',
          createddate: '2025-01-02T03:04:05.000000000Z',
          lastupdated: NOW,
          hostname: '10.0.0.7',
          mpsusername: 'admin',
          connectiontype: 'CIRA',
          producttype: '',
          tags: '',
          friendlyname: '',
          discovered: false,
          // The deleted row's details are not merged: Console's Restore writes the new record over it.
          deviceinfo: ''
        })
      })

      it('clears every credential column the new details do not set, the RPS-only ones included', async () => {
        useClient({ stored: deleted() })
        await table.upsert({ guid: GUID, tenantId: 't1', credentials: { AMT_PASSWORD: 'AmtP@ss1' } })
        const set = setValues(...writeCall(client))
        expect(decrypt(set.password)).toBe('AmtP@ss1')
        expect(set).toMatchObject({
          mpspassword: null,
          mebxpassword: null,
          pendingpassword: null,
          pendingmebxpassword: null,
          tlsissuedcert: null
        })
      })

      it('fills an empty id and createddate', async () => {
        useClient({ stored: deleted({ id: '', createddate: '' }) })
        await table.upsert({ guid: GUID, tenantId: 't1' })
        const set = setValues(...writeCall(client))
        expect(set.id).toMatch(UUID)
        expect(set.createddate).toBe(NOW)
      })

      it('restores through setCredentials with a tenant, writing the credentials', async () => {
        useClient({ stored: deleted() })
        await table.setCredentials(GUID, { AMT_PASSWORD: 'AmtP@ss1', MEBX_PASSWORD: 'MebxP@ss1' }, 't1')
        const [sql, params] = writeCall(client)
        expect(sql).toMatch(/AND isdeleted IS TRUE\s*$/)
        const set = setValues(sql, params)
        expect(set).toMatchObject({ isdeleted: false, id: 'kept-id', pendingpassword: null })
        expect(decrypt(set.mebxpassword)).toBe('MebxP@ss1')
      })

      it('refuses a row another tenant soft-deleted, as Console refuses it', async () => {
        useClient({ stored: deleted({ tenantid: 'other' }) })
        await expect(table.upsert({ guid: GUID, tenantId: 't1' })).rejects.toBeInstanceOf(ConsoleDeviceTenantError)
        useClient({ stored: deleted({ tenantid: 'other' }) })
        await expect(table.setCredentials(GUID, { AMT_PASSWORD: 'p' }, 't1')).rejects.toBeInstanceOf(
          ConsoleDeviceTenantError
        )
        expect(sqlCalls(client)).toEqual([
          'BEGIN',
          'SELECT',
          'ROLLBACK'
        ])
      })

      it('rolls back when the guarded UPDATE matches no row', async () => {
        useClient({ stored: deleted(), writeRowCount: 0 })
        await expect(table.upsert({ guid: GUID, tenantId: 't1' })).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
        expect(sqlCalls(client)).toEqual([
          'BEGIN',
          'SELECT',
          'UPDATE',
          'ROLLBACK'
        ])
      })
    })

    describe('a write to a live row refreshes lastupdated and nothing of the identity', () => {
      const live = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
        tenantid: 't1',
        deviceinfo: '',
        isdeleted: false,
        mpsusername: '',
        connectiontype: 'Direct',
        discovered: false,
        ...overrides
      })
      const identity = [
        'id',
        'createddate',
        'isdeleted',
        'deleteddate',
        'producttype'
      ]

      it.each([
        ['upsert', async () => await table.upsert({ guid: GUID, tenantId: 't1', hostname: 'h' })],
        ['update', async () => await table.update(GUID, 't1', { hostname: 'h' })],
        ['setCredentials', async () => await table.setCredentials(GUID, { AMT_PASSWORD: 'p' }, 't1')],
        ['clearCira', async () => await table.clearCira(GUID, 't1')]
      ])('%s', async (_name, write) => {
        useClient({ stored: live({ mpsusername: 'admin', connectiontype: 'CIRA' }) })
        await write()
        const [sql, params] = writeCall(client)
        expect(sql).toMatch(/^\s*UPDATE devices SET/)
        expect(sql).toMatch(/WHERE guid = \$\d+ AND tenantid = \$\d+ AND isdeleted IS NOT TRUE\s*$/)
        const set = setValues(sql, params)
        expect(set.lastupdated).toBe(NOW)
        for (const column of identity) {
          expect(set).not.toHaveProperty(column)
        }
      })

      it('keeps the stored connectiontype while the CIRA username is unchanged', async () => {
        useClient({ stored: live({ mpsusername: 'admin', connectiontype: 'CIRA' }) })
        await table.update(GUID, 't1', { hostname: 'h', mpsUsername: 'admin' })
        expect(setValues(...writeCall(client))).not.toHaveProperty('connectiontype')
      })

      it.each([
        [
          'a CIRA username is set',
          live(),
          { mpsUsername: 'admin' },
          'CIRA'
        ],
        [
          'the CIRA username is cleared',
          live({ mpsusername: 'admin', connectiontype: 'CIRA' }),
          { mpsUsername: '' },
          'Direct'
        ],
        [
          'the stored type is empty',
          live({ connectiontype: '' }),
          { hostname: 'h' },
          'Direct'
        ],
        [
          'the stored type is empty on a discovered row',
          live({ connectiontype: '', discovered: true }),
          { hostname: 'h' },
          ''
        ],
        [
          'the stored type is empty and the write marks the row not discovered',
          live({ connectiontype: '', discovered: true }),
          { deviceInfo: { fwVersion: '17' } },
          'Direct'
        ]
      ])('derives connectiontype again when %s', async (_name, stored, fields, expected) => {
        useClient({ stored })
        await table.update(GUID, 't1', fields as Partial<ConsoleDevice>)
        expect(setValues(...writeCall(client)).connectiontype).toBe(expected)
      })

      it('clearCira derives Direct for a row that had a CIRA username', async () => {
        useClient({ stored: live({ mpsusername: 'admin', connectiontype: 'CIRA' }) })
        await table.clearCira(GUID, 't1')
        expect(setValues(...writeCall(client))).toEqual({
          mpsusername: '',
          mpspassword: null,
          connectiontype: 'Direct',
          lastupdated: NOW
        })
      })

      it('clearCira of another tenant finds no row and writes nothing', async () => {
        useClient({ stored: live({ tenantid: 'other' }) })
        await expect(table.clearCira(GUID, 't1')).rejects.toBeInstanceOf(ConsoleDeviceNotFoundError)
        expect(sqlCalls(client)).toEqual([
          'BEGIN',
          'SELECT',
          'ROLLBACK'
        ])
      })
    })
  })

  describe('delete', () => {
    it('deletes by guid and tenant and reports whether a row went', async () => {
      returnRows([], 1)
      expect(await table.delete(GUID.toUpperCase(), 't1')).toBe(true)
      const [sql, params] = querySpy.mock.calls[0]
      expect(sql).toMatch(/^\s*DELETE FROM devices\s+WHERE guid = \$1 AND tenantid = \$2\s*$/)
      expect(params).toEqual([GUID, 't1'])
    })

    it('returns false when no row matches', async () => {
      returnRows([], 0)
      expect(await table.delete(GUID, 't1')).toBe(false)
    })
  })
})

describe('decryptConsoleColumn', () => {
  beforeEach(() => {
    consoleKeyMock.getConsoleKey.mockResolvedValue(TEST_KEY)
  })
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('decrypts a stored value with the Console key', async () => {
    expect(await decryptConsoleColumn(consoleEncrypt('P@ssw0rd', TEST_KEY))).toBe('P@ssw0rd')
  })

  it('maps the ciphertext of an empty string to null', async () => {
    expect(await decryptConsoleColumn(consoleEncrypt('', TEST_KEY))).toBeNull()
  })

  it.each([
    null,
    undefined,
    ''
  ])('maps %j to null without reading the key', async (stored) => {
    expect(await decryptConsoleColumn(stored)).toBeNull()
    expect(consoleKeyMock.getConsoleKey).not.toHaveBeenCalled()
  })

  it.each([
    ['a value encrypted with another key', consoleEncrypt('secret', Buffer.alloc(32, 9))],
    ['a stored plaintext', 'plaintext-password']
  ])('throws ConsoleDecryptError for %s, never returning the stored text', async (_name, stored) => {
    await expect(decryptConsoleColumn(stored)).rejects.toBeInstanceOf(ConsoleDecryptError)
  })
})
