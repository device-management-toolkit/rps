/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import type WebSocket from 'ws'

import type { ILogger } from './interfaces/ILogger.js'
import { ClientMethods, type ClientMsg, type ClientObject } from './models/RCS.Config.js'
import { RPSError } from './utils/RPSError.js'
import type { IValidator } from './interfaces/IValidator.js'
import { HttpHandler } from './HttpHandler.js'
import pkg, { type HttpZResponseModel } from 'http-z'
import { Deactivation } from './stateMachines/deactivation.js'
import { Maintenance, type MaintenanceEvent } from './stateMachines/maintenance/maintenance.js'
import { Activation, type ActivationEvent } from './stateMachines/activation.js'
import ClientResponseMsg from './utils/ClientResponseMsg.js'
import { parseChunkedMessage } from './utils/parseChunkedMessage.js'
import { UNEXPECTED_PARSE_ERROR, CONNECTION_RESET_ERROR, type UnexpectedParseError } from './utils/constants.js'
import { SyncTimeEventType } from './stateMachines/maintenance/syncTime.js'
import { ChangePasswordEventType } from './stateMachines/maintenance/changePassword.js'
import { SyncHostNameEventType } from './stateMachines/maintenance/syncHostName.js'
import { SyncIPEventType } from './stateMachines/maintenance/syncIP.js'
import { SyncDeviceInfoEventType } from './stateMachines/maintenance/syncDeviceInfo.js'
import { devices } from './devices.js'
import { ClientDisconnectedError, requireConnectedClient } from './stateMachines/common.js'
import { traceStateTransitions } from './utils/stateTransitionLog.js'
import type { AnyActorRef } from 'xstate'

export class DataProcessor {
  httpHandler: HttpHandler
  constructor(
    private readonly logger: ILogger,
    readonly validator: IValidator
  ) {
    this.httpHandler = new HttpHandler()
  }

  /**
   * @description Process client data and gets response for desired action
   * @param {WebSocket.Data} message the message coming in over the websocket connection
   * @param {string} clientId Id to keep track of connections
   * @returns {RCSMessage} returns configuration message
   */
  async processData(message: WebSocket.Data, clientId: string): Promise<ClientMsg | null> {
    try {
      let clientMsg: ClientMsg

      try {
        clientMsg = this.validator.parseClientMsg(message, clientId)
      } catch (parseErr) {
        throw new RPSError(parseErr)
      }
      this.logger.debug(`Processing message: method=${clientMsg.method}, client=${clientId}`)

      switch (clientMsg.method) {
        case ClientMethods.ACTIVATION: {
          this.logger.debug(`Routing to ACTIVATION handler`)
          await this.activateDevice(clientMsg, clientId)
          break
        }
        case ClientMethods.DEACTIVATION: {
          this.logger.debug(`Routing to DEACTIVATION handler`)
          await this.deactivateDevice(clientMsg, clientId)
          break
        }
        case ClientMethods.RESPONSE: {
          this.logger.debug(`Routing to RESPONSE handler`)
          await this.handleResponse(clientMsg, clientId)
          break
        }
        case ClientMethods.MAINTENANCE: {
          this.logger.debug(`Routing to MAINTENANCE handler`)
          await this.maintainDevice(clientMsg, clientId)
          break
        }
        case ClientMethods.TLS_DATA: {
          await this.handleTLSData(clientMsg, clientId)
          break
        }
        case ClientMethods.CONNECTION_RESET: {
          await this.handleConnectionReset(clientMsg, clientId)
          break
        }
        case ClientMethods.PORT_SWITCH_ACK: {
          await this.handlePortSwitchAck(clientMsg, clientId)
          break
        }
        default: {
          const uuid = clientMsg.payload.uuid ? clientMsg.payload.uuid : devices[clientId].ClientData.payload.uuid
          throw new RPSError(`Device ${uuid} Not a supported method received from AMT device`)
        }
      }
    } catch (error) {
      if (error instanceof ClientDisconnectedError) return null // expected: nobody is left to reply to
      this.logger.error(`${clientId} : Failed to process data - ${error.message}`)
      if (error instanceof RPSError) {
        return ClientResponseMsg.get(clientId, null, 'error', 'failed', error.message)
      } else {
        ClientResponseMsg.get(clientId, null, 'error', 'failed', 'request failed')
      }
    }
    return null
  }

  async activateDevice(
    clientMsg: ClientMsg,
    clientId: string,
    activation: Activation = new Activation()
  ): Promise<void> {
    this.logger.debug(
      `ProcessData: Parsed Message received from device ${clientMsg.payload.uuid}: ${JSON.stringify(clientMsg, null, '\t')}`
    )
    await this.validator.validateActivationMsg(clientMsg, clientId) // Validate the activation message payload
    requireConnectedClient(clientId)
    this.setConnectionParams(clientId)
    traceStateTransitions(activation.service, clientId)
    this.startOperation(clientId, activation.service)
    const event: ActivationEvent = {
      type: devices[clientId].activationStatus ? 'ACTIVATED' : 'ACTIVATION',
      clientId,
      tenantId: clientMsg.tenantId,
      friendlyName: clientMsg.payload.friendlyName
    }
    activation.service.send(event)
  }

  async deactivateDevice(
    clientMsg: ClientMsg,
    clientId: string,
    deactivation: Deactivation = new Deactivation()
  ): Promise<void> {
    this.logger.debug(
      `ProcessData: Parsed DEACTIVATION Message received from device ${clientMsg.payload.uuid}: ${JSON.stringify(clientMsg, null, '\t')}`
    )
    await this.validator.validateDeactivationMsg(clientMsg, clientId) // Validate the deactivation message payload
    requireConnectedClient(clientId)
    this.setConnectionParams(clientId, 'admin', clientMsg.payload.password, clientMsg.payload.uuid)
    this.startOperation(clientId, deactivation.service)
    deactivation.service.send({
      type: 'UNPROVISION',
      clientId,
      tenantId: clientMsg.tenantId,
      output: null,
      error: null
    })
  }

  async handleResponse(clientMsg: ClientMsg, clientId: string): Promise<void> {
    const clientObj = devices[clientId]
    if (clientObj == null) return // the client disconnected while this response was in flight
    let resolveValue = null
    let rejectValue: UnexpectedParseError | HttpZResponseModel | null = null
    try {
      const { parse } = pkg
      const httpRsp = parse(clientMsg.payload) as HttpZResponseModel
      const statusCode = httpRsp.statusCode
      if (statusCode === 200) {
        const xmlBody = parseChunkedMessage(httpRsp.body.text)
        resolveValue = this.httpHandler.parseXML(xmlBody)
        if (!xmlBody || !resolveValue) {
          // AMT fulfilled the request, but there is some problem with the response
          this.logger.warn(`WSMAN RESPONSE: parse failed`)
          rejectValue = new UNEXPECTED_PARSE_ERROR()
        } else {
          this.logger.debug(`WSMAN RESPONSE XML:\n${xmlBody}`)
        }
      } else {
        this.logger.warn(`WSMAN RESPONSE: HTTP ${statusCode}`)
        rejectValue = httpRsp
      }
    } catch (error) {
      this.logger.warn(`WSMAN RESPONSE: parse error`)
      rejectValue = new UNEXPECTED_PARSE_ERROR()
    }
    if (clientObj.pendingPromise != null) {
      if (clientObj.resolve && clientObj.reject) {
        if (resolveValue) {
          this.logger.debug(`Device ${clientId} wsman response resolved`)
          clientObj.resolve(resolveValue)
        } else {
          this.logger.debug(`Device ${clientId} wsman response rejected`)
          clientObj.reject(rejectValue)
        }
      }
    }
  }

  async maintainDevice(
    clientMsg: ClientMsg,
    clientId: string,
    maintenance: Maintenance = new Maintenance()
  ): Promise<void> {
    this.logger.debug(
      `ProcessData: Parsed Maintenance message received from device ${clientMsg.payload.uuid}: ${JSON.stringify(clientMsg, null, '\t')}`
    )
    await this.validator.validateMaintenanceMsg(clientMsg, clientId)
    requireConnectedClient(clientId)
    this.setConnectionParams(clientId, 'admin', clientMsg.payload.password, clientMsg.payload.uuid)
    const mEvent = this.buildMaintenanceEvent(clientId, clientMsg.payload) // may throw: build it before an actor is tracked
    this.startOperation(clientId, maintenance.service)
    maintenance.service.send(mEvent)
  }

  /** Start a state machine and remember it, so it can be stopped if the client disconnects. */
  private startOperation(clientId: string, actor: AnyActorRef): void {
    const client = requireConnectedClient(clientId)
    client.operationActors = [...(client.operationActors ?? []), actor]
    const release = (): void => {
      client.operationActors = client.operationActors?.filter((running) => running !== actor)
    }
    // Rethrowing keeps the error reported: xstate reports errors thrown by an error listener as unhandled.
    actor.subscribe({
      complete: release,
      error: (error) => {
        release()
        throw error
      }
    })
    actor.start()
  }

  /**
   * Called when the client disconnects: stop its state machines so they send nothing more, close its TLS
   * tunnel, and release a pending request now instead of letting it run into its timeout.
   * Requests already sent to AMT may still complete; nothing is rolled back.
   */
  stopClientOperations(clientId: string): void {
    const client = devices[clientId]
    if (client == null) return
    const running = client.operationActors ?? []
    client.operationActors = []
    // Stop first, so rejecting the pending request below cannot reach a machine's error handling.
    running.forEach((actor) => actor.stop())
    client.disconnectController?.abort() // ends waits that are sleeping for this client
    client.tlsTunnelManager?.close()
    client.tlsTunnelManager = undefined
    if (client.pendingPromise != null) client.reject(new ClientDisconnectedError(clientId))
    if (running.length > 0) {
      this.logger.info(
        `Stopped ${running.length} operation(s) for disconnected client ${clientId}, device ${client.uuid ?? 'unknown'}`
      )
    }
  }

  buildMaintenanceEvent(clientId: string, payload: any): MaintenanceEvent {
    if (payload?.task == null) {
      throw new RPSError(`${clientId} - missing payload data`)
    }
    let mEvent: MaintenanceEvent
    switch (payload.task) {
      case 'syncdeviceinfo':
        mEvent = { type: SyncDeviceInfoEventType, clientId, deviceInfo: payload }
        break
      case 'synctime':
        mEvent = { type: SyncTimeEventType, clientId, lmsAvailable: payload.lmsInstalled === true }
        break
      case 'syncip':
        if (!payload.ipConfiguration) {
          throw new RPSError(`${clientId} - missing ipConfiguration`)
        }
        mEvent = { type: SyncIPEventType, clientId, targetIPConfig: payload.ipConfiguration }
        break
      case 'changepassword':
        mEvent = { type: ChangePasswordEventType, clientId, newStaticPassword: payload.taskArg }
        break
      case 'synchostname':
        if (!payload.hostnameInfo) {
          throw new RPSError(`${clientId} - missing HostnameInfo`)
        }
        mEvent = { type: SyncHostNameEventType, clientId, hostNameInfo: payload.hostnameInfo }
        break
      default:
        throw new RPSError(`${clientId} - unknown task ${payload.task}`)
    }
    return mEvent
  }

  setConnectionParams(
    clientId: string,
    username: string | null = null,
    password: string | null = null,
    uuid: string | null = null
  ): void {
    const clientObj = devices[clientId]
    clientObj.connectionParams = {
      port: clientObj.tlsEnforced === true ? 16993 : 16992,
      guid: uuid ?? clientObj.ClientData.payload.uuid,
      username: username ?? clientObj.ClientData.payload.username,
      password: password ?? clientObj.ClientData.payload.password
    }
  }

  async handleTLSData(clientMsg: ClientMsg, clientId: string): Promise<void> {
    const clientObj = devices[clientId]

    if (clientMsg.tlsSessionId != null && clientMsg.tlsSessionId !== clientObj?.tlsTunnelSessionId) {
      this.logger.debug('Ignoring TLS data from an obsolete tunnel session')
      return
    }

    if (clientObj?.tlsTunnelNeedsReset === true) {
      return
    }

    if (clientObj?.tlsTunnelManager != null && clientMsg.payload != null) {
      const data = Buffer.from(clientMsg.payload, 'base64')
      clientObj.tlsTunnelManager.injectData(data)
    }
  }

  async handlePortSwitchAck(clientMsg: ClientMsg, clientId: string): Promise<void> {
    const clientObj = devices[clientId]
    this.logger.info(`PORT_SWITCH_ACK received from rpc-go for device ${clientObj?.uuid}`)

    if (clientObj?.pendingPromise != null && clientObj.resolve != null) {
      clientObj.resolve('port_switch_ack')
    }
  }

  async handleConnectionReset(clientMsg: ClientMsg, clientId: string): Promise<void> {
    const clientObj = devices[clientId]

    if (clientObj == null) {
      return
    }

    if (clientMsg.tlsSessionId != null && clientMsg.tlsSessionId !== clientObj.tlsTunnelSessionId) {
      this.logger.debug('Ignoring closure from an obsolete tunnel session')
      return
    }
    if (clientMsg.streamClosed === true && clientObj.tlsTunnelManager != null) {
      const manager = clientObj.tlsTunnelManager
      // Draining the final response may start another request before the EOF callback.
      clientObj.tlsTunnelNeedsReset = true
      manager.endInput(() => {
        // A retry may already have created another session while the old input drained.
        if (clientObj.tlsTunnelManager !== manager) return
        this.resetTunnel(clientObj, clientObj.pendingPromise != null)
      })
      return
    }
    this.logger.warn(`CONNECTION RESET from rpc-go`)

    this.resetTunnel(clientObj, true)
  }

  private resetTunnel(clientObj: ClientObject, interrupted: boolean): void {
    clientObj.tlsTunnelManager?.close()
    clientObj.tlsTunnelManager = undefined
    clientObj.tlsTunnelSessionId = undefined
    clientObj.tlsResponseBuffer = undefined
    clientObj.tlsTunnelNeedsReset = true
    // Preserve an existing reconfiguration signal, including a prior gateway timeout.
    clientObj.amtReconfiguring ||= interrupted
    if (interrupted && clientObj.pendingPromise != null && clientObj.reject != null) {
      clientObj.reject(new CONNECTION_RESET_ERROR())
    }
  }
}
