import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status, type Metadata, type ServiceError } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PERMISSIONS,
  type GetUserAuthorizationRequest,
  type GetUserAuthorizationResponse,
} from '@app/contracts';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';

interface IamAuthorizationReader {
  getUserAuthorization(
    request: GetUserAuthorizationRequest,
    metadata: Metadata,
  ): Observable<GetUserAuthorizationResponse>;
}

@Injectable()
export class GrpcIamJewelerAuthorization {
  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  async requireEligible(userId: string, laser = false): Promise<void> {
    if (!this.iam.isConfigured)
      throw new ServiceUnavailableException(
        'IAM jeweler verification is unavailable',
      );
    const metadata = this.iam.metadata();
    let auth: GetUserAuthorizationResponse;
    try {
      const client = this.iam.service<IamAuthorizationReader>('IamService');
      auth = await firstValueFrom(
        client.getUserAuthorization({ userId }, metadata).pipe(timeout(1500)),
      );
    } catch (cause: unknown) {
      if (
        (cause as Partial<ServiceError> | undefined)?.code === status.NOT_FOUND
      )
        throw new ConflictException('The assignee is not an eligible Jeweler');
      throw new ServiceUnavailableException(
        'IAM jeweler verification is unavailable',
        { cause },
      );
    }
    if (
      auth.userId !== userId ||
      auth.status !== 'ACTIVE' ||
      !auth.roleCodes?.includes('JEWELER') ||
      !auth.permissionCodes?.includes(PERMISSIONS.PRODUCTION_STEP_EXECUTE) ||
      (laser && !auth.permissionCodes?.includes(PERMISSIONS.LASER_OPERATE))
    ) {
      throw new ConflictException('The assignee is not an eligible Jeweler');
    }
  }
}
