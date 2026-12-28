import type { FingerprintShape, SoundwaveWavecodeStyle } from '@app/contracts';

/** x, y, z: millimetres for a position, degrees for a rotation. */
export type Vector = readonly [number, number, number];

export interface Placement {
  readonly position: Vector;
  readonly rotation: Vector;
}

export interface EngravingPlacement extends Placement {
  readonly widthMm: number;
}

export interface DesignStone {
  readonly positionCode: string;
  readonly gemstoneId: string;
  readonly quantity: number;
  /** One per stone, or none. Always none for PRESET. */
  readonly placements: readonly Placement[];
}

interface EngravingPosition {
  readonly zoneCode: string;
  /** Never for PRESET: the zone says where it is. */
  readonly placement?: EngravingPlacement;
}

export interface TextEngraving extends EngravingPosition {
  readonly engravingType: 'TEXT';
  /** May be empty in a draft. */
  readonly text: string;
  readonly font?: string;
  readonly heightMm?: number;
}

export interface SoundwaveEngraving extends EngravingPosition {
  readonly engravingType: 'SOUNDWAVE';
  /** Absent in a draft: no recording chosen yet. */
  readonly engravingSourceId?: string;
  readonly style: SoundwaveWavecodeStyle;
  readonly segmentStartMs: number;
}

export interface FingerprintEngraving extends EngravingPosition {
  readonly engravingType: 'FINGERPRINT';
  /** Absent: it is taken in the store after the deposit. */
  readonly engravingSourceId?: string;
  readonly style: FingerprintShape;
}

export type Engraving =
  TextEngraving | SoundwaveEngraving | FingerprintEngraving;

export const MEASURES = [
  'bandWidthMm',
  'bandThicknessMm',
  'faceWidthMm',
] as const;
export type Measure = (typeof MEASURES)[number];

/** `design_config` without `ai_versions`, which belongs to the AI blanks. */
export interface DesignConfig {
  /** Custom only, as are `ringSizeId`, `changes` and `glbScale`. */
  readonly materialId?: string;
  readonly ringSizeId?: string;
  readonly changes: Readonly<Partial<Record<Measure, number>>>;
  readonly glbScale?: number;
  readonly stones: readonly DesignStone[];
  readonly engravings: readonly Engraving[];
  readonly memoryEnabled: boolean;
}

export function sourceIdsOf(engravings: readonly Engraving[]): string[] {
  return engravings.flatMap((engraving) =>
    engraving.engravingType !== 'TEXT' && engraving.engravingSourceId
      ? [engraving.engravingSourceId]
      : [],
  );
}
