import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import {
  mapGrpcErrorToHttpException,
  type OutboundGrpcConnection,
} from '@app/common';
import {
  AR_SCAN_UNAVAILABLE,
  PERSONALIZATION_AR_TARGET_SERVICE_NAME,
  type ArFrameMatch,
  type ArFrameTarget,
  type PersonalizationArTargetServiceClient,
} from '@app/contracts';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import type { ArFrameMatcher } from '../application/ar-frame-matcher.port';

// The worker answers within 10 s (first read of the targets from storage included).
const MATCH_AR_FRAME_TIMEOUT_MS = 12_000;

@Injectable()
export class OperationsArFrameMatcher implements ArFrameMatcher {
  constructor(
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async match(
    frame: Uint8Array,
    targets: ArFrameTarget[],
  ): Promise<ArFrameMatch> {
    if (!this.operations.isConfigured) {
      throw new ServiceUnavailableException(AR_SCAN_UNAVAILABLE);
    }
    try {
      const result = await firstValueFrom(
        this.operations
          .service<PersonalizationArTargetServiceClient>(
            PERSONALIZATION_AR_TARGET_SERVICE_NAME,
          )
          .matchArFrame({ frame, targets }, this.operations.metadata())
          .pipe(timeout(MATCH_AR_FRAME_TIMEOUT_MS)),
      );
      return { ...result, quad: result.quad ?? [] };
    } catch (error: unknown) {
      if (grpcCode(error) === status.INVALID_ARGUMENT) {
        throw mapGrpcErrorToHttpException(error);
      }
      throw new ServiceUnavailableException(AR_SCAN_UNAVAILABLE);
    }
  }
}

function grpcCode(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? Number(error.code)
    : undefined;
}
