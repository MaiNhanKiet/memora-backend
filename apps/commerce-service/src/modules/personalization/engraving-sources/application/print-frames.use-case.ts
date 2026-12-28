import { Inject, Injectable } from '@nestjs/common';
import type { ListFingerprintFramesResponse } from '@app/contracts';
import { PRINT_FRAMES, type PrintFrames } from './print-frames.port';
import { WorkerList } from './worker-list';

@Injectable()
export class PrintFramesUseCase {
  private readonly frames: WorkerList<ListFingerprintFramesResponse>;

  constructor(@Inject(PRINT_FRAMES) frames: PrintFrames) {
    this.frames = new WorkerList('fingerprint frames', () => frames.list());
  }

  list(): Promise<ListFingerprintFramesResponse> {
    return this.frames.get();
  }
}
