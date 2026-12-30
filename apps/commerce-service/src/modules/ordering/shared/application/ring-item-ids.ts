import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ORDER_LIMITS } from '@app/contracts';

/** Without doubles. The Gateway has already told the staff what is wrong. */
export function readRingItemIds(ids: readonly string[] = []): string[] {
  const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
  if (unique.length > ORDER_LIMITS.RINGS || !unique.every((id) => isUUID(id))) {
    throw new BadRequestException('The rings are not valid');
  }
  return unique;
}
