import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientGrpcProxy } from '@nestjs/microservices';
import { status, type Metadata, type ServiceError } from '@grpc/grpc-js';
import { join } from 'node:path';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import { createOutgoingGrpcMetadata } from '@app/logger';
import {
  PERMISSIONS,
  type GetUserAuthorizationRequest,
  type GetUserAuthorizationResponse,
} from '@app/contracts';
import type { DeliveryStaffAuthorization } from '../application/delivery.repository';

interface IamAuthorizationReader {
  getUserAuthorization(
    request: GetUserAuthorizationRequest,
    metadata: Metadata,
  ): Observable<GetUserAuthorizationResponse>;
}

@Injectable()
export class GrpcIamDeliveryStaffAuthorization
  implements DeliveryStaffAuthorization, OnModuleDestroy
{
  private readonly proxy?: ClientGrpcProxy;
  private readonly secret?: string;

  constructor(config: ConfigService) {
    const url = config.get<string>('operations.iamGrpcUrl');
    const secret = config.get<string>('operations.iamInternalGrpcSecret');
    if (url && secret) {
      this.secret = secret;
      const root = join(process.cwd(), 'proto');
      this.proxy = new ClientGrpcProxy({
        url,
        package: 'memora.iam.v1',
        protoPath: join(root, 'iam/v1/iam.proto'),
        loader: { includeDirs: [root], keepCase: false },
      });
    }
  }

  onModuleDestroy(): void {
    this.proxy?.close();
  }

  async requireEligible(staffId: string): Promise<void> {
    if (!this.proxy || !this.secret)
      throw new ServiceUnavailableException(
        'IAM delivery staff verification is unavailable',
      );
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.secret);
    let auth: GetUserAuthorizationResponse;
    try {
      auth = await firstValueFrom(
        this.proxy
          .getService<IamAuthorizationReader>('IamService')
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
