/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'
import { inspect } from 'node:util'
import { vi } from 'vitest'
import { config } from '../test/helper/Config.js'

interface RecordedRequest {
  method: string | undefined
  url: string | undefined
  headers: IncomingHttpHeaders
}

interface Reply {
  status: number
  body?: unknown
}

const TOKEN = 'console-test-token'
const KEY = 'Jf3Q2nXJ+GZzN1dbVQms0wbB4+i/5PjL'

let server: Server
let address: string
let requests: RecordedRequest[]
let replies: Reply[]

function kv2(data: Record<string, string>): Reply {
  return { status: 200, body: { data: { data, metadata: { version: 1 } } } }
}

// consoleKey caches the key at module level, so each case loads a fresh copy of it with
// vi.resetModules(). Environment is replaced by one shared object so the fresh copies do not
// re-run its import-time setup.
const environment = vi.hoisted(() => ({ Config: {} as Record<string, unknown> }))
vi.mock('./Environment.js', () => ({ Environment: environment }))

async function load(secretsPath: string): Promise<typeof import('./consoleKey.js')> {
  environment.Config = { ...config, vault_address: address, vault_token: TOKEN, secrets_path: secretsPath }
  vi.resetModules()
  return await import('./consoleKey.js')
}

beforeAll(async () => {
  server = createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, headers: req.headers })
    const reply = replies.shift() ?? { status: 404, body: { errors: [] } }
    res.writeHead(reply.status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(reply.body ?? {}))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  vi.resetModules()
})

beforeEach(() => {
  requests = []
  replies = []
})

describe('getConsoleKey', () => {
  it.each(['secret/data/', 'secret/data'])(
    'reads field default-security-key of {secrets_path}keys with secrets_path %s',
    async (secretsPath) => {
      const { getConsoleKey } = await load(secretsPath)
      replies.push(kv2({ 'default-security-key': KEY }))
      const key = await getConsoleKey()
      expect(key).toEqual(Buffer.from(KEY, 'utf8'))
      expect(requests).toHaveLength(1)
      expect(requests[0].method).toBe('GET')
      expect(requests[0].url).toBe('/v1/secret/data/keys')
      expect(requests[0].headers['x-vault-token']).toBe(TOKEN)
    }
  )

  it('decodes a 44-character base64 key', async () => {
    const { getConsoleKey } = await load('secret/data/')
    const bytes = Buffer.alloc(32, 7)
    replies.push(kv2({ 'default-security-key': bytes.toString('base64') }))
    expect(await getConsoleKey()).toEqual(bytes)
  })

  it('makes one request for two calls', async () => {
    const { getConsoleKey } = await load('secret/data/')
    replies.push(kv2({ 'default-security-key': KEY }))
    const first = await getConsoleKey()
    const second = await getConsoleKey()
    expect(second).toEqual(first)
    expect(requests).toHaveLength(1)
  })

  it('throws when the field is absent', async () => {
    const { getConsoleKey } = await load('secret/data/')
    replies.push(kv2({ other: 'value' }))
    await expect(getConsoleKey()).rejects.toThrow(/default-security-key/)
  })

  it('throws when the field is empty', async () => {
    const { getConsoleKey } = await load('secret/data/')
    replies.push(kv2({ 'default-security-key': '' }))
    await expect(getConsoleKey()).rejects.toThrow(/has no field default-security-key/)
  })

  it('throws when the secret is absent', async () => {
    const { getConsoleKey } = await load('secret/data/')
    replies.push({ status: 404, body: { errors: [] } })
    await expect(getConsoleKey()).rejects.toThrow(/secret\/data\/keys/)
  })

  it('does not cache a failed read', async () => {
    const { getConsoleKey } = await load('secret/data/')
    replies.push({ status: 404, body: { errors: [] } }, kv2({ 'default-security-key': KEY }))
    await expect(getConsoleKey()).rejects.toThrow()
    expect(await getConsoleKey()).toEqual(Buffer.from(KEY, 'utf8'))
    expect(requests).toHaveLength(2)
  })

  it('throws for a key of the wrong length without echoing it', async () => {
    const { getConsoleKey } = await load('secret/data/')
    const bad = 'abcdefghijklmno'
    replies.push(kv2({ 'default-security-key': bad }))
    const error = await getConsoleKey().catch((e: unknown) => e as Error)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toMatch(/16, 24 or 32 bytes/)
    expect((error as Error).message).not.toContain(bad)
  })
})

describe('readConsoleVaultSecret', () => {
  it.each(['secret/data/', 'secret/data'])(
    'returns the KV v2 data of {secrets_path}certs/root with secrets_path %s',
    async (secretsPath) => {
      const { readConsoleVaultSecret } = await load(secretsPath)
      replies.push(kv2({ cert: 'CERT-PEM', key: 'KEY-PEM' }))
      expect(await readConsoleVaultSecret('certs/root')).toEqual({ cert: 'CERT-PEM', key: 'KEY-PEM' })
      expect(requests[0].url).toBe('/v1/secret/data/certs/root')
      expect(requests[0].headers['x-vault-token']).toBe(TOKEN)
    }
  )

  it.each([
    'keys',
    'certs/root',
    'certs/domains/t1/name',
    'certs/domains/tenant-1_a@example.com/vprodemo.com'
  ])('requests {secrets_path}%s', async (path) => {
    const { readConsoleVaultSecret } = await load('secret/data/')
    replies.push(kv2({ cert: 'c', password: 'p' }))
    await readConsoleVaultSecret(path)
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toBe(`/v1/secret/data/${path}`)
  })

  // Relative paths are later built from database names, so they must stay under secrets_path.
  // got's URL parser treats %2e as "." and "\" as "/", so only an allow-list is safe.
  it.each([
    '../keys',
    'certs/domains/../../keys',
    'certs//x',
    '/keys',
    'certs/domains/%2e%2e/%2e%2e/keys',
    'certs/domains\\..\\..\\keys',
    '%2e%2e/keys',
    '.%2e/keys',
    '..\\keys',
    'certs\\..\\..\\keys',
    './keys',
    'certs/domains/t1/.',
    'certs/',
    '',
    'keys#y',
    'certs/do\tmain/x',
    'certs/do main/x',
    'certs/domäne/x'
  ])('rejects the unsafe relative path %j without a request', async (path) => {
    const { readConsoleVaultSecret, UnsafeVaultPathError } = await load('secret/data/')
    const error = await readConsoleVaultSecret(path).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UnsafeVaultPathError)
    expect((error as Error).message).toMatch(/Unsafe Vault secret path/)
    expect(requests).toHaveLength(0)
  })

  it('returns null on 404', async () => {
    const { readConsoleVaultSecret } = await load('secret/data/')
    replies.push({ status: 404, body: { errors: [] } })
    expect(await readConsoleVaultSecret('certs/domains/d1')).toBeNull()
  })

  it('throws on any other error status without the token in the message, cause or inspect output', async () => {
    const { readConsoleVaultSecret, UnsafeVaultPathError } = await load('secret/data/')
    replies.push({ status: 403, body: { errors: ['permission denied'] } })
    // The real got HTTPError raised here carries the request options, X-Vault-Token included.
    const error = await readConsoleVaultSecret('certs/root').catch((e: unknown) => e as Error)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(UnsafeVaultPathError)
    expect((error as Error).message).toMatch(/403/)
    expect((error as Error).message).toContain('certs/root')
    expect((error as Error).message).not.toContain(TOKEN)
    expect((error as Error).cause).toBeUndefined()
    expect(inspect(error, { depth: 10 })).not.toContain(TOKEN)
  })
})
