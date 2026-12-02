/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { type AMT, type Common } from '@device-management-toolkit/wsman-messages'
import { HttpResponseError, coalesceMessage } from '../common.js'
import { type DoneResponse, StatusFailed, StatusSuccess } from './doneResponse.js'
import { config, setupTestClient } from '../../test/helper/Config.js'
import { runTilDone } from '../../test/helper/xstate.js'
import { Environment } from '../../utils/Environment.js'
import { vi, type MockInstance } from 'vitest'
import { type MachineImplementationsSimplified, createActor, fromPromise, waitFor } from 'xstate'
import { GATEWAY_TIMEOUT_ERROR } from '../../utils/constants.js'
import got from 'got'
import { SecretManagerCreatorFactory } from '../../factories/SecretManagerCreatorFactory.js'
import { devices } from '../../devices.js'
import {
  type SyncHostNameContext,
  type HostNameInfo,
  type SyncHostName as SyncHostNameType,
  type SyncHostNameEvent
} from './syncHostName.js'

const invokeWsmanCallSpy = vi.hoisted(() => vi.fn<any>())
vi.mock('../common.js', async () => {
  const actual = await vi.importActual<typeof import('../common.js')>('../common.js')
  const { HttpResponseError, coalesceMessage } = actual
  return {
    invokeWsmanCall: invokeWsmanCallSpy,
    requireConnectedClient: actual.requireConnectedClient,
    mpsRequest: actual.mpsRequest,
    ClientDisconnectedError: actual.ClientDisconnectedError,
    HttpResponseError,
    coalesceMessage,
    failAt: actual.failAt,
    returnValueOf: actual.returnValueOf,
    buildFailure: actual.buildFailure,

    stepFailure: actual.stepFailure,

    failureAfterErrorMachine: actual.failureAfterErrorMachine,

    messageAfterErrorMachine: actual.messageAfterErrorMachine
  }
})

const { SyncHostName, SyncHostNameEventType } = await import('./syncHostName.js')
let gotSpy: MockInstance

vi.mock('got')

Environment.Config = config

describe('SyncHostName State Machine', () => {
  let clientId: string
  let doneResponse: DoneResponse
  let event: SyncHostNameEvent
  let implementation: SyncHostNameType
  let implementationConfig: MachineImplementationsSimplified<SyncHostNameContext, SyncHostNameEvent>
  let hostNameInfo: HostNameInfo
  let generalSettingsRsp: Common.Models.Response<AMT.Models.GeneralSettingsResponse>
  let putRsp: any
  let mpsRsp: any
  let context: SyncHostNameContext
  let writeSecretMetadataSpy: MockInstance

  beforeEach(() => {
    vi.resetAllMocks()
    clientId = setupTestClient()
    implementation = new SyncHostName()
    doneResponse = {
      taskName: 'synchostname',
      status: 'SUCCESS',
      message: expect.any(String)
    }
    hostNameInfo = {
      hostname: 'new.host.com',
      dnsSuffixOS: 'new.suffix.com'
    }
    generalSettingsRsp = {
      Envelope: {
        Body: {
          AMT_GeneralSettings: {
            HostName: 'old.host.com'
          }
        },
        Header: {
          To: '',
          RelatesTo: '',
          Action: '',
          MessageID: '',
          ResourceURI: ''
        }
      }
    }
    putRsp = {
      AMT_GeneralSettings: {
        HostName: hostNameInfo.hostname
      }
    }
    mpsRsp = {
      statusCode: 200,
      statusMessage: 'OK'
    }
    context = {
      taskName: 'synchostname',
      clientId,
      hostNameInfo,
      generalSettings: {
        Envelope: {
          Body: {}
        }
      }
    } as any
    implementationConfig = {
      actors: {
        getGeneralSettings: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { AMT_GeneralSettings: { HostName: 'old.host.com' } }
              }
            })
        )
        // saveToMPS: fromPromise(async ({ input }) => await Promise.resolve({}))
      },
      actions: {},
      guards: {},
      delays: {}
    }
    event = { type: SyncHostNameEventType, clientId, hostNameInfo }
    gotSpy = vi.spyOn(got, 'patch')
    writeSecretMetadataSpy = vi.fn<any>().mockResolvedValue(undefined)
    vi.spyOn(SecretManagerCreatorFactory.prototype, 'getSecretManager').mockResolvedValue({
      writeSecretMetadata: writeSecretMetadataSpy
    } as any)
  })

  const runTheTest = async function (): Promise<void> {
    invokeWsmanCallSpy.mockResolvedValueOnce(generalSettingsRsp).mockResolvedValueOnce(putRsp)
    gotSpy.mockResolvedValue(mpsRsp)
    await runTilDone(implementation.machine.provide(implementationConfig), event, doneResponse, context)
  }
  it('should succeed synchronizing host name', async () => {
    await runTheTest()
  })
  it('should fail on failed general settings response', async () => {
    implementationConfig.actors!.getGeneralSettings = fromPromise(
      async ({ input }) => await Promise.reject(new Error())
    )
    doneResponse.status = StatusFailed
    await runTheTest()
  })
  it('should fail on invalid hostname', async () => {
    delete hostNameInfo.hostname
    doneResponse.status = StatusFailed
    await runTheTest()
  })
  it('should fail if already synchronized invalid hostname', async () => {
    hostNameInfo.hostname = generalSettingsRsp.Envelope.Body.AMT_GeneralSettings?.HostName as any
    doneResponse.status = StatusFailed
    await runTheTest()
  })
  it('should fail on failed put general settings response', async () => {
    implementationConfig.actors!.putGeneralSettings = fromPromise(
      async ({ input }) => await Promise.reject(new Error())
    )
    doneResponse.status = StatusFailed
    await runTheTest()
  })
  it('should fail on failed save to mps response', async () => {
    implementationConfig.actors!.saveToMPS = fromPromise(async ({ input }) => await Promise.reject(new Error()))
    doneResponse.status = StatusFailed
    await runTheTest()
  })
  it('should map a WSMAN timeout on put general settings to WSMAN_TIMEOUT', async () => {
    invokeWsmanCallSpy.mockRejectedValueOnce(new GATEWAY_TIMEOUT_ERROR())
    gotSpy.mockResolvedValue(mpsRsp)
    const actor = createActor(implementation.machine.provide(implementationConfig), { input: context })
    actor.start()
    actor.send(event)
    const state = await waitFor(actor, (s) => s.status === 'done')
    expect(state.output.status).toBe(StatusFailed)
    expect(state.context.errorMessage).toBe('at PUT_GENERAL_SETTINGS 504 Gateway Timeout')
    expect(state.context.failure).toEqual({
      Code: 'WSMAN_TIMEOUT',
      Component: 'Maintenance',
      Step: 'PUT_GENERAL_SETTINGS',
      Reason: 'Timed out waiting for a WSMAN response from AMT',
      Detail: 'Gateway Timeout'
    })
    expect(state.output.failure).toEqual(state.context.failure)
  })
  it('should tag MPS save failures with RPS_MPS_SAVE_DEVICE_FAILED', async () => {
    mpsRsp.statusCode = 404
    mpsRsp.statusMessage = 'Device not found'
    invokeWsmanCallSpy.mockResolvedValueOnce(generalSettingsRsp)
    gotSpy.mockResolvedValue(mpsRsp)
    const actor = createActor(implementation.machine.provide(implementationConfig), { input: context })
    actor.start()
    actor.send(event)
    const state = await waitFor(actor, (s) => s.status === 'done')
    expect(state.output.status).toBe(StatusFailed)
    expect(state.context.failure).toEqual({
      Code: 'RPS_MPS_SAVE_DEVICE_FAILED',
      Component: 'Maintenance',
      Step: 'SAVE_TO_MPS',
      Reason: 'Device information could not be saved to MPS',
      HttpStatus: 404,
      Detail: 'Device not found'
    })
  })
  it('should succeed put AMT_GeneralSettings response', async () => {
    doneResponse.status = StatusSuccess
    await runTheTest()
  })
  it('should send WSMan to get amt general settings', async () => {
    await implementation.getGeneralSettings({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('should save to MPS', async () => {
    vi.spyOn(got, 'patch').mockImplementation(() => mpsRsp)
    const x = await implementation.saveToMPS({ input: context })
    expect(x).toEqual(hostNameInfo.hostname)
  })
  it('should fail on bad response from MPS', async () => {
    mpsRsp.statusCode = 404
    mpsRsp.statusMessage = 'Device not found'
    doneResponse.status = StatusFailed
    await runTheTest()
  })
  it('should write secret metadata through the machine before saving to MPS', async () => {
    devices[clientId].uuid = 'test-uuid'
    await runTheTest()
    expect(writeSecretMetadataSpy).toHaveBeenCalledWith('devices/test-uuid', { hostname: 'new.host.com' })
    expect(writeSecretMetadataSpy.mock.invocationCallOrder[0]).toBeLessThan(gotSpy.mock.invocationCallOrder[0])
  })
  it('should still save to MPS and succeed when saving secret metadata fails', async () => {
    const saveToMPS = vi.fn(async () => hostNameInfo.hostname as string)
    implementationConfig.actors!.saveSecretMetadata = fromPromise(async () => {
      throw new Error('metadata failed')
    })
    implementationConfig.actors!.saveToMPS = fromPromise(saveToMPS)
    implementationConfig.actors!.putGeneralSettings = fromPromise(async () => putRsp.AMT_GeneralSettings)
    await runTilDone(implementation.machine.provide(implementationConfig), event, doneResponse, context)
    expect(saveToMPS).toHaveBeenCalled()
  })
  it('should write secret metadata for the device uuid and new hostname', async () => {
    devices[clientId].uuid = 'test-uuid'
    await implementation.saveSecretMetadata({ input: context })
    expect(writeSecretMetadataSpy).toHaveBeenCalledWith('devices/test-uuid', { hostname: 'new.host.com' })
  })
  it('should resolve when the secret provider has no writeSecretMetadata', async () => {
    devices[clientId].uuid = 'test-uuid'
    vi.spyOn(SecretManagerCreatorFactory.prototype, 'getSecretManager').mockResolvedValue({} as any)
    await expect(implementation.saveSecretMetadata({ input: context })).resolves.toBeUndefined()
  })
})
