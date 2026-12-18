/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

// AES-GCM compatible with Console's Crypto (go-wsman-messages pkg/security): a 12-byte random
// nonce, a 16-byte tag, no additional data, stored as standard padded base64 of
// nonce || ciphertext || tag. Never log keys, plaintext or ciphertext from here.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const NONCE_LENGTH = 12
const TAG_LENGTH = 16
const AES_KEY_LENGTHS = [
  16,
  24,
  32
]
// Console's GenerateKey format: 32 random bytes as 44 characters of standard base64, which always decodes to 32.
const GENERATED_KEY = /^[A-Za-z0-9+/]{43}=$/
const STANDARD_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const KEY_LENGTH_MESSAGE =
  'The Console encryption key must be 16, 24 or 32 bytes, or 32 bytes encoded as 44 characters of base64'

export class ConsoleDecryptError extends Error {
  constructor() {
    super(
      'Cannot decrypt a value stored by Console: the encryption key in Vault (field default-security-key) does not match the stored data'
    )
    this.name = 'ConsoleDecryptError'
  }
}

// Same rule as Console's keyBytes: a generated key is decoded, anything else is used as raw bytes.
export function consoleKeyBytes(key: string): Buffer {
  if (GENERATED_KEY.test(key)) {
    return Buffer.from(key, 'base64')
  }
  const raw = Buffer.from(key, 'utf8')
  if (!AES_KEY_LENGTHS.includes(raw.length)) {
    throw new Error(`${KEY_LENGTH_MESSAGE}; got ${raw.length} bytes`)
  }
  return raw
}

function cipherName(key: Buffer): 'aes-128-gcm' | 'aes-192-gcm' | 'aes-256-gcm' {
  if (!AES_KEY_LENGTHS.includes(key.length)) {
    throw new Error(`${KEY_LENGTH_MESSAGE}; got ${key.length} bytes`)
  }
  return `aes-${key.length * 8}-gcm` as 'aes-128-gcm' | 'aes-192-gcm' | 'aes-256-gcm'
}

export function consoleEncrypt(plain: string, key: Buffer): string {
  const nonce = randomBytes(NONCE_LENGTH)
  const cipher = createCipheriv(cipherName(key), key, nonce, { authTagLength: TAG_LENGTH })
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return Buffer.concat([
    nonce,
    ciphertext,
    cipher.getAuthTag()
  ]).toString('base64')
}

export function consoleDecrypt(stored: string, key: Buffer): string {
  try {
    if (typeof stored !== 'string' || !STANDARD_BASE64.test(stored)) {
      throw new Error('not standard base64')
    }
    const blob = Buffer.from(stored, 'base64')
    if (blob.length < NONCE_LENGTH + TAG_LENGTH) {
      throw new Error('too short')
    }
    const decipher = createDecipheriv(cipherName(key), key, blob.subarray(0, NONCE_LENGTH), {
      authTagLength: TAG_LENGTH
    })
    decipher.setAuthTag(blob.subarray(blob.length - TAG_LENGTH))
    const plain = Buffer.concat([
      decipher.update(blob.subarray(NONCE_LENGTH, blob.length - TAG_LENGTH)),
      decipher.final()
    ])
    return plain.toString('utf8')
  } catch {
    // The cause is deliberately dropped: nothing about the stored value or the key leaves here.
    throw new ConsoleDecryptError()
  }
}
