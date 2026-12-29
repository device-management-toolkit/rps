/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Reads and writes Console's devices table in console mode, in the format Console's own code reads
// (console:internal/entity/device.go and dto/v1/device.go). Never log a password (plaintext or
// ciphertext), a certificate or a full row, and never put one in SQL text: PostgresDb.query logs the text.

import { type PoolClient, type QueryResultRow } from 'pg'
import { randomUUID } from 'node:crypto'
import { type DeviceCredentials } from '../../../interfaces/ISecretManagerService.js'
import { consoleDecrypt, consoleEncrypt } from '../../../utils/consoleCrypto.js'
import { getConsoleKey } from '../../../utils/consoleKey.js'
import type PostgresDb from '../../postgres/index.js'

// The fields RPS writes to a row of Console's devices table in console mode. All values are plaintext here;
// the table class encrypts on write.
export interface ConsoleDevice {
  guid: string
  tenantId: string
  hostname: string // device IP address
  friendlyName: string
  dnsSuffix: string
  tags: string[]
  mpsUsername: string // '' when no CIRA
  useTLS: boolean
  allowSelfSigned: boolean
  currentMode: string // '' before activation completes
  deviceInfo: Record<string, unknown> | null
  // AMT_PASSWORD <-> password, MPS_PASSWORD <-> mpspassword, MEBX_PASSWORD <-> mebxpassword,
  // PENDING_AMT_PASSWORD <-> pendingpassword, PENDING_MEBX_PASSWORD <-> pendingmebxpassword,
  // TLS_ISSUED_CERTIFICATE <-> tlsissuedcert.
  credentials: DeviceCredentials
}

// What the tenant, orphan and maintenance checks read of a live row: no credential, so nothing is decrypted.
export type ConsoleDeviceState = Pick<ConsoleDevice, 'tenantId' | 'currentMode' | 'deviceInfo'>

export interface IConsoleDevicesTable {
  // The live row of the guid in any tenant.
  getByGuid: (guid: string) => Promise<ConsoleDeviceState | null>
  upsert: (device: Partial<ConsoleDevice> & { guid: string; tenantId: string }) => Promise<void>
  update: (guid: string, tenantId: string, fields: Partial<ConsoleDevice>) => Promise<void>
  setCredentials: (guid: string, credentials: DeviceCredentials, tenantId?: string) => Promise<void>
  // The only read that decrypts. An unset value is an absent member.
  getCredentials: (guid: string) => Promise<DeviceCredentials | null>
  // mpsusername '' and mpspassword NULL
  clearCira: (guid: string, tenantId: string) => Promise<void>
  delete: (guid: string, tenantId: string) => Promise<boolean>
}

// A column Console encrypts. NULL, '' and the ciphertext of '' (Console's "unset") are "no value". Anything
// else must decrypt: a failure throws ConsoleDecryptError, never falls back to the stored text. The key is read
// on first use only. Also used by the console secrets provider for the configuration tables.
export async function decryptConsoleColumn(stored: string | null | undefined): Promise<string | null> {
  if (stored == null || stored === '') {
    return null
  }
  const plain = consoleDecrypt(stored, await getConsoleKey())
  return plain === '' ? null : plain
}

export class ConsoleDeviceTenantError extends Error {
  constructor(guid: string) {
    super(`Console device ${guid} belongs to another tenant`)
    this.name = 'ConsoleDeviceTenantError'
  }
}

export class ConsoleDeviceNotFoundError extends Error {
  constructor(guid: string) {
    super(`Console device ${guid} was not found`)
    this.name = 'ConsoleDeviceNotFoundError'
  }
}

interface LockedRow extends QueryResultRow {
  tenantid: string
  deviceinfo: string | null
  isdeleted?: boolean | null
  id?: string | null
  createddate?: string | null
  mpsusername?: string | null
  connectiontype?: string | null
  discovered?: boolean | null
}

type Columns = Record<string, unknown>

// Console hides a soft-deleted row from every read and from Update; only Restore reaches it
// (console:internal/usecase/sqldb/device.go liveWhere, deletedWhere).
const LIVE = 'isdeleted IS NOT TRUE'
const DELETED = 'isdeleted IS TRUE'

// Console's entity.Timestamp: RFC 3339 in UTC with nine fraction digits (console:internal/entity/device.go).
// JavaScript's clock has milliseconds, so the last six digits are zero.
export function consoleTimestamp(): string {
  return new Date().toISOString().replace('Z', '000000Z')
}

// Console's resolveConnectionType for a client that sends none (console:internal/usecase/devices/repo.go):
// CIRA with a CIRA username, none for a discovered device, Direct otherwise.
function deriveConnectionType(mpsUsername: string, discovered: boolean | null | undefined): string {
  if (mpsUsername !== '') return 'CIRA'
  return discovered === true ? '' : 'Direct'
}

// Console's PATCH (patchedConnectionType, then resolveConnectionType): the stored type is kept unless the CIRA
// username changes or it is empty, when it is derived again. Undefined: the column keeps its value.
function patchedConnectionType(stored: LockedRow, columns: Columns): string | undefined {
  const storedMps = stored.mpsusername ?? ''
  const mps = columns.mpsusername !== undefined ? (columns.mpsusername as string) : storedMps
  const storedType = stored.connectiontype ?? ''
  if (mps === storedMps && storedType !== '') return undefined
  const discovered = columns.discovered !== undefined ? (columns.discovered as boolean) : stored.discovered
  return deriveConnectionType(mps, discovered)
}

function isDeleted(row: LockedRow | null): boolean {
  return row?.isdeleted === true
}

// Console lower-cases the guid on every write (console:internal/usecase/devices/usecase.go).
function normalizeGuid(guid: string): string {
  return guid.toLowerCase()
}

// '', NULL, invalid JSON and anything but a JSON object all count as "no device info".
function parseDeviceInfo(stored: string | null | undefined): Record<string, unknown> | null {
  if (stored == null || stored === '') {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(stored)
    return parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

// The given fields over the stored JSON. Console treats the JSON as the source of the currentmode and
// discovered columns and copies it back over them on its next update, so both are set in it too.
function mergeDeviceInfo(stored: string | null | undefined, fields: Partial<ConsoleDevice>): string {
  const merged: Record<string, unknown> = { ...(parseDeviceInfo(stored) ?? {}), ...(fields.deviceInfo ?? {}) }
  if (fields.currentMode !== undefined) {
    merged.currentMode = fields.currentMode
  }
  merged.discovered = false
  return JSON.stringify(merged)
}

// The deviceinfo of a new row: '' while RPS has no device info yet.
function initialDeviceInfo(fields: Partial<ConsoleDevice>): string {
  if (fields.deviceInfo == null && (fields.currentMode == null || fields.currentMode === '')) {
    return ''
  }
  return mergeDeviceInfo(null, fields)
}

// The six credential members and their columns. password is never NULL (no AMT password is the ciphertext of
// ''); the issued TLS certificate is stored as plain PEM; the others are encrypted, NULL when unset.
const CREDENTIALS: [keyof DeviceCredentials, string][] = [
  ['AMT_PASSWORD', 'password'],
  ['MPS_PASSWORD', 'mpspassword'],
  ['MEBX_PASSWORD', 'mebxpassword'],
  ['PENDING_AMT_PASSWORD', 'pendingpassword'],
  ['PENDING_MEBX_PASSWORD', 'pendingmebxpassword'],
  ['TLS_ISSUED_CERTIFICATE', 'tlsissuedcert']
]
const PLAIN_COLUMN = 'tlsissuedcert'
// RPS activates the built-in admin account of AMT, so an AMT password it stores belongs to this user.
const AMT_USERNAME = 'admin'

// The six credential columns. With `presentOnly`, a member absent from the object leaves its column out;
// otherwise it clears the column. An AMT password comes with its username, because a row Console created for a
// discovered device has none and Console signs in to AMT with the stored one.
async function credentialColumns(credentials: DeviceCredentials, presentOnly: boolean): Promise<Columns> {
  const key = await getConsoleKey()
  const columns: Columns = {}
  for (const [member, column] of CREDENTIALS) {
    const value = credentials[member]
    if (presentOnly && value === undefined) continue
    if (column === 'password') {
      columns[column] = consoleEncrypt(value ?? '', key)
      if (value != null && value !== '') columns.username = AMT_USERNAME
    } else if (value == null || value === '') columns[column] = null
    else columns[column] = column === PLAIN_COLUMN ? value : consoleEncrypt(value, key)
  }
  return columns
}

// The columns for the fields given, never guid, tenantid or deviceinfo. Credential members are
// written only when present.
async function givenColumns(fields: Partial<ConsoleDevice>): Promise<Columns> {
  const columns: Columns = {}
  if (fields.hostname !== undefined) columns.hostname = fields.hostname
  if (fields.friendlyName !== undefined) columns.friendlyname = fields.friendlyName
  if (fields.dnsSuffix !== undefined) columns.dnssuffix = fields.dnsSuffix
  // A device row's tags are joined with "," and no space (the profile row uses ", ").
  if (fields.tags !== undefined) columns.tags = fields.tags.join(',')
  if (fields.mpsUsername !== undefined) columns.mpsusername = fields.mpsUsername
  if (fields.useTLS !== undefined) columns.usetls = fields.useTLS
  if (fields.allowSelfSigned !== undefined) columns.allowselfsigned = fields.allowSelfSigned
  // The column follows the JSON copy: a currentMode inside deviceInfo sets it unless a top-level one is given.
  const infoMode = fields.deviceInfo?.currentMode
  if (fields.currentMode !== undefined) columns.currentmode = fields.currentMode
  else if (typeof infoMode === 'string') columns.currentmode = infoMode
  if (fields.credentials !== undefined) Object.assign(columns, await credentialColumns(fields.credentials, true))
  return columns
}

// Every column of a new row. Nothing RPS writes is NULL where Console scans a string. producttype is left
// empty, as Console leaves it for a client that sends none; connectiontype is set by withConnectionType.
async function newRow(guid: string, tenantId: string, deviceinfo: string): Promise<Columns> {
  return {
    guid,
    tenantid: tenantId,
    tags: '',
    hostname: '',
    friendlyname: '',
    dnssuffix: '',
    mpsinstance: '',
    username: AMT_USERNAME,
    mpsusername: '',
    connectionstatus: false,
    usetls: false,
    allowselfsigned: false,
    certhash: null,
    deviceinfo,
    currentmode: '',
    discovered: false,
    producttype: '',
    ...(await credentialColumns({ AMT_PASSWORD: null }, false))
  }
}

// The connectiontype Console's Insert derives for a whole new record.
function withConnectionType(row: Columns): Columns {
  return { ...row, connectiontype: deriveConnectionType(row.mpsusername as string, row.discovered as boolean) }
}

// Console's Insert: a new id (google/uuid v4) and createddate, lastupdated equal to createddate, live
// (console:internal/usecase/devices/repo.go Insert).
function insertIdentity(now: string): Columns {
  return { id: randomUUID(), createddate: now, lastupdated: now, isdeleted: false, deleteddate: '' }
}

// Console's Restore: live again, the stored id and createddate kept, filled when empty
// (console:internal/usecase/sqldb/device.go Restore).
function restoreIdentity(stored: LockedRow, now: string): Columns {
  return {
    isdeleted: false,
    deleteddate: '',
    id: stored.id != null && stored.id !== '' ? stored.id : randomUUID(),
    createddate: stored.createddate != null && stored.createddate !== '' ? stored.createddate : now,
    lastupdated: now
  }
}

function insertStatement(row: Columns): { text: string; values: unknown[] } {
  const columns = Object.keys(row)
  const placeholders = columns.map((_, i) => `$${i + 1}`)
  return {
    text: `INSERT INTO devices (${columns.join(', ')}) VALUES (${placeholders.join(', ')})`,
    values: Object.values(row)
  }
}

// An unset value is an absent member.
async function readCredentials(row: Record<string, string | null>): Promise<DeviceCredentials> {
  const credentials: Partial<Record<keyof DeviceCredentials, string>> = {}
  for (const [member, column] of CREDENTIALS) {
    const value = column === PLAIN_COLUMN ? row[column] : await decryptConsoleColumn(row[column])
    if (value != null && value !== '') credentials[member] = value
  }
  return credentials as DeviceCredentials
}

// Startup check in console mode: the database must be Console's, with the devices columns RPS needs for remote
// provisioning (added by a Console migration), the device identity and lifecycle columns RPS writes as Console does,
// and the proxy tables the postgres profile query joins. LIMIT 0 reads no row. The database error is not passed
// on, so the message can carry neither the connection string nor credentials.
export async function verifyConsoleSchema(db: Pick<PostgresDb, 'query'>): Promise<void> {
  try {
    await db.query(
      `SELECT d.pendingpassword, d.pendingmebxpassword, d.tlsissuedcert,
      d.id, d.createddate, d.lastupdated, d.producttype, d.connectiontype, d.isdeleted, d.deleteddate,
      pc.proxy_config_name, ppc.proxy_config_name, ppc.profile_name, ppc.priority, ppc.tenant_id
    FROM devices d, proxyconfigs pc, profiles_proxyconfigs ppc LIMIT 0`
    )
  } catch {
    throw new Error(
      'console_mode is on, but the database at the configured connection_string is not a Console database ' +
        'with the remote-provisioning columns (devices.pendingpassword, pendingmebxpassword, tlsissuedcert), ' +
        'the device identity and lifecycle columns (devices.id, createddate, lastupdated, producttype, ' +
        'connectiontype, isdeleted, deleteddate) and the proxy tables (proxyconfigs, profiles_proxyconfigs). ' +
        'Check connection_string and that Console has run its database migrations.'
    )
  }
}

export class ConsoleDevicesTable implements IConsoleDevicesTable {
  db: PostgresDb

  constructor(db: PostgresDb) {
    this.db = db
  }

  // Selects no credential column, so a row whose credentials no longer decrypt still answers.
  async getByGuid(guid: string): Promise<ConsoleDeviceState | null> {
    const result = await this.db.query<{ tenantid: string; currentmode: string | null; deviceinfo: string | null }>(
      `
    SELECT tenantid, currentmode, deviceinfo
    FROM devices
    WHERE guid = $1 AND ${LIVE}`,
      [normalizeGuid(guid)]
    )
    const row = result.rows[0]
    return row == null
      ? null
      : { tenantId: row.tenantid, currentMode: row.currentmode ?? '', deviceInfo: parseDeviceInfo(row.deviceinfo) }
  }

  async getCredentials(guid: string): Promise<DeviceCredentials | null> {
    const result = await this.db.query<Record<string, string | null>>(
      `
    SELECT ${CREDENTIALS.map(([, column]) => column).join(', ')}
    FROM devices
    WHERE guid = $1 AND ${LIVE}`,
      [normalizeGuid(guid)]
    )
    if (result.rows.length === 0) {
      return null
    }
    return await readCredentials(result.rows[0])
  }

  // A new guid: INSERT with every column and Console's identity, or, should another writer insert the guid
  // first, an UPDATE of only the given fields of that live row of the same tenant. A live row: an UPDATE of the
  // given fields, as Console's PATCH. A soft-deleted row of the tenant: Console's Restore.
  async upsert(device: Partial<ConsoleDevice> & { guid: string; tenantId: string }): Promise<void> {
    const guid = normalizeGuid(device.guid)
    const tenantId = device.tenantId
    await this.transaction(async (client) => {
      const stored = await this.lockRow(client, guid)
      if (stored != null && stored.tenantid !== tenantId) {
        throw new ConsoleDeviceTenantError(guid)
      }
      const given = await givenColumns(device)
      if (stored != null && !isDeleted(stored)) {
        await this.updateRow(client, guid, tenantId, stored, {
          ...given,
          deviceinfo: mergeDeviceInfo(stored.deviceinfo, device),
          discovered: false
        })
        return
      }
      const updated = [
        ...Object.keys(given),
        'deviceinfo',
        'discovered',
        'lastupdated'
      ]
      await this.createOrRestore(
        client,
        stored,
        { ...(await newRow(guid, tenantId, initialDeviceInfo(device))), ...given },
        `
    ON CONFLICT (guid) DO UPDATE SET ${updated.map((column) => `${column} = EXCLUDED.${column}`).join(', ')}
    WHERE devices.tenantid = EXCLUDED.tenantid AND devices.${LIVE}`
      )
    })
  }

  async update(guid: string, tenantId: string, fields: Partial<ConsoleDevice>): Promise<void> {
    const normalized = normalizeGuid(guid)
    await this.transaction(async (client) => {
      const stored = await this.lockRow(client, normalized)
      if (stored == null || isDeleted(stored)) {
        throw new ConsoleDeviceNotFoundError(normalized)
      }
      if (stored.tenantid !== tenantId) {
        throw new ConsoleDeviceTenantError(normalized)
      }
      const columns = await givenColumns(fields)
      if (fields.deviceInfo != null || fields.currentMode !== undefined) {
        columns.deviceinfo = mergeDeviceInfo(stored.deviceinfo, fields)
        columns.discovered = false
      }
      await this.updateRow(client, normalized, tenantId, stored, columns)
    })
  }

  // Writes all six credential columns: a member absent from the object clears its column. With a tenant, a
  // guid with no live row gets one: inserted, or restored when the tenant's row is soft-deleted.
  async setCredentials(guid: string, credentials: DeviceCredentials, tenantId?: string): Promise<void> {
    const normalized = normalizeGuid(guid)
    await this.transaction(async (client) => {
      const stored = await this.lockRow(client, normalized)
      const columns = await credentialColumns(credentials, false)
      if (stored == null || isDeleted(stored)) {
        if (tenantId === undefined) {
          throw new ConsoleDeviceNotFoundError(normalized)
        }
        if (stored != null && stored.tenantid !== tenantId) {
          throw new ConsoleDeviceTenantError(normalized)
        }
        await this.createOrRestore(client, stored, { ...(await newRow(normalized, tenantId, '')), ...columns })
        return
      }
      if (tenantId !== undefined && stored.tenantid !== tenantId) {
        throw new ConsoleDeviceTenantError(normalized)
      }
      await this.updateRow(client, normalized, stored.tenantid, stored, columns)
    })
  }

  // mpsusername '' and mpspassword NULL, an edit as update() makes it (the connection type is derived again). A row
  // of another tenant is no row here.
  async clearCira(guid: string, tenantId: string): Promise<void> {
    const credentials = { MPS_PASSWORD: null } as unknown as DeviceCredentials
    await this.update(guid, tenantId, { mpsUsername: '', credentials }).catch((error: unknown) => {
      throw error instanceof ConsoleDeviceTenantError ? new ConsoleDeviceNotFoundError(normalizeGuid(guid)) : error
    })
  }

  async delete(guid: string, tenantId: string): Promise<boolean> {
    const result = await this.db.query(
      `
    DELETE FROM devices
    WHERE guid = $1 AND tenantid = $2`,
      [normalizeGuid(guid), tenantId]
    )
    return (result.rowCount ?? 0) > 0
  }

  // Locks the row, live or soft-deleted, for the rest of the transaction, so a deviceinfo merge cannot lose a
  // concurrent write and a restore cannot race a delete.
  private async lockRow(client: PoolClient, guid: string): Promise<LockedRow | null> {
    const result = await client.query<LockedRow>(
      `
    SELECT tenantid, deviceinfo, isdeleted, id, createddate, mpsusername, connectiontype, discovered
    FROM devices
    WHERE guid = $1
    FOR UPDATE`,
      [guid]
    )
    return result.rows[0] ?? null
  }

  // An edit of a live row, as Console's Update: lastupdated refreshed, the connection type derived again when
  // Console's PATCH would, never id, createddate or the soft-delete pair.
  private async updateRow(
    client: PoolClient,
    guid: string,
    tenantId: string,
    stored: LockedRow,
    columns: Columns
  ): Promise<void> {
    const connectiontype = patchedConnectionType(stored, columns)
    const edit = {
      ...columns,
      ...(connectiontype !== undefined ? { connectiontype } : {}),
      lastupdated: consoleTimestamp()
    }
    await this.writeRow(client, guid, tenantId, edit, LIVE)
  }

  // A guid with no live row: Console's Restore of the tenant's soft-deleted row (`stored`), or its Insert. The
  // upsert passes `onConflict`, the clause for another writer inserting the guid first.
  private async createOrRestore(
    client: PoolClient,
    stored: LockedRow | null,
    newRecord: Columns,
    onConflict = ''
  ): Promise<void> {
    const now = consoleTimestamp()
    const row = withConnectionType(newRecord)
    const { guid, tenantid: tenantId } = row as { guid: string; tenantid: string }
    if (stored != null) {
      await this.restoreRow(client, guid, tenantId, { ...row, ...restoreIdentity(stored, now) })
      return
    }
    const insert = insertStatement({ ...row, ...insertIdentity(now) })
    if ((await client.query(`${insert.text}${onConflict}`, insert.values)).rowCount === 0) {
      throw new ConsoleDeviceTenantError(guid)
    }
  }

  // Console's Restore: the whole new record over the soft-deleted row, matched as deleted, in one statement.
  private async restoreRow(client: PoolClient, guid: string, tenantId: string, row: Columns): Promise<void> {
    const { guid: _guid, ...columns } = row
    await this.writeRow(client, guid, tenantId, columns, DELETED)
  }

  private async writeRow(
    client: PoolClient,
    guid: string,
    tenantId: string,
    columns: Columns,
    state: string
  ): Promise<void> {
    const names = Object.keys(columns)
    const assignments = names.map((column, i) => `${column} = $${i + 1}`)
    const result = await client.query(
      `UPDATE devices SET ${assignments.join(', ')}
    WHERE guid = $${names.length + 1} AND tenantid = $${names.length + 2} AND ${state}`,
      [
        ...Object.values(columns),
        guid,
        tenantId
      ]
    )
    if (result.rowCount === 0) {
      throw new ConsoleDeviceNotFoundError(guid)
    }
  }

  private async transaction(work: (client: PoolClient) => Promise<void>): Promise<void> {
    const client = await this.db.pool.connect()
    let broken = false
    try {
      await client.query('BEGIN')
      await work(client)
      await client.query('COMMIT')
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // A connection that cannot roll back is discarded rather than returned to the pool.
        broken = true
      }
      throw error
    } finally {
      client.release(broken)
    }
  }
}
