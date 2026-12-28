import { Inject, Injectable } from '@nestjs/common';
import type { CurrentPolicies } from '@app/contracts';

export const CURRENT_POLICY_VERSIONS = Symbol('CURRENT_POLICY_VERSIONS');

export interface CurrentPolicyVersions {
  readonly consentPolicyVersion: string;
  readonly privacyNoticeVersion: string;
}

/** Public read: the versions in force come from the Operations env; the policy text is kept by the FE. */
@Injectable()
export class GetCurrentPoliciesUseCase {
  constructor(
    @Inject(CURRENT_POLICY_VERSIONS)
    private readonly versions: CurrentPolicyVersions,
  ) {}

  execute(): CurrentPolicies {
    return {
      consentPolicyVersion: this.versions.consentPolicyVersion,
      privacyNoticeVersion: this.versions.privacyNoticeVersion,
    };
  }
}
