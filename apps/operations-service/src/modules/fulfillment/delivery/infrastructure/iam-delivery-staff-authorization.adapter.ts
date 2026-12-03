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
import type { DeliveryStaffAuthorization } from '../application/delivery.repository';

interface IamAuthorizationReader {
  getUserAuthorization(
    request: GetUserAuthorizationRequest,
    metadata: Metadata,
  ): Observable<GetUserAuthorizationResponse>;
}

@Injectable()
export class GrpcIamDeliveryStaffAuthorization implements DeliveryStaffAuthorization {
  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  async requireEligible(staffId: string): Promise<void> {
    if (!this.iam.isConfigured)
      throw new ServiceUnavailableException(
        'IAM delivery staff verification is unavailable',
      );
    const metadata = this.iam.metadata();
    let auth: GetUserAuthorizationResponse;
    try {
      auth = await firstValueFrom(
        this.iam
          .service<IamAuthorizationReader>('IamService')
          .getUserAuthorization({ userId: staffId }, metadata)
          .pipe(timeout(1500)),
      );
    } catch (cause: unknown) {
      if (
        (cause as Partial<ServiceError> | undefined)?.code === status.NOT_FOUND
      ) {
        throw new ConflictException(
          'The assignee is not eligible for delivery',
        );
      }
      throw new ServiceUnavailableException(
        'IAM delivery staff verification is unavailable',
        { cause },
      );
    }
    if (
      auth.userId !== staffId ||
      auth.status !== 'ACTIVE' ||
      !auth.roleCodes?.includes('DELIVERY_STAFF') ||
      !auth.permissionCodes?.includes(PERMISSIONS.DELIVERY_ACCEPT)
    ) {
      throw new ConflictException('The assignee is not eligible for delivery');
    }
  }
}
