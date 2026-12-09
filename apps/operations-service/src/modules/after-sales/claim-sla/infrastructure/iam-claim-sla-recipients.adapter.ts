import { Inject, Injectable } from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { OutboundGrpcConnection } from '@app/common';
import type { GetUserByIdRequest, UserResponse } from '@app/contracts';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import type { ClaimSlaRecipients } from '../application/claim-sla.ports';
import { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';

interface IamUserReader {
  getUserById(
    request: GetUserByIdRequest,
    metadata: Metadata,
  ): Observable<UserResponse>;
}

/**
 * The Claim Owner's email comes from IAM GetUserById. IAM has no "users by role" RPC, so the
 * "all Managers" level goes to the one Manager alert address (central configuration
 * MANAGER_ALERT_EMAIL, else OPERATIONS_PICKUP_MANAGER_EMAIL; the mailbox of the pickup reviews).
 */
@Injectable()
export class IamClaimSlaRecipients implements ClaimSlaRecipients {
  constructor(
    @Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection,
    private readonly settings: SystemConfigurationReader,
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

  async managerEmails(): Promise<string[]> {
    const email = await this.settings.managerAlertEmail();
    return email === undefined ? [] : [email];
  }
}
