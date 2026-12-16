/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'

// Environment reads process.env once at import time, so each case loads a fresh copy.
async function loadConsoleMode(envValue: string | undefined): Promise<unknown> {
  delete process.env.RPS_CONSOLE_MODE
  delete process.env.rps_console_mode
  if (envValue !== undefined) {
    process.env.RPS_CONSOLE_MODE = envValue
  }
  vi.resetModules()
  const { Environment } = await import('./Environment.js')
  return Environment.Config.console_mode
}

describe('Environment console_mode', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
  })
  afterAll(() => {
    process.env = originalEnv
    vi.resetModules()
  })

  it('is false when RPS_CONSOLE_MODE is not set', async () => {
    expect(await loadConsoleMode(undefined)).toBe(false)
  })

  it('is true when RPS_CONSOLE_MODE is "true"', async () => {
    expect(await loadConsoleMode('true')).toBe(true)
  })

  it('is false when RPS_CONSOLE_MODE is "false"', async () => {
    expect(await loadConsoleMode('false')).toBe(false)
  })

  // parseValue lower-cases before comparing, so "TRUE" already parses to boolean true.
  it('is true when RPS_CONSOLE_MODE is "TRUE"', async () => {
    expect(await loadConsoleMode('TRUE')).toBe(true)
  })

  // parseValue turns "1" into the number 1; Environment normalizes it to boolean false.
  it('is false when RPS_CONSOLE_MODE is "1"', async () => {
    expect(await loadConsoleMode('1')).toBe(false)
  })
})
