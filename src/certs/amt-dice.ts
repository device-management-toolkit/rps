/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

/**
 * Intel DICE certificates for AMT 22+ (Nova Lake) TLS validation.
 * AMT 22 devices present a DICE-rooted device identity chain rather than the
 * ODCA-rooted chain used by AMT 21 and earlier, so those chains do not terminate
 * at any certificate in AMT_ODCA_ROOT_CERTS.
 */

/**
 * Trust anchors for production AMT 22+ chains. These are always trusted. The release root signs the
 * Intel DICE SubCA (CAID:343_1) that production devices send as the top of their chain, so a production
 * chain verifies against it.
 */
export const AMT_DICE_ROOT_CERTS: string[] = [
  // DCP DICE Global Root CA, release edition (ECC P-384, valid 2022-11-08 to 9999-12-31)
  // Subject: O=Digital Content Protection LLC, OU=www.digital-cp.com, CN=DCP DICE Global Root CA
  // Source: https://tsci.intel.com/content/DICE/certs/DCP_DICE_Global_RootCA.cer, signs production hardware
  `-----BEGIN CERTIFICATE-----
MIICvzCCAkWgAwIBAgIBATAKBggqhkjOPQQDAzCBljELMAkGA1UEBhMCVVMxCzAJ
BgNVBAgMAk9SMRIwEAYDVQQHDAlCZWF2ZXJ0b24xJzAlBgNVBAoMHkRpZ2l0YWwg
Q29udGVudCBQcm90ZWN0aW9uIExMQzEbMBkGA1UECwwSd3d3LmRpZ2l0YWwtY3Au
Y29tMSAwHgYDVQQDDBdEQ1AgRElDRSBHbG9iYWwgUm9vdCBDQTAgFw0yMjExMDgw
MDAwMDBaGA85OTk5MTIzMTIzNTk1OVowgZYxCzAJBgNVBAYTAlVTMQswCQYDVQQI
DAJPUjESMBAGA1UEBwwJQmVhdmVydG9uMScwJQYDVQQKDB5EaWdpdGFsIENvbnRl
bnQgUHJvdGVjdGlvbiBMTEMxGzAZBgNVBAsMEnd3dy5kaWdpdGFsLWNwLmNvbTEg
MB4GA1UEAwwXRENQIERJQ0UgR2xvYmFsIFJvb3QgQ0EwdjAQBgcqhkjOPQIBBgUr
gQQAIgNiAARsKutjXKfmY9oRS13S3I7tI5zgyXe9lBBSgvNN6cTWg2qypABZkTPQ
0wpqvprlp4Gs7c3QmRuZS9hjILmv+uJ8M82gqg6WAEaxqYxl+OG5FmjV7qf5kahi
ePomYmbyIWqjYzBhMB8GA1UdIwQYMBaAFN/YM5jSKf+3SD7glwEE9YSRfiT4MB0G
A1UdDgQWBBTf2DOY0in/t0g+4JcBBPWEkX4k+DAPBgNVHRMBAf8EBTADAQH/MA4G
A1UdDwEB/wQEAwIBBjAKBggqhkjOPQQDAwNoADBlAjEA8zSzW/8s2t/qMOcSzZtn
J2uM2dPjx+7wNFnLItL2IJeFhN174zEH/cEghZwqdBiTAjBrkNNclapojHjhytQa
zbCnJ+VYsurSFyJdAfiBEU8BbFpJoVHqc+S84Awlqn3jW3c=
-----END CERTIFICATE-----`
]

/**
 * Trust anchors for pre-production (debug and engineering) AMT 22+ hardware. They are trusted only
 * when the amt_dice_allow_debug_root setting is enabled (RPS_AMT_DICE_ALLOW_DEBUG_ROOT=true).
 * Never enable this in production: the debug root signs engineering parts.
 */
export const AMT_DICE_DEBUG_ROOT_CERTS: string[] = [
  // DCP DICE Global Root CA, debug edition (ECC P-384, valid 2024-01-01 to 9999-12-31)
  // Subject: O=Digital Content Protection LLC, OU=www.digital-cp.com, CN=DCP DICE Global Root CA
  // Source: DCP_DICE_Global_RootCA.cer (pre-production version), signs pre-production hardware
  `-----BEGIN CERTIFICATE-----
MIICwDCCAkWgAwIBAgIBATAKBggqhkjOPQQDAzCBljELMAkGA1UEBgwCVVMxCzAJ
BgNVBAgMAk9SMRIwEAYDVQQHDAlCZWF2ZXJ0b24xJzAlBgNVBAoMHkRpZ2l0YWwg
Q29udGVudCBQcm90ZWN0aW9uIExMQzEbMBkGA1UECwwSd3d3LmRpZ2l0YWwtY3Au
Y29tMSAwHgYDVQQDDBdEQ1AgRElDRSBHbG9iYWwgUm9vdCBDQTAgFw0yNDAxMDEw
MDAwMDBaGA85OTk5MTIzMTIzNTk1OVowgZYxCzAJBgNVBAYMAlVTMQswCQYDVQQI
DAJPUjESMBAGA1UEBwwJQmVhdmVydG9uMScwJQYDVQQKDB5EaWdpdGFsIENvbnRl
bnQgUHJvdGVjdGlvbiBMTEMxGzAZBgNVBAsMEnd3dy5kaWdpdGFsLWNwLmNvbTEg
MB4GA1UEAwwXRENQIERJQ0UgR2xvYmFsIFJvb3QgQ0EwdjAQBgcqhkjOPQIBBgUr
gQQAIgNiAAS/AK1rr74Mp8quBLO+1rT2fYtJPFjdbF9t3qmnXbtHw+un1aoPjrbu
0lRtgFdcPT/o9s69WREg5Q3Cj2zr26JOeIyY4lAPPvCXjV6+h24v9ASrPqPo4OM5
egU6j4n2obCjYzBhMB8GA1UdIwQYMBaAFOtX00XGYYiDG45jnSrMGcYu2GpaMB0G
A1UdDgQWBBTrV9NFxmGIgxuOY50qzBnGLthqWjAPBgNVHRMBAf8EBTADAQH/MA4G
A1UdDwEB/wQEAwIBBjAKBggqhkjOPQQDAwNpADBmAjEA86VlSmSGGwHLHirs37pR
fy/M6jBMgUDEvnkq+4dM6vBbla4q2E+xo/911ayisivHAjEA42F7eeK35YfVJ5F6
qvc09Cdx2fdB6R65jqma/VGARZc77zQ4vQ3NMdd937jGNqZQ
-----END CERTIFICATE-----`
]

/**
 * The Intel DICE SubCA (CAID:343_1) that a production AMT 22+ chain must contain. Intel's "Verifying the ODCA
 * Certificate Chain" names Intel_DICE_SubCA_CAID343_1_001.cer as the certificate to verify against for Nova Lake
 * and later, so the DCP root alone is not enough: it also signs SubCAs that are not Intel's. Chains are matched on
 * this certificate's public key, because the production and the debug SubCA share one subject.
 * Source: https://tsci.intel.com/content/DICE/certs/Intel_DICE_SubCA_CAID343_1_001.cer, issued by the release root.
 */
export const AMT_DICE_SUBCA_CERTS: string[] = [
  `-----BEGIN CERTIFICATE-----
MIIDNTCCArygAwIBAgIBATAKBggqhkjOPQQDAzCBljELMAkGA1UEBhMCVVMxCzAJ
BgNVBAgMAk9SMRIwEAYDVQQHDAlCZWF2ZXJ0b24xJzAlBgNVBAoMHkRpZ2l0YWwg
Q29udGVudCBQcm90ZWN0aW9uIExMQzEbMBkGA1UECwwSd3d3LmRpZ2l0YWwtY3Au
Y29tMSAwHgYDVQQDDBdEQ1AgRElDRSBHbG9iYWwgUm9vdCBDQTAeFw0yMzA4MzEw
MDAwMDBaFw00ODA4MzEyMzU5NTlaMFQxGjAYBgNVBAoMEUludGVsIENvcnBvcmF0
aW9uMRAwDgYDVQRhDAdQRU46MzQzMSQwIgYDVQQDDBtJbnRlbCBESUNFIFN1YkNB
IENBSUQ6MzQzXzEwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAATjQ3CY+gXLKuqBtIps
wyRnKElLktVr+oqOJG35e+HZok6OuMpAuubw9cWG5jJHxIzA1Evm1aFkLGPpUKN1
96TlhHc7ZRr3PCRDnO7E/hArckzVsUqV3FVCPXqOt+zya0SjggEdMIIBGTAfBgNV
HSMEGDAWgBTf2DOY0in/t0g+4JcBBPWEkX4k+DAdBgNVHQ4EFgQUg7+NYfGQGKhE
Me577IacE8vGXBgwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAYYwYAYI
KwYBBQUHAQEEVDBSMFAGCCsGAQUFBzAChkRodHRwczovL3RzY2kuaW50ZWwuY29t
L2NvbnRlbnQvRElDRS9jZXJ0cy9EQ1BfRElDRV9HbG9iYWxfUm9vdENBLmNlcjBU
BgNVHR8ETTBLMEmgR6BFhkNodHRwczovL3RzY2kuaW50ZWwuY29tL2NvbnRlbnQv
RElDRS9jcmxzL0RDUF9ESUNFX0dsb2JhbF9Sb290Q0EuY3JsMAoGCCqGSM49BAMD
A2cAMGQCMGGNmf8CeNB2S8oOMSdbG7OlqIXoTi6/ZPFzRosJdruS9ZVYxgGyDeqv
DVNkj+vIIgIwDH4qB21sjnGMSETaNQ/QpnoYWpUy3PrVEadgevkPln6judOr77NB
JBKbBt0vlSE6
-----END CERTIFICATE-----`
]

/**
 * The pre-production counterpart of AMT_DICE_SUBCA_CERTS, issued by the DICE debug root. A chain must contain it
 * when it is accepted through the debug root (amt_dice_allow_debug_root). It has the same subject as the production
 * SubCA and a different key.
 * Source: captured from the TLS chain of an AMT 22 pre-production device.
 */
export const AMT_DICE_DEBUG_SUBCA_CERTS: string[] = [
  `-----BEGIN CERTIFICATE-----
MIIDNzCCArygAwIBAgIBATAKBggqhkjOPQQDAzCBljELMAkGA1UEBgwCVVMxCzAJ
BgNVBAgMAk9SMRIwEAYDVQQHDAlCZWF2ZXJ0b24xJzAlBgNVBAoMHkRpZ2l0YWwg
Q29udGVudCBQcm90ZWN0aW9uIExMQzEbMBkGA1UECwwSd3d3LmRpZ2l0YWwtY3Au
Y29tMSAwHgYDVQQDDBdEQ1AgRElDRSBHbG9iYWwgUm9vdCBDQTAeFw0yNDAxMDEw
MDAwMDBaFw00ODA4MzEyMzU5NTlaMFQxGjAYBgNVBAoMEUludGVsIENvcnBvcmF0
aW9uMRAwDgYDVQRhDAdQRU46MzQzMSQwIgYDVQQDDBtJbnRlbCBESUNFIFN1YkNB
IENBSUQ6MzQzXzEwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAAS5mN4nMrao/gYQP4Yc
DdLbFkz87KSlUUgC+ljKzQuO47PBwPNUg8nPAjhcIqZQ5TVcu7vhiB9ra7t7GYKg
551jJXOI703dQpzKxkNpeT9rB/YqA4eQOh3Wbp34BJ9PI/CjggEdMIIBGTAfBgNV
HSMEGDAWgBTrV9NFxmGIgxuOY50qzBnGLthqWjAdBgNVHQ4EFgQUY83sCkvsfH5y
OAeQNwkuHkaPq7wwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAYYwYAYI
KwYBBQUHAQEEVDBSMFAGCCsGAQUFBzAChkRodHRwczovL3RzREUuaW50ZWwuY29t
L2NvbnRlbnQvRElDRS9jZXJ0cy9EQ1BfRElDRV9HbG9iYWxfUm9vdENBLmNlcjBU
BgNVHR8ETTBLMEmgR6BFhkNodHRwczovL3RzREUuaW50ZWwuY29tL2NvbnRlbnQv
RElDRS9jcmxzL0RDUF9ESUNFX0dsb2JhbF9Sb290Q0EuY3JsMAoGCCqGSM49BAMD
A2kAMGYCMQDEtsyoAEpuEJIUASNM5DKJNdzwUJWKL7WMJJS+aiNzS7bcDlmd8rpM
1ZcULyPffz8CMQCEfNRvwXqVvlARYjvGZejFSElL469RLcw6eM9HiJc5S6AAchsx
iH4aKkd9weMJhBY=
-----END CERTIFICATE-----`
]
