import type { ListSoundwaveStylesResponse } from '@app/contracts';

export const WAVE_STYLES = Symbol('WAVE_STYLES');

/** The looks the Python worker can engrave a sound wave in. Rejects when it does not answer. */
export interface WaveStyles {
  list(): Promise<ListSoundwaveStylesResponse>;
}
