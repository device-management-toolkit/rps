/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { randomBytes } from 'node:crypto'
import { ConsoleDecryptError, consoleDecrypt, consoleEncrypt, consoleKeyBytes } from './consoleCrypto.js'

// Console's known encryption test vector, from go-wsman-messages TestDecryptLegacyCiphertext.
const VECTOR_KEY = 'Jf3Q2nXJ+GZzN1dbVQms0wbB4+i/5PjL'
const VECTOR_CIPHERTEXT = 'PcbvKUlvawmnjE1bzMiVkbirC3NcXmLeYur/yL8yGHEHvEIbq+/QhJU='
const VECTOR_PLAINTEXT = 'Hello, World!'

function expectDecryptError(stored: string, key: Buffer, keyString: string): void {
  let thrown: unknown
  try {
    consoleDecrypt(stored, key)
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBeInstanceOf(ConsoleDecryptError)
  const message = (thrown as Error).message
  expect(message).toContain('encryption key in Vault')
  expect(message).toContain('default-security-key')
  expect(message).toContain('does not match')
  if (stored !== '') {
    expect(message).not.toContain(stored)
  }
  expect(message).not.toContain(keyString)
  expect(message).not.toContain(key.toString('base64'))
  expect(message).not.toContain(key.toString('hex'))
}

describe('consoleKeyBytes', () => {
  it('uses the raw bytes of a 32-character key', () => {
    const key = consoleKeyBytes(VECTOR_KEY)
    expect(key).toEqual(Buffer.from(VECTOR_KEY, 'utf8'))
  })

  it.each([
    16,
    24,
    32
  ])('accepts a %i-byte raw key', (length) => {
    const raw = 'abcdefghijklmnopqrstuvwxyz012345'.slice(0, length)
    expect(consoleKeyBytes(raw)).toEqual(Buffer.from(raw, 'utf8'))
  })

  it('decodes a 44-character base64 key to its 32 bytes', () => {
    const bytes = randomBytes(32)
    const key = bytes.toString('base64')
    expect(key).toHaveLength(44)
    expect(consoleKeyBytes(key)).toEqual(bytes)
  })

  it('treats a 44-character string that is not base64 as raw bytes and rejects its length', () => {
    const notBase64 = '!'.repeat(43) + '='
    expect(notBase64).toHaveLength(44)
    expect(() => consoleKeyBytes(notBase64)).toThrow(/16, 24 or 32 bytes/)
  })

  // Go's base64.StdEncoding rejects both; each must stay 44 raw bytes and fail the length check.
  it('treats a 44-character URL-safe base64 key as raw bytes and rejects its length', () => {
    const urlSafe = Buffer.alloc(32, 0xfb).toString('base64url') + '='
    expect(urlSafe).toHaveLength(44)
    expect(urlSafe).toMatch(/[-_]/)
    expect(Buffer.from(urlSafe, 'base64')).toHaveLength(32)
    expect(() => consoleKeyBytes(urlSafe)).toThrow(/16, 24 or 32 bytes/)
  })

  it('treats a 44-character key with an embedded space as raw bytes and rejects its length', () => {
    const encoded = randomBytes(32).toString('base64').slice(0, 43)
    // 43 base64 characters plus a space: Node would skip the space and decode 32 bytes
    const spaced = encoded.slice(0, 20) + ' ' + encoded.slice(20)
    expect(spaced).toHaveLength(44)
    expect(Buffer.from(spaced, 'base64')).toHaveLength(32)
    expect(() => consoleKeyBytes(spaced)).toThrow(/16, 24 or 32 bytes/)
  })

  it('rejects a 15-byte key without echoing it', () => {
    const short = 'abcdefghijklmno'
    expect(() => consoleKeyBytes(short)).toThrow(/16, 24 or 32 bytes/)
    const message = ((): string => {
      try {
        consoleKeyBytes(short)
      } catch (error) {
        return (error as Error).message
      }
      return ''
    })()
    expect(message).not.toBe('')
    expect(message).not.toContain(short)
  })

  it('counts UTF-8 bytes, not characters', () => {
    // 8 two-byte characters are 16 bytes
    const key = 'éééééééé'
    expect(consoleKeyBytes(key)).toHaveLength(16)
  })
})

describe('consoleDecrypt', () => {
  it("decrypts the known test vector of Console's encryption", () => {
    expect(consoleDecrypt(VECTOR_CIPHERTEXT, consoleKeyBytes(VECTOR_KEY))).toBe(VECTOR_PLAINTEXT)
  })

  it('throws ConsoleDecryptError when a byte of the tag is flipped', () => {
    const blob = Buffer.from(VECTOR_CIPHERTEXT, 'base64')
    blob[blob.length - 1] ^= 0x01
    expectDecryptError(blob.toString('base64'), consoleKeyBytes(VECTOR_KEY), VECTOR_KEY)
  })

  it('throws ConsoleDecryptError for the wrong key', () => {
    const wrong = 'Kf3Q2nXJ+GZzN1dbVQms0wbB4+i/5PjL'
    expectDecryptError(VECTOR_CIPHERTEXT, consoleKeyBytes(wrong), wrong)
  })

  it('throws ConsoleDecryptError for a value that is not base64', () => {
    expectDecryptError('not base64 at all!', consoleKeyBytes(VECTOR_KEY), VECTOR_KEY)
  })

  // Go's base64.StdEncoding rejects both; Node's decoder would accept them and decrypt.
  it('throws ConsoleDecryptError for a valid ciphertext rewritten in the URL-safe alphabet', () => {
    const urlSafe = VECTOR_CIPHERTEXT.replace(/\+/g, '-').replace(/\//g, '_')
    expect(urlSafe).toMatch(/[-_]/)
    expectDecryptError(urlSafe, consoleKeyBytes(VECTOR_KEY), VECTOR_KEY)
  })

  it('throws ConsoleDecryptError for a valid ciphertext with an embedded space', () => {
    const spaced = VECTOR_CIPHERTEXT.slice(0, 10) + ' ' + VECTOR_CIPHERTEXT.slice(10)
    expectDecryptError(spaced, consoleKeyBytes(VECTOR_KEY), VECTOR_KEY)
  })

  it('throws ConsoleDecryptError for a value shorter than nonce plus tag', () => {
    const short = randomBytes(27).toString('base64')
    expectDecryptError(short, consoleKeyBytes(VECTOR_KEY), VECTOR_KEY)
  })

  it('throws ConsoleDecryptError for an empty stored value', () => {
    expectDecryptError('', consoleKeyBytes(VECTOR_KEY), VECTOR_KEY)
  })

  it('throws ConsoleDecryptError for a key buffer of an invalid length', () => {
    const key = Buffer.from('abcdefghijklmno', 'utf8')
    expectDecryptError(VECTOR_CIPHERTEXT, key, 'abcdefghijklmno')
  })
})

describe('consoleEncrypt', () => {
  it.each([
    ['16-byte raw', 'abcdefghijklmnop'],
    ['24-byte raw', 'abcdefghijklmnopqrstuvwx'],
    ['32-byte raw', VECTOR_KEY],
    ['44-character base64', randomBytes(32).toString('base64')]
  ])('round trips with a %s key', (_label, keyString) => {
    const key = consoleKeyBytes(keyString)
    const stored = consoleEncrypt('P@ssw0rd-ü', key)
    expect(stored).not.toContain('P@ssw0rd')
    expect(consoleDecrypt(stored, key)).toBe('P@ssw0rd-ü')
  })

  it('lays the blob out as nonce, ciphertext, tag', () => {
    const stored = consoleEncrypt(VECTOR_PLAINTEXT, consoleKeyBytes(VECTOR_KEY))
    expect(Buffer.from(stored, 'base64')).toHaveLength(12 + VECTOR_PLAINTEXT.length + 16)
  })

  it('uses a fresh nonce each time', () => {
    const key = consoleKeyBytes(VECTOR_KEY)
    expect(consoleEncrypt('same', key)).not.toBe(consoleEncrypt('same', key))
  })

  it('encrypts the empty string to 40 base64 characters that decrypt to the empty string', () => {
    const key = consoleKeyBytes(VECTOR_KEY)
    const stored = consoleEncrypt('', key)
    expect(stored).toHaveLength(40)
    expect(consoleDecrypt(stored, key)).toBe('')
  })

  it('rejects a key buffer of an invalid length', () => {
    expect(() => consoleEncrypt('x', Buffer.alloc(15))).toThrow(/16, 24 or 32 bytes/)
  })
})
