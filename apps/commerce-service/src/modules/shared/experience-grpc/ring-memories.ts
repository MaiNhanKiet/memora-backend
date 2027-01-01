import { Inject, Injectable, Logger } from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  RING_MEMORIES_MAX,
  RING_MEMORY_SERVICE_NAME,
  type MemoryStatus,
  type RingMemoryServiceClient,
} from '@app/contracts';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../persistence/prisma/prisma.service';
import { codeOf } from './asset-files';
import { EXPERIENCE_GRPC } from './experience-grpc.token';
import { wantedMemories, type WantedMemory } from './wanted-memories';

const TIMEOUT_MS = 5000;

/**
 * Tells Experience, which owns the Digital Memories, what became of the rings. Only ids are sent, and
 * nothing of a memory comes back but its status.
 */
@Injectable()
export class RingMemories {
  private readonly logger = new Logger(RingMemories.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  /** After every commit that pays, hands over or ends an order. Never rejects: the sweep comes again. */
  async follow(orderId: string): Promise<void> {
    try {
      await this.tell(
        await wantedMemories(
          this.prisma,
          Prisma.sql`o.id = ${orderId}::uuid`,
          RING_MEMORIES_MAX,
        ),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `The memories of an order are left to the sweep (${codeOf(error)})`,
      );
    }
  }

  /** One page of all rings after `afterId`, whatever was lost. Gives the id to go on with. */
  async repair(afterId: string | undefined): Promise<string | undefined> {
    const rings = await wantedMemories(
      this.prisma,
      afterId ? Prisma.sql`r.id > ${afterId}::uuid` : Prisma.sql`true`,
      RING_MEMORIES_MAX,
    );
    if (rings.length === 0) return undefined;
    const states = await this.states(rings);
    await this.tell(
      rings.filter(({ ringItemId, hasMemory, status }) => {
        const state = states.get(ringItemId);
        return state ? state !== status : hasMemory && status !== 'DISABLED';
      }),
    );
    return rings.length === RING_MEMORIES_MAX
      ? rings[rings.length - 1].ringItemId
      : undefined;
  }

  get isConfigured(): boolean {
    return this.connection.isConfigured;
  }

  /** A memory only goes forward, so everything can be told twice and in any order. */
  private async tell(rings: readonly WantedMemory[]): Promise<void> {
    const idsOf = (isWanted: (ring: WantedMemory) => boolean) =>
      rings.filter(isWanted).map(({ ringItemId }) => ringItemId);
    const ended = idsOf(({ status }) => status === 'DISABLED');
    const kept = idsOf(
      ({ status, hasMemory }) => status !== 'DISABLED' && hasMemory,
    );
    // Also a ring that should have none: one that is there already is not taken away.
    const handedOver = idsOf(({ status }) => status === 'ACTIVE');
    if (ended.length > 0) {
      await this.call((client, metadata) =>
        client.disableRingMemories({ ringItemIds: ended }, metadata),
      );
    }
    if (kept.length > 0) {
      await this.call((client, metadata) =>
        client.createRingMemories({ ringItemIds: kept }, metadata),
      );
    }
    if (handedOver.length > 0) {
      await this.call((client, metadata) =>
        client.activateRingMemories({ ringItemIds: handedOver }, metadata),
      );
    }
  }

  private async states(
    rings: readonly WantedMemory[],
  ): Promise<Map<string, MemoryStatus>> {
    const { items } = await this.call((client, metadata) =>
      client.listRingMemoryStates(
        { ringItemIds: rings.map(({ ringItemId }) => ringItemId) },
        metadata,
      ),
    );
    return new Map(
      items?.map(({ ringItemId, status }) => [ringItemId, status]),
    );
  }

  private call<T>(
    send: (
      client: RingMemoryServiceClient,
      metadata: ReturnType<OutboundGrpcConnection['metadata']>,
    ) => Observable<T>,
  ): Promise<T> {
    const client = this.connection.service<RingMemoryServiceClient>(
      RING_MEMORY_SERVICE_NAME,
    );
    return firstValueFrom(
      send(client, this.connection.metadata()).pipe(timeout(TIMEOUT_MS)),
    );
  }
}
