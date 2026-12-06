import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  WORK_ORDERS_SERVICE_NAME,
  type WorkOrdersServiceClient,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { MaterialAllocationProofReader } from '../application/material-allocation-proof.port';

@Injectable()
export class OperationsMaterialAllocationProofReader implements MaterialAllocationProofReader {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  async get(attemptId: string) {
    if (!this.connection.isConfigured)
      throw new ServiceUnavailableException(
        'Production verification unavailable',
      );
    try {
      const service = this.connection.service<WorkOrdersServiceClient>(
        WORK_ORDERS_SERVICE_NAME,
      );
      return await firstValueFrom(
        service
          .getMaterialAllocationProof({ attemptId }, this.connection.metadata())
          .pipe(timeout(2000)),
      );
    } catch (cause: unknown) {
      const code =
        cause && typeof cause === 'object' && 'code' in cause
          ? cause.code
          : undefined;
      if (
        code === status.NOT_FOUND ||
        code === status.FAILED_PRECONDITION ||
        code === status.ALREADY_EXISTS
      ) {
        throw new ConflictException(
          'Production attempt is not eligible for allocation',
          { cause },
        );
      }
      throw new ServiceUnavailableException(
        'Production verification unavailable',
        { cause },
      );
    }
  }
}
