/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { X509Certificate } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { AMT_DICE_DEBUG_SUBCA_CERTS, AMT_DICE_SUBCA_CERTS } from './amt-dice.js'
import { DEBUG_DEVICE_TOP_PEM, PUBLISHED_DICE_SUBCA_PEM } from '../test/helper/diceCerts.js'

const SUBCA_FP = 'FB:31:E4:10:9E:75:63:53:2B:3D:19:79:57:28:2A:5C:7A:9B:5D:C8:AC:49:B4:B7:BD:B0:C7:B8:A8:CF:48:F0'
const DEBUG_SUBCA_FP = 'AD:79:7C:06:1C:EC:A3:88:3B:3C:CB:ED:40:8B:26:49:8E:84:71:1C:5B:E5:B2:71:65:14:31:42:F8:E0:1A:60'

describe('amt-dice certificates', () => {
  const production = new X509Certificate(AMT_DICE_SUBCA_CERTS[0])
  const debug = new X509Certificate(AMT_DICE_DEBUG_SUBCA_CERTS[0])

  it('embeds the published production SubCA unchanged', () => {
    expect(AMT_DICE_SUBCA_CERTS).toHaveLength(1)
    expect(production.fingerprint256).toBe(SUBCA_FP)
    expect(production.raw.equals(new X509Certificate(PUBLISHED_DICE_SUBCA_PEM).raw)).toBe(true)
  })

  it('embeds the pre-production device SubCA unchanged', () => {
    expect(AMT_DICE_DEBUG_SUBCA_CERTS).toHaveLength(1)
    expect(debug.fingerprint256).toBe(DEBUG_SUBCA_FP)
    expect(debug.raw.equals(new X509Certificate(DEBUG_DEVICE_TOP_PEM).raw)).toBe(true)
  })

  it('keeps the debug SubCA out of the always-trusted anchors', () => {
    expect(AMT_DICE_SUBCA_CERTS.map((pem) => new X509Certificate(pem).fingerprint256)).not.toContain(DEBUG_SUBCA_FP)
  })

  it('has the same subject for both SubCAs, so they are matched on their key', () => {
    expect(production.subject).toBe(debug.subject)
    expect(production.subject).toContain('CN=Intel DICE SubCA CAID:343_1')
    expect(production.publicKey.equals(debug.publicKey)).toBe(false)
  })

  it('has SubCAs that are CAs and currently valid', () => {
    for (const cert of [production, debug]) {
      expect(cert.ca).toBe(true)
      expect(Date.parse(cert.validFrom)).toBeLessThan(Date.now())
      expect(Date.parse(cert.validTo)).toBeGreaterThan(Date.now())
    }
  })
})
