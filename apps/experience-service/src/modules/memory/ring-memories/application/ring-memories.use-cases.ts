import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  RING_MEMORIES_MAX,
  type RingMemoriesRequest,
  type RingMemoriesResponse,
  type RingMemoryStatesResponse,
} from '@app/contracts';
import {
  RING_MEMORIES_REPOSITORY,
  type RingMemoriesRepository,
} from './ring-memories.repository';

/**
 * What Commerce tells about its rings. A memory only goes forward, DRAFT to ACTIVE to DISABLED, so
 * messages that come twice or late do no harm. Nothing of the content is answered.
 */
@Injectable()
export class RingMemoriesUseCases {
  constructor(
    @Inject(RING_MEMORIES_REPOSITORY)
    private readonly memories: RingMemoriesRepository,
  ) {}

  async create(request: RingMemoriesRequest): Promise<RingMemoriesResponse> {
    return { changed: await this.memories.create(idsOf(request)) };
  }

  /** The customer has the ring. */
  async activate(request: RingMemoriesRequest): Promise<RingMemoriesResponse> {
    const ids = idsOf(request);
    return { changed: await this.memories.move(ids, ['DRAFT'], 'ACTIVE') };
  }

  /** The order was cancelled or the ring was paid back. */
  async disable(request: RingMemoriesRequest): Promise<RingMemoriesResponse> {
    const ids = idsOf(request);
    return {
      changed: await this.memories.move(ids, ['DRAFT', 'ACTIVE'], 'DISABLED'),
    };
  }

  async states(
    request: RingMemoriesRequest,
  ): Promise<RingMemoryStatesResponse> {
    return { items: await this.memories.states(idsOf(request)) };
  }
}

function idsOf({ ringItemIds = [] }: RingMemoriesRequest): string[] {
  if (
    ringItemIds.length > RING_MEMORIES_MAX ||
    !ringItemIds.every((id) => isUUID(id))
  ) {
    throw new BadRequestException('ringItemIds is invalid');
  }
  return [...new Set(ringItemIds)];
}
