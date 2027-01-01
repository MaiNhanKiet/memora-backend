import type { PricedEngravingType } from '@app/contracts';

/** Vietnamese names of the engraving types, which have no table of their own. */
export const ENGRAVING_NAMES: Readonly<Record<PricedEngravingType, string>> = {
  TEXT: 'Khắc chữ',
  SOUNDWAVE: 'Khắc sóng âm',
  FINGERPRINT: 'Khắc vân tay',
};
