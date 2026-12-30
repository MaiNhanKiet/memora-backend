import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import {
  isRecord,
  mapGrpcErrorToHttpException,
  type OutboundGrpcConnection,
} from '@app/common';
import {
  AR_SCAN_UNAVAILABLE,
  MEMORY_RING_SERVICE_NAME,
  type MemoryRing,
  type MemoryRingServiceClient,
  type RingMatch,
  type RingSignature,
  type VerifiedActor,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import { memoryOutage } from '../application/memory-errors';
import type { MemoryRings } from '../application/memory-rings.port';

const READ_TIMEOUT_MS = 4000;
/** The worker answers within 10 seconds, the first read of its pictures included. */
const MATCH_TIMEOUT_MS = 13_000;

@Injectable()
export class CommerceMemoryRings implements MemoryRings {
  private readonly logger = new Logger(CommerceMemoryRings.name);

  constructor(
    @Inject(COMMERCE_GRPC) private readonly connection: OutboundGrpcConnection,
  ) {}

  async listOwn(
    actor: VerifiedActor,
    ringItemIds?: readonly string[],
  ): Promise<MemoryRing[]> {
    const { items } = await this.call(
      (client, metadata) =>
        client.listOwnRings(
          { actor, ringItemIds: ringItemIds && [...ringItemIds] },
          metadata,
        ),
      READ_TIMEOUT_MS,
      'COMMERCE_UNAVAILABLE',
    );
    return items ?? [];
  }

  async listUsedFiles(assetIds: readonly string[]): Promise<string[]> {
    const { assetIds: used } = await this.call(
      (client, metadata) =>
        client.listUsedFiles({ assetIds: [...assetIds] }, metadata),
      READ_TIMEOUT_MS,
      'COMMERCE_UNAVAILABLE',
    );
    return used ?? [];
  }

  signature(ringItemId: string): Promise<RingSignature> {
    return this.call(
      (client, metadata) => client.getRingSignature({ ringItemId }, metadata),
      READ_TIMEOUT_MS,
      'COMMERCE_UNAVAILABLE',
    );
  }

  match(frame: Uint8Array, ringItemIds: readonly string[]): Promise<RingMatch> {
    return this.call(
      (client, metadata) =>
        client.matchRing({ frame, ringItemIds: [...ringItemIds] }, metadata),
      MATCH_TIMEOUT_MS,
      AR_SCAN_UNAVAILABLE,
    );
  }

  /** A refusal of Commerce stays what it is. Only the code of a failure is logged. */
  private async call<T>(
    send: (
      client: MemoryRingServiceClient,
      metadata: ReturnType<OutboundGrpcConnection['metadata']>,
    ) => Observable<T>,
    timeoutMs: number,
    outage: string,
  ): Promise<T> {
    if (!this.connection.isConfigured) throw memoryOutage(outage);
    try {
      return await firstValueFrom(
        send(
          this.connection.service<MemoryRingServiceClient>(
            MEMORY_RING_SERVICE_NAME,
          ),
          this.connection.metadata(),
        ).pipe(timeout(timeoutMs)),
      );
    } catch (error: unknown) {
      const refusal = refusalOf(error);
      if (refusal) throw refusal;
      const code = isRecord(error) ? error.code : undefined;
      this.logger.error(
        `${outage} (${typeof code === 'number' ? code : 'no answer'})`,
      );
      throw memoryOutage(outage);
    }
  }
}

function refusalOf(error: unknown): HttpException | undefined {
  const code = isRecord(error) ? error.code : undefined;
  return code === GrpcStatus.INVALID_ARGUMENT ||
    code === GrpcStatus.PERMISSION_DENIED
    ? mapGrpcErrorToHttpException(error)
    : undefined;
}
