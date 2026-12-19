/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'
import {
  type FeatureContext,
  type FeaturesConfiguration as FeaturesConfigurationType,
  type FeatureEvent
} from './featuresConfiguration.js'
import { ClientAction } from '../models/RCS.Config.js'
import {
  type AMTConfiguration,
  AMTRedirectionServiceEnabledStates,
  AMTUserConsent,
  AMTUserConsentValues
} from '../models/index.js'
import { randomUUID } from 'node:crypto'
import { devices } from '../devices.js'
import { HttpHandler } from '../HttpHandler.js'
import { type MachineImplementationsSimplified, createActor, fromPromise, waitFor } from 'xstate'
import { GATEWAY_TIMEOUT_ERROR } from '../utils/constants.js'
import { AMT, CIM, IPS } from '@device-management-toolkit/wsman-messages'
import { sendProgressToDevice } from './common.js'

const invokeWsmanCallSpy = vi.hoisted(() => vi.fn<any>())
vi.mock('./common.js', async () => {
  const actual = await vi.importActual<typeof import('./common.js')>('./common.js')
  return {
    invokeWsmanCall: invokeWsmanCallSpy,
    sendProgressToDevice: vi.fn(),
    failAt: actual.failAt,
    returnValueOf: actual.returnValueOf,
    buildFailure: actual.buildFailure,

    stepFailure: actual.stepFailure,

    failureAfterErrorMachine: actual.failureAfterErrorMachine,
    recordComponentResult: actual.recordComponentResult,
    componentFailureResult: actual.componentFailureResult
  }
})

const { FeaturesConfiguration } = await import('./featuresConfiguration.js')

describe('Features State Machine', () => {
  let clientId: string
  let amtConfiguration: AMTConfiguration
  let featuresConfiguration: FeaturesConfigurationType
  let amtRedirectionSvcJson
  let ipsOptInsSvcJson
  let kvmRedirectionSvcJson
  let currentStateIndex = 0
  let machineConfig: MachineImplementationsSimplified<FeatureContext, FeatureEvent>
  let context: FeatureContext
  beforeEach(() => {
    clientId = randomUUID()
    devices[clientId] = {
      disconnectController: new AbortController(),
      unauthCount: 0,
      ClientId: clientId,
      ClientSocket: { send: vi.fn() } as any,
      ClientData: {},
      status: {},
      uuid: '4bac9510-04a6-4321-bae2-d45ddf07b684',
      activationStatus: false,
      connectionParams: {
        guid: '4c4c4544-004b-4210-8033-b6c04f504633',
        port: 16992,
        digestChallenge: {
          realm: 'Digest:AF541D9BC94CFF7ADFA073F492F355E6',
          nonce: 'dxNzCQ9JBAAAAAAAd2N7c6tYmUl0FFzQ',
          stale: 'false',
          qop: 'auth'
        },
        username: 'admin',
        password: 'P@ssw0rd'
      },
      messageId: 1
    } as any
    const promise = new Promise((resolve, reject) => {
      devices[clientId].resolve = resolve
      devices[clientId].reject = reject
    })
    devices[clientId].pendingPromise = promise

    amtConfiguration = {
      profileName: 'test-',
      activation: ClientAction.ADMINCTLMODE,
      userConsent: AMTUserConsent.ALL,
      solEnabled: true,
      iderEnabled: true,
      kvmEnabled: true,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      ciraConfigName: 'config1',
      tenantId: ''
    }
    setDefaultResponses()
    context = {
      clientId,
      amtConfiguration,
      httpHandler: new HttpHandler(),
      statusMessage: '',
      xmlMessage: '',
      isOptInServiceChanged: false,
      isRedirectionChanged: false,
      amt: new AMT.Messages(),
      cim: new CIM.Messages(),
      ips: new IPS.Messages()
    }
    featuresConfiguration = new FeaturesConfiguration()
    currentStateIndex = 0
    machineConfig = {
      actors: {
        getAmtRedirectionService: fromPromise(
          async ({ input }) =>
            await Promise.resolve({ Envelope: { Body: { AMT_RedirectionService: amtRedirectionSvcJson } } })
        ),
        getIpsOptInService: fromPromise(
          async ({ input }) => await Promise.resolve({ Envelope: { Body: { IPS_OptInService: ipsOptInsSvcJson } } })
        ),
        getCimKvmRedirectionSAP: fromPromise(
          async ({ input }) =>
            await Promise.resolve({ Envelope: { Body: { CIM_KVMRedirectionSAP: kvmRedirectionSvcJson } } })
        ),
        setRedirectionService: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        putRedirectionService: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        putIpsOptInService: fromPromise(async ({ input }) => await Promise.resolve({ clientId }))
      },
      actions: {},
      guards: {},
      delays: {}
    }
  })

  it('retries the redirection service request after a digest challenge', async () => {
    const getRedirection = vi
      .fn()
      .mockRejectedValueOnce({
        statusCode: 401,
        statusMessage: 'Unauthorized',
        headers: [{ name: 'Www-Authenticate', value: 'Digest realm="test", nonce="nonce", qop="auth"' }]
      })
      .mockResolvedValue({ Envelope: { Body: { AMT_RedirectionService: amtRedirectionSvcJson } } })
    machineConfig.actors!.getAmtRedirectionService = fromPromise(getRedirection)
    const actor = createActor(featuresConfiguration.machine.provide(machineConfig), { input: context })

    actor.start()
    actor.send({ type: 'CONFIGURE_FEATURES', clientId })
    const result = await waitFor(actor, (snapshot) => snapshot.matches('SUCCESS') || snapshot.matches('FAILED'))

    expect(result.matches('SUCCESS')).toBe(true)
    expect(getRedirection).toHaveBeenCalledTimes(2)
  })

  it('fails after repeated redirection service authentication challenges', async () => {
    const getRedirection = vi.fn().mockRejectedValue({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      headers: [{ name: 'Www-Authenticate', value: 'Digest realm="test", nonce="nonce", qop="auth"' }]
    })
    machineConfig.actors!.getAmtRedirectionService = fromPromise(getRedirection)
    const actor = createActor(featuresConfiguration.machine.provide(machineConfig), { input: context })

    actor.start()
    actor.send({ type: 'CONFIGURE_FEATURES', clientId })
    const result = await waitFor(actor, (snapshot) => snapshot.matches('FAILED'))

    expect(result.context.failure?.Code).toBe('WSMAN_AUTH_FAILED')
    expect(getRedirection).toHaveBeenCalledTimes(3)
  })

  it('Should configure AMT features when default', () =>
    new Promise<void>((resolve, reject) => {
      const mockFeaturesMachine = featuresConfiguration.machine.provide(machineConfig)
      const flowStates = [
        'DEFAULT_FEATURES',
        'GET_AMT_REDIRECTION_SERVICE',
        'GET_IPS_OPT_IN_SERVICE',
        'GET_CIM_KVM_REDIRECTION_SAP',
        'SET_REDIRECTION_SERVICE',
        'SET_KVM_REDIRECTION_SAP',
        'PUT_REDIRECTION_SERVICE',
        'PUT_IPS_OPT_IN_SERVICE',
        'SUCCESS'
      ]
      const featuresService = createActor(mockFeaturesMachine, { input: context })
      featuresService.subscribe({
        next: (state) => {
          try {
            const expectedState: any = flowStates[currentStateIndex++]
            expect(state.matches(expectedState)).toBe(true)
            if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
              // Progress reports which features were configured (issue #2665)
              expect(sendProgressToDevice).toHaveBeenCalledWith(
                clientId,
                'AMT features completed: KVM, SOL, IDER (User Consent: All)'
              )
              resolve()
            }
          } catch (err) {
            reject(err)
          }
        },
        error: (err) => {
          reject(err)
        }
      })

      featuresService.start()
      featuresService.send({ type: 'CONFIGURE_FEATURES', clientId })
    }))
  it('Should configure AMT features when ONLY_IDER', () =>
    new Promise<void>((resolve, reject) => {
      amtRedirectionSvcJson.EnabledState = AMTRedirectionServiceEnabledStates.ONLY_IDER
      context.amtConfiguration.solEnabled = false

      const mockFeaturesMachine = featuresConfiguration.machine.provide(machineConfig)
      const flowStates = [
        'DEFAULT_FEATURES',
        'GET_AMT_REDIRECTION_SERVICE',
        'GET_IPS_OPT_IN_SERVICE',
        'GET_CIM_KVM_REDIRECTION_SAP',
        'SET_REDIRECTION_SERVICE',
        'SET_KVM_REDIRECTION_SAP',
        'PUT_REDIRECTION_SERVICE',
        'PUT_IPS_OPT_IN_SERVICE',
        'SUCCESS'
      ]
      const featuresService = createActor(mockFeaturesMachine, { input: context })
      featuresService.subscribe({
        next: (state) => {
          try {
            const expectedState: any = flowStates[currentStateIndex++]
            expect(state.matches(expectedState)).toBe(true)
            if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
              resolve()
            }
          } catch (err) {
            reject(err)
          }
        },
        error: (err) => {
          reject(err)
        }
      })

      featuresService.start()
      featuresService.send({ type: 'CONFIGURE_FEATURES', clientId })
    }))
  it('Should configure AMT features when ONLY_SOL', () =>
    new Promise<void>((resolve, reject) => {
      amtRedirectionSvcJson.EnabledState = AMTRedirectionServiceEnabledStates.ONLY_SOL
      context.amtConfiguration.iderEnabled = false
      const mockFeaturesMachine = featuresConfiguration.machine.provide(machineConfig)
      const flowStates = [
        'DEFAULT_FEATURES',
        'GET_AMT_REDIRECTION_SERVICE',
        'GET_IPS_OPT_IN_SERVICE',
        'GET_CIM_KVM_REDIRECTION_SAP',
        'SET_REDIRECTION_SERVICE',
        'SET_KVM_REDIRECTION_SAP',
        'PUT_REDIRECTION_SERVICE',
        'PUT_IPS_OPT_IN_SERVICE',
        'SUCCESS'
      ]
      const featuresService = createActor(mockFeaturesMachine, { input: context })
      featuresService.subscribe({
        next: (state) => {
          try {
            const expectedState: any = flowStates[currentStateIndex++]
            expect(state.matches(expectedState)).toBe(true)
            if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
              resolve()
            }
          } catch (err) {
            reject(err)
          }
        },
        error: (err) => {
          reject(err)
        }
      })

      featuresService.start()
      featuresService.send({ type: 'CONFIGURE_FEATURES', clientId })
    }))

  it('records a structured failure with the failing step when a WSMAN call times out', async () => {
    machineConfig.actors!.getAmtRedirectionService = fromPromise(
      async ({ input }) => await Promise.reject(new GATEWAY_TIMEOUT_ERROR())
    )
    const featuresService = createActor(featuresConfiguration.machine.provide(machineConfig), { input: context })
    featuresService.start()
    featuresService.send({ type: 'CONFIGURE_FEATURES', clientId })
    const snapshot = await waitFor(featuresService, (s) => s.status === 'done')
    expect(snapshot.value).toBe('FAILED')
    // Legacy text is unchanged ...
    expect(snapshot.context.statusMessage).toBe('Failed to get AMT redirection service')
    // ... and the structured failure identifies the step and the transport cause.
    expect(snapshot.context.failure).toEqual({
      Code: 'WSMAN_TIMEOUT',
      Component: 'Features',
      Step: 'GET_AMT_REDIRECTION_SERVICE',
      Reason: 'Timed out waiting for a WSMAN response from AMT',
      Detail: 'Gateway Timeout'
    })
    // Features does not end the flow, so the failure is reported as its own component.
    expect(devices[clientId].status.Components?.Features).toEqual({
      Result: 'Failure',
      Details: 'Failed to get AMT redirection service',
      Code: 'WSMAN_TIMEOUT',
      Step: 'GET_AMT_REDIRECTION_SERVICE',
      Reason: 'Timed out waiting for a WSMAN response from AMT',
      Detail: 'Gateway Timeout'
    })
  })

  it('Should NOT configure AMT features when failure', () =>
    new Promise<void>((resolve, reject) => {
      machineConfig.actors!.getAmtRedirectionService = fromPromise(
        async ({ input }) => await Promise.reject(new Error('FAILURE'))
      )
      const mockFeaturesMachine = featuresConfiguration.machine.provide(machineConfig)
      const flowStates = [
        'DEFAULT_FEATURES',
        'GET_AMT_REDIRECTION_SERVICE',
        'FAILED'
      ]
      const featuresService = createActor(mockFeaturesMachine, { input: context })
      featuresService.subscribe({
        next: (state) => {
          try {
            const expectedState: any = flowStates[currentStateIndex++]
            expect(state.matches(expectedState)).toBe(true)
            if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
              resolve()
            }
          } catch (err) {
            reject(err)
          }
        },
        error: (err) => {
          reject(err)
        }
      })

      featuresService.start()
      featuresService.send({ type: 'CONFIGURE_FEATURES', clientId })
    }))
  describe('redirection listener', () => {
    // Resolves with ListenerEnabled as sent to AMT, or null when the redirection service is not written
    async function runAndGetPutListenerEnabled(): Promise<boolean | null> {
      let listenerEnabled: boolean | null = null
      machineConfig.actors!.putRedirectionService = fromPromise(async ({ input }) => {
        listenerEnabled = (input as FeatureContext).AMT_RedirectionService!.ListenerEnabled
        return await Promise.resolve({ clientId })
      })
      const featuresService = createActor(featuresConfiguration.machine.provide(machineConfig), { input: context })
      const done = new Promise<void>((resolve, reject) => {
        featuresService.subscribe({
          next: (state) => {
            if (state.matches('SUCCESS')) resolve()
            if (state.matches('FAILED')) reject(new Error('features configuration failed'))
          },
          error: reject
        })
      })
      featuresService.start()
      featuresService.send({ type: 'CONFIGURE_FEATURES', clientId })
      await done
      return listenerEnabled
    }

    beforeEach(() => {
      amtRedirectionSvcJson.EnabledState = AMTRedirectionServiceEnabledStates.DISABLED
      amtRedirectionSvcJson.ListenerEnabled = false
      context.amtConfiguration.solEnabled = false
      context.amtConfiguration.iderEnabled = false
      context.amtConfiguration.kvmEnabled = true
    })

    it('should enable the listener for a KVM-only profile when KVM is disabled on AMT', async () => {
      kvmRedirectionSvcJson.EnabledState = 3 // Disabled
      expect(await runAndGetPutListenerEnabled()).toBe(true)
    })

    it('should enable the listener for a KVM-only profile when KVM is already enabled on AMT', async () => {
      kvmRedirectionSvcJson.EnabledState = 2 // Enabled
      expect(await runAndGetPutListenerEnabled()).toBe(true)
    })

    it('should disable the listener when the profile disables all redirection features', async () => {
      context.amtConfiguration.kvmEnabled = false
      kvmRedirectionSvcJson.EnabledState = 2 // Enabled
      amtRedirectionSvcJson.ListenerEnabled = true
      expect(await runAndGetPutListenerEnabled()).toBe(false)
    })
  })

  it('getAmtRedirectionService', async () => {
    await featuresConfiguration.getAmtRedirectionService({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('getIpsOptInService', async () => {
    await featuresConfiguration.getIpsOptInService({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('getCimKvmRedirectionSAP', async () => {
    await featuresConfiguration.getCimKvmRedirectionSAP({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('setRedirectionService', async () => {
    context.AMT_RedirectionService = amtRedirectionSvcJson
    await featuresConfiguration.setRedirectionService({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('setKvmRedirectionSap', async () => {
    context.CIM_KVMRedirectionSAP = kvmRedirectionSvcJson
    await featuresConfiguration.setKvmRedirectionSap({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('putRedirectionService', async () => {
    context.AMT_RedirectionService = amtRedirectionSvcJson
    await featuresConfiguration.putRedirectionService({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  it('putIpsOptInService', async () => {
    context.IPS_OptInService = ipsOptInsSvcJson
    await featuresConfiguration.putIpsOptInService({ input: context })
    expect(invokeWsmanCallSpy).toHaveBeenCalled()
  })
  function setDefaultResponses(): void {
    amtRedirectionSvcJson = {
      CreationClassName: 'AMT_RedirectionService',
      ElementName: 'Intel(r) AMT Redirection Service',
      EnabledState: AMTRedirectionServiceEnabledStates.BOTH_IDER_SOL,
      ListenerEnabled: false,
      Name: 'Intel(r) AMT Redirection Service',
      SystemCreationClassName: 'CIM_ComputerSystem',
      SystemName: 'Intel(r) AMT'
    }
    ipsOptInsSvcJson = {
      CanModifyOptInPolicy: 1,
      CreationClassName: 'IPS_OptInService',
      ElementName: 'Intel(r) AMT OptIn Service',
      Name: 'Intel(r) AMT OptIn Service',
      OptInCodeTimeout: 120,
      OptInDisplayTimeout: 300,
      OptInRequired: AMTUserConsentValues.KVM,
      OptInState: 0,
      SystemCreationClassName: 'CIM_ComputerSystem',
      SystemName: 'Intel(r) AMT'
    }
    kvmRedirectionSvcJson = {
      CreationClassName: 'CIM_KVMRedirectionSAP',
      ElementName: 'KVM Redirection Service Access Point',
      EnabledState: 3,
      KVMProtocol: 4,
      Name: 'KVM Redirection Service Access Point',
      RequestedState: 5,
      SystemCreationClassName: 'CIM_ComputerSystem',
      SystemName: 'ManagedSystem'
    }
  }
})
