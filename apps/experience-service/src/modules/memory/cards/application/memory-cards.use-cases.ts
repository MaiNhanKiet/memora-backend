import { Inject, Injectable } from '@nestjs/common';
import { getPaginationOffset } from '@app/common';
import {
  MEMORY_PIN_PATTERN,
  MEMORY_REASONS,
  type Memory,
  type MemoryListRequest,
  type MemoryListResponse,
  type MemoryPinRequest,
  type MemoryRequest,
} from '@app/contracts';
import { memoryRefusal } from '../../shared/application/memory-errors';
import { MemoryViews } from '../../shared/application/memory-views';
import {
  MEMORY_REPOSITORY,
  type MemoryRepository,
} from '../../shared/application/memory.repository';
import {
  MEMORY_RINGS,
  type MemoryRings,
} from '../../shared/application/memory-rings.port';
import { PinHasher } from '../../shared/application/pin-hasher';
import { OwnMemories, requireOwner, type OwnMemory } from './own-memories';

/** The memories of my rings, and who else can open them. */
@Injectable()
export class MemoryCardsUseCases {
  constructor(
    private readonly own: OwnMemories,
    private readonly views: MemoryViews,
    private readonly hasher: PinHasher,
    @Inject(MEMORY_REPOSITORY) private readonly memories: MemoryRepository,
    @Inject(MEMORY_RINGS) private readonly rings: MemoryRings,
  ) {}

  async list({
    actor,
    page,
    limit,
  }: MemoryListRequest): Promise<MemoryListResponse> {
    requireOwner(actor);
    const rings = await this.rings.listOwn(actor);
    const { items, total } = await this.memories.listByRings(
      rings.map(({ ringItemId }) => ringItemId),
      getPaginationOffset(page, limit),
    );
    return { items: await this.views.cards(items, rings), total };
  }

  async get({ actor, memoryId }: MemoryRequest): Promise<Memory> {
    return this.card(await this.own.require(actor, memoryId));
  }

  /** Also while the PIN is locked: the tries are counted for each PIN. */
  async setPin({ actor, memoryId, pin }: MemoryPinRequest): Promise<Memory> {
    const own = await this.requireSharable({ actor, memoryId });
    if (typeof pin !== 'string' || !MEMORY_PIN_PATTERN.test(pin)) {
      throw memoryRefusal(MEMORY_REASONS.PIN_INVALID);
    }
    return this.savePin(own, await this.hasher.hash(pin));
  }

  async removePin(request: MemoryRequest): Promise<Memory> {
    return this.savePin(await this.requireSharable(request), null);
  }

  private async requireSharable({
    actor,
    memoryId,
  }: MemoryRequest): Promise<OwnMemory> {
    const own = await this.own.requireEditable(actor, memoryId);
    if (own.memory.status !== 'ACTIVE') {
      throw memoryRefusal(MEMORY_REASONS.NOT_ACTIVE);
    }
    return own;
  }

  private async savePin(own: OwnMemory, hash: string | null): Promise<Memory> {
    const memory = await this.memories.setPin(own.memory.id, hash, own.userId);
    // It was ACTIVE a moment ago.
    if (!memory) throw memoryRefusal(MEMORY_REASONS.DISABLED);
    return this.card({ ...own, memory });
  }

  private async card({ memory, ring }: OwnMemory): Promise<Memory> {
    const [card] = await this.views.cards([memory], [ring]);
    return card;
  }
}
