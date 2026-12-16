/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// ProfilesTable.getByName on Console's schema (console_mode): Console stores tags as "a, b" text and writes ''
// for an unset user consent or TLS signing authority. RPS's own rows (tags text[]) must pass through untouched.

import { vi, type MockInstance } from 'vitest'
import Logger from '../../../Logger.js'
import { config } from '../../../test/helper/Config.js'
import { Environment } from '../../../utils/Environment.js'
import PostgresDb from '../index.js'
import { ProfilesTable } from './profiles.js'

describe('ProfilesTable.getByName on rows of Console schema', () => {
  let table: ProfilesTable
  let querySpy: MockInstance

  beforeEach(() => {
    // PostgresDb's constructor logs its SSL setup; keep that line out of the test output.
    vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
    const db = new PostgresDb('')
    table = new ProfilesTable(db)
    querySpy = vi.spyOn(db, 'query')
  })
  afterEach(() => {
    vi.restoreAllMocks()
    Environment.Config = config
  })

  function returnRow(row: Record<string, unknown>): void {
    querySpy.mockResolvedValueOnce({ rows: [{ profileName: 'p1', tenantId: 't1', ...row }], rowCount: 1 })
  }

  it.each([
    ['a, b', ['a', 'b']],
    ['a,b , c', [
        'a',
        'b',
        'c'
      ]],
    ['', []]
  ])('turns the text tags %j into %j', async (stored, expected) => {
    returnRow({ tags: stored })
    expect((await table.getByName('p1', 't1'))?.tags).toStrictEqual(expected)
  })

  it('passes an array of tags through untouched', async () => {
    const tags = ['x', ' y']
    returnRow({ tags })
    expect((await table.getByName('p1', 't1'))?.tags).toBe(tags)
  })

  it('passes NULL tags through as null', async () => {
    returnRow({ tags: null })
    expect((await table.getByName('p1', 't1'))?.tags).toBeNull()
  })

  it("reads Console's empty user consent and TLS signing authority as null with console_mode on", async () => {
    Environment.Config = { ...config, console_mode: true }
    returnRow({ tags: '', userConsent: '', tlsSigningAuthority: '' })
    const profile = await table.getByName('p1', 't1')
    expect(profile?.userConsent).toBeNull()
    expect(profile?.tlsSigningAuthority).toBeNull()
  })

  it('keeps set values with console_mode on', async () => {
    Environment.Config = { ...config, console_mode: true }
    returnRow({ tags: '', userConsent: 'KVM', tlsSigningAuthority: 'SelfSigned' })
    const profile = await table.getByName('p1', 't1')
    expect(profile?.userConsent).toBe('KVM')
    expect(profile?.tlsSigningAuthority).toBe('SelfSigned')
  })

  it('leaves an empty user consent and TLS signing authority as stored with console_mode off', async () => {
    Environment.Config = { ...config, console_mode: false }
    returnRow({ tags: [], userConsent: '', tlsSigningAuthority: '' })
    const profile = await table.getByName('p1', 't1')
    expect(profile?.userConsent).toBe('')
    expect(profile?.tlsSigningAuthority).toBe('')
  })
})
