import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PERSONALIZATION_POLICY_SERVICE_NAME,
  type PersonalizationPolicyServiceClient,
} from '@app/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { OperationsPrivacyNotice } from '../application/operations-privacy-notice.port';

@Injectable()
export class GrpcOperationsPrivacyNotice implements OperationsPrivacyNotice {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async getCurrentVersion(): Promise<string> {
    if (!this.operations.isConfigured) {
      throw new ServiceUnavailableException(
        'Current privacy notice is unavailable',
      );
    }
    try {
      const service =
        this.operations.service<PersonalizationPolicyServiceClient>(
          PERSONALIZATION_POLICY_SERVICE_NAME,
        );
      const { privacyNoticeVersion } = await firstValueFrom(
        service
          .getCurrentPolicies({}, this.operations.metadata())
          .pipe(timeout(2000)),
      );
      if (!privacyNoticeVersion?.trim() || privacyNoticeVersion.length > 50) {
        throw new Error('Invalid privacy notice version from Operations');
      }
      return privacyNoticeVersion;
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Current privacy notice is unavailable',
        { cause },
      );
    }
  }
}
