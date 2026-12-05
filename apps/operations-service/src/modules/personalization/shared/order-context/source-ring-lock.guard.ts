import { ConflictException, Inject, Injectable } from '@nestjs/common';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
} from './order-personalization-context.port';

/** 409 reason: a ring bound to the source is past DRAFT, so the shared source may not change. */
export const SOURCE_LOCKED_BY_RING = 'SOURCE_LOCKED_BY_RING';

/** D-P-20: the customer may still change the design in these statuses. */
const OPEN_VERSION_STATUSES: ReadonlySet<string> = new Set([
  'DRAFT',
  'CHANGES_REQUESTED',
]);

/**
 * K4. A source-level change (resegment, replacing the recording) must not break the approved
 * state of a ring that shares the source (SHARED plan). Every ring item bound to the source is
 * read from Commerce; one whose current version is not DRAFT / CHANGES_REQUESTED locks the
 * source. Any other status (READY_FOR_REVIEW, SUBMITTED, MANAGER_APPROVED, unknown) locks it,
 * so a new Commerce status fails closed. Commerce unavailable throws 503 from the port.
 */
@Injectable()
export class SourceRingLockGuard {
  constructor(
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
  ) {}

  async assertUnlocked(
    orderId: string | undefined,
    ringItemIds: readonly string[],
  ): Promise<void> {
    if (orderId === undefined || ringItemIds.length === 0) {
      return;
    }
    const order = await this.orders.getOrderPersonalizationContext(orderId);
    if (order === undefined) {
      return;
    }
    const bound = new Set(ringItemIds.map((id) => id.toLowerCase()));
    const locked = order.ringItems.some(
      (item) =>
        bound.has(item.ringItemId.toLowerCase()) &&
        item.currentVersionId !== undefined &&
        !OPEN_VERSION_STATUSES.has(item.versionStatus),
    );
    if (locked) {
      throw new ConflictException(SOURCE_LOCKED_BY_RING);
    }
  }
}
