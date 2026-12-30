// Limits and looks of a sound wave, part of engraving.proto.

export const SOUNDWAVE_MAX_DURATION_MS = 30_000;
export const SOUNDWAVE_SEGMENT_MS = 3000;

/** PERSO-010 / PERSO-031: selectable WAVECODE looks. Static list; the worker is never asked to validate. */
export const SOUNDWAVE_WAVECODE_STYLES = [
  'CLASSIC',
  'HAIRLINE',
  'OSCILLOSCOPE',
] as const;
export type SoundwaveWavecodeStyle = (typeof SOUNDWAVE_WAVECODE_STYLES)[number];
export const SOUNDWAVE_DEFAULT_WAVECODE_STYLE: SoundwaveWavecodeStyle =
  'CLASSIC';

export interface SoundwaveStyle {
  code: string;
  name: string;
  description: string;
  decoder: string;
  sampleSvg: string;
}

export interface ListSoundwaveStylesResponse {
  defaultStyle: string;
  styles: SoundwaveStyle[];
}
