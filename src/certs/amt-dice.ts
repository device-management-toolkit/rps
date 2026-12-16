/*********************************************************************
 * Copyright (c) Intel Corporation 2026
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

/**
 * Intel DICE trust anchors for AMT 22+ (Nova Lake) TLS validation.
 * AMT 22 devices present a DICE-rooted device identity chain rather than the
 * ODCA-rooted chain used by AMT 21 and earlier, so those chains do not terminate
 * at any certificate in AMT_ODCA_ROOT_CERTS.
 *
 * Intel's "Verifying the ODCA Certificate Chain" names the Intel DICE SubCA as the certificate to verify
 * against for Nova Lake and later, so the SubCA is the trust anchor here. The DCP DICE Global Root CA above it
 * also signs SubCAs that are not Intel's and is not used as an anchor. The production and the pre-production
 * SubCA share one subject, so a chain is matched on the SubCA's key, not on its name.
 */

/**
 * Trust anchors for production AMT 22+ chains. These are always trusted. Production devices send this SubCA as
 * the top of their chain.
 * Subject: O=Intel Corporation, organizationIdentifier=PEN:343, CN=Intel DICE SubCA CAID:343_1
 * Source: https://tsci.intel.com/content/DICE/certs/Intel_DICE_SubCA_CAID343_1_001.cer, issued by the DCP DICE
 * Global Root CA (release edition).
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
 * Trust anchors for pre-production (debug and engineering) AMT 22+ hardware. They are trusted only when the
 * amt_dice_allow_debug_root setting is enabled (RPS_AMT_DICE_ALLOW_DEBUG_ROOT=true). Never enable this in
 * production: this SubCA signs engineering parts.
 * Subject: O=Intel Corporation, organizationIdentifier=PEN:343, CN=Intel DICE SubCA CAID:343_1
 * Source: captured from the TLS chain of an AMT 22 pre-production device, issued by the DCP DICE Global Root CA
 * (debug edition).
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
