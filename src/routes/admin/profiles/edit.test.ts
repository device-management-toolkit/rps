/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { type AMTConfiguration, AMTUserConsent } from '../../../models/index.js'
import { createSpyObj } from '../../../test/helper/testUtils.js'
import {
  editProfile,
  getUpdatedData,
  handleAMTPassword,
  handleGenerateRandomMEBxPassword,
  handleGenerateRandomPassword,
  handleMEBxPassword,
  handleWifiConfigs,
  handleProxyConfigs
} from './edit.js'
import { ClientAction, TlsMode, TlsSigningAuthority } from '../../../models/RCS.Config.js'

import { vi, type MockInstance } from 'vitest'
describe('AMT Profile - Edit', () => {
  let resSpy
  let req
  let getByNameSpy: MockInstance
  let writeSecretWithObjectSpy: MockInstance

  beforeEach(() => {
    resSpy = createSpyObj('Response', [
      'status',
      'json',
      'end',
      'send'
    ])
    req = {
      db: {
        profiles: { getByName: vi.fn(), update: vi.fn() },
        profileWirelessConfigs: { deleteProfileWifiConfigs: vi.fn() },
        profileProxyConfigs: { deleteProfileProxyConfigs: vi.fn() }
      },
      body: { profileName: 'profileName' },
      query: {},
      tenantId: ''
    }
    getByNameSpy = vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({})
    vi.spyOn(req.db.profiles, 'update').mockResolvedValue({})
    vi.spyOn(req.db.profileWirelessConfigs, 'deleteProfileWifiConfigs').mockResolvedValue(true)
    vi.spyOn(req.db.profileProxyConfigs, 'deleteProfileProxyConfigs').mockResolvedValue(true)

    resSpy.status.mockReturnThis()
    resSpy.json.mockReturnThis()
    resSpy.send.mockReturnThis()
  })
  it('should edit', async () => {
    await editProfile(req, resSpy)
    expect(getByNameSpy).toHaveBeenCalledWith('profileName', req.tenantId)
    expect(resSpy.status).toHaveBeenCalledWith(200)
  })
  it('should handle found', async () => {
    // these should be global and checked if called
    // but not enought time in the sprint to do it correctly
    req.secretsManager = {
      writeSecretWithObject: vi.fn(),
      getSecretAtPath: vi.fn(),
      deleteSecretAtPath: vi.fn()
    }
    writeSecretWithObjectSpy = vi.spyOn(req.secretsManager, 'getSecretAtPath').mockResolvedValue({})
    req.body = {
      profileName: 'acm',
      activation: ClientAction.ADMINCTLMODE,
      tags: ['acm'],
      tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
      tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
      dhcpEnabled: false,
      ipSyncEnabled: true,
      generateRandomPassword: false,
      password: 'password',
      generateRandomMEBxPassword: false,
      mebxPassword: 'password',
      userConsent: 'None',
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'acm',
      activation: ClientAction.ADMINCTLMODE,
      tags: ['acm'],
      tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
      tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
      dhcpEnabled: false,
      ipSyncEnabled: true,
      generateRandomPassword: true,
      generateRandomMEBxPassword: true,
      userConsent: 'None',
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true
    })
    await editProfile(req, resSpy)
    expect(getByNameSpy).toHaveBeenCalledWith('acm', req.tenantId)
    expect(resSpy.status).toHaveBeenCalledWith(200)
  })
  it('should handle not found', async () => {
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue(null)
    await editProfile(req, resSpy)
    expect(getByNameSpy).toHaveBeenCalledWith('profileName', req.tenantId)
    expect(resSpy.status).toHaveBeenCalledWith(404)
  })
  it('should handle error', async () => {
    vi.spyOn(req.db.profiles, 'getByName').mockRejectedValue(null)
    await editProfile(req, resSpy)
    expect(getByNameSpy).toHaveBeenCalledWith('profileName', req.tenantId)
    expect(resSpy.status).toHaveBeenCalledWith(500)
  })
  it('test editProfile when CIRA profile is changed to TLS profile', async () => {
    req.secretsManager = { writeSecretWithObject: vi.fn(), getSecretAtPath: vi.fn() }
    writeSecretWithObjectSpy = vi.spyOn(req.secretsManager, 'writeSecretWithObject').mockResolvedValue({})
    req.body = {
      profileName: 'testTLS',
      activation: ClientAction.ADMINCTLMODE,
      amtPassword: null,
      ciraConfigName: null,
      generateRandomMEBxPassword: true,
      generateRandomPassword: true,
      tenantId: '',
      tags: [
        'tag1'
      ],
      wifiConfigs: [],
      dhcpEnabled: false,
      ipSyncEnabled: true,
      tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
      tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true,
      userConsent: 'None',
      version: '1'
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'testTLS',
      activation: ClientAction.ADMINCTLMODE,
      amtPassword: null,
      ciraConfigName: 'ciraConfig2',
      generateRandomMEBxPassword: true,
      generateRandomPassword: true,
      mebxPassword: null,
      tenantId: '',
      tags: [
        'tag1'
      ],
      wifiConfigs: [],
      dhcpEnabled: false,
      ipSyncEnabled: true,
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true,
      userConsent: 'None',
      version: '1'
    })
    vi.spyOn(req.db.profiles, 'update').mockResolvedValue({
      profileName: 'testTLS',
      activation: ClientAction.ADMINCTLMODE,
      amtPassword: null,
      ciraConfigName: null,
      generateRandomMEBxPassword: true,
      generateRandomPassword: true,
      mebxPassword: null,
      tenantId: '',
      tags: [
        'tag1'
      ],
      wifiConfigs: [],
      dhcpEnabled: false,
      ipSyncEnabled: true,
      tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
      tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true,
      userConsent: 'None',
      version: '2'
    })
    const amtConfig: AMTConfiguration = {
      profileName: 'testTLS',
      activation: ClientAction.ADMINCTLMODE,
      ciraConfigName: null as any,
      generateRandomMEBxPassword: true,
      generateRandomPassword: true,
      tenantId: '',
      tags: [
        'tag1'
      ],
      wifiConfigs: [],
      dhcpEnabled: false,
      ipSyncEnabled: true,
      tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
      tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
      iderEnabled: true,
      kvmEnabled: true,
      solEnabled: true,
      userConsent: AMTUserConsent.NONE,
      version: '2'
    }
    await editProfile(req, resSpy)
    expect(getByNameSpy).toHaveBeenCalledWith('testTLS', req.tenantId)
    expect(resSpy.status).toHaveBeenCalledWith(200)
    expect(resSpy.json).toHaveBeenCalledWith(amtConfig)
    expect(writeSecretWithObjectSpy).toHaveBeenCalledTimes(1)
  })
  it('should refuse update and not touch vault when stored credentials are unreadable', async () => {
    req.secretsManager = {
      writeSecretWithObject: vi.fn(),
      getSecretAtPath: vi.fn(),
      deleteSecretAtPath: vi.fn()
    }
    const getSecretAtPathSpy = vi.spyOn(req.secretsManager, 'getSecretAtPath').mockResolvedValue(null)
    const writeSpy = vi.spyOn(req.secretsManager, 'writeSecretWithObject')
    const deleteSpy = vi.spyOn(req.secretsManager, 'deleteSecretAtPath')
    const updateSpy = vi.spyOn(req.db.profiles, 'update')
    req.body = {
      profileName: 'static',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'static',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    })
    await editProfile(req, resSpy)
    expect(getSecretAtPathSpy).toHaveBeenCalledWith('profiles/static')
    expect(updateSpy).not.toHaveBeenCalled()
    expect(deleteSpy).not.toHaveBeenCalled()
    expect(writeSpy).not.toHaveBeenCalled()
    expect(resSpy.status).not.toHaveBeenCalledWith(200)
  })
  it('should refuse update when the stored secret is missing a required password field', async () => {
    req.secretsManager = {
      writeSecretWithObject: vi.fn(),
      getSecretAtPath: vi.fn(),
      deleteSecretAtPath: vi.fn()
    }
    const getSecretAtPathSpy = vi
      .spyOn(req.secretsManager, 'getSecretAtPath')
      .mockResolvedValue({ AMT_PASSWORD: 'RealP@ssw0rd' })
    const writeSpy = vi.spyOn(req.secretsManager, 'writeSecretWithObject')
    const updateSpy = vi.spyOn(req.db.profiles, 'update')
    req.body = {
      profileName: 'static',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'static',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    })
    await editProfile(req, resSpy)
    expect(getSecretAtPathSpy).toHaveBeenCalledWith('profiles/static')
    expect(updateSpy).not.toHaveBeenCalled()
    expect(writeSpy).not.toHaveBeenCalled()
    expect(resSpy.status).not.toHaveBeenCalledWith(200)
  })
  it('should reject switching to ACM without a MEBx password available', async () => {
    // CCM->ACM with no MEBx (none stored, not random) must be rejected, not stored empty.
    req.secretsManager = {
      writeSecretWithObject: vi.fn(),
      getSecretAtPath: vi.fn(),
      deleteSecretAtPath: vi.fn()
    }
    const getSecretAtPathSpy = vi.spyOn(req.secretsManager, 'getSecretAtPath')
    const updateSpy = vi.spyOn(req.db.profiles, 'update')
    req.body = {
      profileName: 'wasCCM',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'wasCCM',
      activation: ClientAction.CLIENTCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    })
    await editProfile(req, resSpy)
    expect(getSecretAtPathSpy).not.toHaveBeenCalled()
    expect(updateSpy).not.toHaveBeenCalled()
    expect(resSpy.status).not.toHaveBeenCalledWith(200)
  })
  it('should not read or refuse on Vault when a CCM/random-password profile is edited without passwords', async () => {
    // Regression: field-only PATCH on a random/CCM profile must not read-and-refuse on null Vault.
    req.secretsManager = {
      writeSecretWithObject: vi.fn(),
      getSecretAtPath: vi.fn(),
      deleteSecretAtPath: vi.fn()
    }
    const getSecretAtPathSpy = vi.spyOn(req.secretsManager, 'getSecretAtPath').mockResolvedValue(null)
    vi.spyOn(req.secretsManager, 'writeSecretWithObject').mockResolvedValue({})
    vi.spyOn(req.secretsManager, 'deleteSecretAtPath').mockResolvedValue(null)
    req.body = {
      profileName: 'random',
      activation: ClientAction.CLIENTCTLMODE,
      tags: ['tag123'],
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'random',
      activation: ClientAction.CLIENTCTLMODE,
      amtPassword: null,
      mebxPassword: null,
      generateRandomPassword: true,
      generateRandomMEBxPassword: true,
      version: '1'
    })
    vi.spyOn(req.db.profiles, 'update').mockResolvedValue({ profileName: 'random', version: '2' })
    await editProfile(req, resSpy)
    expect(getSecretAtPathSpy).not.toHaveBeenCalled()
    expect(resSpy.status).toHaveBeenCalledWith(200)
  })
  it('should preserve stored static passwords when PATCH omits them', async () => {
    req.secretsManager = {
      writeSecretWithObject: vi.fn(),
      getSecretAtPath: vi.fn(),
      deleteSecretAtPath: vi.fn()
    }
    const getSecretAtPathSpy = vi
      .spyOn(req.secretsManager, 'getSecretAtPath')
      .mockResolvedValue({ AMT_PASSWORD: 'RealP@ssw0rd', MEBX_PASSWORD: 'RealM3bx!42' })
    const writeSpy = vi.spyOn(req.secretsManager, 'writeSecretWithObject').mockResolvedValue({})
    req.body = {
      profileName: 'static',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    }
    vi.spyOn(req.db.profiles, 'getByName').mockResolvedValue({
      profileName: 'static',
      activation: ClientAction.ADMINCTLMODE,
      generateRandomPassword: false,
      generateRandomMEBxPassword: false,
      version: '1'
    })
    vi.spyOn(req.db.profiles, 'update').mockResolvedValue({ profileName: 'static', version: '2' })
    await editProfile(req, resSpy)
    expect(getSecretAtPathSpy).toHaveBeenCalledWith('profiles/static')
    expect(writeSpy).toHaveBeenCalledWith('profiles/static', {
      AMT_PASSWORD: 'RealP@ssw0rd',
      MEBX_PASSWORD: 'RealM3bx!42'
    })
    expect(resSpy.status).toHaveBeenCalledWith(200)
  })
})

test('test handleAMTpassword when the request body amtPassword is null or undefined', () => {
  const newConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'P@ssw0rd',
    generateRandomPassword: false,
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleAMTPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleAMTpassword when the request body amtPassword is not null', () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'Intel@123',
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'Intel@123',
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleAMTPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleMEBxPassword when the request body mebxPassword is null or undefined', () => {
  const newConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    generateRandomMEBxPassword: false,
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleMEBxPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleMEBxPassword when the request body mebxPassword is not null', () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'Intel@123',
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'Intel@123',
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleMEBxPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomPassword when the request body generateRandomPassword is true', () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    amtPassword: null,
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomPassword when passwordLength is updated', () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    amtPassword: null,
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomPassword when the request body generateRandomPassword is undefined and profile created with amtPassword', () => {
  const newConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: undefined,
    profileName: 'acm',
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomPassword when the request body generateRandomPassword is undefined and profile created with random amtPassword', () => {
  const newConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    activation: ClientAction.ADMINCTLMODE,
    generateRandomPassword: true,
    profileName: 'acm',
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomMEBxPassword when the request body generateRandomMEBxPassword is true', () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    mebxPassword: null,
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomMEBxPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomMEBxPassword when mebxPasswordLength is updated', () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    mebxPassword: null,
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomMEBxPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test handleGenerateRandomMEBxPassword when the request body generateRandomMEBxPassword is undefined and profile created with mebxPassword', () => {
  const newConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: undefined,
    profileName: 'acm',
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomMEBxPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

describe('handleWifiConfigs tests', () => {
  let newConfig: AMTConfiguration
  let oldConfig: AMTConfiguration

  const profileWifiConfigsDb = {
    deleteProfileWifiConfigs: vi.fn().mockReturnValue(null),
    createProfileWifiConfigs: vi.fn().mockReturnValue(null),
    getProfileWifiConfigs: vi.fn().mockReturnValue(null)
  }

  beforeEach(() => {
    newConfig = {
      profileName: 'profileName1',
      activation: '1',
      tenantId: 'tenantId',
      dhcpEnabled: true,
      ipSyncEnabled: false,
      wifiConfigs: [
        {
          profileName: 'P1',
          priority: 1,
          tenantId: '123'
        },
        {
          profileName: 'P1',
          priority: 1,
          tenantId: '123'
        }
      ]
    } as any
    oldConfig = {
      profileName: 'profileName2',
      tenantId: 'tenantId',
      activation: '1',
      dhcpEnabled: false,
      ipSyncEnabled: true,
      wifiConfigs: [
        {
          profileName: 'P1',
          priority: 1,
          tenantId: '123'
        },
        {
          profileName: 'P1',
          priority: 1,
          tenantId: '123'
        }
      ]
    } as any
  })

  const deleteProfileWifiConfigsSpy = vi.spyOn(profileWifiConfigsDb, 'deleteProfileWifiConfigs')

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should replace profile wifi configs when newConfig has dhcp enabled', async () => {
    const result = await handleWifiConfigs(newConfig, oldConfig, profileWifiConfigsDb as any)

    expect(deleteProfileWifiConfigsSpy).toHaveBeenCalledWith('profileName1', 'tenantId')
    expect(result).toEqual([
      { profileName: 'P1', priority: 1, tenantId: '123' },
      { profileName: 'P1', priority: 1, tenantId: '123' }
    ])
  })

  it('should keep newConfig.wifiConfigs when newConfig does not have dhcp enabled', async () => {
    oldConfig.dhcpEnabled = true
    newConfig.dhcpEnabled = false

    const result = await handleWifiConfigs(newConfig, oldConfig, profileWifiConfigsDb as any)

    expect(deleteProfileWifiConfigsSpy).toHaveBeenCalledWith('profileName1', 'tenantId')
    expect(result).toEqual(newConfig.wifiConfigs)
  })

  it('should clear profile wifi configs when newConfig has none', async () => {
    newConfig.dhcpEnabled = false
    newConfig.wifiConfigs = undefined

    const result = await handleWifiConfigs(newConfig, oldConfig, profileWifiConfigsDb as any)

    expect(deleteProfileWifiConfigsSpy).toHaveBeenCalledWith('profileName1', 'tenantId')
    expect(result).toEqual(null)
  })
})

test('test getUpdatedData when the request body when activation changed', () => {
  const newConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = { profileName: 'acm', activation: ClientAction.ADMINCTLMODE, tenantId: '' } as any
  const expected: AMTConfiguration = {
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    profileName: 'acm',
    tenantId: ''
  } as any
  const result: AMTConfiguration = handleGenerateRandomMEBxPassword(amtConfig, newConfig, oldConfig)
  expect(result).toEqual(expected)
})

test('test getUpdatedData when static passwords are changed to random', async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    generateRandomPassword: true,
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: null,
    ciraConfigName: undefined,
    generateRandomMEBxPassword: true,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: ''
  } as any
  const result: AMTConfiguration = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)
})

test('test getUpdatedData when random passwords are changed to static', async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    generateRandomPassword: true,
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: 'P@ssw0rd',
    ciraConfigName: undefined as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: false,
    mebxPassword: 'P@ssw0rd',
    tenantId: '',
    tags: undefined
  }
  const result: AMTConfiguration = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)
})

test(`test getUpdatedData when activation messaged changed from ${ClientAction.ADMINCTLMODE} to ${ClientAction.CLIENTCTLMODE}`, async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.CLIENTCTLMODE,
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    mebxPassword: 'P@ssw0rd',
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: 'P@ssw0rd',
    ciraConfigName: undefined as any,
    dhcpEnabled: undefined,
    generateRandomMEBxPassword: false,
    generateRandomPassword: undefined,
    mebxPassword: null,
    tags: undefined,
    tenantId: ''
  }
  const result: AMTConfiguration = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)
})

test('test getUpdatedData with kvm options', async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    generateRandomPassword: true,
    mebxPassword: 'P@ssw0rd',
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const oldConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    generateRandomMEBxPassword: true,
    generateRandomPassword: true,
    mebxPassword: 'P@ssw0rd',
    amtPassword: 'P@ssw0rd',
    tenantId: ''
  } as any
  const amtConfig: AMTConfiguration = {
    profileName: 'acm',
    activation: ClientAction.ADMINCTLMODE,
    amtPassword: null,
    ciraConfigName: undefined as any,
    generateRandomMEBxPassword: true,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: ''
  }
  let result: AMTConfiguration
  result = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)

  oldConfig.userConsent = AMTUserConsent.KVM
  oldConfig.iderEnabled = true
  oldConfig.kvmEnabled = true
  oldConfig.solEnabled = true
  result = await getUpdatedData(newConfig, oldConfig)
  expect(result.userConsent).toEqual('KVM')
  expect(result.iderEnabled).toEqual(true)
  expect(result.kvmEnabled).toEqual(true)
  expect(result.solEnabled).toEqual(true)

  newConfig.userConsent = AMTUserConsent.ALL
  newConfig.iderEnabled = false
  newConfig.kvmEnabled = true
  newConfig.solEnabled = false
  result = await getUpdatedData(newConfig, oldConfig)
  expect(result.userConsent).toEqual('All')
  expect(result.iderEnabled).toEqual(false)
  expect(result.kvmEnabled).toEqual(true)
  expect(result.solEnabled).toEqual(false)
})

test('test getUpdatedData when CIRA profile is changed to TLS profile', async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: null as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
    tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const oldConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: 'ciraConfig2',
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const amtConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: null as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
    tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const result: AMTConfiguration = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)
})

test('test getUpdatedData when TLS profile mode 2 is changed to TLS profile mode 4', async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: null as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    tlsMode: TlsMode.MUTUAL_ALLOW_NONTLS,
    tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const oldConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: null as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    tlsMode: TlsMode.SERVER_ALLOW_NONTLS,
    tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const amtConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: null as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    tlsMode: TlsMode.MUTUAL_ALLOW_NONTLS,
    tlsSigningAuthority: TlsSigningAuthority.SELF_SIGNED,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const result: AMTConfiguration = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)
})

test('test getUpdatedData when TLS profile is changed to CIRA profile', async () => {
  const newConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: 'ciraConfig2',
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const oldConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: null as any,
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const amtConfig: AMTConfiguration = {
    profileName: 'testTLS',
    activation: ClientAction.CLIENTCTLMODE,
    amtPassword: null,
    ciraConfigName: 'ciraConfig2',
    generateRandomMEBxPassword: false,
    generateRandomPassword: true,
    mebxPassword: null,
    tenantId: '',
    tags: [
      'tag1'
    ],
    dhcpEnabled: true,
    ipSyncEnabled: true,
    iderEnabled: false,
    kvmEnabled: true,
    solEnabled: false,
    userConsent: undefined,
    version: undefined
  }
  const result: AMTConfiguration = await getUpdatedData(newConfig, oldConfig)
  expect(result).toEqual(amtConfig)
})
