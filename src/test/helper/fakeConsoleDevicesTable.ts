/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// An in-memory stand-in for Console's devices table with the semantics of ConsoleDevicesTable
// (src/data/console/tables/devices.ts): tenant guard, not-found errors, deviceinfo merge, setCredentials
// creating the row only when a tenant is given, and Console's identity and lifecycle rules (id, createddate,
// lastupdated, connectiontype, soft delete and restore). Every method is a vi.fn spy.
// fakeConsoleDevicesTable.test.ts runs the same calls against both tables and compares the results.

import { randomUUID } from 'node:crypto'
import { vi } from 'vitest'
import {
  type ConsoleDevice,
  ConsoleDeviceNotFoundError,
  ConsoleDeviceTenantError,
  consoleTimestamp,
  type IConsoleDevicesTable
} from '../../data/console/tables/devices.js'
import { type DeviceCredentials } from '../../interfaces/ISecretManagerService.js'

// The columns of a row that ConsoleDevice does not carry, named as in Console's table.
export interface ConsoleDeviceLifecycle {
  id: string
  createddate: string
  lastupdated: string
  connectiontype: string
  isdeleted: boolean
  deleteddate: string
  discovered: boolean
}

export interface FakeConsoleDevicesTable extends IConsoleDevicesTable {
  // Every row, soft-deleted ones included. A row set here without a lifecycle entry is live, with no identity.
  rows: Map<string, ConsoleDevice>
  lifecycle: Map<string, ConsoleDeviceLifecycle>
  // Console's DELETE with soft delete on (console:internal/usecase/sqldb/device.go SoftDelete): the row is
  // flagged and stamped and its AMT, MPS and MEBx passwords cleared; Console does not know RPS's other columns.
  softDelete: (guid: string) => void
}

function emptyRow(guid: string, tenantId: string): ConsoleDevice {
  return {
    guid,
    tenantId,
    hostname: '',
    friendlyName: '',
    dnsSuffix: '',
    tags: [],
    mpsUsername: '',
    useTLS: false,
    allowSelfSigned: false,
    currentMode: '',
    deviceInfo: null,
    credentials: {} as DeviceCredentials
  }
}

function emptyLifecycle(): ConsoleDeviceLifecycle {
  return {
    id: '',
    createddate: '',
    lastupdated: '',
    connectiontype: '',
    isdeleted: false,
    deleteddate: '',
    discovered: false
  }
}

// Absent and empty members are both "unset", as the table reads them back.
function presentCredentials(credentials: DeviceCredentials): DeviceCredentials {
  return Object.fromEntries(
    Object.entries(credentials).filter(([, value]) => value != null && value !== '')
  ) as unknown as DeviceCredentials
}

// When the deviceInfo JSON is rewritten: an update only when deviceInfo or currentMode is given; an upsert
// of an existing row always; a new row only when it has deviceInfo or a non-empty mode (else it stays '').
type DeviceInfoWrite = 'update' | 'existing' | 'new'

function writesDeviceInfo(fields: Partial<ConsoleDevice>, write: DeviceInfoWrite): boolean {
  if (write === 'existing') return true
  if (write === 'new') return fields.deviceInfo != null || (fields.currentMode != null && fields.currentMode !== '')
  return fields.deviceInfo != null || fields.currentMode !== undefined
}

function apply(row: ConsoleDevice, fields: Partial<ConsoleDevice>, write: DeviceInfoWrite): boolean {
  const { guid: _guid, tenantId: _tenantId, deviceInfo, credentials, ...columns } = fields
  Object.assign(row, columns)
  // The current mode follows a currentMode inside deviceInfo unless a top-level one is given.
  if (fields.currentMode === undefined && typeof deviceInfo?.currentMode === 'string') {
    row.currentMode = deviceInfo.currentMode
  }
  const infoWritten = writesDeviceInfo(fields, write)
  if (infoWritten) {
    row.deviceInfo = { ...(row.deviceInfo ?? {}), ...(deviceInfo ?? {}), discovered: false }
    if (fields.currentMode !== undefined) row.deviceInfo.currentMode = fields.currentMode
  }
  if (credentials !== undefined) {
    // A member set to undefined leaves its stored value; null or '' clears it.
    const given = Object.fromEntries(Object.entries(credentials).filter(([, value]) => value !== undefined))
    row.credentials = presentCredentials({ ...row.credentials, ...given })
  }
  return infoWritten
}

// Console's resolveConnectionType for a client that sends none.
function deriveConnectionType(mpsUsername: string, discovered: boolean): string {
  if (mpsUsername !== '') return 'CIRA'
  return discovered ? '' : 'Direct'
}

export function createFakeConsoleDevicesTable(): FakeConsoleDevicesTable {
  const rows = new Map<string, ConsoleDevice>()
  const lifecycle = new Map<string, ConsoleDeviceLifecycle>()
  const stateOf = (guid: string): ConsoleDeviceLifecycle => {
    let state = lifecycle.get(guid)
    if (state == null) {
      state = emptyLifecycle()
      lifecycle.set(guid, state)
    }
    return state
  }
  const isDeleted = (guid: string): boolean => lifecycle.get(guid)?.isdeleted === true
  // The live row of the guid.
  const find = (guid: string): ConsoleDevice | undefined => {
    const key = guid.toLowerCase()
    return isDeleted(key) ? undefined : rows.get(key)
  }
  const owned = (guid: string, tenantId: string): ConsoleDevice => {
    const row = find(guid)
    if (row == null) throw new ConsoleDeviceNotFoundError(guid.toLowerCase())
    if (row.tenantId !== tenantId) throw new ConsoleDeviceTenantError(guid.toLowerCase())
    return row
  }
  // Console's Update: lastupdated refreshed; the connection type derived again when the CIRA username changed or
  // none is stored, as Console's PATCH does.
  const edited = (guid: string, storedMps: string, row: ConsoleDevice, infoWritten: boolean): void => {
    const state = stateOf(guid)
    if (infoWritten) state.discovered = false
    if (row.mpsUsername !== storedMps || state.connectiontype === '') {
      state.connectiontype = deriveConnectionType(row.mpsUsername, state.discovered)
    }
    state.lastupdated = consoleTimestamp()
  }
  // Console's Insert, or its Restore of a soft-deleted row: the whole new record, live, the id and createddate
  // kept when the row has them.
  const created = (guid: string, row: ConsoleDevice): void => {
    const now = consoleTimestamp()
    const previous = lifecycle.get(guid)
    rows.set(guid, row)
    lifecycle.set(guid, {
      id: previous != null && previous.id !== '' ? previous.id : randomUUID(),
      createddate: previous != null && previous.createddate !== '' ? previous.createddate : now,
      lastupdated: now,
      connectiontype: deriveConnectionType(row.mpsUsername, false),
      isdeleted: false,
      deleteddate: '',
      discovered: false
    })
  }
  return {
    rows,
    lifecycle,
    softDelete: (guid: string) => {
      const key = guid.toLowerCase()
      const row = find(key)
      if (row == null) throw new ConsoleDeviceNotFoundError(key)
      const state = stateOf(key)
      state.isdeleted = true
      state.deleteddate = consoleTimestamp()
      const { AMT_PASSWORD: _amt, MPS_PASSWORD: _mps, MEBX_PASSWORD: _mebx, ...rest } = row.credentials
      row.credentials = rest as DeviceCredentials
    },
    getByGuid: vi.fn(async (guid: string) => {
      const row = find(guid)
      return row == null
        ? null
        : { tenantId: row.tenantId, currentMode: row.currentMode, deviceInfo: structuredClone(row.deviceInfo) }
    }),
    getCredentials: vi.fn(async (guid: string) => {
      const row = find(guid)
      return row == null ? null : { ...row.credentials }
    }),
    upsert: vi.fn(async (device: Partial<ConsoleDevice> & { guid: string; tenantId: string }) => {
      const guid = device.guid.toLowerCase()
      const existing = rows.get(guid)
      if (existing != null && existing.tenantId !== device.tenantId) throw new ConsoleDeviceTenantError(guid)
      if (existing != null && !isDeleted(guid)) {
        const storedMps = existing.mpsUsername
        edited(guid, storedMps, existing, apply(existing, device, 'existing'))
        return
      }
      const row = emptyRow(guid, device.tenantId)
      apply(row, device, 'new')
      created(guid, row)
    }),
    update: vi.fn(async (guid: string, tenantId: string, fields: Partial<ConsoleDevice>) => {
      const row = owned(guid, tenantId)
      const storedMps = row.mpsUsername
      const infoWritten = apply(row, fields, 'update')
      if (Object.keys(fields).length > 0) edited(guid.toLowerCase(), storedMps, row, infoWritten)
    }),
    setCredentials: vi.fn(async (guid: string, credentials: DeviceCredentials, tenantId?: string) => {
      const key = guid.toLowerCase()
      const existing = rows.get(key)
      if (existing == null || isDeleted(key)) {
        if (tenantId === undefined) throw new ConsoleDeviceNotFoundError(key)
        if (existing != null && existing.tenantId !== tenantId) throw new ConsoleDeviceTenantError(key)
        created(key, { ...emptyRow(key, tenantId), credentials: presentCredentials(credentials) })
        return
      }
      if (tenantId !== undefined && existing.tenantId !== tenantId) throw new ConsoleDeviceTenantError(key)
      // All six columns are written: a member absent from the object clears its column.
      existing.credentials = presentCredentials(credentials)
      edited(key, existing.mpsUsername, existing, false)
    }),
    clearCira: vi.fn(async (guid: string, tenantId: string) => {
      const row = find(guid)
      if (row == null || row.tenantId !== tenantId) throw new ConsoleDeviceNotFoundError(guid.toLowerCase())
      const storedMps = row.mpsUsername
      row.mpsUsername = ''
      const { MPS_PASSWORD: _mps, ...rest } = row.credentials
      row.credentials = rest as DeviceCredentials
      edited(guid.toLowerCase(), storedMps, row, false)
    }),
    // A hard delete of the tenant's row, live or soft-deleted, as the real table's DELETE.
    delete: vi.fn(async (guid: string, tenantId: string) => {
      const key = guid.toLowerCase()
      const row = rows.get(key)
      if (row == null || row.tenantId !== tenantId) return false
      rows.delete(key)
      lifecycle.delete(key)
      return true
    })
  }
}
