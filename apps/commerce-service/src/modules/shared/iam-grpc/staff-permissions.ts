import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  CLAIM_REASONS,
  type AuthorizationDecisionResponse,
  type CheckUserPermissionsRequest,
  type PermissionCode,
} from '@app/contracts';
import { orOutage } from '../outage';
import { IAM_GRPC } from './iam-grpc.token';

const IAM_TIMEOUT_MS = 3000;

interface PermissionClient {
  checkUserPermissions(
    request: CheckUserPermissionsRequest,
    metadata: Metadata,
  ): Observable<AuthorizationDecisionResponse>;
}

/** For steps whose permission depends on the state of the data; the Gateway checks the others. */
@Injectable()
export class StaffPermissions {
  private readonly logger = new Logger(StaffPermissions.name);

  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  /** 503 `CLAIM_IDENTITY_UNAVAILABLE` when IAM is not configured or does not answer. */
  has(userId: string, permissionCode: PermissionCode): Promise<boolean> {
    return orOutage(
      CLAIM_REASONS.IDENTITY_UNAVAILABLE,
      this.logger,
      async () => {
        const { allowed } = await firstValueFrom(
          this.iam
            .service<PermissionClient>('IamService')
            .checkUserPermissions(
              { userId, permissionCodes: [permissionCode] },
              this.iam.metadata(),
            )
            .pipe(timeout(IAM_TIMEOUT_MS)),
        );
        // `false` is not on the wire.
        return allowed === true;
      },
    );
  }
}
