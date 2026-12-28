import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  ErasePersonalizationDataRequest,
  ErasePersonalizationDataResult,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import {
  isErasableKey,
  orderErasurePrefixes,
} from '../domain/personalization-erasure';
import {
  PERSONALIZATION_DATA_RIGHTS_REPOSITORY,
  type LockedRingArtwork,
  type OrderErasureState,
  type PersonalizationDataRightsRepository,
} from './personalization-data-rights.repository';

interface PlannedOrderErasure {
  readonly state: OrderErasureState;
  readonly rings: readonly LockedRingArtwork[];
  readonly keep: ReadonlySet<string>;
  readonly erasable: readonly string[];
}

/**
 * DATA-01 DELETE_PERSONALIZATION_DATA (system RPC, called by the Experience data-rights job after
 * an Admin approved the request). All orders are checked first: if any order of the customer still
 * holds source data without an ACTIVE design lock, nothing changes and the outcome is NOT_LOCKED
 * (the customer cancels that order instead, C2). Otherwise every locked order is erased: objects
 * first, then the DB references, so a run that stops half way is repeated safely; a repeat deletes
 * nothing new and keeps the first erasure rows.
 */
@Injectable()
export class ErasePersonalizationDataUseCase {
  constructor(
    @Inject(PERSONALIZATION_DATA_RIGHTS_REPOSITORY)
    private readonly repository: PersonalizationDataRightsRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(
    request: ErasePersonalizationDataRequest,
    now: Date = new Date(),
  ): Promise<ErasePersonalizationDataResult> {
    if (!isUUID(request.customerIdentityId) || !isUUID(request.requestId))
      throw new BadRequestException(
        'A valid customer identity and request id are required',
      );
    const customerIdentityId = request.customerIdentityId.toLowerCase();
    const requestId = request.requestId.toLowerCase();

    const orderIds =
      await this.repository.findCustomerOrderIds(customerIdentityId);
    const planned: PlannedOrderErasure[] = [];
    const unlockedOrderIds: string[] = [];
    for (const orderId of orderIds) {
      const state = await this.repository.getOrderErasureState(orderId);
      if (state.purgeScheduled) continue;
      const rings = state.lockedRings ?? [];
      const keep = new Set(rings.flatMap((ring) => ring.artworkKeys));
      const erasable = await this.erasableKeys(state, keep);
      if (state.lockedRings === undefined) {
        if (erasable.length > 0) unlockedOrderIds.push(orderId);
        continue;
      }
      planned.push({ state, rings, keep, erasable });
    }

    if (unlockedOrderIds.length > 0)
      return {
        outcome: 'NOT_LOCKED',
        unlockedOrderIds,
        ordersErased: 0,
        objectsDeleted: 0,
        artworkRetained: 0,
      };
    if (planned.length === 0)
      return {
        outcome: 'NOTHING_TO_ERASE',
        unlockedOrderIds: [],
        ordersErased: 0,
        objectsDeleted: 0,
        artworkRetained: 0,
      };

    let objectsDeleted = 0;
    let artworkRetained = 0;
    for (const { state, rings, keep, erasable } of planned) {
      for (const key of erasable) {
        await this.storage.deleteObject(key);
      }
      objectsDeleted += erasable.length;
      artworkRetained += rings.filter(
        (ring) => ring.artworkKeys.length > 0,
      ).length;
      await this.repository.completeOrderErasure({
        orderId: state.orderId,
        customerIdentityId,
        requestId,
        now,
        objectsDeleted: erasable.length,
        keptKeys: keep,
        rings,
      });
    }
    return {
      outcome: 'ERASED',
      unlockedOrderIds: [],
      ordersErased: planned.length,
      objectsDeleted,
      artworkRetained,
    };
  }

  /** Raw and intermediate objects of the order: DB references plus a listing of its folders. */
  private async erasableKeys(
    state: OrderErasureState,
    keep: ReadonlySet<string>,
  ): Promise<string[]> {
    const prefixes = orderErasurePrefixes(state.orderId);
    const keys = new Set(state.recordedKeys);
    for (const prefix of prefixes) {
      for (const key of await this.storage.listObjectKeys(prefix)) {
        keys.add(key);
      }
    }
    return [...keys].filter((key) => isErasableKey(key, prefixes, keep));
  }
}
