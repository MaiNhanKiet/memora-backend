import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CURRENT_POLICY_VERSIONS,
  GetCurrentPoliciesUseCase,
  type CurrentPolicyVersions,
} from './application/get-current-policies.use-case';
import { PolicyGrpcController } from './presentation/policy.grpc.controller';

@Module({
  controllers: [PolicyGrpcController],
  providers: [
    GetCurrentPoliciesUseCase,
    {
      provide: CURRENT_POLICY_VERSIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): CurrentPolicyVersions => ({
        consentPolicyVersion: config.getOrThrow<string>(
          'operations.consentPolicyVersion',
        ),
        privacyNoticeVersion: config.getOrThrow<string>(
          'operations.privacyNoticeVersion',
        ),
      }),
    },
  ],
})
export class PoliciesModule {}
