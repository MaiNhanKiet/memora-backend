import type { Prisma } from '../../../../../generated/prisma/client';
import type { RingSelection } from '../../../shared/ring-configuration';

/** `design_config` of a Preset ring without engraving, with its stored snake_case keys. */
interface PresetDesignConfig {
  stones: { position_code: string; gemstone_id: string; quantity: number }[];
  engravings: [];
  memory_enabled: false;
}

export function toDesignConfig({
  stones,
}: RingSelection): Prisma.InputJsonObject {
  return {
    stones: stones.map(({ positionCode, gemstoneId, quantity }) => ({
      position_code: positionCode,
      gemstone_id: gemstoneId,
      quantity,
    })),
    engravings: [],
    memory_enabled: false,
  } satisfies PresetDesignConfig;
}

/** A row without its stones is read as a ring without stones, and the cart says what is wrong. */
export function readStones(config: Prisma.JsonValue): RingSelection['stones'] {
  const { stones = [] } = config as unknown as Partial<PresetDesignConfig>;
  return stones.map((stone) => ({
    positionCode: stone.position_code,
    gemstoneId: stone.gemstone_id,
    quantity: stone.quantity,
  }));
}
