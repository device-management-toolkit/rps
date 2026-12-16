/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// Reads the secrets Console keeps in Vault (KV v2, token auth) under RPS's secrets_path.
// Not through the Vault provider in src/secrets/vault, for two reasons: it logs the got error object, which
// carries the token, and the names that form these paths come from Console's rows, so every path must pass the
// segment allow-list below first. Never log the token, the key or any secret value from here.

import got, { HTTPError } from 'got'
import { Environment } from './Environment.js'
import { consoleKeyBytes } from './consoleCrypto.js'

const CONSOLE_KEY_SECRET = 'keys'
const CONSOLE_KEY_FIELD = 'default-security-key'

// secrets_path and the relative path are joined with exactly one slash. The relative path must stay
// under secrets_path, so every segment must come from a small allow-list and be neither "." nor "..";
// anything else is rejected, never repaired (got's URL parser decodes %2e and treats "\" as "/").
const SAFE_SEGMENT = /^[A-Za-z0-9._@-]+$/

// Thrown before any request when a relative path fails the allow-list, so callers can tell a name
// that can never be stored in Vault apart from a Vault transport failure.
export class UnsafeVaultPathError extends Error {
  constructor(path: string) {
    super(`Unsafe Vault secret path ${path}`)
    this.name = 'UnsafeVaultPathError'
  }
}

function consoleVaultPath(path: string): string {
  if (!path.split('/').every((segment) => SAFE_SEGMENT.test(segment) && segment !== '.' && segment !== '..')) {
    throw new UnsafeVaultPathError(path)
  }
  const base = (Environment.Config.secrets_path ?? '').replace(/\/+$/, '')
  return base === '' ? path : `${base}/${path}`
}

export async function readConsoleVaultSecret(path: string): Promise<Record<string, string> | null> {
  const logicalPath = consoleVaultPath(path)
  let rsp: { data?: { data?: Record<string, string> } } | undefined
  try {
    rsp = await got
      .get(`${Environment.Config.vault_address}/v1/${logicalPath}`, {
        headers: { 'X-Vault-Token': Environment.Config.vault_token }
      })
      .json()
  } catch (error) {
    if (error instanceof HTTPError && error.response?.statusCode === 404) {
      return null
    }
    // A new error without the cause: got's error carries the request options, token included.
    const reason = error instanceof Error ? error.message : String(error)
    // eslint-disable-next-line preserve-caught-error -- the cause would expose the Vault token
    throw new Error(`Reading Vault secret ${logicalPath} failed: ${reason}`)
  }
  return rsp?.data?.data ?? null
}

let pendingKey: Promise<Buffer> | null = null

async function loadConsoleKey(): Promise<Buffer> {
  const secret = await readConsoleVaultSecret(CONSOLE_KEY_SECRET)
  if (secret == null) {
    throw new Error(
      `Vault secret ${consoleVaultPath(CONSOLE_KEY_SECRET)} not found; Console stores its encryption key there`
    )
  }
  const value = secret[CONSOLE_KEY_FIELD]
  if (typeof value !== 'string' || value === '') {
    throw new Error(`Vault secret ${consoleVaultPath(CONSOLE_KEY_SECRET)} has no field ${CONSOLE_KEY_FIELD}`)
  }
  return consoleKeyBytes(value)
}

// The key is cached once read; a failed read is not cached, so the next call tries again.
export async function getConsoleKey(): Promise<Buffer> {
  pendingKey ??= loadConsoleKey().catch((error: unknown) => {
    pendingKey = null
    throw error
  })
  return await pendingKey
}
