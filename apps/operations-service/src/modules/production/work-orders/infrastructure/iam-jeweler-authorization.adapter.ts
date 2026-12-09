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
    const auth = await this.load(userId);
    if (
      !auth ||
      auth.userId !== userId ||
      auth.status !== 'ACTIVE' ||
      !auth.roleCodes?.includes('JEWELER') ||
      !auth.permissionCodes?.includes(PERMISSIONS.PRODUCTION_STEP_EXECUTE) ||
      (laser && !auth.permissionCodes?.includes(PERMISSIONS.LASER_OPERATE))
    ) {
      throw new ConflictException('The assignee is not an eligible Jeweler');
    }
  }

  /** True when the user is an active JEWELER holding PRODUCTION_STEP_EXECUTE (jeweler skills setup). */
  async canExecuteSteps(userId: string): Promise<boolean> {
    const auth = await this.load(userId);
    return (
      !!auth &&
      auth.userId === userId &&
      auth.status === 'ACTIVE' &&
      !!auth.roleCodes?.includes('JEWELER') &&
      !!auth.permissionCodes?.includes(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
    );
  }

  /** Returns null when IAM reports the user as unknown. */
  private async load(
    userId: string,
  ): Promise<GetUserAuthorizationResponse | null> {
    if (!this.iam.isConfigured)
      throw new ServiceUnavailableException(
        'IAM jeweler verification is unavailable',
      );
    const metadata = this.iam.metadata();
    try {
      const client = this.iam.service<IamAuthorizationReader>('IamService');
      return await firstValueFrom(
        client.getUserAuthorization({ userId }, metadata).pipe(timeout(1500)),
      );
    } catch (cause: unknown) {
      if (
        (cause as Partial<ServiceError> | undefined)?.code === status.NOT_FOUND
      )
        return null;
      throw new ServiceUnavailableException(
        'IAM jeweler verification is unavailable',
        { cause },
      );
    }
  }
}
