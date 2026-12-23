/*********************************************************************
 * Copyright (c) Intel Corporation 2022
 * SPDX-License-Identifier: Apache-2.0
 **********************************************************************/

import { type IDomainCredentialManager } from './interfaces/IDomainCredentialManager.js'
import { type ILogger } from './interfaces/ILogger.js'
import { type IDomainsTable } from './interfaces/database/IDomainsDb.js'
import { type AMTDomain } from './models/index.js'
import { type ISecretManagerService, type CertCredentials } from './interfaces/ISecretManagerService.js'
import { Environment } from './utils/Environment.js'

export class DomainCredentialManager implements IDomainCredentialManager {
  private readonly amtDomains: IDomainsTable
  private readonly logger: ILogger
  private readonly secretsManager: ISecretManagerService | null = null

  constructor(logger: ILogger, amtDomains: IDomainsTable, secretsManager?: ISecretManagerService) {
    this.amtDomains = amtDomains
    this.logger = logger
    this.secretsManager = secretsManager ?? null
  }

  /**
   * @description get the provisioning cert for a given domain
   * @param {string} domainSuffix
   * @param {string} tenantId
   * @returns {AMTDomain} returns domain object
   */
  async getProvisioningCert(domainSuffix: string, tenantId: string): Promise<AMTDomain | null> {
    if (Environment.Config.console_mode === true) {
      return await this.getConsoleProvisioningCert(domainSuffix, tenantId)
    }
    const domain = await this.doesDomainExist(domainSuffix, tenantId)
    this.logger.debug(`domain : ${JSON.stringify(domain)}`)

    if (domain?.provisioningCert) {
      if (this.secretsManager) {
        const certPwd = (await this.secretsManager.getSecretAtPath(`certs/${domain.profileName}`)) as CertCredentials
        this.logger.debug('Received CertPwd from vault')
        domain.provisioningCert = certPwd.CERT
        domain.provisioningCertPassword = certPwd.CERT_PASSWORD
      }
    } else {
      this.logger.error(`unable to find provisioning cert for profile ${domainSuffix}`)
    }
    return domain
  }

  // Console mode only: Console keeps a domain's PFX in its row or, for domains it saved to Vault, in its legacy
  // Vault entry with an empty row; the secrets provider reads either, so it is asked for every domain found. No
  // certificate anywhere reads as no domain. The domain object carries the password and is never logged.
  private async getConsoleProvisioningCert(domainSuffix: string, tenantId: string): Promise<AMTDomain | null> {
    const domain = await this.doesDomainExist(domainSuffix, tenantId)
    const cert =
      domain == null || this.secretsManager == null
        ? null
        : ((await this.secretsManager.getSecretAtPath(
            `certs/${domain.profileName}`,
            // The tenant of the domain just read, so the secret and the row can never disagree about it.
            domain.tenantId
          )) as CertCredentials | null)
    if (domain == null || cert == null) {
      this.logger.error(`unable to find provisioning cert for profile ${domainSuffix}`)
      return null
    }
    domain.provisioningCert = cert.CERT
    domain.provisioningCertPassword = cert.CERT_PASSWORD
    return domain
  }

  /**
   * @description Checks if the AMT domain exists or not
   * @param {string} domainSuffix
   * @param {string} tenantId
   * @returns {AMTDomain | null} returns domain object if found, otherwise null.
   */
  public async doesDomainExist(domainSuffix: string, tenantId: string): Promise<AMTDomain | null> {
    const segments = domainSuffix.split('.')
    for (let i = 0; i <= segments.length - 2; i++) {
      const suffix = segments.slice(i).join('.')
      const domain = await this.amtDomains.getDomainByDomainSuffix(suffix, tenantId)
      if (domain) {
        return domain
      }
    }
    return null
  }
}
