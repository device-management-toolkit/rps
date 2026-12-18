/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Keeps the in-memory fake devices table in step with the real one: each sequence runs against the fake
// and against the real ConsoleDevicesTable over a pool that stores the rows its SQL writes, and both
// must report the same row, credentials and Console identity and lifecycle columns back.

import { vi } from 'vitest'
import type PostgresDb from '../../data/postgres/index.js'
import { ConsoleDevicesTable, type IConsoleDevicesTable } from '../../data/console/tables/devices.js'
import { type DeviceCredentials } from '../../interfaces/ISecretManagerService.js'
import { createFakeConsoleDevicesTable, type FakeConsoleDevicesTable } from './fakeConsoleDevicesTable.js'

vi.mock('../../utils/consoleKey.js', () => ({
  getConsoleKey: vi.fn(async () => Buffer.alloc(32, 7)),
  readConsoleVaultSecret: vi.fn()
}))

const GUID = '4c4c4544-0045-4410-8030-b7c04f4c4d32'
const TENANT = 'tenant-a'
const CREATED = '2026-12-16T01:00:00.000000000Z'
const LATER = '2026-12-16T02:00:00.000000000Z'
const DELETED_AT = '2026-12-16T01:30:00.000000000Z'

type Row = Record<string, unknown>

// Column -> value pairs of "col = $n", "col = EXCLUDED.col" or "col = NULL" assignments.
function assignments(clause: string, params: unknown[], excluded: Row): Row {
  const result: Row = {}
  for (const assignment of clause.split(',')) {
    const [column, value] = assignment.split('=').map((part) => part.trim())
    if (value.startsWith('$')) result[column] = params[Number(value.slice(1)) - 1]
    else if (value.startsWith('EXCLUDED.')) result[column] = excluded[value.slice('EXCLUDED.'.length)]
    else result[column] = null
  }
  return result
}

// The isdeleted guard of a statement: live rows, deleted rows, or (no guard) any row.
function matchesState(row: Row, text: string): boolean {
  if (/isdeleted IS NOT TRUE/.test(text)) return row.isdeleted !== true
  if (/isdeleted IS TRUE/.test(text)) return row.isdeleted === true
  return true
}

interface MemoryDb {
  db: PostgresDb
  rows: Map<string, Row>
}

// A pool over one in-memory table that runs the statement shapes ConsoleDevicesTable issues.
function memoryDb(): MemoryDb {
  const rows = new Map<string, Row>()
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    const text = sql.trim().replace(/\s+/g, ' ')
    const select = /^SELECT .* FROM devices WHERE guid = \$1/.exec(text)
    if (select != null) {
      const row = rows.get(params[0] as string)
      const found = row != null && matchesState(row, text)
      return { rows: found ? [{ ...row }] : [], rowCount: found ? 1 : 0 }
    }
    const insert =
      /^INSERT INTO devices \(([^)]*)\) VALUES \([^)]*\)(?: ON CONFLICT \(guid\) DO UPDATE SET (.*) WHERE (.*))?$/.exec(
        text
      )
    if (insert != null) {
      const values: Row = Object.fromEntries(insert[1].split(', ').map((column, i) => [column, params[i]]))
      const stored = rows.get(values.guid as string)
      if (stored == null) {
        rows.set(values.guid as string, values)
        return { rows: [], rowCount: 1 }
      }
      if (insert[2] == null || stored.tenantid !== values.tenantid || !matchesState(stored, insert[3])) {
        return { rows: [], rowCount: 0 }
      }
      Object.assign(stored, assignments(insert[2], params, values))
      return { rows: [], rowCount: 1 }
    }
    const update = /^UPDATE devices SET (.*) WHERE guid = \$(\d+) AND tenantid = \$(\d+)(.*)$/.exec(text)
    if (update != null) {
      const stored = rows.get(params[Number(update[2]) - 1] as string)
      if (stored == null || stored.tenantid !== params[Number(update[3]) - 1] || !matchesState(stored, update[4])) {
        return { rows: [], rowCount: 0 }
      }
      Object.assign(stored, assignments(update[1], params, {}))
      return { rows: [], rowCount: 1 }
    }
    const remove = /^DELETE FROM devices WHERE guid = \$1 AND tenantid = \$2/.exec(text)
    if (remove != null) {
      const stored = rows.get(params[0] as string)
      if (stored == null || stored.tenantid !== params[1]) return { rows: [], rowCount: 0 }
      rows.delete(params[0] as string)
      return { rows: [], rowCount: 1 }
    }
    return { rows: [], rowCount: null }
  })
  const db = { query, pool: { connect: async () => ({ query, release: vi.fn() }) } } as unknown as PostgresDb
  return { db, rows }
}

// Console's SoftDelete (console:internal/usecase/sqldb/device.go) on a stored row.
function consoleSoftDelete(rows: Map<string, Row>): void {
  const row = rows.get(GUID)
  if (row == null) throw new Error('no row to delete')
  Object.assign(row, { isdeleted: true, deleteddate: DELETED_AT, password: '', mpspassword: null, mebxpassword: null })
}

interface Pair {
  fake: FakeConsoleDevicesTable
  real: ConsoleDevicesTable
  memory: MemoryDb
}

type Step = (table: IConsoleDevicesTable, pair: Pair, which: 'fake' | 'real') => Promise<void>

const at =
  (time: string): Step =>
  async () => {
    vi.setSystemTime(new Date(time.replace('000000Z', 'Z')))
  }
const softDelete: Step = async (_table, pair, which) => {
  if (which === 'fake') pair.fake.softDelete(GUID)
  else consoleSoftDelete(pair.memory.rows)
}
const register: Step = async (t) =>
  await t.setCredentials(GUID, { AMT_PASSWORD: 'amt', PENDING_AMT_PASSWORD: 'pending' } as DeviceCredentials, TENANT)

const sequences: [string, Step[]][] = [
  [
    'a currentMode inside deviceInfo sets the current mode',
    [async (t) => await t.upsert({ guid: GUID, tenantId: TENANT, deviceInfo: { currentMode: 'client control mode' } })]
  ],
  [
    'an upsert of an existing row marks its deviceInfo not discovered, even with no deviceInfo given',
    [
      register,
      at(LATER),
      async (t) => await t.upsert({ guid: GUID, tenantId: TENANT, hostname: '10.0.0.5' })
    ]
  ],
  [
    'a credential member set to undefined keeps its stored value',
    [
      async (t) =>
        await t.setCredentials(GUID, { AMT_PASSWORD: 'amt', MEBX_PASSWORD: 'mebx' } as DeviceCredentials, TENANT),
      async (t) =>
        await t.update(GUID, TENANT, {
          credentials: { MEBX_PASSWORD: undefined, MPS_PASSWORD: 'mps' } as unknown as DeviceCredentials
        })
    ]
  ],
  [
    'a new row with an empty mode and no deviceInfo has no deviceInfo',
    [async (t) => await t.upsert({ guid: GUID, tenantId: TENANT, currentMode: '' })]
  ],
  [
    'a CIRA username makes the row CIRA, and clearing it makes the row Direct again',
    [
      async (t) => await t.upsert({ guid: GUID, tenantId: TENANT, mpsUsername: 'admin' }),
      at(LATER),
      async (t) => await t.clearCira(GUID, TENANT)
    ]
  ],
  [
    'a soft-deleted row registered again is restored with its id and createddate and no stale secret',
    [
      register,
      async (t) => await t.update(GUID, TENANT, { hostname: '10.0.0.5', mpsUsername: 'admin' }),
      softDelete,
      at(LATER),
      async (t) => await t.upsert({ guid: GUID, tenantId: TENANT, friendlyName: 'desk' })
    ]
  ],
  [
    'setCredentials with the tenant restores a soft-deleted row',
    [
      register,
      softDelete,
      at(LATER),
      async (t) => await t.setCredentials(GUID, { AMT_PASSWORD: 'new-amt' } as DeviceCredentials, TENANT)
    ]
  ]
]

describe('the fake devices table reports what the real table reports', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(CREATED.replace('000000Z', 'Z')))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function newPair(): Pair {
    const memory = memoryDb()
    return { fake: createFakeConsoleDevicesTable(), real: new ConsoleDevicesTable(memory.db), memory }
  }

  // The identity and lifecycle columns, with the id replaced by whether it is the one the row got first.
  function identity(row: Row | undefined, firstId: unknown): Row {
    return {
      sameId: row?.id === firstId && firstId !== '',
      createddate: row?.createddate,
      lastupdated: row?.lastupdated,
      connectiontype: row?.connectiontype,
      isdeleted: row?.isdeleted,
      deleteddate: row?.deleteddate
    }
  }

  it.each(sequences)('%s', async (_name, steps) => {
    const pair = newPair()
    let fakeFirstId: unknown
    let realFirstId: unknown
    for (const step of steps) {
      await step(pair.fake, pair, 'fake')
      await step(pair.real, pair, 'real')
      fakeFirstId ??= pair.fake.lifecycle.get(GUID)?.id
      realFirstId ??= pair.memory.rows.get(GUID)?.id
    }
    const realRow = await pair.real.getByGuid(GUID)
    expect(realRow).not.toBeNull()
    expect(await pair.fake.getByGuid(GUID)).toStrictEqual(realRow)
    expect(await pair.fake.getCredentials(GUID)).toStrictEqual(await pair.real.getCredentials(GUID))
    // The columns getByGuid does not read, as stored.
    const stored = pair.memory.rows.get(GUID) ?? {}
    const fakeRow = pair.fake.rows.get(GUID)
    expect({
      hostname: fakeRow?.hostname,
      friendlyName: fakeRow?.friendlyName,
      dnsSuffix: fakeRow?.dnsSuffix,
      tags: fakeRow?.tags.join(','),
      mpsUsername: fakeRow?.mpsUsername,
      useTLS: fakeRow?.useTLS,
      allowSelfSigned: fakeRow?.allowSelfSigned
    }).toStrictEqual({
      hostname: stored.hostname,
      friendlyName: stored.friendlyname,
      dnsSuffix: stored.dnssuffix,
      tags: stored.tags,
      mpsUsername: stored.mpsusername,
      useTLS: stored.usetls,
      allowSelfSigned: stored.allowselfsigned
    })
    const realIdentity = identity(pair.memory.rows.get(GUID), realFirstId)
    expect(realIdentity.sameId).toBe(true)
    expect(identity(pair.fake.lifecycle.get(GUID) as unknown as Row, fakeFirstId)).toStrictEqual(realIdentity)
  })

  it('reports no row for a guid with no row', async () => {
    const { fake, real } = newPair()
    expect(await fake.getByGuid(GUID)).toStrictEqual(await real.getByGuid(GUID))
  })

  it('reports no device or credentials for a soft-deleted row, and refuses an edit of it', async () => {
    const pair = newPair()
    for (const which of ['fake', 'real'] as const) {
      const table = pair[which]
      await register(table, pair, which)
      await softDelete(table, pair, which)
      expect(await table.getByGuid(GUID)).toBeNull()
      expect(await table.getCredentials(GUID)).toBeNull()
      await expect(table.update(GUID, TENANT, { hostname: 'h' })).rejects.toThrow(/was not found/)
      await expect(table.clearCira(GUID, TENANT)).rejects.toThrow(/was not found/)
      await expect(table.upsert({ guid: GUID, tenantId: 'other' })).rejects.toThrow(/another tenant/)
    }
  })
})
