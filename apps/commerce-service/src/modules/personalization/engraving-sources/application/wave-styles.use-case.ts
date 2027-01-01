import { Inject, Injectable } from '@nestjs/common';
import type { ListSoundwaveStylesResponse } from '@app/contracts';
import { WAVE_STYLES, type WaveStyles } from './wave-styles.port';
import { WorkerList } from './worker-list';

@Injectable()
export class WaveStylesUseCase {
  private readonly styles: WorkerList<ListSoundwaveStylesResponse>;

  constructor(@Inject(WAVE_STYLES) styles: WaveStyles) {
    this.styles = new WorkerList('sound wave styles', () => styles.list());
  }

  list(): Promise<ListSoundwaveStylesResponse> {
    return this.styles.get();
  }
}
