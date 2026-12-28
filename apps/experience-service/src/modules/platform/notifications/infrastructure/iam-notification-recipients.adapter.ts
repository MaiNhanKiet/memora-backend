import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  mapGrpcErrorToHttpException,
  type OutboundGrpcConnection,
} from '@app/common';
import type {
  GetUserByIdRequest,
  ListActiveUserIdsByRoleRequest,
  ListActiveUserIdsByRoleResponse,
  UserResponse,
} from '@app/contracts';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import type { NotificationRecipients } from '../application/notification-recipients.port';

const IAM_TIMEOUT_MS = 3_500;
const NOT_FOUND: number = HttpStatus.NOT_FOUND;

interface IamRecipientsClient {
  getUserById(
    request: GetUserByIdRequest,
    metadata: Metadata,
  ): Observable<UserResponse>;
  listActiveUserIdsByRole(
    request: ListActiveUserIdsByRoleRequest,
    metadata: Metadata,
  ): Observable<ListActiveUserIdsByRoleResponse>;
}

@Injectable()
export class IamNotificationRecipients implements NotificationRecipients {
  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  get configured(): boolean {
    return this.iam.isConfigured;
  }

  async activeUserIdsByRole(roleCode: string): Promise<string[]> {
    const response = await this.call((iam, metadata) =>
      iam.listActiveUserIdsByRole({ roleCode }, metadata),
    );
    return response.userIds ?? [];
  }

  async emailOf(userId: string): Promise<string | undefined> {
    try {
      const { user } = await this.call((iam, metadata) =>
        iam.getUserById({ userId }, metadata),
      );
      const isUsable =
        user.status === 'ACTIVE' &&
        (user.emailVerifiedAt || user.accountType === 'GUEST');
      return isUsable && user.email ? user.email : undefined;
    } catch (error: unknown) {
      // The account is gone. Anything else means that IAM did not answer.
      if (error instanceof HttpException && error.getStatus() === NOT_FOUND) {
        return undefined;
      }
      throw error;
    }
  }

  private async call<T>(
    request: (iam: IamRecipientsClient, metadata: Metadata) => Observable<T>,
  ): Promise<T> {
    if (!this.iam.isConfigured) {
      throw new ServiceUnavailableException('IAM is not configured');
    }
    try {
      return await firstValueFrom(
        request(
          this.iam.service<IamRecipientsClient>('IamService'),
          this.iam.metadata(),
        ).pipe(timeout(IAM_TIMEOUT_MS)),
      );
    } catch (error: unknown) {
      throw mapGrpcErrorToHttpException(error);
    }
  }
}
