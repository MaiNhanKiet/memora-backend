import type { Prisma } from '../../../../../generated/prisma/client';
import type { DeliveryPoint } from '../domain/stored-order';

export {
  readSnapshot,
  type StoredSnapshot,
} from '../../../shared/orders/design-snapshot';

/** `orders.delivery_address` has the same keys as in the program. */
export function readAddress(value: unknown): DeliveryPoint | undefined {
  return (value as DeliveryPoint | null) ?? undefined;
}

/** Drops the keys without a value: Prisma refuses `undefined` inside JSON. */
export function toJson(value: object): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}
