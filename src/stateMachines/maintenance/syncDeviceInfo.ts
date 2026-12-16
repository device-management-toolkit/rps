/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { assign, fromPromise, setup } from 'xstate'
import { type CommonMaintenanceContext, coalesceMessage, failAt, HttpResponseError, mpsRequest } from '../common.js'
import Logger from '../../Logger.js'
import { doneFail, doneSuccess } from './doneResponse.js'
import { devices } from '../../devices.js'
import got from 'got'
import { Environment } from '../../utils/Environment.js'
import { getHostInventory } from '../../utils/hostInventory.js'
import { consoleDevices, toConsoleDeviceInfo } from '../../utils/consoleDevice.js'
import { type HostInventory } from '../../models/RCS.Config.js'

export interface DeviceInfo extends HostInventory {
  ver: string
  build: string
  sku: string
  currentMode: string
  features: string
  ipConfiguration?: { ipAddress: string }
}

export const SyncDeviceInfoEventType = 'SYNC_DEVICE_INFO'
export interface SyncDeviceInfoEvent {
  type: typeof SyncDeviceInfoEventType | 'ONFAILED'
  clientId: string
  deviceInfo: DeviceInfo
  output?: any
}

// deviceInfo as MPS stores it: the host inventory plus fields this sync does not own (status, activatedAt, ...).
export type StoredDeviceInfo = HostInventory & Record<string, unknown>

export interface SyncDeviceInfoContext extends CommonMaintenanceContext {
  deviceInfo: DeviceInfo | null
  // deviceInfo MPS currently holds for the device; whatever the client does not report is carried forward from it.
  existingDeviceInfo?: StoredDeviceInfo | null
}

const hostInventoryKeys = [
  'osName',
  'osVersion',
  'osDistro',
  'serialNumber',
  'upid'
] as const

const logger = new Logger('syncDeviceInfo')

export class SyncDeviceInfo {
  // MPS replaces deviceInfo wholesale on PATCH, so read what it holds first to avoid erasing what a
  // previous activation or sync stored (activation status and time, host inventory).
  getDeviceFromMPS = async ({ input }: { input: SyncDeviceInfoContext }): Promise<StoredDeviceInfo | null> => {
    if (Environment.Config.console_mode === true) {
      // Console mode: the deviceInfo of the row of the client's tenant; another tenant's row is no row.
      const clientObj = devices[input.clientId]
      const row = await (await consoleDevices()).getByGuid(clientObj.uuid ?? '')
      if (row == null || row.tenantId !== (clientObj.ClientData?.tenantId ?? '')) return null
      return row.deviceInfo as StoredDeviceInfo | null
    }
    const clientObj = devices[input.clientId]
    // MPS answers with an empty body when the tenant does not match, so pass the tenant the client
    // connected with, as the activation and deactivation lookups do. The uuid is client input.
    const guid = encodeURIComponent(clientObj.uuid ?? '')
    const tenantId = encodeURIComponent(clientObj.ClientData?.tenantId ?? '')
    const url = `${Environment.Config.mps_server}/api/v1/devices/${guid}?tenantId=${tenantId}`
    const rsp = await mpsRequest(input.clientId, (options) => got.get(url, options))
    if (rsp?.body == null || rsp.body === '') {
      return null
    }
    try {
      const existing = typeof rsp.body === 'string' ? JSON.parse(rsp.body) : rsp.body
      return existing?.deviceInfo ?? null
    } catch {
      // Non-JSON body: treated as no stored deviceInfo, as the activation lookup does.
      return null
    }
  }

  saveToMPS = async ({ input }: { input: SyncDeviceInfoContext }): Promise<void> => {
    const clientObj = devices[input.clientId]
    const url = `${Environment.Config.mps_server}/api/v1/devices`
    const reported = {
      fwVersion: input.deviceInfo?.ver,
      fwBuild: input.deviceInfo?.build,
      fwSku: input.deviceInfo?.sku,
      currentMode: input.deviceInfo?.currentMode?.toString(),
      features: input.deviceInfo?.features,
      ipAddress: input.deviceInfo?.ipConfiguration?.ipAddress
    }
    // Stored fields this sync does not report (status, activatedAt, ...) are kept as they are. The
    // host inventory is left out here because getHostInventory decides what is carried forward.
    const stored: Record<string, unknown> = { ...input.existingDeviceInfo }
    for (const key of hostInventoryKeys) {
      delete stored[key]
    }
    const deviceinfo = {
      ...stored,
      ...Object.fromEntries(Object.entries(reported).filter(([, value]) => value !== undefined)),
      ...getHostInventory(input.deviceInfo, input.existingDeviceInfo),
      lastUpdated: new Date()
    }
    if (Environment.Config.console_mode === true) {
      // Console mode: in Console's deviceInfo names, merged by the table over what the row holds, under the
      // client's tenant. Fields Console does not declare (status, activatedAt, ...) are not carried.
      const deviceInfo = toConsoleDeviceInfo(deviceinfo)
      await (await consoleDevices()).update(clientObj.uuid ?? '', clientObj.ClientData?.tenantId ?? '', { deviceInfo })
      return
    }
    const jsonData = {
      guid: clientObj.uuid,
      deviceInfo: deviceinfo
    }

    const rsp = await mpsRequest(input.clientId, (options) => got.patch(url, { ...options, json: jsonData }))
    if (rsp.statusCode !== 200) {
      throw new HttpResponseError(rsp.statusMessage ? rsp.statusMessage : '', rsp.statusCode)
    }
    logger.debug(`savedToMPS ${JSON.stringify(jsonData)}`)
  }

  machine = setup({
    types: {} as {
      context: SyncDeviceInfoContext
      events: SyncDeviceInfoEvent
      input: SyncDeviceInfoContext
      actions: any
    },
    actors: {
      getDeviceFromMPS: fromPromise(this.getDeviceFromMPS),
      saveToMPS: fromPromise(this.saveToMPS)
    }
  }).createMachine({
    id: 'sync-device-info',
    context: ({ input }) => ({
      taskName: input.taskName,
      clientId: input.clientId,
      message: input.message,
      errorMessage: input.errorMessage,
      httpHandler: input.httpHandler,
      parseErrorCount: 0,
      deviceInfo: input.deviceInfo,
      existingDeviceInfo: input.existingDeviceInfo
    }),
    initial: 'INITIAL',
    states: {
      INITIAL: {
        on: {
          SYNC_DEVICE_INFO: {
            actions: assign({
              clientId: ({ event }) => event.clientId,
              deviceInfo: ({ event }) => event.deviceInfo
            }),
            target: 'GET_DEVICE_FROM_MPS'
          }
        }
      },
      GET_DEVICE_FROM_MPS: {
        entry: assign({
          errorMessage: () => ''
        }),
        invoke: {
          src: 'getDeviceFromMPS',
          input: ({ context }) => context,
          id: 'get-device-from-mps',
          onDone: {
            actions: assign({ existingDeviceInfo: ({ event }) => event.output }),
            target: 'SAVE_TO_MPS'
          },
          onError: {
            actions: assign(
              failAt('GET_DEVICE_FROM_MPS', 'Maintenance', {
                message: ({ event }) => coalesceMessage('at GET_DEVICE_FROM_MPS', event.error),
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      SAVE_TO_MPS: {
        entry: assign({
          errorMessage: () => ''
        }),
        invoke: {
          src: 'saveToMPS',
          input: ({ context }) => context,
          id: 'save-to-mps',
          onDone: {
            // actions: assign({ statusMessage: ({ event }) => event.output as string }),
            target: 'SUCCESS'
          },
          onError: {
            actions: assign(
              failAt('SAVE_TO_MPS', 'Maintenance', {
                code: 'RPS_MPS_SAVE_DEVICE_FAILED',
                message: ({ event }) => coalesceMessage('at SAVE_TO_MPS', event.error),
                error: ({ event }) => event.error
              })
            ),
            target: 'FAILED'
          }
        }
      },
      FAILED: {
        entry: assign({ statusMessage: () => 'FAILED' }),
        type: 'final'
      },
      SUCCESS: {
        entry: assign({ statusMessage: () => 'SUCCESS' }),
        type: 'final'
      }
    },
    output: ({ context }) => {
      if (context.statusMessage === 'SUCCESS') {
        return doneSuccess(context.taskName)
      } else {
        return doneFail(context.taskName, context.errorMessage, context.failure)
      }
    }
  })
}
