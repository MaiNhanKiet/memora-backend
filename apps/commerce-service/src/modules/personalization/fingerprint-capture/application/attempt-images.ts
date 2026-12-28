import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import {
  PRINT_FILES,
  type PrintFiles,
} from '../../shared/application/print-files.port';
import type { CaptureSession } from '../domain/capture-session';
import {
  CAPTURE_SESSIONS,
  type CaptureSessions,
} from './capture-sessions.port';
import { PRINT_ORDERS, type PrintOrders } from './print-orders.port';

/** Longer than any upload that is still running. */
const LOST_AFTER_MS = 5 * 60_000;
const SWEEP_LIMIT = 100;

/** The temporary images of the attempts. Only the accepted one stays, with its source (PER-13). */
@Injectable()
export class AttemptImages {
  private readonly logger = new Logger(AttemptImages.name);

  constructor(
    @Inject(PRINT_FILES) private readonly files: PrintFiles,
    @Inject(CAPTURE_SESSIONS) private readonly sessions: CaptureSessions,
    @Inject(PRINT_ORDERS) private readonly orders: PrintOrders,
  ) {}

  async store(session: CaptureSession, image: Buffer): Promise<string> {
    const assetId = await this.files.store(session.customerId, 'RAW', image);
    await this.sessions.keepImage(assetId, session);
    return assetId;
  }

  /**
   * Never rejects. A source may have one of them when its session was not told in time, so the
   * database is asked first. What cannot be deleted now is found by `sweep`.
   */
  async discard(assetIds: readonly string[]): Promise<void> {
    if (assetIds.length === 0) return;
    try {
      await this.files.discard(await this.orders.unusedFiles(assetIds));
    } catch (error: unknown) {
      this.logger.warn(`Images stay until the sweep (${codeOf(error)})`);
    }
  }

  /**
   * Prints that belong to nothing: their session expired, Redis lost it, or a program stopped in
   * the middle. Two instances may do it at the same time.
   */
  async sweep(now: Date): Promise<void> {
    const unused = await this.orders.unusedFingerprints(
      new Date(now.getTime() - LOST_AFTER_MS),
      SWEEP_LIMIT,
    );
    if (unused.length === 0) return;
    await this.files.discard(await this.sessions.lostImages(unused));
  }
}
