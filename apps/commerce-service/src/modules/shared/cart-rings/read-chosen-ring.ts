import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { CART_LIMITS, type CartRing } from '@app/contracts';
import type { ChosenRing } from './cart-line';

/** Empty lists are not sent over gRPC. */
export function readChosenRing(ring: CartRing | undefined): ChosenRing {
  const stones = ring?.stones ?? [];
  const isValid =
    isUUID(ring?.ringVariantId) &&
    stones.length <= CART_LIMITS.STONES &&
    stones.every(
      ({ positionCode, gemstoneId, quantity }) =>
        positionCode &&
        isUUID(gemstoneId) &&
        Number.isInteger(quantity) &&
        quantity > 0 &&
        quantity <= CART_LIMITS.STONE_QUANTITY,
    );
  if (!ring || !isValid) throw new BadRequestException('Invalid ring');
  return {
    ringVariantId: ring.ringVariantId.toLowerCase(),
    stones: stones.map(({ positionCode, gemstoneId, quantity }) => ({
      positionCode,
      gemstoneId: gemstoneId.toLowerCase(),
      quantity,
    })),
  };
}
