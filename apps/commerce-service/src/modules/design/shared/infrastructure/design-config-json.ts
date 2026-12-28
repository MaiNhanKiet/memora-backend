import {
  FINGERPRINT_DEFAULT_SHAPE,
  SOUNDWAVE_SEGMENT_MS,
  type FingerprintShape,
  type SoundwaveWavecodeStyle,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type {
  DesignConfig,
  Engraving,
  EngravingPlacement,
  Placement,
  Vector,
} from '../domain/design-config';

/** `design.ring_designs.design_config` with its stored snake_case keys (Design document, 4.1). */
interface StoredConfig {
  material_id?: string;
  ring_size_id?: string;
  changes?: {
    band_width_mm?: number;
    band_thickness_mm?: number;
    face_width_mm?: number;
  };
  glb_scale?: number;
  stones: StoredStone[];
  engravings: StoredEngraving[];
  memory_enabled: boolean;
  /** Written by the AI blanks only. */
  ai_versions?: Prisma.JsonValue;
}

interface StoredPlacement {
  position: Vector;
  rotation: Vector;
}

interface StoredStone {
  position_code: string;
  gemstone_id: string;
  quantity: number;
  placements?: StoredPlacement[];
}

type StoredEngraving = {
  zone: string;
  placement?: StoredPlacement & { width_mm: number };
} & (
  | {
      type: 'TEXT';
      text: string;
      config: { font?: string; height_mm?: number };
    }
  | {
      type: 'SOUNDWAVE';
      engraving_source_id?: string;
      config: {
        style: SoundwaveWavecodeStyle;
        segment_start_ms: number;
        segment_end_ms: number;
      };
    }
  | {
      type: 'FINGERPRINT';
      engraving_source_id?: string;
      /** Absent in a design from before there was a choice. */
      config?: { style: FingerprintShape };
    }
);

/** `stored`: the value it replaces, whose `ai_versions` stay. */
export function toStoredConfig(
  config: DesignConfig,
  stored?: Prisma.JsonValue,
): Prisma.InputJsonObject {
  const { bandWidthMm, bandThicknessMm, faceWidthMm } = config.changes;
  const value: StoredConfig = {
    ai_versions: (stored as Partial<StoredConfig> | undefined)?.ai_versions,
    glb_scale: config.glbScale,
    material_id: config.materialId,
    ring_size_id: config.ringSizeId,
    changes: Object.values(config.changes).some((mm) => mm !== undefined)
      ? {
          band_width_mm: bandWidthMm,
          band_thickness_mm: bandThicknessMm,
          face_width_mm: faceWidthMm,
        }
      : undefined,
    stones: config.stones.map((stone) => ({
      position_code: stone.positionCode,
      gemstone_id: stone.gemstoneId,
      quantity: stone.quantity,
      placements:
        stone.placements.length > 0
          ? stone.placements.map(toStoredPlacement)
          : undefined,
    })),
    engravings: config.engravings.map(toStoredEngraving),
    memory_enabled: config.memoryEnabled,
  };
  // Drops the keys without a value: Prisma refuses `undefined` inside JSON.
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}

/** What is absent in a row that was loaded by hand is read as "nothing chosen". */
export function readStoredConfig(value: Prisma.JsonValue): DesignConfig {
  const stored = value as unknown as Partial<StoredConfig>;
  return {
    materialId: stored.material_id,
    ringSizeId: stored.ring_size_id,
    changes: {
      bandWidthMm: stored.changes?.band_width_mm,
      bandThicknessMm: stored.changes?.band_thickness_mm,
      faceWidthMm: stored.changes?.face_width_mm,
    },
    glbScale: stored.glb_scale,
    stones: (stored.stones ?? []).map((stone) => ({
      positionCode: stone.position_code,
      gemstoneId: stone.gemstone_id,
      quantity: stone.quantity,
      placements: (stone.placements ?? []).map(readPlacement),
    })),
    engravings: (stored.engravings ?? []).map(readEngraving),
    memoryEnabled: stored.memory_enabled ?? false,
  };
}

function toStoredEngraving(engraving: Engraving): StoredEngraving {
  const { placement } = engraving;
  const position = {
    zone: engraving.zoneCode,
    placement: placement && {
      ...toStoredPlacement(placement),
      width_mm: placement.widthMm,
    },
  };
  switch (engraving.engravingType) {
    case 'TEXT':
      return {
        ...position,
        type: 'TEXT',
        text: engraving.text,
        config: { font: engraving.font, height_mm: engraving.heightMm },
      };
    case 'SOUNDWAVE':
      return {
        ...position,
        type: 'SOUNDWAVE',
        engraving_source_id: engraving.engravingSourceId,
        config: {
          style: engraving.style,
          segment_start_ms: engraving.segmentStartMs,
          segment_end_ms: engraving.segmentStartMs + SOUNDWAVE_SEGMENT_MS,
        },
      };
    case 'FINGERPRINT':
      return {
        ...position,
        type: 'FINGERPRINT',
        engraving_source_id: engraving.engravingSourceId,
        config: { style: engraving.style },
      };
  }
}

function readEngraving(stored: StoredEngraving): Engraving {
  const position = {
    zoneCode: stored.zone,
    placement: stored.placement && readEngravingPlacement(stored.placement),
  };
  switch (stored.type) {
    case 'TEXT':
      return {
        ...position,
        engravingType: 'TEXT',
        text: stored.text,
        font: stored.config.font,
        heightMm: stored.config.height_mm,
      };
    case 'SOUNDWAVE':
      return {
        ...position,
        engravingType: 'SOUNDWAVE',
        engravingSourceId: stored.engraving_source_id,
        style: stored.config.style,
        segmentStartMs: stored.config.segment_start_ms,
      };
    case 'FINGERPRINT':
      return {
        ...position,
        engravingType: 'FINGERPRINT',
        engravingSourceId: stored.engraving_source_id,
        style: stored.config?.style ?? FINGERPRINT_DEFAULT_SHAPE,
      };
  }
}

function toStoredPlacement({ position, rotation }: Placement): StoredPlacement {
  return { position, rotation };
}

function readPlacement({ position, rotation }: StoredPlacement): Placement {
  return { position, rotation };
}

function readEngravingPlacement(
  stored: StoredPlacement & { width_mm: number },
): EngravingPlacement {
  return { ...readPlacement(stored), widthMm: stored.width_mm };
}
