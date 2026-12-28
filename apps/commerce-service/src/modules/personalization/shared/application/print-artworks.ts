import { Inject, Injectable } from '@nestjs/common';
import type { PrintLook } from '../domain/open-print';
import { PRINT_FILES, type PrintFiles } from './print-files.port';
import { PRINT_WORKER, type PrintWorker } from './print-worker.port';

/** Draws a print for its engravings, with the frame and the size of each. */
@Injectable()
export class PrintArtworks {
  constructor(
    @Inject(PRINT_WORKER) private readonly worker: PrintWorker,
    @Inject(PRINT_FILES) private readonly files: PrintFiles,
  ) {}

  /**
   * One stored file for each look, in the same order: an engraving can then lose its file without
   * taking it from another one. Stores all of them or nothing.
   */
  async store(
    customerId: string,
    cleaned: Buffer,
    looks: readonly PrintLook[],
  ): Promise<string[]> {
    const drawn = new Map<string, string>();
    const svgs: string[] = [];
    for (const { frame, sizeMm } of looks) {
      const key = `${frame}:${sizeMm}`;
      const svg =
        drawn.get(key) ?? (await this.worker.draw(cleaned, { frame, sizeMm }));
      drawn.set(key, svg);
      svgs.push(svg);
    }
    const stored: string[] = [];
    try {
      for (const svg of svgs) {
        const file = Buffer.from(svg, 'utf8');
        stored.push(await this.files.store(customerId, 'ARTWORK', file));
      }
    } catch (error: unknown) {
      void this.files.discard(stored);
      throw error;
    }
    return stored;
  }
}
