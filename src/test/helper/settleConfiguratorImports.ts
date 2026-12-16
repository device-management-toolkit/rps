/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { vi } from 'vitest'
import { Configurator } from '../../Configurator.js'
import Logger from '../../Logger.js'

// Every Configurator (also the one each state machine builds) starts an un-awaited dynamic import of the
// db and secrets providers. A test file that ends while one of those module loads is still in flight gets
// an unhandled EnvironmentTeardownError, so such files call this from afterAll. The last Configurator
// shares the in-flight loads, so awaiting it settles all of them; the provider's startup log is muted.
export async function settleConfiguratorImports(): Promise<void> {
  const info = vi.spyOn(Logger.prototype, 'info').mockImplementation(() => {})
  try {
    await new Configurator().ready
  } finally {
    info.mockRestore()
  }
}
