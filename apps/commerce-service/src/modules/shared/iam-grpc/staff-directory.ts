import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  WORK_ORDER_REASONS,
  type ListActiveUserIdsByRoleRequest,
  type ListActiveUserIdsByRoleResponse,
} from '@app/contracts';
import { orOutage } from '../outage';
import { IAM_GRPC } from './iam-grpc.token';

const IAM_TIMEOUT_MS = 3000;

interface StaffClient {
  listActiveUserIdsByRole(
    request: ListActiveUserIdsByRoleRequest,
    metadata: Metadata,
  ): Observable<ListActiveUserIdsByRoleResponse>;
}

/** Who works in the shop. IAM owns the roles; names are read from `iam.users`. */
@Injectable()
export class StaffDirectory {
  private readonly logger = new Logger(StaffDirectory.name);

  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  /** 503 `STAFF_UNAVAILABLE` when IAM is not configured or does not answer. */
  async activeUserIds(
    roleCode: 'JEWELER' | 'DELIVERY_STAFF' | 'MANAGER',
  ): Promise<string[]> {
    return orOutage(
      WORK_ORDER_REASONS.STAFF_UNAVAILABLE,
      this.logger,
      async () => {
        const { userIds = [] } = await firstValueFrom(
          this.iam
            .service<StaffClient>('IamService')
            .listActiveUserIdsByRole({ roleCode }, this.iam.metadata())
            .pipe(timeout(IAM_TIMEOUT_MS)),
        );
        return userIds;
      },
    );
  }
}
