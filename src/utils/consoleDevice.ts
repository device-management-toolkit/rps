/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Access to Console's devices table in console mode. Every caller gets the table from here.

import { isIPv4 } from 'node:net'
import { ConsoleDevicesTable, type IConsoleDevicesTable } from '../data/console/tables/devices.js'
import type PostgresDb from '../data/postgres/index.js'
import { DbCreatorFactory } from '../factories/DbCreatorFactory.js'
import { type ClientObject, TlsMode } from '../models/RCS.Config.js'
import { type AMTConfiguration } from '../models/index.js'
import { Environment } from './Environment.js'

// Console's devices table, over the postgres provider DbCreatorFactory returns (console mode: Console's database).
// The factory keeps the one database; the table holds no state, so building it per call costs nothing.
export async function consoleDevices(): Promise<IConsoleDevicesTable> {
  return new ConsoleDevicesTable((await new DbCreatorFactory().getDb()) as PostgresDb)
}

// Console mode: the tenant a device row is created under by the first save of its credentials. Nothing
// otherwise, so the metadata of the flag-off providers stays exactly as it was.
export function consoleTenant(tenantId: string | undefined): { tenantId?: string } {
  return Environment.Config.console_mode === true ? { tenantId: tenantId ?? '' } : {}
}

const controlModeNames = [
  'not activated',
  'client control mode',
  'admin control mode'
]

// rpc-go's spelling of an AMT control mode (rpc-go:pkg/utils/helper.go InterpretControlMode), which is
// what Console reads in currentmode and deviceinfo.currentMode. A mode already spelled out is kept.
function controlModeName(mode: unknown): string | undefined {
  const value = typeof mode === 'string' && /^\d+$/.test(mode) ? Number(mode) : mode
  if (typeof value === 'number') {
    return controlModeNames[value] ?? 'unknown control mode'
  }
  return typeof value === 'string' && value !== '' ? value : undefined
}

// True only for the client-control and admin-control strings: an empty mode (failed first attempt), the
// 'not activated' of a discovered row and any unknown string are not an activated device.
export function isActivatedMode(mode: string | null | undefined): boolean {
  return mode === controlModeNames[1] || mode === controlModeNames[2]
}

// The device's own address from the AMT_EthernetPortSettings RPS already reads: the wired interface's
// IPAddress, else the wireless one's. Only a valid IPv4 address other than 0.0.0.0 counts.
export function deviceIPv4Address(wired: unknown, wireless: unknown): string | undefined {
  for (const settings of [wired, wireless]) {
    const address = (settings as { IPAddress?: unknown } | null | undefined)?.IPAddress
    if (typeof address === 'string' && isIPv4(address) && address !== '0.0.0.0') return address
  }
  return undefined
}

// RPS deviceInfo fields that Console's dto.DeviceInfo declares as strings, under the same name.
const consoleStringFields = [
  'fwVersion',
  'fwBuild',
  'fwSku',
  'ipAddress',
  'osName',
  'osVersion',
  'osDistro',
  'serialNumber'
]

// RPS's deviceInfo in the names and types of Console's dto.DeviceInfo
// (console:internal/entity/dto/v1/device.go). Fields Console does not declare (provisioning status,
// activatedAt, lastProvisionedAt, anything password-like) are dropped: Console's own edits of the row
// would drop them anyway.
export function toConsoleDeviceInfo(rpsDeviceInfo: object): Record<string, unknown> {
  const source = rpsDeviceInfo as Record<string, unknown>
  const info: Record<string, unknown> = {}
  for (const field of consoleStringFields) {
    if (typeof source[field] === 'string') info[field] = source[field]
  }
  const currentMode = controlModeName(source.currentMode)
  if (currentMode != null) info.currentMode = currentMode
  if (typeof source.features === 'string') info.features = source.features
  else if (Array.isArray(source.features)) info.features = source.features.join(', ')
  const upid = source.upid
  if (upid != null && typeof upid === 'object' && !Array.isArray(upid)) info.upid = upid
  // RPS's lastUpdated is when it last wrote the device info: Console's lastSynced (RFC 3339).
  if (source.lastUpdated instanceof Date) info.lastSynced = source.lastUpdated.toISOString()
  return info
}

// The mode the device is in after this flow, in rpc-go's spelling: the mode activation reached, otherwise
// the mode rpc-go reported (this flow did not change it), and not activated once it was unprovisioned again.
export function finalCurrentMode(clientObj: ClientObject, options: { deactivated?: boolean } = {}): string {
  if (options.deactivated === true) {
    return controlModeNames[0]
  }
  const activation = clientObj.status?.Components?.Activation
  if (activation?.Result === 'Success' && activation.Mode != null) {
    return activation.Mode === 'ACM' ? controlModeNames[2] : controlModeNames[1]
  }
  return controlModeName(clientObj.ClientData?.payload?.currentMode) ?? 'unknown control mode'
}

// useTLS and allowSelfSigned as rpc-go posts them to Console (rpc-go:internal/commands/activate/activate.go
// resolveTLSFlags): both true when the profile configures TLS, or when the device has TLS on anyway. RPS knows
// that two ways: it turned TLS on in this flow (`rpsConfiguredTls`), or the firmware is AMT 16.1 or later, which
// serves only its TLS port. Console connects with these flags when there is no CIRA, so a device serving only
// its TLS port must be recorded with TLS on.
export function consoleTlsFlags(
  profile: AMTConfiguration | null | undefined,
  rpsConfiguredTls = false,
  amtVersion?: string
): {
  useTLS: boolean
  allowSelfSigned: boolean
} {
  const enabled =
    (profile?.tlsMode != null && profile.tlsMode > TlsMode.NONE) || rpsConfiguredTls || servesOnlyTls(amtVersion)
  return { useTLS: enabled, allowSelfSigned: enabled }
}

// AMT 16.1 and later no longer serve the non-TLS port. An unreadable version counts as older.
function servesOnlyTls(amtVersion: string | undefined): boolean {
  return Number.parseFloat(amtVersion ?? '') >= 16.1
}
