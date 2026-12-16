/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { randomUUID } from 'node:crypto'
import { devices } from '../devices.js'
import { Environment } from '../utils/Environment.js'
import { config } from '../test/helper/Config.js'
import { ClientAction } from '../models/RCS.Config.js'
import {
  type WiFiConfigContext,
  type WiFiConfigEvent,
  type WiFiConfiguration as WiFiConfigurationType
} from './wifiNetworkConfiguration.js'
import { type MachineImplementationsSimplified, createActor, fromPromise } from 'xstate'
import { HttpHandler } from '../HttpHandler.js'
import { AMT, CIM } from '@device-management-toolkit/wsman-messages'

import { vi } from 'vitest'
import { HttpResponseError, coalesceMessage, isDigestRealmValid } from './common.js'
import { settleConfiguratorImports } from '../test/helper/settleConfiguratorImports.js'
import { ConsoleDecryptError } from '../utils/consoleCrypto.js'
import { RPSError } from '../utils/RPSError.js'
import Logger from '../Logger.js'
import { DbCreatorFactory } from '../factories/DbCreatorFactory.js'
import ConsoleSecretManagerService from '../secrets/console/index.js'

const invokeWsmanCallSpy = vi.hoisted(() => vi.fn<any>())
const invokeEnterpriseAssistantCallSpy = vi.hoisted(() => vi.fn<any>())
const sendProgressToDeviceSpy = vi.hoisted(() => vi.fn<any>())
vi.mock('./common.js', async () => {
  const actual = await vi.importActual<typeof import('./common.js')>('./common.js')
  const { HttpResponseError, coalesceMessage, isDigestRealmValid } = actual
  return {
    invokeWsmanCall: invokeWsmanCallSpy,
    invokeEnterpriseAssistantCall: invokeEnterpriseAssistantCallSpy,
    processTLSTunnelResponse: vi.fn(),
    sendProgressToDevice: sendProgressToDeviceSpy,
    recordComponentResult: actual.recordComponentResult,
    updateNetworkStatus: actual.updateNetworkStatus,
    failAt: actual.failAt,
    buildFailure: actual.buildFailure,

    stepFailure: actual.stepFailure,

    failureAfterErrorMachine: actual.failureAfterErrorMachine,
    returnValueOf: actual.returnValueOf,
    componentFailureResult: actual.componentFailureResult,
    HttpResponseError,
    isDigestRealmValid,
    coalesceMessage
  }
})
const { WiFiConfiguration } = await import('./wifiNetworkConfiguration.js')

const clientId = randomUUID()
Environment.Config = config
const rpsConfig = config
afterAll(settleConfiguratorImports)
describe('WiFi Network Configuration', () => {
  let config: MachineImplementationsSimplified<WiFiConfigContext, WiFiConfigEvent>
  let currentStateIndex: number
  let wifiConfiguration: WiFiConfigurationType
  let context
  let wifiProfile
  let activeActors: any[] = []

  beforeEach(() => {
    activeActors = []
    vi.clearAllMocks()
    invokeWsmanCallSpy.mockClear()
    invokeEnterpriseAssistantCallSpy.mockClear()
    sendProgressToDeviceSpy.mockClear()
    wifiProfile = {
      profileName: 'test-profile',
      authenticationMethod: 5,
      encryptionMethod: 3,
      ssid: 'test-ssid',
      priority: 1,
      ieee8021xProfileName: 'test-profile',
      ieee8021xProfileObject: { profileName: 'test-profile', authenticationProtocol: 0 }
    }
    devices[clientId] = {
      disconnectController: new AbortController(),
      unauthCount: 0,
      ClientId: clientId,
      ClientSocket: { send: vi.fn() } as any,
      ClientData: {
        method: 'activation',
        apiKey: 'key',
        appVersion: '1.2.0',
        protocolVersion: '4.0.0',
        status: 'ok',
        message: "all's good!",
        payload: {
          ver: '11.8.50',
          build: '3425',
          fqdn: 'vprodemo.com',
          password: 'KQGnH+N5qJ8YLqjEFJMnGSgcnFLMv0Tk',
          hostname: 'DESKTOP-9CC12U7',
          currentMode: 0,
          certHashes: [
            'e7685634efacf69ace939a6b255b7b4fabef42935b50a265acb5cb6027e44e70',
            'eb04cf5eb1f39afa762f2bb120f296cba520c1b97db1589565b81cb9a17b7244'
          ],
          sku: '16392',
          uuid: '4bac9510-04a6-4321-bae2-d45ddf07b684',
          username: '$$OsAdmin',
          client: 'PPC',
          profile: 'profile1',
          action: ClientAction.ADMINCTLMODE
        }
      },
      ciraconfig: {},
      network: {},
      status: {
        Network: 'Wired Network Configured'
      },
      activationStatus: false,
      connectionParams: {
        guid: '4c4c4544-004b-4210-8033-b6c04f504633',
        port: 16992,
        digestChallenge: {},
        username: 'admin',
        password: 'P@ssw0rd'
      },
      uuid: '4c4c4544-004b-4210-8033-b6c04f504633',
      messageId: 1
    } as any
    wifiConfiguration = new WiFiConfiguration()
    context = {
      amtProfile: null,
      generalSettings: {
        AMTNetworkEnabled: 1,
        RmcpPingResponseEnabled: true,
        SharedFQDN: false
      },
      wiredSettings: {
        DHCPEnabled: true,
        ElementName: 'Intel(r) AMT Ethernet Port Settings',
        InstanceID: 'Intel(r) AMT Ethernet Port Settings 0',
        IpSyncEnabled: false,
        MACAddress: 'a4-bb-6d-89-52-e4'
      },
      wifiProfiles: [],
      wifiProfileCount: 0,
      message: '',
      clientId,
      xmlMessage: '',
      response: '',
      status: 'wsman',
      statusMessage: '',
      httpHandler: new HttpHandler(),
      amt: new AMT.Messages(),
      cim: new CIM.Messages()
    }
    context.amtProfile = {
      profileName: 'acm',
      generateRandomPassword: false,
      activation: ClientAction.ADMINCTLMODE,
      ciraConfigName: 'config1',
      generateRandomMEBxPassword: false,
      tags: ['acm'],
      dhcpEnabled: true,
      ipSyncEnabled: true,
      localWifiSyncEnabled: true,
      uefiWifiSyncEnabled: true,
      wifiConfigs: [
        {
          priority: 1,
          profileName: 'home'
        }
      ]
    }
    currentStateIndex = 0
    config = {
      actors: {
        getWifiPortConfigurationService: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Body: {
                  AMT_WiFiPortConfigurationService: {
                    localProfileSynchronizationEnabled: 0,
                    UEFIWiFiProfileShareEnabled: 0
                  }
                }
              }
            })
        ),
        putWifiPortConfigurationService: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Body: {
                  AMT_WiFiPortConfigurationService: {
                    localProfileSynchronizationEnabled: 3,
                    UEFIWiFiProfileShareEnabled: 0
                  }
                }
              }
            })
        ),
        getAmtBootCapabilities: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Body: {
                  AMT_BootCapabilities: {
                    UEFIWiFiCoExistenceAndProfileShare: true
                  }
                }
              }
            })
        ),
        updateWifiPort: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        getWifiProfile: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        addWifiConfigs: fromPromise(
          async ({ input }) =>
            await Promise.resolve({ Envelope: { Body: { AddWiFiSettings_OUTPUT: { ReturnValue: 0 } } } })
        ),
        generateKeyPair: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        enumeratePublicPrivateKeyPair: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        pullPublicPrivateKeyPair: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        signCSR: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        addCertificate: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        addRadiusServerRootCertificate: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        putMaxRetranSetting: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        errorMachine: fromPromise(async ({ input }) => await Promise.resolve({ clientId: input.clientId })),
        initiateCertRequest: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        getCertFromEnterpriseAssistant: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        sendEnterpriseAssistantKeyPairResponse: fromPromise(async ({ input }) => await Promise.resolve({ clientId }))
      },
      guards: {
        is8021xProfileAssociated: () => true,
        shouldRetry: () => false,
        isMSCHAPv2: () => false
      },
      actions: {
        'Reset Unauth Count': () => {},
        'Read Ethernet Port Settings': () => {}
      },
      delays: {}
    }
  })

  afterEach(() => {
    activeActors.forEach((actor) => {
      try {
        if (actor && typeof actor.stop === 'function') {
          actor.stop()
        }
      } catch (error) {
        // Ignore stop errors
      }
    })
    activeActors = []

    try {
      if (devices && devices[clientId]) {
        delete devices[clientId]
      }
    } catch (error) {
      // Ignore cleanup errors to prevent test failures
    }

    currentStateIndex = 0
  })

  const createTrackedActor = (machine: any, options: any) => {
    const actor = createActor(machine, options)
    activeActors.push(actor)
    return actor
  }

  describe('State machines', () => {
    it('putMaxRetranSetting should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        config.actors!.putMaxRetranSetting = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual(
                  'Wired Network Configured. Failed to put Max Retransmissions to ethernet port settings'
                )
                expect(devices[clientId].status.Components?.WirelessNetwork?.Result).toEqual('Failure')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('GetWifiPortCfgService should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        devices[clientId].status.Network = undefined
        config.actors!.getWifiPortConfigurationService = fromPromise(
          async ({ input }) => await Promise.reject(new Error())
        )
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Failed to get WiFi Port Configuration Service')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('PutWifiPortCfgService should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        config.actors!.putWifiPortConfigurationService = fromPromise(
          async ({ input }) => await Promise.reject(new Error())
        )
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to put WiFi Port Configuration Service')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('RqstStateChange should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        config.actors!.updateWifiPort = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to update state change for wifi port')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('GetWifiProfile should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        config.actors!.getWifiProfile = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to get wifi profile from DB')
                // DB lookup failure: the structured failure names the step and carries the catalog code.
                expect(devices[clientId].status.Components?.WirelessNetwork).toMatchObject({
                  Result: 'Failure',
                  Code: 'RPS_DB_WIFI_PROFILE_READ_FAILED',
                  Step: 'GET_WIFI_PROFILE'
                })
                expect(state.context.failure).toMatchObject({
                  Code: 'RPS_DB_WIFI_PROFILE_READ_FAILED',
                  Component: 'WirelessNetwork',
                  Step: 'GET_WIFI_PROFILE'
                })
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('EARequest should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.initiateCertRequest = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual(
                  'Wired Network Configured. Failed to initiate cert request with enterprise assistant in 802.1x'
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('GenerateKeyPair should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.generateKeyPair = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to generate key pair in 802.1x')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
    it('EnumPubPrivKeyPair should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.enumeratePublicPrivateKeyPair = fromPromise(
          async ({ input }) => await Promise.reject(new Error())
        )
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual(
                  'Wired Network Configured. Failed to enumerate public private key pair in 802.1x'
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('PullPubPrivKeyPair should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.pullPublicPrivateKeyPair = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to pull public private key pair in 802.1x')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('EAResponse should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.sendEnterpriseAssistantKeyPairResponse = fromPromise(
          async ({ input }) => await Promise.reject(new Error())
        )
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual(
                  'Wired Network Configured. Failed to send key pair to enterprise assistant in 802.1x'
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('SignCSR should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.signCSR = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to have AMT sign CSR in 802.1x')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('GetCertFromEA should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.getCertFromEnterpriseAssistant = fromPromise(
          async ({ input }) => await Promise.reject(new Error())
        )
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to get cert from Microsoft CA in 802.1x')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
    it('AddCert should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiProfile = wifiProfile
        config.actors!.addCertificate = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to add certificate in 802.1x')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('AddRadiusSrvrRootCert should eventually reach FAILED state', () =>
      new Promise<void>((resolve, reject) => {
        devices[context.clientId].trustedRootCertificateResponse = null
        devices[context.clientId].trustedRootCertificate = null as any
        context.wifiProfile = wifiProfile
        config.actors!.addRadiusServerRootCertificate = fromPromise(
          async ({ input }) => await Promise.reject(new Error())
        )
        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'ADD_RADIUS_SERVER_ROOT_CERTIFICATE',
          'FAILED'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('FAILED') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual(
                  'Wired Network Configured. Failed to add radius server root certificate in 802.1x'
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('should add a WiFi profile to AMT.', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        context.wifiProfileName = 'unsupportedEncryption'
        context.wifiProfileCount = 1
        config.guards = {
          is8021xProfileAssociated: () => true,
          isMoreWiFiProfiles: () => false,
          isTrustedRootCertifcateExists: () => true,
          isMSCHAPv2: () => false
        }

        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'ADD_WIFI_SETTINGS',
          'SUCCESS'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Wireless Configured')
                // emits on successful add (ReturnValue 0)
                expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(
                  clientId,
                  'Added wireless profile unsupportedEncryption'
                )
                expect(devices[clientId].status.Components?.WirelessNetwork).toEqual({
                  Result: 'Success',
                  Details: 'Wireless Configured'
                })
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
    it('should enable OS profile sync.', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        context.amtProfile.wifiConfigs = []
        context.wifiProfileCount = 0
        config.guards = {
          is8021xProfileAssociated: () => false,
          isTrustedRootCertifcateExists: () => true,
          isMSCHAPv2: () => false
        }

        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'SUCCESS_SYNC_ONLY'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('SUCCESS_SYNC_ONLY') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Wireless Only Local Profile Sync Configured')
                expect(devices[clientId].status.Components?.WirelessNetwork).toEqual({
                  Result: 'Success',
                  Mode: 'LocalProfileSync',
                  Details: 'Local Profile Sync Configured'
                })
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('should fail to add wifi profile when not supported by AMT.', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        config.actors!.addWifiConfigs = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        context.wifiProfileName = 'unsupportedEncryption'
        context.wifiProfileCount = 1
        config.guards = {
          is8021xProfileAssociated: () => true,
          isMoreWiFiProfiles: () => false,
          isTrustedRootCertifcateExists: () => true,
          isMSCHAPv2: () => false
        }

        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'ADD_WIFI_SETTINGS',
          'SUCCESS'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to add unsupportedEncryption')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))

    it('should fail and report the detail message with added and failed profiles.', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        config.actors!.addWifiConfigs = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        context.wifiProfileName = 'profile4'
        context.wifiProfileCount = 1
        config.guards = {
          is8021xProfileAssociated: () => true,
          isMoreWiFiProfiles: () => false,
          isTrustedRootCertifcateExists: () => true,
          isMSCHAPv2: () => false
        }

        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'ADD_WIFI_SETTINGS',
          'SUCCESS'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to add profile4')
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
    it('should fail and report the detail message with added and return value 1.', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        config.actors!.addWifiConfigs = fromPromise(
          async ({ input }) =>
            await Promise.resolve({ Envelope: { Body: { AddWiFiSettings_OUTPUT: { ReturnValue: 1 } } } })
        )
        context.wifiProfileName = 'profile5'
        context.wifiProfileCount = 1
        config.guards = {
          is8021xProfileAssociated: () => true,
          isMoreWiFiProfiles: () => false,
          isTrustedRootCertifcateExists: () => true,
          isMSCHAPv2: () => false
        }

        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'ADD_WIFI_SETTINGS',
          'SUCCESS'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Failed to add profile5')
                // no per-profile "Added" emit on failed add (ReturnValue 1) ...
                expect(sendProgressToDeviceSpy).not.toHaveBeenCalledWith(
                  clientId,
                  expect.stringContaining('Added wireless profile')
                )
                // ... a per-profile "Failed to add" emit (with the AMT ReturnValue) is sent instead ...
                expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(
                  clientId,
                  'Failed to add wireless profile profile5 (ReturnValue 1)'
                )
                // ... and the final failure summary is emitted
                expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(
                  clientId,
                  'Wireless network configuration failed: Failed to add profile5'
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
    it('maps a non-zero AddWiFiSettings ReturnValue to a structured failure', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        config.actors!.addWifiConfigs = fromPromise(
          async () => await Promise.resolve({ Envelope: { Body: { AddWiFiSettings_OUTPUT: { ReturnValue: 1 } } } })
        )
        context.wifiProfileName = 'profile6'
        context.wifiProfileCount = 1
        config.guards = {
          is8021xProfileAssociated: () => false,
          isMoreWiFiProfiles: () => false
        }
        const service = createActor(wifiConfiguration.machine.provide(config), { input: context })
        service.subscribe({
          next: (state) => {
            try {
              if (state.matches('SUCCESS')) {
                expect(state.context.failure).toEqual({
                  Code: 'AMT_WIFI_NOT_SUPPORTED',
                  Component: 'WirelessNetwork',
                  Step: 'ADD_WIFI_SETTINGS',
                  Reason: 'Wireless settings are not supported by this device',
                  AmtReturnValue: 1
                })
                expect(devices[clientId].status.Components?.WirelessNetwork).toEqual({
                  Result: 'Failure',
                  Details: 'Failed to add profile6',
                  Code: 'AMT_WIFI_NOT_SUPPORTED',
                  Step: 'ADD_WIFI_SETTINGS',
                  AmtReturnValue: 1,
                  Reason: 'Wireless settings are not supported by this device'
                })
                expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(
                  clientId,
                  'Failed to add wireless profile profile6 (ReturnValue 1)'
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
    it('should fail and report the detail message with added', () =>
      new Promise<void>((resolve, reject) => {
        context.wifiSettings = {
          ElementName: 'Intel(r) AMT Ethernet Port Settings',
          InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
          MACAddress: '00-00-00-00-00-00'
        }
        config.actors!.addWifiSettings = fromPromise(
          async ({ input }) =>
            await Promise.resolve({ Envelope: { Body: { AddWiFiSettings_OUTPUT: { ReturnValue: 0 } } } })
        )
        context.profilesAdded = 'profile1'
        context.wifiProfileName = 'profile2'
        context.wifiProfileCount = 1
        config.guards = {
          is8021xProfileAssociated: () => true,
          isMoreWiFiProfiles: () => false,
          isTrustedRootCertifcateExists: () => true,
          isMSCHAPv2: () => false
        }

        const mockNetworkConfigurationMachine = wifiConfiguration.machine.provide(config)
        const flowStates = [
          'ACTIVATION',
          'PUT_MAX_RETRAN_SETTING',
          'GET_WIFI_PORT_CONFIGURATION_SERVICE',
          'GET_AMT_BOOTCAPABILITIES',
          'PUT_WIFI_PORT_CONFIGURATION_SERVICE',
          'REQUEST_STATE_CHANGE_FOR_WIFI_PORT',
          'GET_WIFI_PROFILE',
          'ENTERPRISE_ASSISTANT_REQUEST',
          'GENERATE_KEY_PAIR',
          'ENUMERATE_PUBLIC_PRIVATE_KEY_PAIR',
          'PULL_PUBLIC_PRIVATE_KEY_PAIR',
          'ENTERPRISE_ASSISTANT_RESPONSE',
          'SIGN_CSR',
          'GET_CERT_FROM_ENTERPRISE_ASSISTANT',
          'ADD_CERTIFICATE',
          'ADD_WIFI_SETTINGS',
          'SUCCESS'
        ]
        const service = createTrackedActor(mockNetworkConfigurationMachine, { input: context })
        service.subscribe({
          next: (state) => {
            try {
              const expectedState: any = flowStates[currentStateIndex++]
              expect(state.matches(expectedState)).toBe(true)
              if (state.matches('SUCCESS') && currentStateIndex === flowStates.length) {
                const status = devices[clientId].status.Network
                expect(status).toEqual('Wired Network Configured. Wireless Configured')
                expect(devices[clientId].status.Components?.WirelessNetwork).toEqual({
                  Result: 'Success',
                  Details: 'Wireless Configured'
                })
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
        service.start()
        service.send({ type: 'WIFICONFIG', clientId } as any)
      }))
  })

  describe('Get profiles', () => {
    test('should get WiFi Profile', async () => {
      const expectedProfile = {
        profileName: 'home',
        authenticationMethod: 4,
        encryptionMethod: 4,
        ssid: 'test',
        pskPassphrase: 'Intel@123',
        linkPolicy: [14, 16]
      }
      const mockDb = {
        wirelessProfiles: {
          getByName: vi.fn()
        }
      }

      wifiConfiguration.dbFactory = {
        getDb: async () => mockDb
      } as any
      wifiConfiguration.configurator.secretsManager = {
        getSecretAtPath: vi.fn().mockResolvedValue({ PSK_PASSPHRASE: 'Intel@123' })
      } as any
      const getByNameSpy = vi.spyOn(mockDb.wirelessProfiles, 'getByName').mockReturnValue(expectedProfile)
      const getPSKPassphraseSpy = vi
        .spyOn(wifiConfiguration.configurator.secretsManager, 'getSecretAtPath')
        .mockImplementation(async () => ({ PSK_PASSPHRASE: 'Intel@123' }))

      await wifiConfiguration.getWifiProfile({ input: context })
      expect(context.wifiProfile).toBe(expectedProfile)
      expect(getPSKPassphraseSpy).toHaveBeenCalled()
      expect(getByNameSpy).toHaveBeenCalled()
    })

    test('should get WiFi Profile and associated 8021x profile', async () => {
      const expectedProfile = {
        profileName: 'office',
        authenticationMethod: 4,
        encryptionMethod: 4,
        ssid: 'firstfloor',
        ieee8021xProfileName: 'test',
        linkPolicy: [14, 16]
      }
      const ieee8021xProfile = { profileName: 'test', authenticationProtocol: 0 }
      const mockDb = {
        wirelessProfiles: {
          getByName: vi.fn()
        },
        ieee8021xProfiles: {
          getByName: vi.fn()
        }
      }

      wifiConfiguration.dbFactory = {
        getDb: async () => mockDb
      } as any
      wifiConfiguration.configurator.secretsManager = {
        getSecretAtPath: vi.fn().mockResolvedValue({ PSK_PASSPHRASE: 'Intel@123' })
      } as any
      const getByNameSpy = vi.spyOn(mockDb.wirelessProfiles, 'getByName').mockReturnValue(expectedProfile)
      const getIEEE8021xProfileByNameSpy = vi
        .spyOn(mockDb.ieee8021xProfiles, 'getByName')
        .mockReturnValue(ieee8021xProfile)
      const getPSKPassphraseSpy = vi
        .spyOn(wifiConfiguration.configurator.secretsManager, 'getSecretAtPath')
        .mockImplementation(async () => ({ PSK_PASSPHRASE: 'Intel@123' }))

      await wifiConfiguration.getWifiProfile({ input: context })
      expect(context.wifiProfile).toBe(expectedProfile)
      expect(getPSKPassphraseSpy).toHaveBeenCalled()
      expect(getByNameSpy).toHaveBeenCalled()
      expect(getIEEE8021xProfileByNameSpy).toHaveBeenCalled()
    })
  })

  describe('Wi-Fi passphrase source', () => {
    const pskProfile = (overrides: Record<string, unknown> = {}): any => ({
      profileName: 'home',
      authenticationMethod: 6,
      encryptionMethod: 4,
      ssid: 'test',
      pskPassphrase: 'row-passphrase',
      linkPolicy: [14, 16],
      tenantId: '',
      ...overrides
    })
    let getByName: ReturnType<typeof vi.fn>
    let getSecretAtPath: ReturnType<typeof vi.fn>

    beforeEach(() => {
      getByName = vi.fn()
      getSecretAtPath = vi.fn().mockResolvedValue({ PSK_PASSPHRASE: 'vault-passphrase' })
      wifiConfiguration.dbFactory = {
        getDb: async () => ({ wirelessProfiles: { getByName }, ieee8021xProfiles: { getByName: vi.fn() } })
      } as any
      wifiConfiguration.configurator.secretsManager = { getSecretAtPath } as any
    })
    afterEach(() => {
      Environment.Config = rpsConfig
    })

    test('reads the passphrase from Wireless/<name> with console_mode off, passing the tenant on', async () => {
      Environment.Config = { ...rpsConfig, console_mode: false }
      getByName.mockResolvedValue(pskProfile({ pskPassphrase: undefined, tenantId: 't1' }))
      await wifiConfiguration.getWifiProfile({ input: context })
      expect(getSecretAtPath).toHaveBeenCalledWith('Wireless/home', 't1')
      expect(context.wifiProfile.pskPassphrase).toBe('vault-passphrase')
    })

    // The console provider answers the decrypted passphrase, null for 802.1x, and fails for a PSK config without
    // one (src/secrets/console/index.test.ts); the row's passphrase column (ciphertext) is always replaced.
    describe('with console_mode on', () => {
      let quietErrors: ReturnType<typeof vi.spyOn> | undefined
      beforeEach(() => {
        Environment.Config = { ...rpsConfig, console_mode: true }
      })
      afterEach(() => {
        quietErrors?.mockRestore()
        quietErrors = undefined
      })

      test("reads the passphrase through the secrets provider with the wireless config's tenant", async () => {
        getByName.mockResolvedValue(pskProfile({ pskPassphrase: 'row-ciphertext', tenantId: 't1' }))
        await wifiConfiguration.getWifiProfile({ input: context })
        expect(getSecretAtPath).toHaveBeenCalledWith('Wireless/home', 't1')
        expect(context.wifiProfile.pskPassphrase).toBe('vault-passphrase')
      })

      test.each([5, 7])('takes no passphrase for 802.1x authentication method %d', async (authenticationMethod) => {
        getSecretAtPath.mockResolvedValue({ PSK_PASSPHRASE: null })
        getByName.mockResolvedValue(
          pskProfile({ authenticationMethod, pskPassphrase: 'row-ciphertext', ieee8021xProfileName: 'test' })
        )
        await wifiConfiguration.getWifiProfile({ input: context })
        expect(context.wifiProfile.pskPassphrase).toBeNull()
      })

      test.each([
        ['no PSK passphrase', new RPSError('Wireless profile home has no PSK passphrase in the Console database')],
        ['a passphrase that does not decrypt', new ConsoleDecryptError()]
      ])(
        'never sends a passphrase to AMT when the provider fails for %s',
        (_name, failure) =>
          new Promise<void>((resolve, reject) => {
            // The FAILED state logs the structured failure; keep that expected line out of the test output.
            quietErrors = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
            getByName.mockResolvedValue(pskProfile({ pskPassphrase: 'row-ciphertext' }))
            getSecretAtPath.mockRejectedValue(failure)
            const addWiFiSettingsSpy = vi.spyOn(context.amt.WiFiPortConfigurationService, 'AddWiFiSettings')
            config.guards!.is8021xProfileAssociated = () => false
            config.actors!.getWifiProfile = fromPromise(
              async ({ input }) => await wifiConfiguration.getWifiProfile({ input: input as any })
            )
            config.actors!.addWifiConfigs = fromPromise(
              async ({ input }) => await wifiConfiguration.addWifiConfigs({ input: input as any })
            )
            const service = createTrackedActor(wifiConfiguration.machine.provide(config), { input: context })
            service.subscribe({
              next: (state) => {
                if (!state.matches('FAILED')) return
                try {
                  expect(addWiFiSettingsSpy).not.toHaveBeenCalled()
                  expect(devices[clientId].status.Components?.WirelessNetwork).toMatchObject({
                    Result: 'Failure',
                    Step: 'GET_WIFI_PROFILE'
                  })
                  resolve()
                } catch (err) {
                  reject(err)
                }
              },
              error: (err) => {
                reject(err)
              }
            })
            service.start()
            service.send({ type: 'WIFICONFIG', clientId } as any)
          })
      )

      // m2: the wireless row is gone for this tenant by the time the real console provider reads it. The step
      // must fail; the row's ciphertext read a moment before must never reach an AddWiFiSettings message.
      test('fails the step and builds no AddWiFiSettings message when the provider finds no row', () =>
        new Promise<void>((resolve, reject) => {
          quietErrors = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
          const getDb = vi.spyOn(DbCreatorFactory.prototype, 'getDb').mockResolvedValue({
            wirelessProfiles: { getByName: async () => null }
          } as any)
          wifiConfiguration.configurator.secretsManager = new ConsoleSecretManagerService(new Logger('test'))
          getByName.mockResolvedValue(pskProfile({ pskPassphrase: 'row-ciphertext', tenantId: 't1' }))
          const addWiFiSettingsSpy = vi
            .spyOn(context.amt.WiFiPortConfigurationService, 'AddWiFiSettings')
            .mockImplementation((settings: any) => {
              reject(new Error(`AddWiFiSettings was built with passphrase ${settings?.PSKPassPhrase}`))
              return ''
            })
          config.guards!.is8021xProfileAssociated = () => false
          config.actors!.getWifiProfile = fromPromise(
            async ({ input }) => await wifiConfiguration.getWifiProfile({ input: input as any })
          )
          config.actors!.addWifiConfigs = fromPromise(
            async ({ input }) => await wifiConfiguration.addWifiConfigs({ input: input as any })
          )
          const service = createTrackedActor(wifiConfiguration.machine.provide(config), { input: context })
          service.subscribe({
            next: (state) => {
              if (!state.matches('FAILED')) return
              try {
                expect(addWiFiSettingsSpy).not.toHaveBeenCalled()
                expect(devices[clientId].status.Components?.WirelessNetwork).toMatchObject({
                  Result: 'Failure',
                  Step: 'GET_WIFI_PROFILE'
                })
                resolve()
              } catch (err) {
                reject(err)
              } finally {
                getDb.mockRestore()
              }
            },
            error: (err) => {
              reject(err)
            }
          })
          service.start()
          service.send({ type: 'WIFICONFIG', clientId } as any)
        }))
    })
  })

  describe('WiFi Port Configuration Service', () => {
    test('should get WiFi Port Configuration Service', async () => {
      const WiFiPortConfigurationServiceSpy = vi
        .spyOn(context.amt.WiFiPortConfigurationService, 'Get')
        .mockReturnValue('done')
      await wifiConfiguration.getWifiPortConfigurationService({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
      expect(WiFiPortConfigurationServiceSpy).toHaveBeenCalled()
    })
    test('should return WiFi Profiles', async () => {
      context.message = {
        Envelope: {
          Header: {},
          Body: { AMT_WiFiPortConfigurationService: { localProfileSynchronizationEnabled: 1 } }
        }
      }
      const WiFiPortConfigurationServiceSpy = vi
        .spyOn(context.amt.WiFiPortConfigurationService, 'Put')
        .mockReturnValue('done')
      await wifiConfiguration.putWifiPortConfigurationService({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
      expect(WiFiPortConfigurationServiceSpy).toHaveBeenCalled()
    })
    it('should add WiFi settings to AMT', async () => {
      context.wifiProfileCount = 0
      context.wifiProfile = {
        profileName: 'home',
        authenticationMethod: 6,
        encryptionMethod: 3,
        ssid: 'my-home',
        Priority: 0
      }
      context.addTrustedRootCertResponse = {
        AddTrustedRootCertificate_OUTPUT: {
          CreatedCertificate: {
            ReferenceParameters: {
              SelectorSet: { Selector: { _: 'test-root-cert' } }
            }
          }
        }
      }
      const addWiFiSettingsSpy = vi
        .spyOn(context.amt.WiFiPortConfigurationService, 'AddWiFiSettings')
        .mockReturnValue('done')
      await wifiConfiguration.addWifiConfigs({ input: context })
      expect(addWiFiSettingsSpy).toHaveBeenCalledTimes(1)
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it('should add WiFi settings with 802.1x config to AMT', async () => {
      context.eaResponse = {
        username: 'test-username'
      }
      context.wifiProfileCount = 0
      context.wifiProfile = {
        profileName: 'test-profile',
        authenticationMethod: 5,
        encryptionMethod: 3,
        ssid: 'test-ssid',
        priority: 1,
        ieee8021xProfileName: 'test-profile',
        ieee8021xProfileObject: {
          profileName: 'test-profile',
          authenticationProtocol: 0
        }
      }
      context.addTrustedRootCertResponse = {
        AddTrustedRootCertificate_OUTPUT: {
          CreatedCertificate: {
            ReferenceParameters: {
              SelectorSet: { Selector: { _: 'tesrt-root-cert' } }
            }
          }
        }
      }
      context.addCertResponse = {
        AddCertificate_OUTPUT: {
          CreatedCertificate: {
            ReferenceParameters: {
              SelectorSet: { Selector: { _: 'test-client-cert' } }
            }
          }
        }
      }
      const addWiFiSettingsSpy = vi
        .spyOn(context.amt.WiFiPortConfigurationService, 'AddWiFiSettings')
        .mockReturnValue('done')
      await wifiConfiguration.addWifiConfigs({ input: context })
      expect(addWiFiSettingsSpy).toHaveBeenCalledTimes(1)
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it('should put WiFi Port Configuration Service without modifying UEFIWiFiProfileShareEnabled when UEFIWiFiCoExistenceAndProfileShare is false', async () => {
      context.message = {
        Envelope: {
          Header: {},
          Body: {
            AMT_WiFiPortConfigurationService: {
              localProfileSynchronizationEnabled: 0,
              UEFIWiFiProfileShareEnabled: 0
            }
          }
        }
      }
      context.bootCapabilitiesResponse = {
        AMT_BootCapabilities: {
          UEFIWiFiCoExistenceAndProfileShare: false
        }
      }
      const WiFiPortConfigurationServiceSpy = vi
        .spyOn(context.amt.WiFiPortConfigurationService, 'Put')
        .mockReturnValue('done')
      await wifiConfiguration.putWifiPortConfigurationService({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
      expect(WiFiPortConfigurationServiceSpy).toHaveBeenCalledWith({
        localProfileSynchronizationEnabled: 3,
        UEFIWiFiProfileShareEnabled: 0
      })
    })
    it('should put WiFi Port Configuration Service without UEFIWiFiProfileShareEnabled when UEFIWiFiCoExistenceAndProfileShare is unavailable', async () => {
      context.message = {
        Envelope: {
          Header: {},
          Body: {
            AMT_WiFiPortConfigurationService: {
              localProfileSynchronizationEnabled: 0
            }
          }
        }
      }
      context.bootCapabilitiesResponse = {
        AMT_BootCapabilities: {}
      }
      context.uefiWifiSyncEnabled = true
      const WiFiPortConfigurationServiceSpy = vi
        .spyOn(context.amt.WiFiPortConfigurationService, 'Put')
        .mockReturnValue('done')
      await wifiConfiguration.putWifiPortConfigurationService({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
      expect(WiFiPortConfigurationServiceSpy).toHaveBeenCalledWith({
        localProfileSynchronizationEnabled: 3
      })
    })
  })

  describe('CIM WiFi Port', () => {
    test('should update wifi port', async () => {
      const wifiPortSpy = vi.spyOn(context.cim.WiFiPort, 'RequestStateChange').mockReturnValue('done')
      await wifiConfiguration.updateWifiPort({ input: context })
      expect(wifiPortSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
  })

  describe('certificates', () => {
    it('should generate a key pair', async () => {
      context.amt = { PublicKeyManagementService: { GenerateKeyPair: vi.fn<any>().mockResolvedValue({}) } }
      await wifiConfiguration.generateKeyPair({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send a message to pull public private key pairs', async () => {
      context.amt = { PublicPrivateKeyPair: { Pull: vi.fn<any>().mockResolvedValue({}) } }
      context.message = { Envelope: { Body: { EnumeratorResponse: { EnumeratorContext: 'abc' } } } }
      await wifiConfiguration.pullPublicPrivateKeyPair({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send a message to get enumerate public private key pairs', async () => {
      context.message = {
        Envelope: {
          Body: {
            GenerateKeyPair_OUTPUT: { KeyPair: { ReferenceParameters: { SelectorSet: { Selector: { _: 'xyz' } } } } }
          }
        }
      }
      context.amt = { PublicPrivateKeyPair: { Enumerate: vi.fn<any>().mockResolvedValue({}) } }
      await wifiConfiguration.enumeratePublicPrivateKeyPair({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should addCertificate', async () => {
      const event: WiFiConfigEvent = {
        type: 'WIFICONFIG',
        clientId: clientId as string,
        output: {
          response: ''
        }
      }
      context.message = { Envelope: { Body: { PullResponse: { Items: { AMT_PublicPrivateKeyPair: {} } } } } }
      await wifiConfiguration.addCertificate({ input: { context, event } })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send a WSMan call to add radius server root cert', async () => {
      context.message = { Envelope: { Body: 'abcd' } }
      context.eaResponse = { rootcert: '1234' }
      await wifiConfiguration.addRadiusServerRootCertificate({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send a message to sign CSR', async () => {
      context.amt = { PublicKeyManagementService: { GeneratePKCS10RequestEx: vi.fn<any>().mockResolvedValue({}) } }
      context.message = { response: { csr: 'abc' } }
      await wifiConfiguration.signCSR({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should putMaxRetranSetting, DHCPEnabled is set to true', async () => {
      context.wifiSettings = {
        ConsoleTcpMaxRetransmissions: 5,
        DHCPEnabled: true,
        DefaultGateway: '192.168.1.1',
        ElementName: 'Intel(r) AMT Ethernet Port Settings',
        IPAddress: '192.168.1.139',
        InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
        LinkControl: 2,
        LinkIsUp: true,
        LinkPolicy: [
          1,
          14,
          16
        ],
        LinkPreference: 2,
        MACAddress: 'a4-bb-6d-89-52-e4',
        PhysicalConnectionType: 3,
        PrimaryDNS: '192.168.1.1',
        SecondaryDNS: '192.168.1.2',
        SharedMAC: true,
        SubnetMask: '255.255.255.0',
        WLANLinkProtectionLevel: 1
      }
      const ethernetPortSettingsSpy = vi
        .spyOn(context.amt.EthernetPortSettings, 'Put')
        .mockImplementation(() => 'abcdef')
      await wifiConfiguration.putMaxRetranSetting({ input: context })
      expect(ethernetPortSettingsSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should putMaxRetranSetting, DHCPEnabled is set to false', async () => {
      context.wifiSettings = {
        ConsoleTcpMaxRetransmissions: 5,
        DHCPEnabled: false,
        DefaultGateway: '192.168.1.1',
        ElementName: 'Intel(r) AMT Ethernet Port Settings',
        IPAddress: '192.168.1.139',
        InstanceID: 'Intel(r) AMT Ethernet Port Settings 1',
        LinkControl: 2,
        LinkIsUp: true,
        LinkPolicy: [
          1,
          14,
          16
        ],
        LinkPreference: 2,
        MACAddress: 'a4-bb-6d-89-52-e4',
        PhysicalConnectionType: 3,
        PrimaryDNS: '192.168.1.1',
        SecondaryDNS: '192.168.1.2',
        SharedMAC: true,
        SubnetMask: '255.255.255.0',
        WLANLinkProtectionLevel: 1
      }
      const ethernetPortSettingsSpy = vi
        .spyOn(context.amt.EthernetPortSettings, 'Put')
        .mockImplementation(() => 'abcdef')
      await wifiConfiguration.putMaxRetranSetting({ input: context })
      expect(ethernetPortSettingsSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should fail putMaxRetranSetting if DHCPEnabled is false and missing ip address or subnetmask', async () => {
      context.amtProfile.dhcpEnabled = false
      context.amtProfile.ipSyncEnabled = false
      context.wifiSettings = {
        DHCPEnabled: false,
        DefaultGateway: '',
        IPAddress: '',
        SubnetMask: ''
      }
      await expect(wifiConfiguration.putMaxRetranSetting({ input: context })).rejects.toThrow()
      context.wifiSettings = {
        DHCPEnabled: false,
        DefaultGateway: '',
        IPAddress: '192.168.1.100',
        SubnetMask: ''
      }
      await expect(wifiConfiguration.putMaxRetranSetting({ input: context })).rejects.toThrow()
    })
  })
})
