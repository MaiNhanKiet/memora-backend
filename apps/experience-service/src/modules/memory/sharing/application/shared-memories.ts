import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  MEMORY_PIN_PATTERN,
  MEMORY_REASONS,
  type MemoryUnlockRequest,
  type MemoryUnlockResponse,
  type SharedMemory,
  type SharedMemoryRequest,
} from '@app/contracts';
import { SettingsUseCases } from '../../../platform/settings/application/settings.use-cases';
import { memoryRefusal } from '../../shared/application/memory-errors';
import { MemoryViews } from '../../shared/application/memory-views';
import {
  MEMORY_REPOSITORY,
  type MemoryRepository,
  type StoredMemory,
} from '../../shared/application/memory.repository';
import { PinHasher } from '../../shared/application/pin-hasher';
import { SHARING_STORE, type SharingStore } from './sharing-store.port';

const VIEW_SECONDS = 15 * 60;
const LOCK_MS = 15 * 60 * 1000;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export type OpenMemory = StoredMemory & { readonly pinHash: string };

/** A memory for somebody who has the link and the PIN (MEM-04). */
@Injectable()
export class SharedMemories {
  constructor(
    @Inject(MEMORY_REPOSITORY) private readonly memories: MemoryRepository,
    @Inject(SHARING_STORE) private readonly store: SharingStore,
    private readonly hasher: PinHasher,
    private readonly settings: SettingsUseCases,
    private readonly views: MemoryViews,
  ) {}

  async unlock({
    memoryId,
    pin,
  }: MemoryUnlockRequest): Promise<MemoryUnlockResponse> {
    const isPin = typeof pin === 'string' && MEMORY_PIN_PATTERN.test(pin);
    if (!isPin) throw memoryRefusal(MEMORY_REASONS.PIN_INVALID);
    const memory = await this.findOpen(memoryId);
    if (!memory) throw memoryRefusal(MEMORY_REASONS.NOT_SHARED);
    // With the hash in it, another PIN has its own tries and ends every session.
    const binding = bindingOf(memory);
    const tries = `tries:${binding}`;
    const taken = await this.store.takeTry(
      tries,
      await this.maxTries(),
      LOCK_MS,
    );
    if ('lockedForMs' in taken) throw pinLocked(taken.lockedForMs);
    if (!(await this.hasher.verify(memory.pinHash, pin))) {
      throw taken.left === 0 ? pinLocked(LOCK_MS) : pinWrong(taken.left);
    }
    await this.store.clearTries(tries);
    const unlockToken = newToken();
    await this.store.save(viewKey(unlockToken), binding, VIEW_SECONDS);
    return { unlockToken, expiresInSeconds: VIEW_SECONDS };
  }

  async get({
    memoryId,
    unlockToken,
  }: SharedMemoryRequest): Promise<SharedMemory> {
    const binding = isToken(unlockToken)
      ? await this.store.read(viewKey(unlockToken))
      : undefined;
    const memory = binding ? await this.findOpen(memoryId) : undefined;
    if (!memory || bindingOf(memory) !== binding) {
      throw memoryRefusal(MEMORY_REASONS.UNLOCK_REQUIRED);
    }
    return this.views.shared(memory);
  }

  async findOpen(memoryId: string): Promise<OpenMemory | undefined> {
    const memory = isUUID(memoryId)
      ? await this.memories.find(memoryId)
      : undefined;
    return memory?.status === 'ACTIVE' && memory.pinHash !== undefined
      ? { ...memory, pinHash: memory.pinHash }
      : undefined;
  }

  private async maxTries(): Promise<number> {
    const { items } = await this.settings.get({
      keys: ['memory_pin_max_attempts'],
    });
    return Number(items?.[0].valueJson);
  }
}

export function newToken(): string {
  return randomBytes(32).toString('hex');
}

export function isToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/** The store never holds what opens a memory. */
export function hashOf(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function viewKey(token: string): string {
  return `view:${hashOf(token)}`;
}

function bindingOf({ id, pinHash }: OpenMemory): string {
  return hashOf(JSON.stringify([id, pinHash]));
}

function pinWrong(left: number): ReasonedException {
  return pinRefusal(
    MEMORY_REASONS.PIN_WRONG,
    `Mã PIN chưa đúng. Bạn còn ${left} lần thử.`,
  );
}

function pinLocked(forMs: number): ReasonedException {
  return pinRefusal(
    MEMORY_REASONS.PIN_LOCKED,
    `Đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(forMs / 60_000)} phút.`,
  );
}

function pinRefusal(code: string, message: string): ReasonedException {
  return new ReasonedException(HttpStatus.FORBIDDEN, code, [{ code, message }]);
}
