import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  mapGrpcErrorToHttpException,
  type OutboundGrpcConnection,
} from '@app/common';
import type { GetUserByIdRequest, UserResponse } from '@app/contracts';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import type { MemoryAccountEmail } from '../application/memory-account-email.port';

interface IamUserReader {
  getUserById(
    request: GetUserByIdRequest,
    metadata: Metadata,
  ): Observable<UserResponse>;
}

/** Reads the account's verified email from IAM GetUserById (existing RPC, internal secret). */
@Injectable()
export class IamMemoryAccountEmail implements MemoryAccountEmail {
  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  async verifiedEmail(userId: string): Promise<string | undefined> {
    if (!this.iam.isConfigured) {
      throw new ServiceUnavailableException(
        'Memory account verification is unavailable',
      );
    }
    let response: UserResponse;
    try {
      response = await firstValueFrom(
        this.iam
          .service<IamUserReader>('IamService')
          .getUserById({ userId }, this.iam.metadata())
          .pipe(timeout(3500)),
      );
    } catch (cause: unknown) {
      throw mapGrpcErrorToHttpException(cause);
    }
    const user = response.user;
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      !user.emailVerifiedAt ||
      !user.email
    ) {
      return undefined;
    }
    return user.email.trim().toLowerCase();
  }
}
