/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { AMT, CIM, IPS } from '@device-management-toolkit/wsman-messages'
import { randomUUID, X509Certificate } from 'node:crypto'
// import { devices } from '../WebSocketListener.js'
import { devices } from '../devices.js'
import { Environment } from '../utils/Environment.js'
import { config } from '../test/helper/Config.js'
import { NodeForge } from '../NodeForge.js'
import { CertManager } from '../certManager.js'
import { AmtChainVerificationError } from '../TLSTunnelManager.js'
import Logger from '../Logger.js'
import { PasswordHelper } from '../utils/PasswordHelper.js'
import { SignatureHelper } from '../utils/SignatureHelper.js'
import { ProfileManager } from '../ProfileManager.js'
import { ClientAction } from '../models/RCS.Config.js'
import { HttpHandler } from '../HttpHandler.js'
import ClientResponseMsg from '../utils/ClientResponseMsg.js'
import { type MachineImplementationsSimplified, createActor, fromPromise, getNextSnapshot } from 'xstate'
import { AMTUserName, GATEWAY_TIMEOUT_ERROR } from '../utils/constants.js'
import got from 'got'
import { runMachineSegment } from '../test/helper/xstate.js'

import { vi, type MockInstance } from 'vitest'
import {
  ClientDisconnectedError,
  HttpResponseError,
  coalesceMessage,
  isDigestRealmValid,
  returnValueOf
} from './common.js'
import {
  DeviceSecretWriteError,
  type ActivationEvent,
  type ActivationContext as ActivationContextType,
  type Activation as ActivationType
} from './activation.js'

const invokeWsmanCallSpy = vi.hoisted(() => vi.fn<any>())
const sendProgressToDeviceSpy = vi.hoisted(() => vi.fn<any>())
vi.mock('./common.js', async () => {
  const actual = await vi.importActual<typeof import('./common.js')>('./common.js')
  const { HttpResponseError, coalesceMessage, isDigestRealmValid } = actual
  return {
    invokeWsmanCall: invokeWsmanCallSpy,
    invokeEnterpriseAssistantCall: vi.fn(),
    processTLSTunnelResponse: vi.fn(),
    sendProgressToDevice: sendProgressToDeviceSpy,
    recordComponentResult: actual.recordComponentResult,
    deriveControlMode: actual.deriveControlMode,
    finalizeComponentResults: actual.finalizeComponentResults,
    applicableComponents: actual.applicableComponents,
    componentFailureResult: actual.componentFailureResult,
    resolveStatusError: actual.resolveStatusError,
    reportProvisioningFailure: actual.reportProvisioningFailure,
    failAt: actual.failAt,
    returnValueOf: actual.returnValueOf,
    buildFailure: actual.buildFailure,

    stepFailure: actual.stepFailure,

    failureAfterErrorMachine: actual.failureAfterErrorMachine,

    messageAfterErrorMachine: actual.messageAfterErrorMachine,
    requireConnectedClient: actual.requireConnectedClient,
    mpsRequest: actual.mpsRequest,
    ClientDisconnectedError: actual.ClientDisconnectedError,
    sleepWhileConnected: actual.sleepWhileConnected,
    HttpResponseError,
    isDigestRealmValid,
    coalesceMessage
  }
})
vi.mock('../Configurator.js', () => ({
  Configurator: function () {
    return {
      ready: Promise.resolve(),
      profileManager: {
        getAmtProfile: async () => null,
        getAmtPassword: async () => null,
        getMEBxPassword: async () => null
      },
      domainCredentialManager: {
        getProvisioningCert: async () => null
      },
      secretsManager: {
        getSecretAtPath: async () => null,
        writeSecretWithObject: async () => true
      }
    }
  }
}))
vi.mock('../factories/DbCreatorFactory.js', () => ({
  DbCreatorFactory: function () {
    return {
      getDb: async () => ({ domains: {}, profiles: {} })
    }
  }
}))
const { Activation } = await import('./activation.js')
const { TLSTunnelManager } = await import('../TLSTunnelManager.js')

vi.mock('got')
const clientId = randomUUID()
const timeSyncInputSpy = vi.fn()
const timeSyncActorMock = fromPromise(async ({ input }) => {
  timeSyncInputSpy((input as { lmsInstalled?: boolean }).lmsInstalled)
  return { status: 'success' }
})
Environment.Config = config
const rpsConfig = config
describe('Activation State Machine', () => {
  let activation: ActivationType
  let context: ActivationContextType
  let responseMessageSpy: MockInstance
  let sendSpy: MockInstance
  let signStringSpy: MockInstance
  let getPasswordSpy: MockInstance
  let gotSpy: MockInstance
  let config: MachineImplementationsSimplified<ActivationContextType, ActivationEvent>
  let currentStateIndex: number
  const cert =
    'MIIPHwIBAzCCDtUGCSqGSIb3DQEHAaCCDsYEgg7CMIIOvjCCCTIGCSqGSIb3DQEHBqCCCSMwggkfAgEAMIIJGAYJKoZIhvcNAQcBMFcGCSqGSIb3DQEFDTBKMCkGCSqGSIb3DQEFDDAcBAiez5X6uaJNRwICCAAwDAYIKoZIhvcNAgkFADAdBglghkgBZQMEASoEEFxT8M8aNmQ21VBJmNP10/mAggiwRGvio668bHHlIDpETQmJHvzEYnF3ou1Z5JkK8RCAdXbD5rkJuoQ6mzEZeyjtE2i4X0RMqVVZ+lfYUMoEysMxjccN87xGfrNvkM4En18E0xnxEcxINQmdRiqB8EniQnaLIdN4Mo7XHH0L3eqbA5ikYzDD3Do4OiGWLIMX5OCJHapR74pOcOglrcVL+QJ2blDBpIzFstgY15DYf7sxEiQPRwlccqaB0FjSxbaz9pZdE8U/dddgReJOTggB+dF5KwkntHF/CAmgAwwaORlRiA13RTRJGcuhjZ+bV9z/WmEfGqEvxAHqfgwXIoNvEpDWO/UEuuf+0Aq0uLLEebtkxfF0LHY+2Pnmw+KB9ECQdMv9GlX8LtTEGJZ8r+KquKjUcC1VNFbrCuoQxmaFNvtcpHDUcmfIzvRFWD5k56lBM+XzPVTysRoi3bmoJ134N+1XAAy8/OkJb8XMeqtJ9jTXdBdNGmhoO53huh6mP+X3tFMHGsWgFt5KAOB/IqnnYwT6gcnHRZYf59Zp9mKLSFE6IvPpkVSqOQJ3YOc6m99E3y4A/FBM0NibglfIKzbHc038NyXltv0X6oR+agDOR0pp7Zn3II0yOjFy//4ot4/Iojnz9F4Lc4ao3pnTOAU1/Osq3UQgtOlabantMfyXuTZb1RGTq52dBpsEbDq8xspIv6lONoH84ZEYDp7lj0N8nkrsH77AWNXwghUV8u3Ejd5dKUci61t5zfbHIsBiPw7aDuCkNA04xSaOKtJxofwe9d/hjmhMXT67gLK7KM4SquHyLUubqWFD3jWXmGkfKRzI+nF+pgC5HV2G85FwdxoqW7ffZ2gLayyaktpE4ncNMdUIOCCzVI3zX4JpUSoz9kJdWx68qKoxYS/UZHdRwVjtPcW8geAbriDIw3oDlAwKaPyyng7fuTQLKpRygDHuIwrCxnrNpzoxMuXkJ140bwOlSsWjjyTX5LZEcbSP6Y426wDYB60nhz3D+ACmrIL0NPGQF1R0OW72uOBCT2CYniDdr0QoexR/4B0LbS7GtPqMyx0LnIWEn1NmhELvW7GfoOOdo8K8cb927vrO9N+zCNcXdTCaM1XuJvS7uLjdREfkFvQ8FXUSf53p0Uu/nynKNzRDHeXuVDv3xaxYvNvlrGZDwgzKVclQrMUoawPyQMxgRniH0UUecx5aHz75RomL0o6NnhbbgPtW1IjsCtRloM+vqYeX/+llq99M/l1YtlGj9IdtmMYXUtvLP0Vv7Me0ro5UwUaZ1TxvdOvDAYzrpN4voaysGLdDG0c2y5+ZjxLYPp01P4IaEd6JHmjVr8IckaSEY9uTz6y3sQg7o2MLWrcRa8SJoK8p6jzGFTXo5DCSMm8CSkHT4yJP3t1Mqisxa98QY5wgJkbfGxBfhDqq0DevtcOxcsqpOhbzOdRYFLiJ0p5sm7zHsDm4cteZys3LgpPRJVeLSfn7SKg/FRWhvrvy5gf1JvqU00LHkDjXN5Fvz0YAI5mdq29iuG8VzAGv4bU8UD+JF+UWdyQS20NRPmbrmw8G1kUo6K1A0m3BciTDyH8siMcZybl2VtWwzN8JoKWpDhYLNTH2+RForqMiQ30EBPz644BVwJS48Pf4h6acZGKTK4x3ro807O8bOJup18QDJIuNmzCxW0exEYs0x20xc8yDFtN/OM4m5x9ob96SpB8hVRmQ0KtYpMuI5AeoyraONRSuR6QUzcE+Xh9sIVajlQUPPpnl4tsDo7cfJeDD/9USna11dLIBIEVdYRrVM7YsBSib4L0RrzJxEBUHt9AWlvX37IO8OCChg2iQ521cI6kaBJR2Z7rLNBM+eRkyhhn9c239hBwgYignB1VRzcPE7KhFZkejz9+VZ9twU2N+1b8H8yldCiC8Mq2/0QFIfluUi1gxTKao4fj7sSUpcy5yl7Am/ra9lLsyrg9OK+FquiyYpwRoadkEiZd30lNyzE7nPBPNxEuAFrCyqb0HASj4lYThlG6qilqM1RgOF9UIyv+y+H/1STFcVXEk61bMoPaa1lb5Dp3tUfSgjEyGrwCjaa//zgC2SkCsataK81/vqBpbPDyf7zOukQH1JNrdY1Y5d+tFjME715MaZc1oTAnbCBAX/GfDC48E98cXYcBn3ZIKe2YHDBAB1dcYj93QApaLt1HO7pHax9zc5JYn4FP+gWZrtCrIF6q2+/P/oR2e7qm+FQtsEXdrMKjpeC4hJTxzMlgF1hutFKDWp128LWD4A4ldocN0bUGDqbVjWypb5jeFuUBnv68tr2/Vnc6z3l2XOXOZGn4DVRJThqtY6vhfixCScg9QX5HhLcoRD19wSHEpbnlWeQEUA+fnYdaI8zCV1A+BmLHUH5gMeIKVqv+pZqTqqFYCcOcEAYxzg3eUWoSY8Toz5lnb+XObbyzLrSECX2/mCzkM1MIObxy7ZUdgDfM9Q18JQs/eA2ZymNENdWcWL4UgzWj0U/Wh13LEFidr+VcmaQSJRR6ybxW2uSP28olVfslWwRYloq/ujQGzgqcN62Nhi4j+wIEiFmLirOy9scuNuKKo+9zDCrT7+YyLxakKg4p87K4lPqcckteAA/lPuWnZ8fT9O8XK9wHXrDUb6KVDmmS4VdR1U5Jy/Za+ghveVHxYKoRi3Xehcnjgblv/m7t4Z+UxwUT9XMEDJPJfu1De/YbnxpGkZIFlRae7C0bgAKwFi+0a/P1ZpPgIbBEsJANM3JTmuylm45Vv20+Pot+BC9pcKl+MCNPdgQx6bJhPJ/fBAVMVg4LjLOQPjRrUbkA6qUc9ph5eVYpVDf1VEAKRvheokuxEM7ZAXFZcctqWQKf3LyFn4egdFHYaBxxUHgbss8YO0iHXTKlmlKgNobvsphG50FJB6qp2Et3l+lIrjy0QrpYvwcIqcAUiOFwCGxRAnoR/AADJNJ7EuiI4wishfaD9ulep1n8IcRUVtjB3yrbGFx6D1tBpf0w68eRJvhouUzCCBYQGCSqGSIb3DQEHAaCCBXUEggVxMIIFbTCCBWkGCyqGSIb3DQEMCgECoIIFMTCCBS0wVwYJKoZIhvcNAQUNMEowKQYJKoZIhvcNAQUMMBwECCYPMxEm1ltGAgIIADAMBggqhkiG9w0CCQUAMB0GCWCGSAFlAwQBKgQQ/T9ulY2vAA9dow6ejwOW+QSCBNBqWB0CH2Nsj9QGrtmhBXXZeioN7mJlJJEHLxHwd5yPNdWvzcHq2s2cZqYmBuDMfNJ+0UtVFWsSc85U/kwoq2X9hL4ZTrVYManLr4jROcajMZoWW3rejQssrMjEl9kbZSOkLB9MDtOF8xIdQ811V4XasfxEEhHTkjTXQ5UElsDZmT2t10G8f69xbW6muh3KDSAJBGyLHezSjYKdSZASiqjBDPo68vFyZySKXhhDm0feC9gmLoxU93cVaoPwpwgYGpAvntTX/1gvuh/hhX3zm/fgznXrd+sRjnj1kh1OdjF1K7Dv+XG10rufebsUWH16Q6Li4rmhQCiH0ao3Cnd1IVqRmVjm26Q7VIgNpCcYqwi1+d8QoI2ZAzs/WnIa27uKlXIpXKuHvKkY6ZSeSc8Ujf2oPlCkiG7h47z8uKRP0x/Cp8cqrQLuAczwAA07sSrj1sCUuaYZ/I4jdK83f1LQoZ5QrWlT+lAC+mDaWrA/U3w60xASMtnyVsphOB6xqN2Gk1ccIos107gGhfGBAk23FNfjeq7UdYzzwKl4mecpFTwaLHWghjo++BYaF/yi9mU5npYkvt9RQktoEy4rQ+klrYREq6/oTkBo6X7MRcU4FXWuk4RdTnd/gkoLH7xmgst+A47S7NlcAGZvYEWA/4HsvNkG3/fYTUpHmr68Wbawj5ptN23Dkcm1oSX3jxQrk48umGpKOHomGkswKVm7RiPBBqlO2I6wFBbmSAqsvdDd1NHYGei2VdWiZ3UPBJYPaPqQOlroZqkLn3juuJTI4AO/vJ5LMPwOWEFMoHVqUZEHXDDqFoAAjkoLLSgflhG6+G5911K3sNja648RLRu8pys6gTMF+0S9ZKgeqbH/SJ8zCxU1EXt3KjdoLiwioNtv2V2Tp3oRfsPlfKfl7i4t0PZMENwEnVNQavCT7KZ34ibpFqYGcPkIUgHGbr/AikTQgXMeMfCrV/MWs0wWEmWwqD8vtcwGSo2k3dT83RbzuKSKNMsW1WLN0b+bdYZAYh7oDce4rehbGWFtrMxMSl2L7focRac4Ns7hpd+Ac/q841kescsMAtFPeJcxMans8nTylfhiB+1+e2Sikydy6+ZLT96GZLLDm3uSEwkxgNHtB2eAkv6dPk83rpN1DjLsj8pUu4eh6CuqwqohuILJCyQMDr/7V+wucSHeAqEx2RJx8o9cx7gkfCNnqCt9/UW96bbnnlLpYuUou5R6QyWMxqTSp+s8EgBtXNLaKcjt0gjmEhieAl55LmZn0ePxSJjYyF3AYO1tvxT4wWrLdiAA/Kj7mZcOdpisdjzIJdt9JgMjdmuCiJPvrujcj4rpEyhsBgDTe39eSEWe86yxsUewnacMClv/gmk/8p5sssyjETIEgSiGJxXG3DUcqlJ2nXFlgMojU9XEXir02GlxGzm1QE6USIJZ2d4HT0TAEq8qGssLoWQ+FKGHmbc9Qmm6Own0T6YVAzTJ+llj2dosTo5PT1pM06VyEgVcaREM2PLBZYju0NpRs14hYyQ24039URFa5pmnaYvcQvv3c3U/zlnAKgO6Cpyo3aby+Zrk9z6534YVIgPjNMF7Wp3MYchH+pxSA4ju8ItvGZhy4hof123yxf8Yh4LE5HjvTfG0h9gHqJRAoUH7k8PG1jElMCMGCSqGSIb3DQEJFTEWBBQQ121XP0QcupPfyzRfFXFWVYQnPjBBMDEwDQYJYIZIAWUDBAIBBQAEIG7DUtDht1xHJ77sCWv/Gu/2n+Ecv5Zfl3TTSYF5VzlfBAhEnK6i8ASSZwICCAA='

  beforeEach(() => {
    activation = new Activation()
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
            'eb04cf5eb1f39afa762f2bb120f296cba520c1b97db1589565b81cb9a17b7244',
            '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c'
          ],
          sku: '16392',
          uuid: '4bac9510-04a6-4321-bae2-d45ddf07b684',
          username: '$$OsAdmin',
          client: 'PPC',
          profile: 'profile1',
          digestRealm: 'Digest:A3829B3827DE4D33D4449B366831FD01',
          action: ClientAction.ADMINCTLMODE,
          ipConfiguration: { ipAddress: '' },
          hostnameInfo: { dnsSuffixOS: '' },
          lmsInstalled: true
        }
      },
      ciraconfig: {},
      network: {},
      status: {},
      activationStatus: false,
      connectionParams: {
        guid: '4c4c4544-004b-4210-8033-b6c04f504633',
        port: 16992,
        digestChallenge: {},
        username: 'admin',
        password: 'P@ssw0rd'
      },
      amtPassword: 'testAMTpw',
      uuid: '4c4c4544-004b-4210-8033-b6c04f504633',
      messageId: 1,
      certObj: {} as any
    } as any
    context = {
      httpHandler: new HttpHandler(),
      profile: {
        profileName: 'acm',
        amtPassword: 'Intel123!',
        mebxPassword: 'Intel123!',
        activation: 'acmactivate',
        tags: ['acm'],
        dhcpEnabled: true,
        tenantId: ''
      } as any,
      amtDomain: {
        profileName: 'vpro',
        domainSuffix: 'vprodemo.com',
        provisioningCert: cert,
        provisioningCertStorageFormat: 'raw',
        provisioningCertPassword: 'P@ssw0rd',
        expirationDate: new Date(),
        tenantId: ''
      },
      generalSettings: {},
      tenantId: '',
      canActivate: true,
      tlsCCMComplete: false,
      tlsACMComplete: false,
      tlsTunnelCCMComplete: false,
      message: '',
      clientId,
      xmlMessage: '',
      status: 'success',
      errorMessage: '',
      targetAfterError: '',
      amt: new AMT.Messages(),
      ips: new IPS.Messages(),
      cim: new CIM.Messages(),
      certChainPfx: null,
      friendlyName: null,
      tlsNeedsProvisioning: false
    }

    getPasswordSpy = vi.spyOn(activation, 'getPassword').mockResolvedValue('abcdef')
    responseMessageSpy = vi.spyOn(ClientResponseMsg, 'get').mockReturnValue({} as any)
    sendSpy = vi.spyOn(devices[clientId].ClientSocket, 'send').mockReturnValue()
    signStringSpy = vi.spyOn(activation.signatureHelper, 'signString').mockReturnValue('abcdef')
    currentStateIndex = 0
    config = {
      actors: {
        getAMTProfile: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              clientId,
              profile: { profileName: 'ccm', activation: 'ccmactivate', amtPassword: 'Intel123!' }
            })
        ),
        getAMTDomainCert: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              amtDomain: {
                profileName: 'vpro',
                domainSuffix: 'vprodemo.com',
                provisioningCert: cert,
                provisioningCertStorageFormat: cert,
                provisioningCertPassword: 'P@ssw0rd',
                tenantId: ''
              }
            })
        ),
        getGeneralSettings: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { AMT_GeneralSettings: { DigestRealm: 'Digest:A3829B3827DE4D33D4449B366831FD01' } }
              }
            })
        ),
        error: fromPromise(
          async ({ input }) =>
            await new Promise((resolve, reject) => {
              setTimeout(() => {
                resolve({ clientId: input.clientId })
              }, 50)
            })
        ),
        getHostBasedSetupService: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: {
                  IPS_HostBasedSetupService: {
                    AllowedControlModes: [2, 1],
                    ConfigurationNonce: 'SkqopmngrtkhdvcteznRbEdgqpc='
                  }
                }
              }
            })
        ),
        getNextCERTInChain: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { AddNextCertInChain_OUTPUT: { ReturnValue: 0 } }
              }
            })
        ),
        sendAdminSetup: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { AdminSetup_OUTPUT: { ReturnValue: 0 } }
              }
            })
        ),
        sendClientSetup: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { Setup_OUTPUT: { ReturnValue: 0 } }
              }
            })
        ),
        changeAMTPassword: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: 0 } }
              }
            })
        ),
        commitChanges: fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { CommitChanges_OUTPUT: { ReturnValue: 0 } }
              }
            })
        ),
        getActivationStatus: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        getDeviceFromMPS: fromPromise(async ({ input }) => await Promise.resolve(true)),
        saveDeviceInfoToSecretProvider: fromPromise(async ({ input }) => await Promise.resolve(true)),
        saveDeviceInfoToMPS: fromPromise(async ({ input }) => await Promise.resolve(true)),
        unconfiguration: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        networkConfiguration: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        featuresConfiguration: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        tls: fromPromise(async ({ input }) => {
          // Simulate TLS state machine setting the issued cert (like addCertificate does)
          const clientObj = devices[clientId]
          if (!clientObj.tls) {
            clientObj.tls = {} as any
          }
          clientObj.tls.issuedCertPEM = 'mock-issued-cert-pem'
          return await Promise.resolve({ clientId, status: 'success' })
        }),
        timeSync: timeSyncActorMock,
        cira: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        setMEBxPassword: fromPromise(async ({ input }) => await Promise.resolve({ clientId })),
        initializeTLSTunnel: fromPromise(async () => await Promise.resolve(true)),
        fetchMPSRootKey: fromPromise(async () => await Promise.resolve(true)),
        saveTlsTunnelCerts: fromPromise(async () => await Promise.resolve(true)),
        signalPortSwitch: fromPromise(async () => await Promise.resolve(true)),
        initializeTlsTunnelConnection: fromPromise(async () => await Promise.resolve(true)),
        tlsTunnelProvisioning: fromPromise(async () => await Promise.resolve({ clientId }))
      },
      actions: {
        'Read General Settings': () => {},
        'Read Host Based Setup Service': () => {},
        'Send Message to Device': () => {},
        'Get Provisioning CertObj': () => {},
        'Compare Domain Cert Hashes': () => {},
        'Convert WSMan XML response to JSON': () => {},
        'Read Admin Setup Response': () => {},
        'Read Client Setup Response': () => {}
      },
      guards: {},
      delays: {}
    }
  })
  afterEach(() => {
    vi.clearAllMocks()
    vi.resetAllMocks()
  })
  describe('Get profiles', () => {
    it('should return AMT Profile', async () => {
      const expectedProfile = {
        profileName: 'profile1',
        activation: ClientAction.ADMINCTLMODE,
        tenantId: '',
        tags: ['acm']
      } as any
      await activation.configurator.ready
      const getAMTProfileSpy = vi
        .spyOn(activation.configurator.profileManager, 'getAmtProfile')
        .mockImplementation(async () => expectedProfile)
      const profile = await activation.getAMTProfile({ input: context })
      expect(profile).toBe(expectedProfile)
      expect(getAMTProfileSpy).toHaveBeenCalled()
    })
    it('should return AMT Password', async () => {
      getPasswordSpy.mockRestore()
      await activation.configurator.ready
      const getAmtPasswordSpy = vi
        .spyOn(activation.configurator.profileManager, 'getAmtPassword')
        .mockImplementation(async () => 'P@ssw0rd')
      const getMebxPasswordSpy = vi
        .spyOn(activation.configurator.profileManager, 'getMEBxPassword')
        .mockImplementation(async () => 'P@ssw0rd')
      const profile = await activation.getPassword(context)
      expect(profile).toBeDefined()
      expect(getAmtPasswordSpy).toHaveBeenCalled()
      expect(getMebxPasswordSpy).toHaveBeenCalled()
    })
    it('should return Domain Profile', async () => {
      await activation.configurator.ready
      const expectedProfile = {
        profileName: 'vpro',
        domainSuffix: 'vprodemo.com',
        provisioningCert: cert,
        provisioningCertStorageFormat: 'raw',
        provisioningCertPassword: 'P@ssw0rd',
        expirationDate: new Date(),
        tenantId: ''
      }
      const getProvisioningCertSpy = vi
        .spyOn(activation.configurator.domainCredentialManager, 'getProvisioningCert')
        .mockImplementation(async () => expectedProfile)
      const profile = await activation.getAMTDomainCert({ input: context })
      expect(profile).toBe(expectedProfile)
      expect(getProvisioningCertSpy).toHaveBeenCalled()
    })
  })

  describe('createSignedString', () => {
    it('should return valid signed string when certificate is valid', () => {
      const clientObj: any = devices[clientId]
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()
      clientObj.nonce = PasswordHelper.generateNonce()
      const nodeForge = new NodeForge()
      const certManager = new CertManager(new Logger('CertManager'), nodeForge)

      // convert the certificate pfx to an object
      const pfxobj = certManager.convertPfxToObject(cert, 'P@ssw0rd')
      clientObj.certObj.privateKey = pfxobj.keys[0]
      context.certChainPfx = certManager.dumpPfx(pfxobj)

      const result = activation.createSignedString(clientId, context.certChainPfx.hashAlgorithm)
      expect(result).toBeTruthy()
      expect(clientObj.signature).toBeDefined()
      expect(clientObj.signature).not.toBe('')
    })
    it('should return false when cert object is null', () => {
      const clientObj: any = devices[clientId]
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()
      clientObj.nonce = PasswordHelper.generateNonce()
      clientObj.certObj = null as any

      const result = activation.createSignedString(clientId, null as any)
      expect(result).toBeFalsy()
    })
    it('should use the provisioning certificate hash algorithm', () => {
      const clientObj: any = devices[clientId]
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()
      clientObj.nonce = PasswordHelper.generateNonce()

      const result = activation.createSignedString(clientId, 'sha384')

      expect(result).toBeTruthy()
      expect(signStringSpy).toHaveBeenCalledWith(expect.any(Buffer), clientObj.certObj.privateKey, 'sha384')
    })
    it('should reject a SHA256 provisioning certificate when weakAlgorithmsRemoved is true', () => {
      const clientObj: any = devices[clientId]
      clientObj.ClientData.payload.ver = '22.0.0'
      clientObj.ClientData.payload.weakAlgorithmsRemoved = true
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()

      const result = activation.createSignedString(clientId, 'sha256')

      expect(result).toBe(false)
      expect(clientObj.signature).toBeUndefined()
      expect(signStringSpy).not.toHaveBeenCalled()
    })
    it('should accept a SHA384 provisioning certificate when weakAlgorithmsRemoved is true', () => {
      const clientObj: any = devices[clientId]
      clientObj.ClientData.payload.weakAlgorithmsRemoved = true
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()

      expect(activation.createSignedString(clientId, 'sha384')).toBe(true)
      expect(signStringSpy).toHaveBeenCalledWith(expect.any(Buffer), clientObj.certObj.privateKey, 'sha384')
    })
    it('should accept both SHA256 and SHA384 provisioning certificates when weakAlgorithmsRemoved is false', () => {
      const clientObj: any = devices[clientId]
      clientObj.ClientData.payload.weakAlgorithmsRemoved = false
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()

      expect(activation.createSignedString(clientId, 'sha256')).toBe(true)
      expect(activation.createSignedString(clientId, 'sha384')).toBe(true)
    })
    it('should throw error message when certificate is invalid', () => {
      signStringSpy = vi.spyOn(activation.signatureHelper, 'signString').mockImplementation(() => {
        throw new Error('Unable to create Digital Signature')
      })
      const clientObj = devices[clientId]
      clientObj.signature = undefined
      clientObj.ClientData.payload.fwNonce = PasswordHelper.generateNonce()
      const result = activation.createSignedString(clientId, 'sha1')
      expect(result).toBeFalsy()
      expect(clientObj.signature).toBeUndefined()
      expect(signStringSpy).toHaveBeenCalled()
    })
  })

  describe('send wsman message from RPS to AMT', () => {
    it('should send WSMan to get activation status', async () => {
      context.amtDomain = null
      const hostBasedSetupServiceSpy = vi.spyOn(context.ips.HostBasedSetupService, 'Get')
      hostBasedSetupServiceSpy.mockReturnValue('abcdef')
      await activation.getActivationStatus({ input: context })
      expect(hostBasedSetupServiceSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it('should send WSMan to get amt general settings', async () => {
      context.amtDomain = null
      const generalSettingsSpy = vi.spyOn(context.amt.GeneralSettings, 'Get')
      generalSettingsSpy.mockReturnValue('abcdef')
      await activation.getGeneralSettings({ input: context })
      expect(generalSettingsSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send WSMan to get host based setup service', async () => {
      context.amtDomain = null
      const hostBasedSetupServiceSpy = vi.spyOn(context.ips.HostBasedSetupService, 'Get')
      hostBasedSetupServiceSpy.mockReturnValue('abcdef')
      await activation.getHostBasedSetupService({ input: context })
      expect(hostBasedSetupServiceSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send WSMan to add certificate from domain certificate chain', async () => {
      const injectCertificateSpy = vi.spyOn(activation, 'injectCertificate')
      injectCertificateSpy.mockReturnValue('abcdef')
      await activation.getNextCERTInChain({ input: context })
      expect(injectCertificateSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })

    it('should send WSMan to set up admin mode', async () => {
      const createSignedStringSpy = vi
        .spyOn(activation, 'createSignedString')
        .mockImplementation((clientId: string, hashAlgorithm: string): boolean => {
          devices[clientId].signature = 'abcdefgh'
          return true
        })
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
      devices[clientId].nonce = PasswordHelper.generateNonce()
      const adminSetupSpy = vi.spyOn(context.ips.HostBasedSetupService, 'AdminSetup')
      await activation.sendAdminSetup({ input: context })
      expect(createSignedStringSpy).toHaveBeenCalled()
      expect(adminSetupSpy.mock.calls[0][3]).toBe(2)
      // AdminSetup is one-shot: AMT drops the session on success without replying.
      expect(invokeWsmanCallSpy).toHaveBeenCalledWith(context, 0, undefined, true)
    })
    it('should return null when signature in null', async () => {
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
      devices[clientId].nonce = PasswordHelper.generateNonce()
      const result = await activation.sendAdminSetup({ input: context })
      expect(result).toBe(null)
    })

    it('should send WSMan to upgrade from client to admin mode', async () => {
      const createSignedStringSpy = vi
        .spyOn(activation, 'createSignedString')
        .mockImplementation((clientId: string): boolean => {
          devices[clientId].signature = 'abcdefgh'
          return true
        })
      devices[clientId].nonce = PasswordHelper.generateNonce()
      devices[clientId].ClientData.payload.ver = '22.0.0'
      devices[clientId].ClientData.payload.weakAlgorithmsRemoved = true
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha384' }
      const upgradeSpy = vi.spyOn(context.ips.HostBasedSetupService, 'UpgradeClientToAdmin')
      await activation.sendUpgradeClientToAdmin({ input: context })
      expect(createSignedStringSpy).toHaveBeenCalled()
      expect(upgradeSpy.mock.calls[0][1]).toBe(3)
      expect(invokeWsmanCallSpy).toHaveBeenCalledWith(context, 0, undefined, true)
    })
    it('should sign the nonce with sha256 / SigningAlgorithm 2 when weakAlgorithmsRemoved is false, given a sha384 certificate', async () => {
      // AMT 20.0.5 accepts a SHA-384 certificate chain but refuses a SHA-384 nonce signature
      // (UpgradeClientToAdmin ReturnValue 3), so the nonce stays SHA-256 / label 2 unless weakAlgorithmsRemoved is true.
      const createSignedStringSpy = vi
        .spyOn(activation, 'createSignedString')
        .mockImplementation((clientId: string): boolean => {
          devices[clientId].signature = 'abcdefgh'
          return true
        })
      devices[clientId].nonce = PasswordHelper.generateNonce()
      devices[clientId].ClientData.payload.ver = '20.0.5'
      devices[clientId].ClientData.payload.weakAlgorithmsRemoved = undefined
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha384' }
      const upgradeSpy = vi.spyOn(context.ips.HostBasedSetupService, 'UpgradeClientToAdmin')
      const infoSpy = vi.spyOn(activation.logger, 'info')
      await activation.sendUpgradeClientToAdmin({ input: context })
      expect(createSignedStringSpy).toHaveBeenCalledWith(clientId, 'sha256')
      expect(upgradeSpy.mock.calls[0][1]).toBe(2)
      expect(infoSpy).toHaveBeenCalledWith(
        'Provisioning signature (UpgradeClientToAdmin): certificateDigest=sha384 nonceDigest=sha256 SigningAlgorithm=2'
      )
    })
    it('should send WSMan to change AMT password', async () => {
      await activation.changeAMTPassword({ input: context })
      expect(getPasswordSpy).toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it('should send WSMan to set up client mode', async () => {
      await activation.sendClientSetup({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it('should send WSMan to set MEBx password', async () => {
      devices[context.clientId].mebxPassword = 'password'
      await activation.setMEBxPassword({ input: context })
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it('should return null if MEBx password is null', async () => {
      devices[context.clientId].mebxPassword = null
      const result = await activation.setMEBxPassword({ input: context })
      expect(result).toBe(null)
    })
  })

  describe('console mode: a missing profile password never reaches the device', () => {
    let md5Spy: MockInstance
    beforeEach(async () => {
      await activation.configurator.ready
      getPasswordSpy.mockRestore()
      Environment.Config = { ...rpsConfig, console_mode: true }
      activation.configurator.profileManager = new ProfileManager(
        { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), verbose: vi.fn() } as any,
        activation.configurator.secretsManager,
        { getByName: async () => null } as any
      )
      md5Spy = vi.spyOn(SignatureHelper, 'createMd5Hash')
      invokeWsmanCallSpy.mockClear()
      devices[clientId].nonce = PasswordHelper.generateNonce()
      devices[clientId].signature = 'abcdefgh'
      context.certChainPfx = { hashAlgorithm: 'sha256' } as any
    })
    afterEach(() => {
      Environment.Config = rpsConfig
    })

    it.each([
      ['host-based setup', 'sendClientSetup'],
      ['admin setup', 'sendAdminSetup'],
      ['change password', 'changeAMTPassword']
    ] as const)('rejects %s before hashing or sending a password', async (_name, step) => {
      await expect(activation[step]({ input: context })).rejects.toThrow(
        /unable to find (amt|mebx)Password for profile .* in the Console database/
      )
      expect(md5Spy).not.toHaveBeenCalled()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    })

    // A client-control profile asks for no MEBx password, so only the AMT-password guard can stop these.
    it.each([
      ['host-based setup', 'sendClientSetup'],
      ['change password', 'changeAMTPassword']
    ] as const)('rejects %s for a client-control profile with the AMT-password error', async (_name, step) => {
      context.profile = { ...context.profile, profileName: 'ccm', activation: ClientAction.CLIENTCTLMODE }
      await expect(activation[step]({ input: context })).rejects.toThrow(
        'unable to find amtPassword for profile ccm in the Console database'
      )
      expect(md5Spy).not.toHaveBeenCalled()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    })
  })

  describe('store the AMT password before a later failure can lose it', () => {
    let writeSpy: MockInstance
    beforeEach(async () => {
      await activation.configurator.ready
      const clientObj = devices[clientId]
      clientObj.uuid = 'test-uuid'
      clientObj.hostname = 'host1'
      clientObj.amtPassword = 'newAMTpw'
      clientObj.mebxPassword = 'newMEBXpw'
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValue({
        AMT_PASSWORD: 'oldAMTpw',
        MEBX_PASSWORD: 'oldMEBXpw',
        TLS_ISSUED_CERTIFICATE: 'cert',
        version: '3'
      } as any)
      writeSpy = vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockResolvedValue({})
    })
    const expectedWrite = (): void => {
      expect(writeSpy).toHaveBeenCalledWith(
        'devices/test-uuid',
        { AMT_PASSWORD: 'newAMTpw', MEBX_PASSWORD: 'oldMEBXpw', TLS_ISSUED_CERTIFICATE: 'cert' },
        { hostname: 'host1' }
      )
      expect(writeSpy.mock.invocationCallOrder[0]).toBeLessThan(invokeWsmanCallSpy.mock.invocationCallOrder.at(-1)!)
    }

    it('should store the AMT password before Setup sends it to the device', async () => {
      invokeWsmanCallSpy.mockClear()
      await activation.sendClientSetup({ input: context })
      expectedWrite()
    })
    it('should store the AMT password before AdminSetup sends it to the device', async () => {
      invokeWsmanCallSpy.mockClear()
      vi.spyOn(activation, 'createSignedString').mockImplementation((id: string): boolean => {
        devices[id].signature = 'abcdefgh'
        return true
      })
      devices[clientId].nonce = PasswordHelper.generateNonce()
      context.certChainPfx = { hashAlgorithm: 'sha256' } as any
      await activation.sendAdminSetup({ input: context })
      expectedWrite()
    })
    it('should not touch the device when the AMT password cannot be stored', async () => {
      invokeWsmanCallSpy.mockClear()
      writeSpy.mockResolvedValue(null)
      await expect(activation.sendClientSetup({ input: context })).rejects.toBeInstanceOf(DeviceSecretWriteError)
      await expect(activation.setMEBxPassword({ input: context })).rejects.toBeInstanceOf(DeviceSecretWriteError)
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    })
    it('should not write or report a store failure when the client disconnects during the read', async () => {
      invokeWsmanCallSpy.mockClear()
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockImplementationOnce(async () => {
        devices[clientId].disconnectController.abort()
        return null
      })
      await expect(activation.sendClientSetup({ input: context })).rejects.toBeInstanceOf(ClientDisconnectedError)
      expect(writeSpy).not.toHaveBeenCalled()
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    })
    it('should not store the password before Setup when the device is already activated', async () => {
      invokeWsmanCallSpy.mockClear()
      context.isActivated = true
      await activation.sendClientSetup({ input: context })
      expect(writeSpy).not.toHaveBeenCalled()
      expect(invokeWsmanCallSpy).toHaveBeenCalled()
    })
    it.each([
      'SETUP',
      'ADMIN_SETUP',
      'CHANGE_AMT_PASSWORD',
      'SET_MEBX_PASSWORD'
    ])('should go to SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE when %s cannot store the password', (state) => {
      const onError = (activation.machine.config.states as any)[state].invoke.onError
      const first = Array.isArray(onError) ? onError[0] : onError
      expect(first.target).toBe('SAVE_DEVICE_TO_SECRET_PROVIDER_FAILURE')
      expect(first.guard({ context, event: { error: new DeviceSecretWriteError('x') } })).toBe(true)
      expect(first.guard({ context, event: { error: new Error('wsman') } })).toBe(false)
    })
  })

  describe('two-phase write when a stored password is replaced', () => {
    let store: Record<string, any>
    let writes: Record<string, any>[]
    let writeSpy: MockInstance
    const aclResponse = (returnValue: number): any => ({
      Envelope: { Header: {}, Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: returnValue } } }
    })
    beforeEach(async () => {
      await activation.configurator.ready
      const clientObj = devices[clientId]
      clientObj.uuid = 'test-uuid'
      clientObj.hostname = 'host1'
      clientObj.amtPassword = 'newAMTpw'
      clientObj.mebxPassword = 'newMEBXpw'
      store = { AMT_PASSWORD: 'oldAMTpw', MEBX_PASSWORD: 'oldMEBXpw', TLS_ISSUED_CERTIFICATE: 'cert' }
      writes = []
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockImplementation(
        async () => ({ ...store, version: '3' }) as any
      )
      writeSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async (_path: string, data: any) => {
          writes.push(data)
          store = { ...data }
          return {}
        })
      invokeWsmanCallSpy.mockClear()
    })

    it('should store the new AMT password as pending before changing it on the device', async () => {
      invokeWsmanCallSpy.mockResolvedValueOnce(aclResponse(0))
      await activation.changeAMTPassword({ input: context })
      expect(writes[0]).toEqual({
        AMT_PASSWORD: 'oldAMTpw',
        PENDING_AMT_PASSWORD: 'newAMTpw',
        MEBX_PASSWORD: 'oldMEBXpw',
        TLS_ISSUED_CERTIFICATE: 'cert'
      })
      expect(writeSpy.mock.invocationCallOrder[0]).toBeLessThan(invokeWsmanCallSpy.mock.invocationCallOrder[0])
    })
    it('should promote the pending AMT password once the device accepts it', async () => {
      invokeWsmanCallSpy.mockResolvedValueOnce(aclResponse(0))
      await activation.changeAMTPassword({ input: context })
      expect(store).toEqual({ AMT_PASSWORD: 'newAMTpw', MEBX_PASSWORD: 'oldMEBXpw', TLS_ISSUED_CERTIFICATE: 'cert' })
    })
    it('should keep the stored AMT password and drop the pending one when the device rejects the change', async () => {
      invokeWsmanCallSpy.mockResolvedValueOnce(aclResponse(1))
      const response = await activation.changeAMTPassword({ input: context })
      expect(returnValueOf(response, 'SetAdminAclEntryEx')).toBe(1)
      expect(store).toEqual({ AMT_PASSWORD: 'oldAMTpw', MEBX_PASSWORD: 'oldMEBXpw', TLS_ISSUED_CERTIFICATE: 'cert' })
    })
    it('should keep the pending AMT password when the change gets no answer', async () => {
      invokeWsmanCallSpy.mockRejectedValueOnce(new GATEWAY_TIMEOUT_ERROR())
      await expect(activation.changeAMTPassword({ input: context })).rejects.toBeInstanceOf(GATEWAY_TIMEOUT_ERROR)
      expect(store.AMT_PASSWORD).toBe('oldAMTpw')
      expect(store.PENDING_AMT_PASSWORD).toBe('newAMTpw')
    })
    it('should not change the password on the device when the pending password cannot be stored', async () => {
      writeSpy.mockResolvedValue(null)
      await expect(activation.changeAMTPassword({ input: context })).rejects.toBeInstanceOf(DeviceSecretWriteError)
      expect(invokeWsmanCallSpy).not.toHaveBeenCalled()
    })
    it('should store the new MEBx password as pending before setting it, leaving the stored passwords alone', async () => {
      invokeWsmanCallSpy.mockResolvedValueOnce({})
      await activation.setMEBxPassword({ input: context })
      expect(writes).toEqual([
        {
          AMT_PASSWORD: 'oldAMTpw',
          MEBX_PASSWORD: 'oldMEBXpw',
          PENDING_MEBX_PASSWORD: 'newMEBXpw',
          TLS_ISSUED_CERTIFICATE: 'cert'
        }
      ])
      expect(writeSpy.mock.invocationCallOrder[0]).toBeLessThan(invokeWsmanCallSpy.mock.invocationCallOrder[0])
    })
    it('should clear the pending passwords in the final save', async () => {
      store = { ...store, PENDING_AMT_PASSWORD: 'x', PENDING_MEBX_PASSWORD: 'y' }
      context.profile = { ...context.profile, activation: ClientAction.ADMINCTLMODE }
      await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(store).toEqual({ AMT_PASSWORD: 'newAMTpw', MEBX_PASSWORD: 'newMEBXpw', TLS_ISSUED_CERTIFICATE: 'cert' })
    })
  })

  describe('Get Provisioning Certificate Object', () => {
    it('should assign null if unable to convert pfx to object', () => {
      const convertPfxToObjectSpy = vi.spyOn(activation.certManager, 'convertPfxToObject').mockImplementation(() => {
        throw new Error('Decrypting provisioning certificate failed.')
      })
      activation.GetProvisioningCertObj({ context })
      expect(devices[clientId].certObj).toBeNull()
      expect(convertPfxToObjectSpy).toHaveBeenCalled()
    })
    it('drops an earlier extraction result when the certificate cannot be extracted again', () => {
      context.certChainPfx = { hashAlgorithm: 'sha384' }
      context.amtDomain = null as any
      activation.GetProvisioningCertObj({ context })
      expect(context.certChainPfx).toBeUndefined()
      expect(devices[clientId].certObj).toBeNull()
    })
    it('should assign return valid certificate object', () => {
      const certObject = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null as any }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
      const convertPfxToObjectSpy = vi.spyOn(activation.certManager, 'convertPfxToObject').mockImplementation(() => ({
        certs: null as any,
        keys: null as any
      }))
      const dumpPfxSpy = vi.spyOn(activation.certManager, 'dumpPfx').mockImplementation(() => certObject)
      activation.GetProvisioningCertObj({ context })
      expect(convertPfxToObjectSpy).toHaveBeenCalled()
      expect(dumpPfxSpy).toHaveBeenCalled()
      expect(context.certChainPfx).toBe(certObject)
    })
    it('should return valid provisioning certificate', async () => {
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
      activation.compareCertHashes({ context })
      expect(devices[clientId].certObj).toBe(context.certChainPfx.provisioningCertificateObj)
    })
    it('should return valid provisioning certificate if a sha384 hash matches', async () => {
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
      devices[clientId].ClientData.payload.certHashes = [
        'e7685634efacf69ace939a6b255b7b4fabef42935b50a265acb5cb6027e44e70',
        'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a'
      ]
      activation.compareCertHashes({ context })
      expect(devices[clientId].certObj).toBe(context.certChainPfx.provisioningCertificateObj)
    })
    it('should return valid provisioning certificate if a sha1 hash matches', async () => {
      context.certChainPfx = { provisioningCertificateObj: { certChain: [
            'leaf',
            'inter1',
            'root'
          ], privateKey:
            null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
      devices[clientId].ClientData.payload.certHashes = [
        'e7685634efacf69ace939a6b255b7b4fabef42935b50a265acb5cb6027e44e70',
        '47d7b7db23f3e300189f54802482b1bd18b945ef'
      ]
      activation.compareCertHashes({ context })
      expect(devices[clientId].certObj).toBe(context.certChainPfx.provisioningCertificateObj)
    })
  })

  describe('save Device Information to MPS database', () => {
    it('should return true on successful post to MPS', async () => {
      context.friendlyName = 'friendlyName'
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockResolvedValue({})
      const response = await activation.saveDeviceInfoToMPS({ input: context })
      expect(response).toBe(true)
    })
    it('should handle got exception on non 2XX,3XX response from post to MPS', async () => {
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockRejectedValue(new Error('SomeError'))
      const response = await activation.saveDeviceInfoToMPS({ input: context })
      expect(response).toBe(false)
    })
    it('should mark the device registered in MPS on a successful post', async () => {
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockResolvedValue({})
      await activation.saveDeviceInfoToMPS({ input: context })
      expect(devices[clientId].registeredInMPS).toBe(true)
    })
  })

  describe('persist provisioning status to MPS (issue #2665)', () => {
    beforeEach(() => {
      devices[clientId].status = {
        Components: {
          TLS: { Result: 'Success' },
          CIRAConnection: { Result: 'Success' },
          WiredNetwork: { Result: 'Success' }
        }
      }
    })
    it('buildMpsDeviceInfo stores the exact structured component status under `status`', () => {
      devices[clientId].activatedAt = new Date('2026-06-17T00:00:00.000Z')
      const info = activation.buildMpsDeviceInfo(devices[clientId], context.profile, true)
      expect(info.status.TLS.Result).toBe('Success')
      expect(info.status.CIRAConnection.Result).toBe('Success')
      expect(info.status.WiredNetwork.Result).toBe('Success')
      // components that did not run are absent (NotApplicable fillers stripped)
      expect(info.status.WirelessNetwork).toBeUndefined()
      expect(info.activatedAt).toEqual(new Date('2026-06-17T00:00:00.000Z'))
    })
    it('buildMpsDeviceInfo carries a failed component through in `status`', () => {
      devices[clientId].status = { Components: { TLS: { Result: 'Failure' } } }
      const info = activation.buildMpsDeviceInfo(devices[clientId], context.profile, false)
      expect(info.status.TLS.Result).toBe('Failure')
      expect(info.status.CIRAConnection).toBeUndefined()
    })
    it('buildMpsDeviceInfo carries activatedAt forward from MPS, else null', () => {
      devices[clientId].activatedAt = undefined
      devices[clientId].existingDeviceInfo = { activatedAt: '2025-01-01T00:00:00.000Z' }
      expect(activation.buildMpsDeviceInfo(devices[clientId], context.profile, true).activatedAt).toBe(
        '2025-01-01T00:00:00.000Z'
      )
      devices[clientId].existingDeviceInfo = undefined
      expect(activation.buildMpsDeviceInfo(devices[clientId], context.profile, true).activatedAt).toBeNull()
    })
    it('buildMpsDeviceInfo includes host OS, serial number, and UPID reported by rpc-go', () => {
      const upid = { csmeId: '094BB130B1EB87DC', oemPlatformIdType: 'Not Set (0)' }
      Object.assign(devices[clientId].ClientData.payload, {
        osName: 'windows',
        osVersion: '10.0.26200.9711',
        osDistro: 'Windows 11 Enterprise 25H2',
        serialNumber: 'PF51TS9X',
        upid
      })
      devices[clientId].existingDeviceInfo = undefined
      const info = activation.buildMpsDeviceInfo(devices[clientId], context.profile, true)
      expect(info.osName).toBe('windows')
      expect(info.osVersion).toBe('10.0.26200.9711')
      expect(info.osDistro).toBe('Windows 11 Enterprise 25H2')
      expect(info.serialNumber).toBe('PF51TS9X')
      expect(info.upid).toEqual(upid)
    })
    it('buildMpsDeviceInfo keeps host inventory already in MPS when an older rpc-go omits it', () => {
      const payload = devices[clientId].ClientData.payload
      delete payload.osName
      delete payload.serialNumber
      delete payload.upid
      devices[clientId].existingDeviceInfo = { osName: 'linux', serialNumber: 'OLD123' }
      const info = activation.buildMpsDeviceInfo(devices[clientId], context.profile, true)
      expect(info.osName).toBe('linux')
      expect(info.serialNumber).toBe('OLD123')
      expect(info.upid).toBeUndefined()
    })
    it('posts the status on a successful run', async () => {
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockResolvedValue({})
      await activation.persistProvisioningStatusToMPS({ clientId, profile: context.profile, success: true })
      expect(gotSpy).toHaveBeenCalled()
    })
    it('skips a failure for a device never registered in MPS', async () => {
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockResolvedValue({})
      devices[clientId].registeredInMPS = false
      await activation.persistProvisioningStatusToMPS({ clientId, profile: context.profile, success: false })
      expect(gotSpy).not.toHaveBeenCalled()
    })
    it('posts a failure for a device already registered in MPS', async () => {
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockResolvedValue({})
      devices[clientId].registeredInMPS = true
      await activation.persistProvisioningStatusToMPS({ clientId, profile: context.profile, success: false })
      expect(gotSpy).toHaveBeenCalled()
    })
    it('swallows MPS errors (best-effort)', async () => {
      gotSpy = vi.spyOn(got, 'post')
      gotSpy.mockRejectedValue(new Error('SomeError'))
      await expect(
        activation.persistProvisioningStatusToMPS({ clientId, profile: context.profile, success: true })
      ).resolves.toBeUndefined()
    })
    it('getDeviceFromMPS stashes the existing deviceInfo and marks the device registered', async () => {
      vi.mocked(got).mockResolvedValue({
        body: JSON.stringify({ deviceInfo: { activatedAt: '2025-01-01T00:00:00.000Z' } })
      } as any)
      const result = await activation.getDeviceFromMPS({ input: context })
      expect(result).toBe(true)
      expect(devices[clientId].registeredInMPS).toBe(true)
      expect(devices[clientId].existingDeviceInfo).toEqual({ activatedAt: '2025-01-01T00:00:00.000Z' })
    })
  })

  describe('save Device Information to vault', () => {
    it(`should return true if saved for ${ClientAction.ADMINCTLMODE}`, async () => {
      const clientObj: any = devices[clientId]
      clientObj.amtPassword = 'testPw'
      clientObj.mebxPassword = 'testPw'

      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      const response = await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(insertSpy).toHaveBeenCalled()
      expect(response).toBe(true)
    })
    it(`should return true if saved for ${ClientAction.CLIENTCTLMODE}`, async () => {
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      const clientObj = devices[clientId]
      clientObj.action = ClientAction.ADMINCTLMODE
      clientObj.amtPassword = 'testPw'
      clientObj.mebxPassword = 'testPw'
      const response = await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(insertSpy).toHaveBeenCalled()
      expect(response).toBe(true)
    })
    it('should pass the client hostname as secret metadata', async () => {
      const clientObj: any = devices[clientId]
      clientObj.uuid = 'test-uuid'
      clientObj.hostname = 'host1'
      clientObj.amtPassword = 'testPw'
      clientObj.mebxPassword = 'testPw'
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(insertSpy).toHaveBeenCalledWith('devices/test-uuid', expect.objectContaining({ AMT_PASSWORD: 'testPw' }), {
        hostname: 'host1'
      })
    })
    it('should return false if not able to save data', async () => {
      const err = new Error('Unable to save')
      const clientObj: any = devices[clientId]
      clientObj.amtPassword = 'testPw'
      clientObj.mebxPassword = 'testPw'
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockRejectedValueOnce(err)
      await expect(activation.saveDeviceInfoToSecretProvider({ input: context })).rejects.toBe(err)
    })
    it('should throw if the secret provider write fails and returns null', async () => {
      const clientObj: any = devices[clientId]
      clientObj.amtPassword = 'testPw'
      clientObj.mebxPassword = 'testPw'
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockResolvedValueOnce(null)
      await expect(activation.saveDeviceInfoToSecretProvider({ input: context })).rejects.toThrow(
        'Failed to save device credentials to secret provider'
      )
    })
    it('should return false if amtPassword is nul', async () => {
      const clientObj: any = devices[clientId]
      clientObj.amtPassword = null
      clientObj.mebxPassword = 'testPw'
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      const response = await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(response).toBe(false)
    })
    it('should save MEBX_PASSWORD for TLS activation (action=CCM, profile=ACM)', async () => {
      const clientObj = devices[clientId]
      clientObj.amtPassword = 'testAMTpw'
      clientObj.mebxPassword = 'testMEBXpw'
      // TLS activation Phase 1 sets action to CCM, but profile activation is ACM
      clientObj.action = ClientAction.CLIENTCTLMODE as any

      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      const response = await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(response).toBe(true)
      expect(insertSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          AMT_PASSWORD: 'testAMTpw',
          MEBX_PASSWORD: 'testMEBXpw'
        }),
        expect.any(Object)
      )
    })
    it('should save MEBX_PASSWORD as null for CCM profile regardless of action', async () => {
      const clientObj = devices[clientId]
      clientObj.amtPassword = 'testAMTpw'
      clientObj.mebxPassword = 'testMEBXpw'
      clientObj.action = ClientAction.CLIENTCTLMODE as any

      // Override profile to CCM
      const ccmContext = {
        ...context,
        profile: { ...context.profile, activation: ClientAction.CLIENTCTLMODE }
      }

      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      const response = await activation.saveDeviceInfoToSecretProvider({ input: ccmContext })
      expect(response).toBe(true)
      expect(insertSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          AMT_PASSWORD: 'testAMTpw',
          MEBX_PASSWORD: null
        }),
        expect.any(Object)
      )
    })
    it('should preserve TLS_ISSUED_CERTIFICATE from vault when not set on client', async () => {
      const clientObj = devices[clientId]
      clientObj.amtPassword = 'testAMTpw'
      clientObj.mebxPassword = 'testMEBXpw'
      clientObj.tls = undefined as any

      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce({
        AMT_PASSWORD: 'oldPw',
        TLS_ISSUED_CERTIFICATE: 'existing-cert-pem'
      })
      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      const response = await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(response).toBe(true)
      expect(insertSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          AMT_PASSWORD: 'testAMTpw',
          TLS_ISSUED_CERTIFICATE: 'existing-cert-pem'
        }),
        expect.any(Object)
      )
    })
    it('should prefer in-memory issuedCertPEM over vault value', async () => {
      const clientObj = devices[clientId]
      clientObj.amtPassword = 'testAMTpw'
      clientObj.mebxPassword = 'testMEBXpw'
      clientObj.tls = { issuedCertPEM: 'fresh-cert' } as any

      const insertSpy = vi
        .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
        .mockImplementation(async () => true)
      const response = await activation.saveDeviceInfoToSecretProvider({ input: context })
      expect(response).toBe(true)
      expect(insertSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          TLS_ISSUED_CERTIFICATE: 'fresh-cert'
        }),
        expect.any(Object)
      )
    })
  })

  describe('inject Certificate', () => {
    it('should return wsman message when certchain is not null', () => {
      const clientObj = devices[clientId]
      clientObj.count = 1
      clientObj.certObj = { certChain: [], privateKey: null as any }
      clientObj.certObj.certChain = [
        'leaf',
        'inter1',
        'root'
      ]
      const hostBasedSetupServiceSpy = vi
        .spyOn(context.ips.HostBasedSetupService, 'AddNextCertInChain')
        .mockReturnValue('abcdef')
      const response = activation.injectCertificate(clientId, context.ips)
      expect(response).toBeDefined()
      expect(clientObj.count).toBe(2)
      expect(hostBasedSetupServiceSpy).toHaveBeenCalled()
    })
    it('should return wsman message when certchain is not null and cert chain length is less than count', () => {
      const clientObj = devices[clientId]
      clientObj.count = 2
      clientObj.certObj = { certChain: [], privateKey: null as any }
      clientObj.certObj.certChain = [
        'leaf',
        'inter1',
        'root'
      ]
      const hostBasedSetupServiceSpy = vi
        .spyOn(context.ips.HostBasedSetupService, 'AddNextCertInChain')
        .mockReturnValue('abcdef')
      const response = activation.injectCertificate(clientId, context.ips)
      expect(response).toBeDefined()
      expect(clientObj.count).toBe(3)
      expect(hostBasedSetupServiceSpy).toHaveBeenCalled()
    })
    it('should return wsman message when certchain is not null and cert chain length is equal to count', () => {
      const clientObj = devices[clientId]
      clientObj.count = 3
      clientObj.certObj = { certChain: [], privateKey: null as any }
      clientObj.certObj.certChain = [
        'leaf',
        'inter1',
        'root'
      ]
      const hostBasedSetupServiceSpy = vi
        .spyOn(context.ips.HostBasedSetupService, 'AddNextCertInChain')
        .mockReturnValue('abcdef')
      const response = activation.injectCertificate(clientId, context.ips)
      expect(response).toBeDefined()
      expect(clientObj.count).toBe(4)
      expect(clientObj.certObj.certChain.length).toBeLessThan(clientObj.count)
      expect(hostBasedSetupServiceSpy).toHaveBeenCalled()
    })
  })

  describe('read response', () => {
    it('should read amt general settings', () => {
      context.message = {
        Envelope: {
          Header: {},
          Body: {
            AMT_GeneralSettings: {
              DigestRealm: 'Digest:A3829B3827DE4D33D4449B366831FD01'
            }
          }
        },
        statusCode: 200
      }
      activation.readGeneralSettings({ context })
      expect(devices[clientId].ClientData.payload.digestRealm).toBe('Digest:A3829B3827DE4D33D4449B366831FD01')
      expect(devices[clientId].hostname).toBe('DESKTOP-9CC12U7')
    })
    it('should read ips host based set up', async () => {
      context.message = {
        Envelope: {
          Header: {},
          Body: {
            IPS_HostBasedSetupService: {
              AllowedControlModes: [2, 1],
              ConfigurationNonce: 'SkqopmngrtkhdvcteznRbEdgqpc='
            }
          }
        }
      }
      activation.readHostBasedSetupService({ context })
      expect(devices[clientId].ClientData.payload.fwNonce).toBeDefined()
      expect(devices[clientId].ClientData.payload.modes).toBeDefined()
    })

    it('should set activation status and emit "Activation completed" only once', () => {
      devices[context.clientId].status.Status = 'Admin control mode.'
      devices[context.clientId].activationStatus = false
      sendProgressToDeviceSpy.mockClear()
      activation.setActivationStatus({ context })
      expect(devices[clientId].activationStatus).toBeTruthy()
      expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(clientId, 'Activation completed')
      expect(devices[clientId].status.Components?.Activation).toEqual({
        Result: 'Success',
        Mode: 'ACM',
        Details: 'Admin control mode'
      })
      // E2E TLS calls this again (CCM -> ACM upgrade); it must not emit a second time
      activation.setActivationStatus({ context })
      expect(sendProgressToDeviceSpy).toHaveBeenCalledTimes(1)
    })

    it('should stamp activatedAt write-once (issue #2665)', () => {
      devices[context.clientId].status.Status = 'Admin control mode.'
      devices[context.clientId].activationStatus = false
      devices[clientId].activatedAt = undefined
      activation.setActivationStatus({ context })
      const firstStamp = devices[clientId].activatedAt
      expect(firstStamp).toBeInstanceOf(Date)
      // CCM -> ACM upgrade calls this again; the original timestamp must not change.
      activation.setActivationStatus({ context })
      expect(devices[clientId].activatedAt).toBe(firstStamp)
    })
  })

  describe('test state machine', () => {
    afterEach(() => {
      vi.useRealTimers()
    })
    it('should eventually reach PROVISIONED for ccm activation (AMT <19 without --tls-tunnel skips TLS)', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.tlsCCMComplete = false
        context.tlsACMComplete = false
        context.profile.activation = 'ccmactivate'
        devices[clientId].ClientData.payload.ver = '12.0.92'
        devices[clientId].ClientData.payload.action = ClientAction.CLIENTCTLMODE

        config.guards = {
          isAdminMode: () => false,
          isTlsActivation: () => false,
          isDeviceClientModeActivated: () => true,
          hasCIRAProfile: () => false,
          isDigestRealmInvalid: () => false,
          canActivate: () => true,
          isActivated: () => false,
          isAMT19OrNewer: () => false,
          isTLSEnforced: () => false
        }

        config.actors!.getAMTProfile = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              clientId,
              profile: {
                profileName: 'ccm-profile',
                activation: 'ccmactivate',
                amtPassword: 'Intel123!'
              }
            })
        )

        const mockActivationMachine = activation.machine.provide(config)
        // AMT <19 without --tls-tunnel: no post-provisioning TLS, skip to PROVISIONED
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'SETUP',
          'DELAYED_TRANSITION',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const ccmActivationService = createActor(mockActivationMachine, { input: context })
        ccmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            // progress fired at each milestone
            expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(clientId, 'Starting provisioning')
            expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(clientId, 'Clearing previous configuration')
            expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(clientId, 'Configuring network settings')
            expect(sendProgressToDeviceSpy).toHaveBeenCalledWith(clientId, 'Configuring AMT features')
            expect(timeSyncInputSpy).toHaveBeenCalledWith(true)
            resolve()
          }
        })

        ccmActivationService.start()
        ccmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should fail, not reach SAVE_DEVICE_TO_MPS, when the device secret write returns null', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.profile.activation = 'ccmactivate'
        devices[clientId].ClientData.payload.ver = '12.0.92'
        devices[clientId].ClientData.payload.action = ClientAction.CLIENTCTLMODE
        devices[clientId].amtPassword = 'Intel123!'

        config.guards = {
          isAdminMode: () => false,
          isTlsActivation: () => false,
          isDeviceClientModeActivated: () => true,
          hasCIRAProfile: () => false,
          isDigestRealmInvalid: () => false,
          canActivate: () => true,
          isActivated: () => false,
          isAMT19OrNewer: () => false,
          isTLSEnforced: () => false
        }
        config.actors!.getAMTProfile = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              clientId,
              profile: { profileName: 'ccm-profile', activation: 'ccmactivate', amtPassword: 'Intel123!' }
            })
        )
        vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValue(null)
        vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockResolvedValue(null)
        config.actors!.saveDeviceInfoToSecretProvider = fromPromise(activation.saveDeviceInfoToSecretProvider)
        const saveToMpsSpy = vi.fn(async () => await Promise.resolve(true))
        config.actors!.saveDeviceInfoToMPS = fromPromise(saveToMpsSpy)

        const mockActivationMachine = activation.machine.provide(config)
        const visited: string[] = []
        const ccmActivationService = createActor(mockActivationMachine, { input: context })
        ccmActivationService.subscribe((state) => {
          visited.push(JSON.stringify(state.value))
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('FINAL')) {
            // FAILED is transient (always -> FINAL), so assert on the final snapshot
            try {
              expect(visited).toContain('"SETUP"')
              expect(visited).toContain('"SAVE_DEVICE_TO_SECRET_PROVIDER"')
              expect(visited).not.toContain('"SAVE_DEVICE_TO_MPS"')
              expect(state.context.errorMessage).toBe('Failed to save device information to Secret Provider')
              expect(saveToMpsSpy).not.toHaveBeenCalled()
              resolve()
            } catch (err) {
              reject(err)
            }
          } else if (state.matches('PROVISIONED')) {
            reject(new Error(`reached PROVISIONED: ${visited.join(' > ')}`))
          }
        })

        ccmActivationService.start()
        ccmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach PROVISIONED in Admin mode (AMT <19 without --tls-tunnel skips TLS)', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          isAMT19OrNewer: () => false,
          isTLSEnforced: () => false
        }
        const mockActivationMachine = activation.machine.provide(config)
        // AMT <19 without --tls-tunnel: no post-provisioning TLS, skip to PROVISIONED
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'DELAYED_TRANSITION',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach PROVISIONED in Upgrade to Admin mode', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => true,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInCCM: () => true,
          isDeviceActivatedInACM: () => true,
          hasToUpgrade: () => true
        }

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'UPGRADE_TO_ADMIN_SETUP',
          'CHANGE_AMT_PASSWORD',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'CIRA',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach FAILED from get AMT domain state', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isActivated: () => false,
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => true,
          isUpgraded: () => true,
          isTlsActivation: () => false
        }

        config.actors!.getAMTDomainCert = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'FINAL'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach FAILED from get AMT domain state', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isActivated: () => true,
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => false,
          isUpgraded: () => true,
          canActivate: () => true
        }

        config.actors!.getGeneralSettings = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'CHECK_TENANT_ACCESS',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'ERROR'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('ERROR') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach ERROR in Upgrade to Admin mode', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => true,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInCCM: () => true,
          isDeviceActivatedInACM: () => true,
          hasToUpgrade: () => true
        }

        config.actors!.sendUpgradeClientToAdmin = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'UPGRADE_TO_ADMIN_SETUP',
          'ERROR'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('ERROR') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach PROVISIONED in Upgrade to Admin mode if not in ACM', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => true,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInCCM: () => true,
          isDeviceActivatedInACM: () => false,
          hasToUpgrade: () => true
        }

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'UPGRADE_TO_ADMIN_SETUP',
          'CHANGE_AMT_PASSWORD',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'CIRA',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach FAILED by error in General Setting', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          isActivated: () => false
        }

        config.actors!.getGeneralSettings = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'ERROR'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('ERROR') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach FAILED if Admin Setup failed', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          isCertNotAdded: () => false,
          maxCertLength: () => false,
          canUpgrade: () => false,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInCCM: () => true,
          isDeviceActivatedInACM: () => false,
          isDeviceAdminModeActivated: () => false,
          hasToUpgrade: () => true
        }

        config.actors!.sendAdminSetup = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'ERROR'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('ERROR') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    describe('EXTRACT_DOMAIN_CERT state', () => {
      const createExtractDomainCertTestDevice = (testClientId: string): any => ({
        unauthCount: 0,
        ClientId: testClientId,
        ClientSocket: { send: vi.fn() },
        ClientData: {
          payload: {
            fqdn: 'dontmatch.com',
            profile: { profileName: 'profile1' }
          }
        },
        status: {},
        certObj: null,
        count: 0,
        uuid: 'test-uuid-1234'
      })

      const runExtractDomainCertFailureFlow = async ({
        testClientId,
        amtDomainOutput,
        tlsCCMComplete = false
      }: {
        testClientId: string
        amtDomainOutput: any
        tlsCCMComplete?: boolean
      }): Promise<{ errorMessage: string; statusMessage: string; statesVisited: string[]; failure?: any }> => {
        return await new Promise((resolve, reject) => {
          const statesVisited: string[] = []
          const providedMachine = activation.machine.provide({
            actors: {
              getAMTProfile: fromPromise(
                async () =>
                  await Promise.resolve({
                    profileName: 'acm-profile',
                    activation: ClientAction.ADMINCTLMODE,
                    amtPassword: 'Intel123!'
                  })
              ),
              evaluateLegacyLmsNonTlsOverride: fromPromise(async () => await Promise.resolve(true)),
              getAMTDomainCert: fromPromise(async () => await Promise.resolve(amtDomainOutput)),
              invokeUnprovision: fromPromise(async () => await Promise.resolve(true))
            }
          })

          const testContext = {
            ...context,
            clientId: testClientId,
            amtDomain: null,
            certChainPfx: null,
            errorMessage: '',
            tlsCCMComplete,
            status: 'success' as const
          }

          const service = createActor(providedMachine, { input: testContext })
          const timeout = setTimeout(() => {
            service.stop()
            reject(new Error('Timed out waiting for FINAL state from EXTRACT_DOMAIN_CERT flow'))
          }, 2000)

          service.subscribe((state) => {
            statesVisited.push(String(state.value))

            if (state.matches('FINAL')) {
              clearTimeout(timeout)
              const statusMessage = devices[testClientId]?.status?.Status
              service.stop()
              resolve({
                errorMessage: state.context.errorMessage,
                statusMessage,
                statesVisited,
                failure: state.context.failure
              })
            }
          })

          service.start()
          service.send({ type: 'ACTIVATION', clientId: testClientId, tenantId: '', friendlyName: null as any })
        })
      }

      afterEach(() => {
        delete devices['extract-domain-cert-client']
      })

      it('should set production error with fqdn when amtDomain is null', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)

        const result = await runExtractDomainCertFailureFlow({
          testClientId,
          amtDomainOutput: null
        })

        expect(result.statesVisited).toContain('FINAL')
        expect(result.errorMessage).toBe(
          'Device test-uuid-1234 activation failed. Specified AMT domain suffix: dontmatch.com does not match list of available AMT domain suffixes'
        )
        expect(result.statusMessage).toBe(result.errorMessage)
      })

      it('should use clientId in production error when device uuid is null', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)
        devices[testClientId].uuid = null

        const result = await runExtractDomainCertFailureFlow({
          testClientId,
          amtDomainOutput: null
        })

        expect(result.statesVisited).toContain('FINAL')
        expect(result.errorMessage).toContain('Device extract-domain-cert-client activation failed')
      })

      it('should use unknown suffix in production error when fqdn is missing', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)
        devices[testClientId].ClientData = null

        const result = await runExtractDomainCertFailureFlow({
          testClientId,
          amtDomainOutput: null
        })

        expect(result.statesVisited).toContain('FINAL')
        expect(result.errorMessage).toContain('Specified AMT domain suffix: unknown does not match')
      })

      it('should set generic production error when amtDomain exists but cert extraction fails', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)

        const result = await runExtractDomainCertFailureFlow({
          testClientId,
          amtDomainOutput: { provisioningCert: null, provisioningCertPassword: null }
        })

        expect(result.statesVisited).toContain('FINAL')
        expect(result.errorMessage).toBe('Failed to extract domain certificate')
      })

      it('should append ACM activation failed suffix when deactivation path is taken', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)

        const result = await runExtractDomainCertFailureFlow({
          testClientId,
          amtDomainOutput: null,
          tlsCCMComplete: true
        })

        expect(result.statesVisited).toContain('DEACTIVATION')
        expect(result.statesVisited).toContain('FINAL')
        expect(result.errorMessage).toBe(
          'Device test-uuid-1234 activation failed. Specified AMT domain suffix: dontmatch.com does not match list of available AMT domain suffixes.ACM activation failed.'
        )
        expect(result.statusMessage).toBe(result.errorMessage)
      })

      it('records the domain suffix mismatch as a structured failure', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)

        const result = await runExtractDomainCertFailureFlow({ testClientId, amtDomainOutput: null })

        expect(result.failure).toEqual({
          Code: 'RPS_CERT_DOMAIN_SUFFIX_MISMATCH',
          Component: 'Activation',
          Step: 'EXTRACT_DOMAIN_CERT',
          Reason: 'Device DNS suffix does not match any configured AMT domain'
        })
        expect(devices[testClientId].status.Error).toEqual(result.failure)
      })

      it('keeps the original structured failure when the deactivation path is taken', async () => {
        const testClientId = 'extract-domain-cert-client'
        devices[testClientId] = createExtractDomainCertTestDevice(testClientId)

        const result = await runExtractDomainCertFailureFlow({
          testClientId,
          amtDomainOutput: null,
          tlsCCMComplete: true
        })

        expect(result.statesVisited).toContain('DEACTIVATION')
        // The legacy text gains the ACM suffix, but the structured failure still names the root cause.
        expect(result.errorMessage.endsWith('.ACM activation failed.')).toBe(true)
        expect(result.failure).toMatchObject({
          Code: 'RPS_CERT_DOMAIN_SUFFIX_MISMATCH',
          Step: 'EXTRACT_DOMAIN_CERT'
        })
      })
    })
    it('should eventually reach FAILED if not in ACM mode', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj

        config.guards = {
          isAdminMode: () => true,
          isCertNotAdded: () => false,
          maxCertLength: () => false,
          canUpgrade: () => false,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInCCM: () => true,
          isDeviceActivatedInACM: () => false,
          isDeviceAdminModeActivated: () => false,
          hasToUpgrade: () => true
        }

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'FINAL'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach PROVISIONED if device is upgraded to ACM on AMT15 device with hasToUpgrade', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          hasCIRAProfile: () => true,
          isDeviceActivatedInACM: () => true,
          hasToUpgrade: () => true
        }
        config.actors!.sendAdminSetup = fromPromise(
          async ({ input }) => await Promise.reject(new GATEWAY_TIMEOUT_ERROR())
        )
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'CHECK_ACTIVATION_ON_AMT',
          'CHANGE_AMT_PASSWORD',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'CIRA',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))
    it('should eventually reach "ERROR" if Check Activation fails', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          hasCIRAProfile: () => true,
          isDeviceActivatedInACM: () => true,
          hasToUpgrade: () => true
        }
        config.actors!.getActivationStatus = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        config.actors!.sendAdminSetup = fromPromise(
          async ({ input }) => await Promise.reject(new GATEWAY_TIMEOUT_ERROR())
        )
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'CHECK_ACTIVATION_ON_AMT',
          'ERROR'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('ERROR') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))
    it('should eventually reach PROVISIONED if device is upgraded to ACM on AMT15 device', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.certChainPfx = {
          provisioningCertificateObj: {
            certChain: [
              'leaf',
              'inter1',
              'root'
            ],
            privateKey: null
          },
          fingerprint: {
            sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c',
            sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef'
          },
          hashAlgorithm: 'sha256'
        }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        devices[context.clientId].ClientData.payload.currentMode = 1
        devices[context.clientId].ClientData.payload.ver = '15.0.0' // AMT15 device

        // Set up profile for ACM activation
        context.profile = {
          profileName: 'acm-profile',
          activation: ClientAction.ADMINCTLMODE,
          amtPassword: 'Intel123!',
          ciraConfigName: 'cira-config',
          tags: ['acm']
        } as any

        // Configure guards for upgrade scenario
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => true,
          hasToUpgrade: () => true,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInACM: () => true,
          isDeviceActivatedInCCM: () => true
        }

        config.actors!.sendUpgradeClientToAdmin = fromPromise(
          async ({ input }) => await Promise.reject(new GATEWAY_TIMEOUT_ERROR())
        )

        config.actors!.getActivationStatus = fromPromise(async ({ input }) => {
          return {
            Envelope: {
              Header: {},
              Body: {
                IPS_HostBasedSetupService: {
                  CurrentControlMode: 2,
                  AllowedControlModes: [2, 1],
                  ConfigurationNonce: 'SkqopmngrtkhdvcteznRbEdgqpc='
                }
              }
            }
          }
        })
        config.actors!.getAMTProfile = fromPromise(async ({ input }) => await Promise.resolve(context.profile))
        config.actors!.changeAMTPassword = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'UPGRADE_TO_ADMIN_SETUP',
          'CHECK_ACTIVATION_ON_AMT',
          'CHANGE_AMT_PASSWORD',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'CIRA',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]

        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach ERROR if MEBx password setting fails during AMT15 upgrade', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.certChainPfx = {
          provisioningCertificateObj: {
            certChain: [
              'leaf',
              'inter1',
              'root'
            ],
            privateKey: null
          },
          fingerprint: {
            sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c',
            sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef'
          },
          hashAlgorithm: 'sha256'
        }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        devices[context.clientId].ClientData.payload.currentMode = 1
        devices[context.clientId].ClientData.payload.ver = '15.0.0'

        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          canUpgrade: () => true,
          hasToUpgrade: () => true,
          isUpgraded: () => true,
          hasCIRAProfile: () => true,
          isDeviceActivatedInACM: ({ context }) => {
            return context.message?.Envelope?.Body?.IPS_HostBasedSetupService?.CurrentControlMode === 2
          },
          isDeviceActivatedInCCM: () => true
        }

        config.actors!.sendUpgradeClientToAdmin = fromPromise(
          async ({ input }) => await Promise.reject(new GATEWAY_TIMEOUT_ERROR())
        )
        config.actors!.getActivationStatus = fromPromise(async ({ input }) => {
          return {
            Envelope: {
              Header: {},
              Body: {
                IPS_HostBasedSetupService: {
                  CurrentControlMode: 2,
                  AllowedControlModes: [2, 1],
                  ConfigurationNonce: 'SkqopmngrtkhdvcteznRbEdgqpc='
                }
              }
            }
          }
        })

        config.actors!.changeAMTPassword = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )

        config.actors!.setMEBxPassword = fromPromise(
          async ({ input }) => await Promise.reject(new Error('MEBx password setting failed'))
        )
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'UPGRADE_TO_ADMIN_SETUP',
          'CHECK_ACTIVATION_ON_AMT',
          'CHANGE_AMT_PASSWORD',
          'SET_MEBX_PASSWORD',
          'ERROR'
        ]

        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)

          if (state.matches('ERROR') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach PROVISIONED if device is activated in ACM with TLS activation', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.certChainPfx = {
          provisioningCertificateObj: {
            certChain: [
              'leaf',
              'inter1',
              'root'
            ],
            privateKey: null
          },
          fingerprint: {
            sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c',
            sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef'
          },
          hashAlgorithm: 'sha256'
        }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        devices[context.clientId].ClientData.payload.currentMode = 0
        devices[context.clientId].ClientData.payload.ver = '19.0.0'

        context.profile = {
          profileName: 'tls-acm-profile',
          activation: ClientAction.ADMINCTLMODE,
          amtPassword: 'Intel123!',
          mebxPassword: 'Intel123!',
          ciraConfigName: 'cira-config',
          tags: ['tls', 'acm']
        } as any

        // Initialize TLS activation flags
        context.tlsCCMComplete = false
        context.tlsACMComplete = false

        // Configure guards for TLS activation two-phase flow
        config.guards = {
          isAdminMode: () => true,

          isTlsActivation: ({ context }) => {
            const device = devices[context.clientId]
            return (
              context.profile?.activation === ClientAction.ADMINCTLMODE &&
              parseFloat(device.ClientData.payload.ver) >= 19 &&
              device.ClientData.payload.currentMode === 0 &&
              !context.tlsCCMComplete
            )
          },

          isTlsCCMComplete: ({ context }) => context.tlsCCMComplete === true,
          isTlsACMComplete: ({ context }) => context.tlsACMComplete === true,

          isDeviceCommittedInCCM: ({ context }) => {
            const device = devices[context.clientId]
            return (
              context.message?.Envelope?.Body?.CommitChanges_OUTPUT?.ReturnValue === 0 &&
              parseFloat(device.ClientData.payload.ver) >= 19 &&
              context.profile?.activation === ClientAction.ADMINCTLMODE &&
              !context.tlsACMComplete
            )
          },
          isDeviceAdminModeActivated: ({ context }) => {
            return context.message?.Envelope?.Body?.AdminSetup_OUTPUT?.ReturnValue === 0
          },
          maxCertLength: () => false,
          hasCIRAProfile: () => true,
          hasToUpgrade: ({ context }) => {
            return context.tlsCCMComplete && !context.tlsACMComplete
          },
          canActivate: () => true,
          canUpgrade: ({ context }) => {
            const device = devices[context.clientId]
            return (
              (device.ClientData.payload.currentMode === 1 || context.tlsCCMComplete === true) &&
              context.profile?.activation === ClientAction.ADMINCTLMODE
            )
          },
          isUpgraded: ({ context }) => {
            return context.message?.Envelope?.Body?.UpgradeClientToAdmin_OUTPUT?.ReturnValue === 0
          },
          isActivated: () => false,
          isCertExtracted: ({ context }) => context.certChainPfx != null,
          isValidCert: ({ context }) => devices[context.clientId].certObj != null,
          isCertNotAdded: ({ context }) => {
            return context.message?.Envelope?.Body?.AddNextCertInChain_OUTPUT?.ReturnValue !== 0
          }
        }

        config.actors!.getAMTProfile = fromPromise(async ({ input }) => await Promise.resolve(context.profile))
        config.actors!.sendClientSetup = fromPromise(async ({ input }) => {
          const device = devices[input.clientId]
          device.connectionParams.username = AMTUserName
          device.connectionParams.password = device.amtPassword ?? ''

          return await Promise.resolve({
            Envelope: {
              Header: {},
              Body: { Setup_OUTPUT: { ReturnValue: 0 } }
            }
          })
        })
        config.actors!.commitChanges = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { CommitChanges_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )
        config.actors!.sendAdminSetup = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { AdminSetup_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )
        config.actors!.sendUpgradeClientToAdmin = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { UpgradeClientToAdmin_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )
        config.actors!.changeAMTPassword = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { SetAdminAclEntryEx_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )
        config.actors!.setMEBxPassword = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { SetMEBXPassword_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )
        config.actors!.saveDeviceInfoToSecretProvider = fromPromise(async ({ input }) => await Promise.resolve(true))
        config.actors!.saveDeviceInfoToMPS = fromPromise(async ({ input }) => await Promise.resolve(true))
        config.actors!.checkAmtTlsState = fromPromise(
          async () => await Promise.resolve({ tlsEnabled: false, hasCredentialContext: false })
        )
        config.actors!.unconfiguration = fromPromise(
          async ({ input }) => await Promise.resolve({ clientId: input.clientId })
        )
        config.actors!.networkConfiguration = fromPromise(
          async ({ input }) => await Promise.resolve({ clientId: input.clientId })
        )
        config.actors!.featuresConfiguration = fromPromise(
          async ({ input }) => await Promise.resolve({ clientId: input.clientId })
        )
        config.actors!.cira = fromPromise(async ({ input }) => await Promise.resolve({ clientId: input.clientId }))
        const mockActivationMachine = activation.machine.provide(config)
        // TLS activation flow: CCM activation → DMT cert generation → port switch → TLS tunnel → ACM upgrade
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'CHECK_TLS_PROVISIONING_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'SETUP',
          'COMMIT_CHANGES',
          'DELAYED_TRANSITION',
          'FETCH_POST_PROVISIONING_ROOT_KEY',
          'TLS',
          'SAVE_POST_PROVISIONING_CERTS',
          'SIGNAL_PORT_SWITCH',
          'INIT_TLS_TUNNEL_CONNECTION',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'UPGRADE_TO_ADMIN_SETUP',
          'COMMIT_CHANGES',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'CIRA',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]

        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          if (state.matches('CHECK_SETUP') && !context.tlsCCMComplete) {
            context.tlsCCMComplete = true
          } else if (state.matches('UPDATE_CREDENTIALS') && context.tlsCCMComplete && !context.tlsACMComplete) {
            context.hasToUpgrade = true
          } else if (state.matches('CHECK_UPGRADE') && context.tlsCCMComplete && !context.tlsACMComplete) {
            context.tlsACMComplete = true
          }

          expect(state.matches(expectedState)).toBe(true)

          // Handle timers
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            console.log('TLS activation ACM flow completed successfully')
            resolve()
          } else if (state.matches('FAILED') || state.matches('ERROR')) {
            console.log(`Unexpected failure state: ${state.value}`)
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach PROVISIONED in Admin mode with CIRA profile', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          hasCIRAProfile: () => true
        }
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'DELAYED_TRANSITION',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'CIRA',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(10000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should eventually reach FAILED at GET_AMT_PROFILE', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false
        }
        config.actors!.getAMTProfile = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'FINAL'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('records a structured failure with step GET_AMT_PROFILE when the profile lookup fails', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false
        }
        config.actors!.getAMTProfile = fromPromise(
          async ({ input }) => await Promise.reject(new Error('connection refused'))
        )
        const mockActivationMachine = activation.machine.provide(config)
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          if (state.matches('FINAL')) {
            try {
              expect(state.context.errorMessage).toBe('Failed to get amt profile from database')
              expect(state.context.failure).toEqual({
                Code: 'RPS_DB_PROFILE_READ_FAILED',
                Component: 'Activation',
                Step: 'GET_AMT_PROFILE',
                Reason: 'AMT profile could not be read from the database',
                Detail: 'connection refused'
              })
              resolve()
            } catch (err) {
              reject(err)
            }
          }
        })
        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('maps a gateway timeout in an onError branch to WSMAN_TIMEOUT', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false
        }
        config.actors!.getAMTDomainCert = fromPromise(
          async ({ input }) => await Promise.reject(new GATEWAY_TIMEOUT_ERROR())
        )
        const mockActivationMachine = activation.machine.provide(config)
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          if (state.matches('FINAL')) {
            try {
              expect(state.context.errorMessage).toBe('Failed to get amt domain certificate from database')
              expect(state.context.failure).toEqual({
                Code: 'WSMAN_TIMEOUT',
                Component: 'Activation',
                Step: 'GET_AMT_DOMAIN_CERT',
                Reason: 'Timed out waiting for a WSMAN response from AMT',
                Detail: 'Gateway Timeout'
              })
              resolve()
            } catch (err) {
              reject(err)
            }
          }
        })
        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('carries the AdminSetup ReturnValue when it is non-zero', () =>
      new Promise<void>((resolve, reject) => {
        context.certChainPfx = {
          provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey: null },
          fingerprint: {
            sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c',
            sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a',
            sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef'
          },
          hashAlgorithm: 'sha256'
        }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        context.tlsCCMComplete = false
        config.guards = {
          isAdminMode: () => true,
          isCertNotAdded: () => false,
          maxCertLength: () => false,
          isDeviceActivatedInACM: () => false,
          shouldDeactivate: () => false
        }
        // AMT rejects AdminSetup with a non-zero ReturnValue; the real isDeviceAdminModeActivated guard reads it.
        config.actors!.sendAdminSetup = fromPromise(
          async ({ input }) =>
            await Promise.resolve({ Envelope: { Body: { AdminSetup_OUTPUT: { ReturnValue: 2054 } } } })
        )
        const mockActivationMachine = activation.machine.provide(config)
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          if (state.matches('FINAL')) {
            try {
              expect(state.context.errorMessage).toBe('Failed to activate in admin control mode.')
              expect(state.context.failure).toEqual({
                Code: 'RPS_ACTIVATION_FAILED',
                Component: 'Activation',
                Step: 'CHECK_ADMIN_SETUP',
                Reason: 'Device activation failed',
                AmtReturnValue: 2054
              })
              resolve()
            } catch (err) {
              reject(err)
            }
          }
        })
        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('assigns the structured failure forwarded by the error machine on ONFAILED', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = { shouldDeactivate: () => false }
        const failure = {
          Code: 'WSMAN_BAD_REQUEST',
          Component: 'Activation' as const,
          Step: 'BADREQUEST',
          Reason: 'AMT rejected the WSMAN request as malformed (HTTP 400)',
          HttpStatus: 400
        }
        const mockActivationMachine = activation.machine.provide(config)
        const snapshot = mockActivationMachine.resolveState({ value: 'ERROR', context })
        const acmActivationService = createActor(mockActivationMachine, { snapshot })
        acmActivationService.subscribe((state) => {
          if (state.matches('FINAL')) {
            try {
              expect(state.context.errorMessage).toBe('Bad Request')
              expect(state.context.failure).toEqual(failure)
              resolve()
            } catch (err) {
              reject(err)
            }
          }
        })
        acmActivationService.start()
        acmActivationService.send({ type: 'ONFAILED', output: 'Bad Request', failure } as any)
      }))

    it.each([
      [
        'ADMIN_SETUP',
        'send-adminsetup',
        'AdminSetup',
        'CHECK_ADMIN_SETUP'
      ],
      [
        'UPGRADE_TO_ADMIN_SETUP',
        'send-upgrade-to-admin',
        'UpgradeClientToAdmin',
        'CHECK_UPGRADE'
      ]
    ])('keeps the %s return value as the cause when the failure leads to deactivation', (state, id, method, step) => {
      config.guards = {
        isTlsCCMComplete: () => false,
        isTlsUpgradeSuccessful: () => false,
        isDeviceAdminModeActivated: () => false,
        isDeviceActivatedInACM: () => false,
        isUpgraded: () => false,
        shouldDeactivate: () => true
      }
      const mockActivationMachine = activation.machine.provide(config)
      const snapshot = mockActivationMachine.resolveState({ value: state, context })
      const next = getNextSnapshot(mockActivationMachine, snapshot, {
        type: `xstate.done.actor.${id}`,
        output: { Envelope: { Body: { [`${method}_OUTPUT`]: { ReturnValue: 2 } } } }
      } as any)
      expect(next.value).toBe('DEACTIVATION')
      expect(next.context.failure).toMatchObject({
        Code: 'IPS_RV_INVALID_STATE',
        Component: 'Activation',
        Step: step,
        AmtReturnValue: 2
      })
    })

    describe('activation call that timed out and is verified on AMT', () => {
      const notActivated = { Envelope: { Body: { IPS_HostBasedSetupService: { CurrentControlMode: 0 } } } }
      const timeOutThenCheck = (state: string, id: string, call: string, guards: Record<string, () => boolean>) => {
        config.guards = {
          isTlsACMPhase: () => false,
          isTlsCCMComplete: () => false,
          isTlsUpgradeSuccessful: () => false,
          isDeviceAdminModeActivated: () => false,
          isDeviceClientModeActivated: () => false,
          isDeviceActivatedInACM: () => false,
          isDeviceActivatedInCCM: () => false,
          isDeviceCommittedInCCM: () => false,
          isDeviceCommittedInCCMMode: () => false,
          isUpgraded: () => false,
          shouldDeactivate: () => false,
          ...guards
        }
        const machine = activation.machine.provide(config)
        // The call throws on the gateway timeout.
        devices[clientId].lastWsmanCall = call
        devices[clientId].wsmanCallFailed = true
        const checking = getNextSnapshot(machine, machine.resolveState({ value: state, context }), {
          type: `xstate.error.actor.${id}`,
          error: new GATEWAY_TIMEOUT_ERROR()
        } as any)
        expect(checking.value).toBe('CHECK_ACTIVATION_ON_AMT')
        // The check is answered, and shows the device is still not activated.
        devices[clientId].lastWsmanCall = 'IPS_HostBasedSetupService.Get'
        devices[clientId].wsmanCallFailed = false
        return getNextSnapshot(machine, checking, {
          type: 'xstate.done.actor.get-activationstatus',
          output: notActivated
        } as any)
      }

      it.each([
        [
          'ADMIN_SETUP',
          'send-adminsetup',
          'IPS_HostBasedSetupService.AdminSetup',
          { hasToUpgrade: () => false, isAdminMode: () => true },
          'Failed to activate in admin control mode.'
        ],
        [
          'UPGRADE_TO_ADMIN_SETUP',
          'send-upgrade-to-admin',
          'IPS_HostBasedSetupService.UpgradeClientToAdmin',
          { hasToUpgrade: () => true },
          'Failed to upgrade to admin control mode.'
        ],
        [
          'SETUP',
          'send-setup',
          'IPS_HostBasedSetupService.Setup',
          { hasToUpgrade: () => false, isAdminMode: () => false },
          'Failed to activate in client control mode.'
        ],
        [
          'COMMIT_CHANGES',
          'commit-changes',
          'AMT_SetupAndConfigurationService.CommitChanges',
          { hasToUpgrade: () => false, isAdminMode: () => false },
          'Failed to activate in client control mode.'
        ]
      ])('reports the %s timeout when the check shows the device is not activated', (state, id, call, guards, text) => {
        const final = timeOutThenCheck(state, id, call, guards)
        expect(final.value).toBe('FINAL')
        expect(final.context.errorMessage).toBe(text)
        expect(final.context.failure).toEqual({
          Code: 'WSMAN_TIMEOUT',
          Component: 'Activation',
          Step: state,
          Reason: 'Timed out waiting for a WSMAN response from AMT',
          Detail: 'Gateway Timeout',
          WsmanCall: call
        })
      })

      it.each([
        [
          'ADMIN_SETUP',
          'send-adminsetup',
          'IPS_HostBasedSetupService.AdminSetup',
          { hasToUpgrade: () => false, isAdminMode: () => true }
        ],
        [
          'UPGRADE_TO_ADMIN_SETUP',
          'send-upgrade-to-admin',
          'IPS_HostBasedSetupService.UpgradeClientToAdmin',
          { hasToUpgrade: () => true }
        ]
      ])('keeps the %s timeout as the cause when the failure leads to deactivation', (state, id, call, guards) => {
        const next = timeOutThenCheck(state, id, call, { ...guards, shouldDeactivate: () => true })
        expect(next.value).toBe('DEACTIVATION')
        expect(next.context.failure).toMatchObject({ Code: 'WSMAN_TIMEOUT', Step: state, WsmanCall: call })
      })

      it('does not report a timeout from an earlier call once the call is sent again', () => {
        config.guards = {
          isCertNotAdded: () => false,
          maxCertLength: () => false,
          canUpgrade: () => false,
          isTlsCCMComplete: () => false,
          isDeviceAdminModeActivated: () => false,
          isDeviceActivatedInACM: () => false,
          shouldDeactivate: () => false
        }
        const machine = activation.machine.provide(config)
        const stale = {
          Code: 'WSMAN_TIMEOUT',
          Component: 'Activation' as const,
          Step: 'COMMIT_CHANGES',
          Reason: 'Timed out waiting for a WSMAN response from AMT'
        }
        const before = machine.resolveState({
          value: 'ADD_NEXT_CERT_IN_CHAIN',
          context: { ...context, pendingTimeout: stale }
        })
        const sending = getNextSnapshot(machine, before, {
          type: 'xstate.done.actor.send-certificate',
          output: { Envelope: { Body: { AddNextCertInChain_OUTPUT: { ReturnValue: 0 } } } }
        } as any)
        expect(sending.value).toBe('ADMIN_SETUP')
        expect(sending.context.pendingTimeout).toBeUndefined()
        const final = getNextSnapshot(machine, sending, {
          type: 'xstate.done.actor.send-adminsetup',
          output: { Envelope: { Body: { AdminSetup_OUTPUT: { ReturnValue: 2054 } } } }
        } as any)
        expect(final.value).toBe('FINAL')
        expect(final.context.failure).toMatchObject({
          Code: 'RPS_ACTIVATION_FAILED',
          Step: 'CHECK_ADMIN_SETUP',
          AmtReturnValue: 2054
        })
      })
    })

    it('reports the step that entered the error machine, not the error machine state', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = { shouldDeactivate: () => false }
        const recorded = {
          Code: 'WSMAN_TIMEOUT',
          Component: 'Activation' as const,
          Step: 'ADD_NEXT_CERT_IN_CHAIN',
          Reason: 'Timed out waiting for a WSMAN response from AMT'
        }
        const fromErrorMachine = {
          Code: 'WSMAN_REQUEST_FAILED',
          Component: 'Activation' as const,
          Step: 'UNKNOWN',
          Reason: 'WSMAN request to AMT failed'
        }
        const mockActivationMachine = activation.machine.provide(config)
        const snapshot = mockActivationMachine.resolveState({
          value: 'ERROR',
          context: { ...context, failure: recorded }
        })
        const acmActivationService = createActor(mockActivationMachine, { snapshot })
        acmActivationService.subscribe((state) => {
          if (state.matches('FINAL')) {
            try {
              expect(state.context.failure).toEqual(recorded)
              // The error machine could not classify the response: the legacy text names what failed.
              expect(state.context.errorMessage).toBe('Timed out waiting for a WSMAN response from AMT')
              resolve()
            } catch (err) {
              reject(err)
            }
          }
        })
        acmActivationService.start()
        acmActivationService.send({
          type: 'ONFAILED',
          output: 'Unknown error has occured',
          failure: fromErrorMachine
        } as any)
      }))

    it('should eventually reach FAILED at GET_AMT_PROFILE if ACTIVATED', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false
        }
        config.actors!.getAMTProfile = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'FINAL'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATED', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('should eventually reach FAILED at "GET_AMT_DOMAIN_CERT', () =>
      new Promise<void>((resolve, reject) => {
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false
        }
        config.actors!.getAMTDomain = fromPromise(async ({ input }) => await Promise.reject(new Error()))
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'FINAL'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('should eventually reach FAILED at CHECKCERTCHAINRESPONSE', () =>
      new Promise<void>((resolve, reject) => {
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha384: 'bb00173b0fb55bc1b24fff5a32a02d210d2bbe16dc6ba4f8300729c1d545313a66930bcd1bcf9ed5a76e82ce602ef04a', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          isCertNotAdded: () => true
        }
        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'FINAL'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
      }))

    it('should send success message to device', () => {
      context.status = 'success'
      devices[clientId].status = { Status: 'Admin control mode.' }
      activation.sendMessageToDevice({ context })
      expect(sendSpy).toHaveBeenCalled()
      expect(devices[clientId].status.Components?.Activation?.Result).toEqual('Success')
      // The full status is sent to RPC, keeping the legacy prose Status for backwards compatibility
      // alongside the structured Components block. The confusing roll-up/version fields are gone.
      const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
      expect(sentPayload.Status).toEqual('Admin control mode.')
      expect(sentPayload.Components?.Activation?.Result).toEqual('Success')
      expect(sentPayload.ComponentsRollup).toBeUndefined()
      expect(sentPayload.ComponentsVersion).toBeUndefined()
    })
    it('should update Credentials', () => {
      activation.updateCredentials({ context })
      expect(devices[context.clientId].connectionParams.username).toBe(AMTUserName)
    })

    it('should send error message to device', () => {
      context.status = 'error'
      context.message = null
      // Device never reached an activated control mode, so Activation is recorded as a Failure.
      devices[clientId].activationStatus = false
      activation.sendMessageToDevice({ context })
      // The full status object is serialized to RPC unchanged for backwards compatibility (issue #2665).
      expect(responseMessageSpy).toHaveBeenCalledWith(
        context.clientId,
        context.message,
        context.status,
        'failed',
        JSON.stringify(devices[clientId].status)
      )
      const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
      expect(sentPayload.ComponentsRollup).toBeUndefined()
      expect(sentPayload.ComponentsVersion).toBeUndefined()
      expect(devices[clientId].status.Components?.Activation?.Result).toEqual('Failure')
      expect(sendSpy).toHaveBeenCalled()
    })

    it('sends a structured Error block carrying the failing step and code on error', () => {
      context.status = 'error'
      context.message = null
      context.errorMessage = 'Failed to get amt profile from database'
      context.failure = {
        Code: 'RPS_DB_PROFILE_READ_FAILED',
        Component: 'Activation',
        Step: 'GET_AMT_PROFILE',
        Reason: 'AMT profile could not be read from the database'
      }
      devices[clientId].activationStatus = false
      const errorLogSpy = vi.spyOn(activation.logger, 'error')
      activation.sendMessageToDevice({ context })

      const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
      // Legacy flat text is unchanged; the structured block rides alongside it.
      expect(sentPayload.Status).toEqual('Failed to get amt profile from database')
      expect(sentPayload.Error).toEqual(context.failure)
      expect(sentPayload.Components.Activation).toMatchObject({
        Result: 'Failure',
        Code: 'RPS_DB_PROFILE_READ_FAILED',
        Step: 'GET_AMT_PROFILE'
      })
      // One structured log line carries the same content as the wire block.
      const failureLine = errorLogSpy.mock.calls
        .map((c) => c[0] as string)
        .find((l) => l.startsWith('Provisioning failure: '))
      expect(failureLine).toBeDefined()
      expect(JSON.parse(failureLine!.replace('Provisioning failure: ', ''))).toMatchObject({
        flow: 'activation',
        clientId,
        ...context.failure
      })
    })

    it('does not resend the Error block of an earlier failed attempt on success', () => {
      context.status = 'success'
      devices[clientId].activationStatus = true
      devices[clientId].status = {
        Status: 'Admin control mode.',
        Error: { Code: 'WSMAN_TIMEOUT', Component: 'Activation', Step: 'ADMIN_SETUP', Reason: 'Timed out' }
      }
      activation.sendMessageToDevice({ context })
      const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
      expect(sentPayload.Error).toBeUndefined()
    })

    // A device reports Details without a trailing period; some status texts end with one.
    it.each([
      ['Client control mode', 'Client control mode'],
      ['Client control mode.', 'Client control mode'],
      ['Client control mode (TLS activation Phase 1).', 'Client control mode (TLS activation Phase 1)']
    ])(
      'says the device was left in client control mode when the upgrade to admin control mode failed (Details: %s)',
      (details, kept) => {
        context.status = 'error'
        context.errorMessage = 'Timed out waiting for a WSMAN response from AMT'
        context.profile = { ...context.profile, activation: ClientAction.ADMINCTLMODE }
        devices[clientId].activationStatus = true
        devices[clientId].status = {
          Components: { Activation: { Result: 'Success', Mode: 'CCM', Details: details } }
        }
        activation.sendMessageToDevice({ context })
        const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
        expect(sentPayload.Components.Activation).toEqual({
          Result: 'Success',
          Mode: 'CCM',
          Details: `${kept}; upgrade to admin control mode failed, device left in client control mode`
        })
      }
    )

    it('does not add the client control mode note when the device was deactivated or the profile asked for CCM', () => {
      context.status = 'error'
      devices[clientId].activationStatus = true
      const activated = { Result: 'Success' as const, Mode: 'CCM' as const, Details: 'Client control mode.' }
      devices[clientId].status = { Components: { Activation: { ...activated } } }
      context.profile = { ...context.profile, activation: ClientAction.ADMINCTLMODE }
      context.deactivated = true
      activation.sendMessageToDevice({ context })
      expect(JSON.parse(responseMessageSpy.mock.calls[0][4]).Components.Activation.Details).toBe('Client control mode.')

      devices[clientId].status = { Components: { Activation: { ...activated } } }
      context.profile = { ...context.profile, activation: ClientAction.CLIENTCTLMODE }
      context.deactivated = false
      activation.sendMessageToDevice({ context })
      expect(JSON.parse(responseMessageSpy.mock.calls[1][4]).Components.Activation.Details).toBe('Client control mode.')
    })

    it('does not blame a non-fatal component failure when the root context has no failure', () => {
      context.status = 'error'
      context.message = null
      context.failure = undefined
      devices[clientId].activationStatus = true
      devices[clientId].status = {
        Components: {
          Activation: { Result: 'Success', Mode: 'ACM' },
          WirelessNetwork: {
            Result: 'Failure',
            Details: 'Failed to add corp-wifi',
            Code: 'AMT_METHOD_FAILED',
            Step: 'ADD_WIFI_SETTINGS',
            AmtReturnValue: 2066
          }
        }
      }
      activation.sendMessageToDevice({ context })
      const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
      expect(sentPayload.Error).toMatchObject({
        Code: 'RPS_ACTIVATION_FAILED',
        Component: 'Activation',
        Step: 'UNKNOWN'
      })
      expect(sentPayload.Error.AmtReturnValue).toBeUndefined()
    })

    it('on a component failure, sends the full NotApplicable set to RPC but logs only the components that ran', () => {
      context.status = 'error'
      context.message = null
      devices[clientId].activationStatus = false
      // TLS genuinely ran and failed; nothing else was attempted.
      devices[clientId].status = { Components: { TLS: { Result: 'Failure', Details: 'TLS handshake failed' } } }
      const loggerSpy = vi.spyOn(activation.logger, 'info')
      activation.sendMessageToDevice({ context })

      // Wire to RPC: full set incl. the NotApplicable backfill (backwards compatibility).
      const sentPayload = JSON.parse(responseMessageSpy.mock.calls[0][4])
      expect(sentPayload.Components.TLS.Result).toEqual('Failure')
      expect(sentPayload.Components.CIRAProxy.Result).toEqual('NotApplicable')
      expect(sentPayload.Components.WiredNetwork.Result).toEqual('NotApplicable')

      // Log: the failed TLS stays; the NotApplicable fillers are stripped out.
      const loggedRaw = (loggerSpy.mock.calls.at(-1)?.[0] as string).replace('Provisioning status: ', '')
      const logged = JSON.parse(loggedRaw)
      expect(logged.status.TLS.Result).toEqual('Failure')
      expect(logged.status.Activation.Result).toEqual('Failure')
      expect(logged.status.CIRAProxy).toBeUndefined()
      expect(logged.status.WiredNetwork).toBeUndefined()
    })
  })

  describe('TLS-enforced device flows', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('should reach PROVISIONED for TLS-enforced CCM on AMT 19+ with post-provisioning DMT cert', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.tlsCCMComplete = false
        context.tlsACMComplete = false
        context.profile.activation = 'ccmactivate'
        devices[clientId].ClientData.payload.ver = '19.0.0'
        devices[clientId].ClientData.payload.action = ClientAction.CLIENTCTLMODE
        devices[clientId].tlsEnforced = true

        config.guards = {
          isAdminMode: () => false,
          isTlsActivation: () => false,
          isDeviceClientModeActivated: () => true,
          hasCIRAProfile: () => false,
          isDigestRealmInvalid: () => false,
          canActivate: () => true,
          isActivated: () => false,
          isTLSEnforced: () => true,
          isAMT19OrNewer: () => true,
          needsPostProvisioningTLS: () => true
        }

        config.actors!.getAMTProfile = fromPromise(
          async () =>
            await Promise.resolve({
              clientId,
              profile: {
                profileName: 'ccm-tls',
                activation: 'ccmactivate',
                amtPassword: 'Intel123!'
              }
            })
        )
        config.actors!.commitChanges = fromPromise(
          async ({ input }) =>
            await Promise.resolve({
              Envelope: {
                Header: {},
                Body: { CommitChanges_OUTPUT: { ReturnValue: 0 } }
              }
            })
        )

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'SETUP',
          'COMMIT_CHANGES',
          'WAIT_AFTER_COMMIT',
          'DELAYED_TRANSITION',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'FETCH_POST_PROVISIONING_ROOT_KEY',
          'TLS',
          'SAVE_POST_PROVISIONING_CERTS',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const ccmActivationService = createActor(mockActivationMachine, { input: context })
        ccmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('WAIT_AFTER_COMMIT') || state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(60000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        ccmActivationService.start()
        ccmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should reach PROVISIONED for TLS-enforced Admin mode and skip TLS config', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()
        context.certChainPfx = { provisioningCertificateObj: { certChain: [
              'leaf',
              'inter1',
              'root'
            ], privateKey:
              null }, fingerprint: { sha256: '82f2ed575db4abe462499cf550dbff9584980d70a0272894639c3653b9ad932c', sha1: '47d7b7db23f3e300189f54802482b1bd18b945ef' }, hashAlgorithm: 'sha256' }
        devices[context.clientId].certObj = context.certChainPfx.provisioningCertificateObj
        devices[clientId].tlsEnforced = true

        config.guards = {
          isAdminMode: () => true,
          maxCertLength: () => false,
          hasCIRAProfile: () => false,
          isTLSEnforced: () => true
        }

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'GET_AMT_DOMAIN_CERT',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'IPS_HOST_BASED_SETUP_SERVICE',
          'ADD_NEXT_CERT_IN_CHAIN',
          'ADMIN_SETUP',
          'DELAYED_TRANSITION',
          'SET_MEBX_PASSWORD',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const acmActivationService = createActor(mockActivationMachine, { input: context })
        acmActivationService.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(60000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        acmActivationService.start()
        acmActivationService.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('should reach FAILED when TLS tunnel initialization fails', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.tlsCCMComplete = false
        context.tlsACMComplete = false
        context.profile.activation = 'ccmactivate'
        devices[clientId].tlsEnforced = true

        config.guards = {
          isAdminMode: () => false,
          isTlsActivation: () => false,
          isActivated: () => false
        }

        config.actors!.initializeTLSTunnel = fromPromise(
          async () => await Promise.reject(new Error('TLS handshake failed'))
        )

        const mockActivationMachine = activation.machine.provide(config)
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'INIT_TLS_TUNNEL',
          'FINAL'
        ]
        const service = createActor(mockActivationMachine, { input: context })
        service.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('FINAL') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        service.start()
        service.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    describe('tunnel failure status', () => {
      it('names a refused chain in the provisioning status', () => {
        const error = new AmtChainVerificationError('full reason', 'Intel DICE chain verification failed: not trusted')

        expect(activation.tlsTunnelFailureMessage(error, 'Failed to initialize TLS tunnel')).toBe(
          'Intel DICE chain verification failed: not trusted'
        )
      })

      it('keeps the generic text for any other failure', () => {
        expect(activation.tlsTunnelFailureMessage(new Error('socket hang up'), 'Failed to initialize TLS tunnel')).toBe(
          'Failed to initialize TLS tunnel'
        )
        expect(activation.tlsTunnelFailureMessage(undefined, 'Failed to initialize TLS tunnel')).toBe(
          'Failed to initialize TLS tunnel'
        )
      })

      it.each([
        [
          new AmtChainVerificationError('full reason', 'Intel DICE chain verification failed: not trusted'),
          'Intel DICE chain verification failed: not trusted'
        ],
        [new Error('socket hang up'), 'Failed to initialize TLS tunnel']
      ])('records the right status when the tunnel fails with %s', (error, expected) => {
        const machine = activation.machine.provide({ actions: { 'Send Message to Device': () => {} } })
        const snapshot = machine.resolveState({ value: 'INIT_TLS_TUNNEL', context: { ...context } })

        const next = getNextSnapshot(machine, snapshot, { type: 'xstate.error.actor.init-tls-tunnel', error })

        expect(next.context.errorMessage).toBe(expected)
        expect(next.value).toBe('FINAL')
      })
    })

    describe('provisioning certificate chain check', () => {
      interface Info {
        role: string
        name: string
        hashAlgorithm: string | null
        rsaKeySize: number | null
      }
      const cert = (role: string, hashAlgorithm: string | null, rsaKeySize: number | null = 3072): Info => ({
        role,
        name: `${role}-ca`,
        hashAlgorithm,
        rsaKeySize
      })
      const goodChain = (): Info[] => [
        cert('leaf', 'sha384'),
        cert('intermediate', 'sha384'),
        cert('root', 'sha384')
      ]

      it.each([
        // With weakAlgorithmsRemoved true the firmware needs SHA-384 and RSA-3072 on every certificate, so the chain is rejected before the device is contacted.
        {
          payload: { ver: '22.0.0', weakAlgorithmsRemoved: true },
          chain: [cert('leaf', 'sha256'), cert('root', 'sha384')],
          expected: ['leaf "leaf-ca"', 'signed with sha256']
        },
        {
          payload: { ver: '22.0.0', weakAlgorithmsRemoved: true },
          chain: [
            cert('leaf', 'sha384'),
            cert('intermediate', 'sha256'),
            cert('root', 'sha384')
          ],
          expected: ['intermediate "intermediate-ca"', 'signed with sha256']
        },
        {
          payload: { ver: '22.0.0', weakAlgorithmsRemoved: true },
          chain: [cert('leaf', 'sha384'), cert('root', 'sha256')],
          expected: ['root "root-ca"', 'signed with sha256']
        },
        {
          payload: { ver: '22.0.0', weakAlgorithmsRemoved: true },
          chain: [
            cert('leaf', 'sha384'),
            cert('intermediate', 'sha384', 2048),
            cert('root', 'sha384')
          ],
          expected: [
            'intermediate "intermediate-ca"',
            '2048-bit RSA key',
            '3072 bits required'
          ]
        },
        {
          payload: { ver: '22.0.0' },
          chain: [cert('leaf', null), cert('root', 'sha384')],
          expected: ['leaf "leaf-ca"', 'unknown digest']
        },
        // A chain that is not RSA has no modulus to check, only its digest.
        {
          payload: { ver: '22.0.0', weakAlgorithmsRemoved: true },
          chain: [cert('leaf', 'sha384', null)],
          expected: null
        },
        { payload: { ver: '22.0.0', weakAlgorithmsRemoved: true }, chain: goodChain(), expected: null },
        // Other firmware accepts either digest and RSA-2048.
        {
          payload: { ver: '21.0.6' },
          chain: [cert('leaf', 'sha256', 2048), cert('root', 'sha256', 2048)],
          expected: null
        },
        {
          payload: { ver: '22.0.0', weakAlgorithmsRemoved: false },
          chain: [cert('leaf', 'sha256', 2048)],
          expected: null
        }
      ])('reports $expected for $chain given $payload', ({ payload, chain, expected }) => {
        devices[clientId].ClientData = { payload } as any
        const reason = activation.rejectedProvisioningCert(clientId, { certificates: chain } as any)
        if (expected == null) {
          expect(reason).toBeNull()
        } else {
          for (const part of expected) expect(reason).toContain(part)
        }
      })

      it('does not accept a chain on the certificates that could be read', () => {
        devices[clientId].ClientData = { payload: { ver: '22.0.0', weakAlgorithmsRemoved: true } } as any
        const reason = activation.rejectedProvisioningCert(clientId, {
          certificates: goodChain(),
          unreadableCertificates: 1
        } as any)
        expect(reason).toContain('1 certificate(s) in the chain cannot be read')
        expect(
          activation.rejectedProvisioningCert(clientId, { certificates: goodChain(), unreadableCertificates: 0 } as any)
        ).toBeNull()
      })

      it('falls back to the leaf digest when no certificate details are available', () => {
        devices[clientId].ClientData = { payload: { ver: '22.0.0', weakAlgorithmsRemoved: true } } as any
        expect(activation.rejectedProvisioningCert(clientId, { hashAlgorithm: 'sha256' } as any)).toContain('sha256')
        expect(activation.rejectedProvisioningCert(clientId, { hashAlgorithm: 'sha384' } as any)).toBeNull()
      })

      // Runs the machine from a state that evaluates the provisioning certificate, with the device stubbed out.
      const runFrom = (
        start: string,
        chain: Info[],
        trusted: boolean
      ): { states: string[]; error: string; status: string; sent: string[] } => {
        devices[clientId].ClientData = { payload: { ver: '22.0.0', weakAlgorithmsRemoved: true } } as any
        devices[clientId].certObj = (trusted ? {} : null) as any
        const sent: string[] = []
        const machine = activation.machine.provide({
          actions: {
            'Compare Domain Cert Hashes': () => {},
            'Get Provisioning CertObj': () => {},
            'Send Message to Device': () => {}
          },
          actors: {
            // Reaching the tunnel means the check passed. The stub never settles, so nothing is sent to the device.
            initializeTLSTunnel: fromPromise(async () => {
              sent.push('initializeTLSTunnel')
              return await new Promise<boolean>(() => {})
            })
          }
        })
        const snapshot = machine.resolveState({
          value: start,
          context: { ...context, certChainPfx: { hashAlgorithm: chain[0]?.hashAlgorithm, certificates: chain } as any }
        })
        const states: string[] = []
        const actor = createActor(machine, { snapshot })
        actor.subscribe((state) => states.push(String(state.value)))
        actor.start()
        // A restored snapshot does not re-run eventless transitions, so any event triggers the guard evaluation.
        actor.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        const { errorMessage: error, status } = actor.getSnapshot().context
        actor.stop()
        return { states, error, status, sent }
      }

      it.each([
        ['COMPARE_DEVICE_HASHES', true],
        // The check must not depend on the device trusting the root.
        ['COMPARE_DEVICE_HASHES', false],
        // A TLS-enforced activation checks before the device enters CCM.
        ['CHECK_TLS_PROVISIONING_CERT_EXTRACT', true]
      ])('fails before any request is sent from %s (trusted root: %s)', (start, trusted) => {
        const chain = [
          cert('leaf', 'sha384'),
          cert('intermediate', 'sha256'),
          cert('root', 'sha384')
        ]
        const { states, error, status, sent } = runFrom(start, chain, trusted)

        // FAILED is left through an eventless transition, so the run ends in FINAL with the error set.
        expect(states).toEqual([start, 'FINAL'])
        expect(status).toBe('error')
        expect(error).toContain('intermediate "intermediate-ca"')
        expect(error).toContain('sha256')
        expect(sent).toEqual([])
      })

      it('continues from the TLS-enforced check when the chain is acceptable', () => {
        const { states, sent } = runFrom('CHECK_TLS_PROVISIONING_CERT_EXTRACT', goodChain(), true)

        expect(states).not.toContain('FINAL')
        expect(sent).toEqual(['initializeTLSTunnel'])
      })

      it('leaves an acceptable chain with an untrusted root to its own error message', () => {
        const { error } = runFrom('COMPARE_DEVICE_HASHES', goodChain(), false)

        expect(error).toContain('hash does not exists in list of trusted root certificates')
      })

      it('routes a TLS-enforced ACM activation through the check before the tunnel', () => {
        const states = activation.machine.config.states as any
        expect(states.CHECK_PROFILE_TYPE.always.find((t: any) => t.guard === 'isTlsActivation').target).toBe(
          'CHECK_TLS_PROVISIONING_CERT'
        )
        expect(states.CHECK_TLS_PROVISIONING_CERT_EXTRACT.always.at(-1).target).toBe('INIT_TLS_TUNNEL')
      })
    })

    it('should verify FEATURES_CONFIGURATION transitions route correctly', () => {
      const states = activation.machine.config.states as any
      const featuresConfig = states.FEATURES_CONFIGURATION
      expect(featuresConfig).toBeDefined()

      const onDone = featuresConfig.invoke.onDone
      expect(Array.isArray(onDone)).toBe(true)

      // AMT 19+ CCM-only (cert not yet generated): needsPostProvisioningTLS → FETCH_POST_PROVISIONING_ROOT_KEY
      const postProvGuard = onDone.find((t: any) => t.guard === 'needsPostProvisioningTLS')
      expect(postProvGuard).toBeDefined()
      expect(postProvGuard.target).toBe('FETCH_POST_PROVISIONING_ROOT_KEY')

      // AMT <19 with --tls-tunnel (TLS enforced): isTLSEnforced → PROVISIONED
      const tlsEnforcedGuard = onDone.find((t: any) => t.guard === 'isTLSEnforced')
      expect(tlsEnforcedGuard).toBeDefined()
      expect(tlsEnforcedGuard.target).toBe('SYNC_ACTIVATION_TIME')

      // Default (AMT <19 without --tls-tunnel): → PROVISIONED
      const defaultTransition = onDone[onDone.length - 1]
      expect(defaultTransition.target).toBe('SYNC_ACTIVATION_TIME')
    })

    it('should route time-sync failures to FAILED instead of PROVISIONED', () => {
      const states = activation.machine.config.states as any
      const onDone = states.SYNC_ACTIVATION_TIME.invoke.onDone

      expect(onDone[0].guard({ event: { output: { status: 'success' } } })).toBe(true)
      // Success continues to the last cleanup step, which is the only way into PROVISIONED.
      expect(onDone[0].target).toBe('REMOVE_ABANDONED_TLS_OBJECTS')
      expect(states.REMOVE_ABANDONED_TLS_OBJECTS.invoke.onDone).toBe('PROVISIONED')
      expect(onDone[1].target).toBe('FAILED')
    })

    it('should reach PROVISIONED for AMT <19 without --tls-tunnel and skip TLS entirely', () =>
      new Promise<void>((resolve, reject) => {
        vi.useFakeTimers()

        context.tlsCCMComplete = false
        context.tlsACMComplete = false
        context.profile.activation = 'ccmactivate'
        devices[clientId].ClientData.payload.ver = '11.8.50'
        devices[clientId].ClientData.payload.action = ClientAction.CLIENTCTLMODE
        devices[clientId].tlsEnforced = false
        delete (devices[clientId] as any).tlsTunnelActivation

        config.guards = {
          isAdminMode: () => false,
          isTlsActivation: () => false,
          isDeviceClientModeActivated: () => true,
          hasCIRAProfile: () => false,
          isDigestRealmInvalid: () => false,
          canActivate: () => true,
          isActivated: () => false,
          isTLSEnforced: () => false,
          isAMT19OrNewer: () => false
        }

        config.actors!.getAMTProfile = fromPromise(
          async () =>
            await Promise.resolve({
              clientId,
              profile: {
                profileName: 'ccm-plain',
                activation: 'ccmactivate',
                amtPassword: 'Intel123!'
              }
            })
        )

        const mockActivationMachine = activation.machine.provide(config)
        // AMT <19 without --tls-tunnel: no post-provisioning TLS, skip to PROVISIONED
        const flowStates = [
          'UNPROVISIONED',
          'GET_AMT_PROFILE',
          'RESOLVE_LOCAL_TLS_ROUTING',
          'INIT_TLS_TUNNEL',
          'GET_GENERAL_SETTINGS',
          'SETUP',
          'DELAYED_TRANSITION',
          'SAVE_DEVICE_TO_SECRET_PROVIDER',
          'SAVE_DEVICE_TO_MPS',
          'UNCONFIGURATION',
          'NETWORK_CONFIGURATION',
          'FEATURES_CONFIGURATION',
          'SYNC_ACTIVATION_TIME',
          'REMOVE_ABANDONED_TLS_OBJECTS',
          'PROVISIONED'
        ]
        const service = createActor(mockActivationMachine, { input: context })
        service.subscribe((state) => {
          const expectedState: any = flowStates[currentStateIndex++]
          expect(state.matches(expectedState)).toBe(true)
          if (state.matches('DELAYED_TRANSITION')) {
            vi.advanceTimersByTime(60000)
          } else if (state.matches('PROVISIONED') && currentStateIndex === flowStates.length) {
            resolve()
          }
        })

        service.start()
        service.send({ type: 'ACTIVATION', clientId, tenantId: '', friendlyName: null as any })
        vi.runAllTicks()
      }))

    it('initializeTLSTunnel should skip tunnel setup when tlsEnforced is false', async () => {
      devices[clientId].tlsEnforced = false
      devices[clientId].uuid = 'test-uuid'
      const result = await activation.initializeTLSTunnel({ input: context } as any)
      expect(result).toBe(true)
      expect(devices[clientId].tlsTunnelManager).toBeUndefined()
    })

    it('initializeTLSTunnel should skip tunnel setup when tlsEnforced is undefined', async () => {
      delete (devices[clientId] as any).tlsEnforced
      devices[clientId].uuid = 'test-uuid'
      const result = await activation.initializeTLSTunnel({ input: context } as any)
      expect(result).toBe(true)
      expect(devices[clientId].tlsTunnelManager).toBeUndefined()
    })

    it('evaluateLegacyLmsNonTlsOverride should keep TLS routing when --tls-tunnel is requested even if LMS allows non-secure', async () => {
      const clientObj = devices[clientId]
      clientObj.uuid = 'test-uuid'
      clientObj.tlsEnforced = true
      clientObj.tlsTunnelActivation = true

      const enumerateSpy = vi.spyOn(activation as any, 'enumerateAndPull').mockImplementation(async () => {
        return {
          Envelope: {
            Body: {
              PullResponse: {
                Items: {
                  AMT_TLSSettingData: [
                    {
                      ElementName: 'Intel® AMT LMS TLS Settings',
                      InstanceID: 'Intel® AMT LMS TLS Settings',
                      NonSecureConnectionsSupported: true,
                      AcceptNonSecureConnections: true
                    }
                  ]
                }
              }
            }
          }
        }
      })

      const result = await (activation as any).evaluateLegacyLmsNonTlsOverride({ input: context })

      expect(result).toBe(true)
      expect(clientObj.tlsEnforced).toBe(true)
      expect(enumerateSpy).not.toHaveBeenCalled()
    })

    it('evaluateLegacyLmsNonTlsOverride should mark LMS non-TLS allowed when LMS accepts non-secure and --tls-tunnel is not set', async () => {
      const clientObj = devices[clientId] as any
      clientObj.uuid = 'test-uuid'
      clientObj.tlsEnforced = true
      clientObj.ClientData = { payload: { currentMode: 1 } }
      delete clientObj.tlsTunnelActivation

      vi.spyOn(activation as any, 'enumerateAndPull').mockImplementation(async () => {
        return {
          Envelope: {
            Body: {
              PullResponse: {
                Items: {
                  AMT_TLSSettingData: [
                    {
                      ElementName: 'Intel(r) AMT LMS TLS Settings',
                      InstanceID: 'Intel(r) AMT LMS TLS Settings',
                      NonSecureConnectionsSupported: true,
                      AcceptNonSecureConnections: true
                    }
                  ]
                }
              }
            }
          }
        }
      })

      const result = await (activation as any).evaluateLegacyLmsNonTlsOverride({ input: context })

      expect(result).toBe(false)
      expect(clientObj.tlsEnforced).toBe(false)
      expect(clientObj.lmsNonTlsAllowed).toBe(true)
    })

    it('evaluateLegacyLmsNonTlsOverride should allow non-TLS on legacy firmware when AcceptNonSecureConnections is true and NonSecureConnectionsSupported is missing', async () => {
      const clientObj = devices[clientId] as any
      clientObj.uuid = 'test-uuid'
      clientObj.tlsEnforced = true
      clientObj.ClientData = { payload: { currentMode: 1 } }
      delete clientObj.tlsTunnelActivation

      vi.spyOn(activation as any, 'enumerateAndPull').mockImplementation(async () => {
        return {
          Envelope: {
            Body: {
              PullResponse: {
                Items: {
                  AMT_TLSSettingData: [
                    {
                      ElementName: 'Intel(r) AMT LMS TLS Settings',
                      InstanceID: 'Intel(r) AMT LMS TLS Settings',
                      AcceptNonSecureConnections: true
                    }
                  ]
                }
              }
            }
          }
        }
      })

      const result = await (activation as any).evaluateLegacyLmsNonTlsOverride({ input: context })

      expect(result).toBe(false)
      expect(clientObj.tlsEnforced).toBe(false)
      expect(clientObj.lmsNonTlsAllowed).toBe(true)
    })

    it('evaluateLegacyLmsNonTlsOverride should evaluate LMS settings in activated flow even when tlsEnforced starts false', async () => {
      const clientObj = devices[clientId] as any
      clientObj.uuid = 'test-uuid'
      clientObj.tlsEnforced = false
      clientObj.ClientData = { payload: { currentMode: 1 } }
      delete clientObj.tlsTunnelActivation
      context.isActivated = true

      const enumerateSpy = vi.spyOn(activation as any, 'enumerateAndPull').mockImplementation(async () => {
        return {
          Envelope: {
            Body: {
              PullResponse: {
                Items: {
                  AMT_TLSSettingData: [
                    {
                      ElementName: 'Intel(r) AMT LMS TLS Settings',
                      InstanceID: 'Intel(r) AMT LMS TLS Settings',
                      AcceptNonSecureConnections: true
                    }
                  ]
                }
              }
            }
          }
        }
      })

      const result = await (activation as any).evaluateLegacyLmsNonTlsOverride({ input: context })

      expect(enumerateSpy).toHaveBeenCalled()
      expect(result).toBe(false)
      expect(clientObj.lmsNonTlsAllowed).toBe(true)
    })

    it('evaluateLegacyLmsNonTlsOverride should treat string/number boolean values as true for LMS non-secure flags', async () => {
      const clientObj = devices[clientId] as any
      clientObj.uuid = 'test-uuid'
      clientObj.tlsEnforced = true
      clientObj.ClientData = { payload: { currentMode: 1 } }
      delete clientObj.tlsTunnelActivation

      vi.spyOn(activation as any, 'enumerateAndPull').mockImplementation(async () => {
        return {
          Envelope: {
            Body: {
              PullResponse: {
                Items: {
                  AMT_TLSSettingData: [
                    {
                      ElementName: 'Intel(r) AMT LMS TLS Settings',
                      InstanceID: 'Intel(r) AMT LMS TLS Settings',
                      NonSecureConnectionsSupported: '1',
                      AcceptNonSecureConnections: 'TRUE'
                    }
                  ]
                }
              }
            }
          }
        }
      })

      const result = await (activation as any).evaluateLegacyLmsNonTlsOverride({ input: context })

      expect(result).toBe(false)
      expect(clientObj.tlsEnforced).toBe(false)
      expect(clientObj.lmsNonTlsAllowed).toBe(true)
    })

    it('shouldUseNonTlsActivatedPath should return true when non-TLS routing is selected and --tls-tunnel is not requested', () => {
      const clientObj = devices[clientId]
      clientObj.tlsEnforced = false
      delete (clientObj as any).tlsTunnelActivation

      const result = (activation as any).shouldUseNonTlsActivatedPath(clientId)

      expect(result).toBe(true)
    })

    it('shouldUseNonTlsActivatedPath should return false when --tls-tunnel is requested', () => {
      const clientObj = devices[clientId]
      clientObj.tlsEnforced = false
      clientObj.tlsTunnelActivation = true

      const result = (activation as any).shouldUseNonTlsActivatedPath(clientId)

      expect(result).toBe(false)
    })

    it('shouldUseNonTlsActivatedPath should return false when TLS is enforced', () => {
      const clientObj = devices[clientId]
      clientObj.tlsEnforced = true
      delete (clientObj as any).tlsTunnelActivation

      const result = (activation as any).shouldUseNonTlsActivatedPath(clientId)

      expect(result).toBe(false)
    })
  })

  describe('TLS Tunnel Activation', () => {
    describe('saveTlsTunnelCerts', () => {
      beforeEach(async () => {
        await activation.configurator.ready
      })

      it('should save leaf cert to vault for ACM', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.amtPassword = 'testAMTpw'
        clientObj.mebxPassword = 'testMEBXpw'
        clientObj.action = ClientAction.ADMINCTLMODE
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any

        const insertSpy = vi
          .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
          .mockImplementation(async () => true)
        const result = await activation.saveTlsTunnelCerts({ input: context } as any)
        expect(result).toBe(true)
        expect(insertSpy).toHaveBeenCalledWith(
          'devices/test-uuid',
          {
            AMT_PASSWORD: 'testAMTpw',
            MEBX_PASSWORD: 'testMEBXpw',
            TLS_ISSUED_CERTIFICATE: 'issuedCert'
          },
          expect.any(Object)
        )
      })

      it('should throw if the secret provider write fails and returns null', async () => {
        const clientObj = devices[clientId]
        clientObj.amtPassword = 'testAMTpw'
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any
        vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockResolvedValueOnce(null)
        vi.spyOn(activation.configurator.secretsManager, 'writeSecretWithObject').mockResolvedValueOnce(null)
        await expect(activation.saveTlsTunnelCerts({ input: context } as any)).rejects.toThrow(
          'Failed to save device credentials to secret provider'
        )
      })

      it('should save leaf cert to vault for CCM (mebxPassword null)', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.amtPassword = 'testAMTpw'
        clientObj.mebxPassword = null
        clientObj.action = ClientAction.CLIENTCTLMODE as any
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any

        const insertSpy = vi
          .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
          .mockImplementation(async () => true)
        const result = await activation.saveTlsTunnelCerts({ input: context } as any)
        expect(result).toBe(true)
        expect(insertSpy).toHaveBeenCalledWith(
          'devices/test-uuid',
          {
            AMT_PASSWORD: 'testAMTpw',
            MEBX_PASSWORD: null,
            TLS_ISSUED_CERTIFICATE: 'issuedCert'
          },
          expect.any(Object)
        )
      })

      it('should pass the client hostname as secret metadata', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.hostname = 'host1'
        clientObj.amtPassword = 'testAMTpw'
        clientObj.mebxPassword = 'testMEBXpw'
        clientObj.action = ClientAction.ADMINCTLMODE
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any

        const insertSpy = vi
          .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
          .mockImplementation(async () => true)
        await activation.saveTlsTunnelCerts({ input: context } as any)
        expect(insertSpy).toHaveBeenCalledWith(
          'devices/test-uuid',
          expect.objectContaining({ TLS_ISSUED_CERTIFICATE: 'issuedCert' }),
          { hostname: 'host1' }
        )
      })

      it('should throw when issuedCertPEM is missing', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.amtPassword = 'testAMTpw'
        clientObj.mebxPassword = 'testMEBXpw'
        clientObj.action = ClientAction.ADMINCTLMODE
        clientObj.tls = {} as any

        await expect(activation.saveTlsTunnelCerts({ input: context } as any)).rejects.toThrow(
          'Missing TLS issued certificate for vault save'
        )
      })

      it('should fall back to vault-stored AMT_PASSWORD when amtPassword is null', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.amtPassword = null
        clientObj.mebxPassword = 'testMEBXpw'
        clientObj.action = ClientAction.ADMINCTLMODE
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any

        vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockImplementation(
          async () => ({ AMT_PASSWORD: 'vaultAMTpw', MEBX_PASSWORD: 'vaultMEBXpw' }) as any
        )
        const insertSpy = vi
          .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
          .mockImplementation(async () => true)

        const result = await activation.saveTlsTunnelCerts({ input: context } as any)
        expect(result).toBe(true)
        expect(insertSpy).toHaveBeenCalledWith(
          'devices/test-uuid',
          {
            AMT_PASSWORD: 'vaultAMTpw',
            MEBX_PASSWORD: 'testMEBXpw',
            TLS_ISSUED_CERTIFICATE: 'issuedCert'
          },
          expect.any(Object)
        )
      })

      it('should fall back to vault-stored MEBX_PASSWORD when mebxPassword is null for ACM', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.amtPassword = 'testAMTpw'
        clientObj.mebxPassword = null
        clientObj.action = ClientAction.ADMINCTLMODE
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any

        vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockImplementation(
          async () => ({ AMT_PASSWORD: 'vaultAMTpw', MEBX_PASSWORD: 'vaultMEBXpw' }) as any
        )
        const insertSpy = vi
          .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
          .mockImplementation(async () => true)

        const result = await activation.saveTlsTunnelCerts({ input: context } as any)
        expect(result).toBe(true)
        expect(insertSpy).toHaveBeenCalledWith(
          'devices/test-uuid',
          {
            AMT_PASSWORD: 'testAMTpw',
            MEBX_PASSWORD: 'vaultMEBXpw',
            TLS_ISSUED_CERTIFICATE: 'issuedCert'
          },
          expect.any(Object)
        )
      })

      it('should save MEBX_PASSWORD for TLS activation (action=CCM, profile=ACM)', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.amtPassword = 'testAMTpw'
        clientObj.mebxPassword = 'testMEBXpw'
        // TLS activation Phase 1 sets action to CCM, but profile activation is ACM
        clientObj.action = ClientAction.CLIENTCTLMODE as any
        clientObj.tls = { issuedCertPEM: 'issuedCert' } as any

        const insertSpy = vi
          .spyOn(activation.configurator.secretsManager, 'writeSecretWithObject')
          .mockImplementation(async () => true)
        const result = await activation.saveTlsTunnelCerts({ input: context } as any)
        expect(result).toBe(true)
        expect(insertSpy).toHaveBeenCalledWith(
          'devices/test-uuid',
          {
            AMT_PASSWORD: 'testAMTpw',
            MEBX_PASSWORD: 'testMEBXpw',
            TLS_ISSUED_CERTIFICATE: 'issuedCert'
          },
          expect.any(Object)
        )
      })
    })

    describe('signalPortSwitch', () => {
      it('should send port_switch message and resolve on ACK', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.tls = {} as any
        responseMessageSpy.mockRestore()
        sendSpy.mockRestore()
        sendSpy = vi.spyOn(devices[clientId].ClientSocket, 'send').mockReturnValue()

        const promise = activation.signalPortSwitch({ input: context } as any)

        // Simulate PORT_SWITCH_ACK by resolving the pending promise
        await new Promise((r) => setTimeout(r, 10))
        clientObj.resolve('port_switch_ack')

        const result = await promise
        expect(result).toBe(true)
        expect(sendSpy).toHaveBeenCalled()
      })

      it('should reject on ACK timeout', async () => {
        vi.useFakeTimers()
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.tls = {} as any
        Environment.Config.delay_tls_timer = 1

        const promise = activation.signalPortSwitch({ input: context } as any)
        vi.advanceTimersByTime(61 * 1000 + 1)

        await expect(promise).rejects.toThrow('PORT_SWITCH_ACK timeout')
        vi.useRealTimers()
      })
    })

    describe('initializeTlsTunnelConnection', () => {
      it('should set tlsEnforced on the client object', () => {
        // initializeTlsTunnelConnection creates a TLSTunnelManager and sets tlsEnforced = true on success.
        // We verify that the state machine correctly routes failures via onError by checking the state definition.
        const states = activation.machine.config.states as any
        expect(states.INIT_TLS_TUNNEL_CONNECTION).toBeDefined()
        expect(states.INIT_TLS_TUNNEL_CONNECTION.invoke.onError.target).toBe('FAILED')
        expect(states.INIT_TLS_TUNNEL_CONNECTION.invoke.src).toBe('initializeTlsTunnelConnection')
      })

      it('should clear stale TLS reset state before reconnecting', async () => {
        const clientObj = devices[clientId]
        clientObj.uuid = 'test-uuid'
        clientObj.activationStatus = true
        clientObj.tls = { mpsRootCertPEM: 'test-ca' } as any
        clientObj.tlsTunnelNeedsReset = true
        clientObj.tlsResponseBuffer = Buffer.from('stale')
        clientObj.tlsTunnelSessionId = 'old-session'

        const oldCloseSpy = vi.fn()
        clientObj.tlsTunnelManager = { close: oldCloseSpy } as any

        const connectSpy = vi.spyOn(TLSTunnelManager.prototype, 'connect').mockResolvedValue(undefined)
        const onDataSpy = vi.spyOn(TLSTunnelManager.prototype, 'onData').mockImplementation(() => {})

        const result = await activation.initializeTlsTunnelConnection({ input: context } as any)

        expect(result).toBe(true)
        expect(oldCloseSpy).toHaveBeenCalledTimes(1)
        expect(connectSpy).toHaveBeenCalledTimes(1)
        expect(onDataSpy).toHaveBeenCalledTimes(1)
        expect(clientObj.tlsTunnelNeedsReset).toBe(false)
        expect(clientObj.tlsResponseBuffer).toBeUndefined()
        expect(clientObj.tlsTunnelSessionId).not.toBe('old-session')
        expect(clientObj.tlsTunnelSessionId).toBeTruthy()
        expect(clientObj.tlsEnforced).toBe(true)
        expect(clientObj.amtReconfiguring).toBe(false)

        connectSpy.mockRestore()
        onDataSpy.mockRestore()
      })
    })
  })
})

// Run real SDK reads and validation actors with synthetic device responses.
describe('TLS reconfiguration reuse optimizations', () => {
  let activation: ActivationType
  let input: ActivationContextType
  let responses: any[]
  let requests: string[]
  const syntheticId = 'tls-reuse-test'
  let certs: ReturnType<typeof import('../test/helper/tlsReuseCertificates.js').createTlsReuseCertificates>
  const enumeration = { Envelope: { Body: { EnumerateResponse: { EnumerationContext: 'test' } } } }
  const pull = (items: any): any => ({ Envelope: { Body: { PullResponse: { Items: items, EndOfSequence: '' } } } })
  const settings = [
    {
      ElementName: 'Intel(r) AMT 802.3 TLS Settings',
      Enabled: true,
      MutualAuthentication: false,
      AcceptNonSecureConnections: false
    },
    { ElementName: 'Intel(r) AMT LMS TLS Settings', Enabled: true }
  ]
  const credentials = [{ ElementInContext: { ReferenceParameters: { SelectorSet: { Selector: { _: 'leaf' } } } } }]
  const queueProbe = (): void => {
    responses.push(
      enumeration,
      pull({ AMT_TLSSettingData: settings }),
      enumeration,
      pull({ AMT_TLSCredentialContext: credentials })
    )
  }
  const queueCertificates = (leaf = certs.leaf): void => {
    responses.push(
      enumeration,
      pull({
        AMT_PublicKeyCertificate: [
          { InstanceID: 'leaf', X509Certificate: leaf, TrustedRootCertficate: false },
          { InstanceID: 'root', X509Certificate: certs.root, TrustedRootCertficate: true }
        ]
      })
    )
  }

  beforeAll(async () => {
    const { createTlsReuseCertificates } = await import('../test/helper/tlsReuseCertificates.js')
    certs = createTlsReuseCertificates()
  })
  beforeEach(() => {
    activation = new Activation()
    Environment.Config = { ...Environment.Config, delay_tls_timer: 5 }
    responses = []
    requests = []
    devices[syntheticId] = {
      disconnectController: new AbortController(),
      uuid: syntheticId,
      hostname: 'test-device',
      tlsEnforced: true,
      tlsTunnelSessionId: 'session-1',
      tlsTunnelNeedsReset: false,
      amtReconfiguring: false,
      tls: {},
      status: {},
      ClientData: { payload: { currentMode: 2 } },
      connectionParams: { port: 16993 },
      tlsTunnelManager: { close: vi.fn() }
    } as any
    input = {
      clientId: syntheticId,
      isActivated: true,
      profile: { activation: ClientAction.ADMINCTLMODE, tlsMode: 1 },
      amt: new AMT.Messages()
    } as ActivationContextType
    vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockImplementation(async (path) =>
      path === 'MPSCerts' ? { web_tls_config: { ca: certs.root } } : { TLS_ISSUED_CERTIFICATE: certs.leaf }
    )
    invokeWsmanCallSpy.mockImplementation(async (context) => {
      requests.push(context.xmlMessage)
      if (!responses.length) throw new Error('Unexpected WS-Man request')
      const response = responses.shift()
      if (response instanceof Error) throw response
      return response
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete devices[syntheticId]
  })

  async function probe(): Promise<void> {
    queueProbe()
    input.tlsProbeSnapshot = (await activation.checkAmtTlsState({ input })).snapshot
  }

  it.each([true, false])(
    'verifies a retained identity on fresh connection with amt_post_tls_reject=%s',
    async (verify) => {
      const originalConfig = Environment.Config
      Environment.Config = { ...originalConfig, amt_post_tls_reject: verify }
      vi.spyOn(TLSTunnelManager.prototype, 'connect').mockResolvedValue(undefined)
      vi.spyOn(TLSTunnelManager.prototype, 'onData').mockImplementation(() => {})
      try {
        await probe()
        queueCertificates()
        expect((await activation.validateActivatedTlsIdentity({ input })).reuseApproved).toBe(true)
        await activation.initializeTlsTunnelConnection({ input })
        const tunnel = devices[syntheticId].tlsTunnelManager as any
        expect(tunnel.rejectUnauthorized).toBe(true)
        expect(tunnel.allowPostCcmTransitionSelfSigned).toBe(false)
        expect(tunnel.caCerts).toBe(certs.root)
        expect(
          tunnel.verifyPeerAgainstCustomCA({ getPeerCertificate: () => ({ raw: new X509Certificate(certs.leaf).raw }) })
            .ok
        ).toBe(true)
        expect(tunnel.verifyPeerAgainstCustomCA({ getPeerCertificate: () => ({}) }).ok).toBe(false)
      } finally {
        Environment.Config = originalConfig
      }
    }
  )

  it('reuses the initial tunnel identity without a pre-seeded session ID', async () => {
    const device = devices[syntheticId]
    device.tlsTunnelManager = undefined
    device.tlsTunnelSessionId = undefined
    vi.spyOn(TLSTunnelManager.prototype, 'connect').mockResolvedValue(undefined)
    vi.spyOn(TLSTunnelManager.prototype, 'onData').mockImplementation(() => {})

    await activation.initializeTLSTunnel({ input })
    const sessionId = device.tlsTunnelManager!.getSessionId()
    expect(device.tlsTunnelSessionId).toBe(sessionId)
    await probe()
    expect(input.tlsProbeSnapshot?.sessionId).toBe(sessionId)
    queueCertificates()
    expect((await activation.validateActivatedTlsIdentity({ input })).reuseApproved).toBe(true)
    expect(requests).toHaveLength(6)
  })

  it('clears the initial tunnel session ID when connection fails', async () => {
    const device = devices[syntheticId]
    device.tlsTunnelManager = undefined
    device.tlsTunnelSessionId = undefined
    vi.spyOn(TLSTunnelManager.prototype, 'connect').mockRejectedValue(new Error('handshake failed'))
    await expect(activation.initializeTLSTunnel({ input })).rejects.toThrow('handshake failed')
    expect(device.tlsTunnelManager).toBeUndefined()
    expect(device.tlsTunnelSessionId).toBeUndefined()
  })

  it('reuses credential reads while retaining live certificate and current-root verification', async () => {
    await probe()
    queueCertificates()
    const secrets = vi.mocked(activation.configurator.secretsManager.getSecretAtPath)
    secrets.mockClear()
    const result = await activation.validateActivatedTlsIdentity({ input })
    expect(result.valid).toBe(true)
    expect(result.reuseApproved).toBe(true)
    expect(result.fingerprint).toBeDefined()
    expect(requests).toHaveLength(6)
    expect(requests.filter((xml) => xml.includes('AMT_TLSCredentialContext'))).toHaveLength(2)
    expect(devices[syntheticId].tls.issuedCertPEM).toBeUndefined()
    expect(secrets.mock.calls.map(([path]) => path)).toEqual([`devices/${syntheticId}`, 'MPSCerts'])
  })

  it.each([
    'session',
    'reset',
    'age'
  ])('discards the cache after %s invalidation', async (invalidation) => {
    await probe()
    if (invalidation === 'session') devices[syntheticId].tlsTunnelSessionId = 'session-2'
    if (invalidation === 'reset') devices[syntheticId].tlsTunnelNeedsReset = true
    if (invalidation === 'age') input.tlsProbeSnapshot!.capturedAt -= 31000
    responses.push(enumeration, pull({ AMT_TLSCredentialContext: credentials }))
    queueCertificates()
    const result = await activation.validateActivatedTlsIdentity({ input })
    expect(result.valid).toBe(true)
    expect(result.reuseApproved).toBe(false)
    expect(requests).toHaveLength(8)
  })

  it('declines caching an incomplete credential enumeration', async () => {
    queueProbe()
    responses[3].Envelope.Body.PullResponse.EndOfSequence = undefined
    responses[3].Envelope.Body.PullResponse.EnumerationContext = 'more-results'
    input.tlsProbeSnapshot = (await activation.checkAmtTlsState({ input })).snapshot
    expect(input.tlsProbeSnapshot).toBeUndefined()
    responses.push(enumeration, pull({ AMT_TLSCredentialContext: credentials }))
    queueCertificates()
    expect((await activation.validateActivatedTlsIdentity({ input })).reuseApproved).toBe(false)
    expect(requests).toHaveLength(8)
  })

  it('rejects reuse if the session changes during public-certificate discovery', async () => {
    await probe()
    queueCertificates()
    invokeWsmanCallSpy.mockImplementation(async (context) => {
      requests.push(context.xmlMessage)
      if (context.xmlMessage.includes('AMT_PublicKeyCertificate')) devices[syntheticId].tlsTunnelSessionId = 'session-2'
      return responses.shift()
    })
    expect((await activation.validateActivatedTlsIdentity({ input })).valid).toBe(false)
  })

  it('retains provisioning on missing or failed TLS probes', async () => {
    responses.push(new Error('probe failed'))
    const result = await activation.checkAmtTlsState({ input })
    expect(result.snapshot).toBeUndefined()
    expect(result.tlsEnabled).toBe(false)
  })

  it('retains provisioning on a mismatched live certificate', async () => {
    await probe()
    queueCertificates(certs.issue('other-device', 90))
    expect(await activation.validateActivatedTlsIdentity({ input })).toEqual({ valid: false, reuseApproved: false })
  })

  it.each([
    'tls-settings',
    'signing-authority',
    'hostname',
    'upgrade',
    'fresh-activation',
    'root'
  ])('retains provisioning for changed %s', async (change) => {
    await probe()
    queueCertificates()
    devices[syntheticId].tls.validatedCertPEM = certs.leaf
    if (change === 'tls-settings') input.profile.tlsMode = 2
    if (change === 'signing-authority') input.profile.tlsSigningAuthority = 'MicrosoftCA' as any
    if (change === 'hostname') devices[syntheticId].hostname = 'changed-hostname'
    if (change === 'upgrade') devices[syntheticId].ClientData.payload.currentMode = 1
    if (change === 'fresh-activation') input.isActivated = false
    if (change === 'root')
      vi.spyOn(activation.configurator.secretsManager, 'getSecretAtPath').mockImplementation(async (path) =>
        path === 'MPSCerts' ? { web_tls_config: { ca: certs.leaf } } : { TLS_ISSUED_CERTIFICATE: certs.leaf }
      )
    const result = await activation.validateActivatedTlsIdentity({ input })
    expect(result.reuseApproved).toBe(false)
    expect(devices[syntheticId].tls.validatedCertPEM).toBeUndefined()
  })

  it('clears retained identity when certificate validation throws', async () => {
    devices[syntheticId].tls.validatedCertPEM = certs.leaf
    vi.spyOn(activation, 'getDeviceTlsValidation').mockRejectedValue(new Error('validation failed'))
    await expect(activation.validateActivatedTlsIdentity({ input })).rejects.toThrow('validation failed')
    expect(devices[syntheticId].tls.validatedCertPEM).toBeUndefined()
  })

  it('revalidates after configuration before approving identity reuse', async () => {
    await probe()
    queueCertificates()
    const validated = await activation.validateActivatedTlsIdentity({ input })
    input.tlsReuse = { fingerprint: validated.fingerprint!, sessionId: validated.sessionId! }
    const secrets = vi.mocked(activation.configurator.secretsManager.getSecretAtPath)
    secrets.mockClear()
    requests = []
    queueProbe()
    queueCertificates()
    expect(await activation.verifyReusableTlsIdentity({ input })).toBe(true)
    expect(devices[syntheticId].tls.validatedCertPEM).toBe(certs.leaf)
    expect(requests).toHaveLength(6)
    expect(requests.join('')).not.toContain('GenerateKeyPair')
    expect(secrets.mock.calls.map(([path]) => path)).toEqual([`devices/${syntheticId}`, 'MPSCerts'])
  })

  it('declines final reuse when the current Vault root changes after initial approval', async () => {
    await probe()
    queueCertificates()
    const validated = await activation.validateActivatedTlsIdentity({ input })
    input.tlsReuse = { fingerprint: validated.fingerprint!, sessionId: validated.sessionId! }
    vi.mocked(activation.configurator.secretsManager.getSecretAtPath).mockImplementation(async (path) =>
      path === 'MPSCerts' ? { web_tls_config: { ca: certs.leaf } } : { TLS_ISSUED_CERTIFICATE: certs.leaf }
    )
    queueProbe()
    queueCertificates()
    expect(await activation.verifyReusableTlsIdentity({ input })).toBe(false)
    expect(devices[syntheticId].tls.validatedCertPEM).toBeUndefined()
  })

  it('declines final reuse when the live credential association disappears', async () => {
    await probe()
    queueCertificates()
    const validated = await activation.validateActivatedTlsIdentity({ input })
    input.tlsReuse = { fingerprint: validated.fingerprint!, sessionId: validated.sessionId! }
    responses.push(
      enumeration,
      pull({ AMT_TLSSettingData: settings }),
      enumeration,
      pull({ AMT_TLSCredentialContext: [] })
    )
    expect(await activation.verifyReusableTlsIdentity({ input })).toBe(false)
    expect(devices[syntheticId].tls.validatedCertPEM).toBeUndefined()
  })

  it('rejects reuse when the identity changes after configuration', async () => {
    input.tlsReuse = { fingerprint: 'previous-identity', sessionId: 'session-1' }
    queueProbe()
    queueCertificates()
    expect(await activation.verifyReusableTlsIdentity({ input })).toBe(false)
    expect(devices[syntheticId].tls.validatedCertPEM).toBeUndefined()
  })

  it.each(['missing', 'error'])('clears retained identity after a %s final TLS probe', async (condition) => {
    devices[syntheticId].tls.validatedCertPEM = certs.leaf
    if (condition === 'error') {
      vi.spyOn(activation, 'checkAmtTlsState').mockRejectedValue(new Error('probe failed'))
      await expect(activation.verifyReusableTlsIdentity({ input })).rejects.toThrow('probe failed')
    } else {
      vi.spyOn(activation, 'checkAmtTlsState').mockResolvedValue({ tlsEnabled: false, hasCredentialContext: false })
      expect(await activation.verifyReusableTlsIdentity({ input })).toBe(false)
    }
    expect(devices[syntheticId].tls.validatedCertPEM).toBeUndefined()
  })

  it('keeps newly issued trust material when retained identity verification fails', async () => {
    const { getTlsTrustMaterial } = await import('./tlsReuse.js')
    const tls = devices[syntheticId].tls
    tls.validatedCertPEM = certs.leaf
    tls.issuedCertPEM = certs.leaf
    tls.mpsRootCertPEM = certs.root
    vi.spyOn(activation, 'checkAmtTlsState').mockResolvedValue({ tlsEnabled: false, hasCredentialContext: false })

    expect(await activation.verifyReusableTlsIdentity({ input })).toBe(false)
    expect(tls.issuedCertPEM).toBe(certs.leaf)
    expect(tls.mpsRootCertPEM).toBe(certs.root)
    expect(getTlsTrustMaterial(tls)).toEqual({
      hasManagedIdentity: true,
      hasRetainedIdentity: false,
      caCert: certs.root
    })
  })

  it.each([
    'not-approved',
    'fresh-activation',
    'reset',
    'reconfiguring',
    'session'
  ])('retains rollover wait for %s', async (condition) => {
    vi.useFakeTimers()
    input.tlsReuse = { fingerprint: 'approved-identity', sessionId: 'session-1' }
    if (condition === 'not-approved') input.tlsReuse = undefined
    if (condition === 'fresh-activation') input.isActivated = false
    if (condition === 'reset') devices[syntheticId].tlsTunnelNeedsReset = true
    if (condition === 'reconfiguring') devices[syntheticId].amtReconfiguring = true
    if (condition === 'session') devices[syntheticId].tlsTunnelSessionId = 'session-2'
    let finished = false
    const result = activation.signalPortSwitch({ input }).then(() => {
      finished = true
    })
    await vi.advanceTimersByTimeAsync(4999)
    expect(finished).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await result
    expect(devices[syntheticId].tlsTunnelNeedsReset).toBe(true)
  })

  it('skips only the unchanged-identity wait and still closes the old tunnel', async () => {
    vi.useFakeTimers()
    input.tlsReuse = { fingerprint: 'approved-identity', sessionId: 'session-1' }
    const close = devices[syntheticId].tlsTunnelManager!.close
    await expect(activation.signalPortSwitch({ input })).resolves.toBe(true)
    expect(close).toHaveBeenCalledOnce()
    expect(devices[syntheticId].tlsTunnelManager).toBeUndefined()
    expect(devices[syntheticId].tlsTunnelNeedsReset).toBe(true)
  })

  it('reconnects with the retained identity without post-CCM self-signed fallback', async () => {
    Environment.Config.amt_post_tls_reject = true
    devices[syntheticId].activationStatus = true
    devices[syntheticId].tls = { mpsRootCertPEM: certs.root, validatedCertPEM: certs.leaf } as any
    vi.spyOn(TLSTunnelManager.prototype, 'connect').mockResolvedValue(undefined)
    vi.spyOn(TLSTunnelManager.prototype, 'onData').mockImplementation(() => {})
    await expect(activation.initializeTlsTunnelConnection({ input })).resolves.toBe(true)
    expect((devices[syntheticId].tlsTunnelManager as any).allowPostCcmTransitionSelfSigned).toBe(false)
    expect(devices[syntheticId].tls.issuedCertPEM).toBeUndefined()
  })

  it('executes probe, validation, and fresh-tunnel routing without a rollover wait', async () => {
    queueProbe()
    queueCertificates()
    const initialize = vi.fn(async () => true)
    const machine = activation.machine.provide({
      actors: {
        initializeTlsTunnelConnection: fromPromise(initialize)
      }
    })
    const snapshot = await runMachineSegment(machine, 'CHECK_AMT_TLS_STATE', input, ['CHANGE_AMT_PASSWORD'])
    expect(snapshot.value).toBe('CHANGE_AMT_PASSWORD')
    expect(snapshot.context.tlsReuse).toBeDefined()
    expect(snapshot.context.tlsProbeSnapshot).toBeUndefined()
    expect(initialize).toHaveBeenCalledOnce()
    expect(requests).toHaveLength(6)
  })

  it.each([true, false])('keeps CIRA routing after reuse (configured=%s)', async (cira) => {
    if (cira) input.profile.ciraConfigName = 'test-cira'
    const machine = activation.machine
    const snapshot = await runMachineSegment(machine, 'ROUTE_REUSED_TLS', input, ['CIRA', 'SYNC_ACTIVATION_TIME'])
    expect(snapshot.value).toBe(cira ? 'CIRA' : 'SYNC_ACTIVATION_TIME')
    expect(devices[syntheticId].status.TLSConfiguration).toBe('Already configured')
    expect(devices[syntheticId].status.Components?.TLS).toEqual({ Result: 'Success', Details: 'Already configured' })
  })

  it.each([
    true,
    false,
    'error'
  ])('routes post-configuration verification result %s', async (verified) => {
    const machine = activation.machine.provide({
      actors: {
        verifyReusableTlsIdentity: fromPromise(async () => {
          if (verified === 'error') throw new Error('verification failed')
          return verified === true
        })
      }
    })
    const snapshot = await runMachineSegment(machine, 'VERIFY_REUSABLE_TLS_IDENTITY', input, [
      'ROUTE_REUSED_TLS',
      'FETCH_POST_PROVISIONING_ROOT_KEY'
    ])
    expect(snapshot.value).toBe(verified === true ? 'ROUTE_REUSED_TLS' : 'FETCH_POST_PROVISIONING_ROOT_KEY')
  })

  it.each([5, 15])('retains the configured %s-second rollover wait without reuse approval', async (seconds) => {
    vi.useFakeTimers()
    Environment.Config.delay_tls_timer = seconds
    let completed = false
    const pending = activation.signalPortSwitch({ input }).then(() => {
      completed = true
    })
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1)
    expect(completed).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await pending
    expect(completed).toBe(true)
  })

  it.each([
    'mutual',
    'custom-certificates',
    'wifi',
    '8021x',
    'disabled-local',
    'malformed'
  ])('rejects unsupported reuse policy %s', async (condition) => {
    const { canReuseTlsIdentity } = await import('./tlsReuse.js')
    const profile = { ...input.profile }
    const liveSettings = settings.map((entry) => ({ ...entry }))
    let leaf = certs.leaf
    if (condition === 'mutual') profile.tlsMode = 3
    if (condition === 'custom-certificates') profile.tlsCerts = {} as any
    if (condition === 'wifi') profile.wifiConfigs = [{}] as any
    if (condition === '8021x') profile.ieee8021xProfileName = 'enterprise'
    if (condition === 'disabled-local') liveSettings[1].Enabled = false
    if (condition === 'malformed') leaf = 'not-a-certificate'
    expect(canReuseTlsIdentity(profile, liveSettings as any, leaf, certs.root, 'test-device')).toBe(false)
  })

  it('rejects expired and near-renewal certificates despite a valid signature', async () => {
    const { canReuseTlsIdentity } = await import('./tlsReuse.js')
    for (const days of [-1, 20]) {
      expect(
        canReuseTlsIdentity(
          input.profile,
          settings as any,
          certs.issue('test-device', days, -60),
          certs.root,
          'test-device'
        )
      ).toBe(false)
    }
    expect(
      canReuseTlsIdentity(input.profile, settings as any, certs.issue('test-device', 90, 1), certs.root, 'test-device')
    ).toBe(false)
  })
})

describe('TLS reuse state at the start of a provisioning attempt', () => {
  it.each(['ACTIVATION', 'ACTIVATED'] as const)('starts each new actor without reuse approval on %s', (type) => {
    const machine = new Activation().machine.provide({
      actors: { getAMTProfile: fromPromise(async () => await new Promise(() => {})) }
    })
    const actor = createActor(machine, {
      input: {
        tlsProbeSnapshot: { sessionId: 'previous-session' },
        tlsReuse: { fingerprint: 'previous-identity', sessionId: 'previous-session' }
      }
    })
    try {
      actor.start()
      actor.send({ type, clientId: 'new-attempt', tenantId: 'tenant', friendlyName: 'device' })
      const snapshot = actor.getSnapshot()
      expect(snapshot.value).toBe('GET_AMT_PROFILE')
      expect(snapshot.context).toMatchObject({
        clientId: 'new-attempt',
        isActivated: type === 'ACTIVATED',
        tenantId: 'tenant',
        friendlyName: 'device',
        tlsProbeSnapshot: undefined,
        tlsReuse: undefined
      })
    } finally {
      actor.stop()
    }
  })
})

describe('Removing abandoned TLS objects as the last step of activation', () => {
  const run = async (
    options: { timeSync?: unknown; cleanup?: () => Promise<unknown> } = {}
  ): Promise<{ order: string[]; value: any }> => {
    const order: string[] = []
    const machine = new Activation().machine.provide({
      actors: {
        saveTlsTunnelCerts: fromPromise(async () => {
          order.push('save certificate')
          return true
        }),
        timeSync: fromPromise(async () => options.timeSync ?? { status: 'success' }) as any,
        unconfiguration: fromPromise(async () => {
          order.push('cleanup')
          return await (options.cleanup?.() ?? Promise.resolve({}))
        }) as any
      }
    })
    // The AMT 19+ post-provisioning route: TLS is provisioned after the broad Stage 6 pass has already run.
    const snapshot = await runMachineSegment(
      machine,
      'SAVE_POST_PROVISIONING_CERTS',
      { clientId: 'abandoned-tls-cleanup-test', errorMessage: '' },
      ['PROVISIONED', 'FAILED']
    )
    return { order, value: snapshot.value }
  }

  it('completes activation through the real cleanup machine after sending its cleanup event', async () => {
    const id = 'real-abandoned-tls-cleanup'
    devices[id] = { uuid: id, tlsEnforced: true, status: {} } as any
    const activation = new Activation()
    const readSecret = vi.fn(async () => null)
    activation.unconfiguration.configurator = {
      ready: Promise.resolve(),
      secretsManager: { getSecretAtPath: readSecret }
    } as any
    try {
      const snapshot = await runMachineSegment(
        activation.machine,
        'REMOVE_ABANDONED_TLS_OBJECTS',
        { clientId: id, amt: new AMT.Messages(), httpHandler: new HttpHandler() },
        ['PROVISIONED', 'FAILED']
      )
      expect(snapshot.value).toBe('PROVISIONED')
      expect(readSecret).toHaveBeenCalledWith(`devices/${id}`)
    } finally {
      delete devices[id]
    }
  })

  it('cleans up after the replacement identity is saved on the post-provisioning route', async () => {
    expect(await run()).toEqual({ order: ['save certificate', 'cleanup'], value: 'PROVISIONED' })
  })

  it.each([
    ['throws', async () => await Promise.reject(new Error('cleanup crashed'))],
    [
      'reports a failure',
      async () => await Promise.resolve({ errorMessage: 'Failed to delete abandoned TLS key pair' })
    ]
  ])('still provisions when the cleanup %s', async (_name, cleanup) => {
    expect((await run({ cleanup })).value).toBe('PROVISIONED')
  })

  it('does not clean up when activation fails before it', async () => {
    const result = await run({ timeSync: { status: 'error', errorMessage: 'no time' } })
    expect(result).toEqual({ order: ['save certificate'], value: 'FAILED' })
  })
})
