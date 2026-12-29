import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor } from '@app/common';
import {
  MEMORY_REASONS,
  type MemoryRing,
  type VerifiedActor,
} from '@app/contracts';
import { memoryRefusal } from '../../shared/application/memory-errors';
import {
  MEMORY_REPOSITORY,
  type MemoryRepository,
  type StoredMemory,
} from '../../shared/application/memory.repository';
import {
  MEMORY_RINGS,
  type MemoryRings,
} from '../../shared/application/memory-rings.port';

export interface OwnMemory {
  readonly userId: string;
  readonly memory: StoredMemory;
  readonly ring: MemoryRing;
}

/** Whose memory it is: the buyer of the ring, which only Commerce knows. */
@Injectable()
export class OwnMemories {
  constructor(
    @Inject(MEMORY_REPOSITORY) private readonly memories: MemoryRepository,
    @Inject(MEMORY_RINGS) private readonly rings: MemoryRings,
  ) {}

  /** 404 for a memory of somebody else too. */
  async require(actor: VerifiedActor, memoryId: string): Promise<OwnMemory> {
    const userId = requireOwner(actor);
    const memory = isUUID(memoryId)
      ? await this.memories.find(memoryId)
      : undefined;
    const [ring] = memory
      ? await this.rings.listOwn(actor, [memory.ringItemId])
      : [];
    if (!memory || ring?.ringItemId !== memory.ringItemId) {
      throw memoryRefusal(MEMORY_REASONS.NOT_FOUND);
    }
    return { userId, memory, ring };
  }

  async requireEditable(
    actor: VerifiedActor,
    memoryId: string,
  ): Promise<OwnMemory> {
    const own = await this.require(actor, memoryId);
    if (own.memory.status === 'DISABLED') {
      throw memoryRefusal(MEMORY_REASONS.DISABLED);
    }
    return own;
  }
}

/** Not for staff, and not for a guest: a guest who bought opens it with an account (MEM-02, MEM-09). */
export function requireOwner(actor: VerifiedActor): string {
  const parsed = parseVerifiedActor(actor);
  if (parsed.kind !== 'USER' || !parsed.customerIdentityId) {
    throw memoryRefusal(MEMORY_REASONS.CUSTOMER_ONLY);
  }
  return parsed.userId;
}
