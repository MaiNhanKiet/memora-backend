import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { OutboundGrpcConnection } from '@app/common';
import type { GetUserByIdRequest, UserResponse } from '@app/contracts';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import type { ClaimSlaRecipients } from '../application/claim-sla.ports';

interface IamUserReader {
  getUserById(
    request: GetUserByIdRequest,
    metadata: Metadata,
  ): Observable<UserResponse>;
}

/**
 * The Claim Owner's email comes from IAM GetUserById. IAM has no "users by role" RPC, so the
 * "all Managers" level goes to the one configured manager address (OPERATIONS_PICKUP_MANAGER_EMAIL,
 * the same mailbox the pickup review notices use).
 */
@Injectable()
export class IamClaimSlaRecipients implements ClaimSlaRecipients {
  constructor(
    @Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection,
    private readonly config: ConfigService,
  ) {}

  async ownerEmail(userId: string): Promise<string | undefined> {
    if (!this.iam.isConfigured) return undefined;
    const client = this.iam.service<IamUserReader>('IamService');
    const response = await firstValueFrom(
      client.getUserById({ userId }, this.iam.metadata()).pipe(timeout(1500)),
    );
    const user = response.user;
    return user.status === 'ACTIVE' && user.email !== ''
      ? user.email
      : undefined;
  }

  managerEmails(): Promise<string[]> {
    const email = this.config.get<string>('operations.pickupManagerEmail');
    return Promise.resolve(email === undefined || email === '' ? [] : [email]);
  }
}
