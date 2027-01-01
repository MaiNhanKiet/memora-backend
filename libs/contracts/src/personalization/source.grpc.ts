// Kinds of engraving sources and the shapes of a fingerprint, part of engraving.proto.

export const SOURCE_TYPES = ['FINGERPRINT', 'SOUNDWAVE'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** PERSO-036..039: fingerprint artwork design. */
export const FINGERPRINT_SHAPES = [
  'NATURAL',
  'CIRCLE',
  'HEART',
  'SQUARE',
] as const;
export type FingerprintShape = (typeof FINGERPRINT_SHAPES)[number];
export const FINGERPRINT_DEFAULT_SHAPE: FingerprintShape = 'NATURAL';

export interface FingerprintFrame {
  code: string;
  name: string;
  description: string;
  sampleSvg: string;
}

export interface ListFingerprintFramesResponse {
  defaultShape: string;
  shapes: FingerprintFrame[];
}
