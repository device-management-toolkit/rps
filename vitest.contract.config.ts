/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// The Console contract tests (test/console-contract): RPS's console-mode database code against a real
// Console, PostgreSQL and Vault, which test/console-contract/run.sh starts. Not part of `npm test`.
// No setup files and no mocks: the tests import RPS's real modules, configured by the RPS_* variables.

import { defineConfig } from 'vitest/config'
// The unit-test config's plugin that lets Vite load RPS's provider factories (their variable dynamic imports);
// the contract test reaches them through DbCreatorFactory and the console secrets provider.
import unitTestConfig from './vitest.config.js'

// Console's contract test vector key, which the compose file gives Console as APP_ENCRYPTION_KEY.
const CONTRACT_ENCRYPTION_KEY = 'Jf3Q2nXJ+GZzN1dbVQms0wbB4+i/5PjL'

declare module 'vitest' {
  export interface ProvidedContext {
    consoleUrl: string
    encryptionKey: string
  }
}

export default defineConfig({
  plugins: unitTestConfig.plugins,
  test: {
    environment: 'node',
    include: ['test/console-contract/**/*.test.ts'],
    setupFiles: [],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Read here, in the main process: RPS's Environment module lower-cases process.env keys in the worker.
    provide: {
      consoleUrl: process.env.CONSOLE_CONTRACT_URL ?? 'http://127.0.0.1:58181',
      encryptionKey: process.env.CONSOLE_CONTRACT_ENCRYPTION_KEY ?? CONTRACT_ENCRYPTION_KEY
    }
  }
})
