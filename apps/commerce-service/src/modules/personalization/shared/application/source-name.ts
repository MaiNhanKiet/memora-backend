import { BadRequestException } from '@nestjs/common';
import { ENGRAVING_SOURCE_LIMITS } from '@app/contracts';

const CONTROL_CHARACTER = /\p{Cc}/u;

/** Of a recording or a print, as the customer finds it in their account. */
export function requireName(value: string | undefined): string {
  const name = value?.trim() ?? '';
  if (
    name === '' ||
    name.length > ENGRAVING_SOURCE_LIMITS.NAME_LENGTH ||
    CONTROL_CHARACTER.test(name)
  ) {
    throw new BadRequestException('Invalid name');
  }
  return name;
}
