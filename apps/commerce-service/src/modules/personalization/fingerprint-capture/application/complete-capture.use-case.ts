import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PrintSession, PrintSessionCompleteRequest } from '@app/contracts';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { EngravingNotices } from '../../shared/application/engraving-notices';
import { PrintArtworks } from '../../shared/application/print-artworks';
import {
  PRINT_FILES,
  type PrintFiles,
} from '../../shared/application/print-files.port';
import {
  PRINT_WORKER,
  type PrintWorker,
} from '../../shared/application/print-worker.port';
import { requireName } from '../../shared/application/source-name';
import {
  claimSession,
  droppedImages,
  finishSession,
  freeClaim,
  renewClaim,
  requireReviewable,
  type CaptureSession,
} from '../domain/capture-session';
import { endMessage } from '../domain/device-message';
import { AttemptImages } from './attempt-images';
import { requireStaff } from './capture-session.use-cases';
import {
  CAPTURE_SESSIONS,
  type CaptureSessions,
} from './capture-sessions.port';
import { DEVICE_CHANNEL, type DeviceChannel } from './device-channel.port';
import { PRINT_ORDERS, type PrintOrders } from './print-orders.port';
import { asAnswer, requireSessionId } from './refused-step';
import { toPrintSession } from './session-view';

/**
 * The staff accept one attempt: it is cleaned, drawn for every engraving of the session and stored
 * with all of them, or nothing is stored. Only one call at a time works on a session, and the source
 * has the id of the session, so pressing twice or after a crash gives one source.
 */
@Injectable()
export class CompleteCaptureUseCase {
  private readonly logger = new Logger(CompleteCaptureUseCase.name);

  constructor(
    @Inject(CAPTURE_SESSIONS) private readonly sessions: CaptureSessions,
    @Inject(PRINT_ORDERS) private readonly orders: PrintOrders,
    @Inject(PRINT_WORKER) private readonly worker: PrintWorker,
    @Inject(PRINT_FILES) private readonly files: PrintFiles,
    @Inject(DEVICE_CHANNEL) private readonly device: DeviceChannel,
    private readonly artworks: PrintArtworks,
    private readonly images: AttemptImages,
    private readonly notices: EngravingNotices,
  ) {}

  run(request: PrintSessionCompleteRequest): Promise<PrintSession> {
    requireStaff(request.actor);
    return asAnswer(async () => {
      const name = requireName(request.name);
      const sessionId = requireSessionId(request.sessionId);
      const { attemptNo } = request;
      const by = randomUUID();
      const { before, after: session } = await this.sessions.change(
        sessionId,
        (current) => claimSession(current, { attemptNo, by }, Date.now()),
      );
      if (before === session) return toPrintSession(session, Date.now());
      try {
        // Stored already, when a program stopped before it could finish the session.
        if ((await this.orders.cleanedFileOf(sessionId)) === undefined) {
          await this.store(session, attemptNo, name, by);
        }
      } catch (error: unknown) {
        await this.free(sessionId, by);
        throw error;
      }
      const finished = await this.finish(session, attemptNo);
      return toPrintSession(finished, Date.now());
    });
  }

  private async store(
    session: CaptureSession,
    attemptNo: number,
    name: string,
    by: string,
  ): Promise<void> {
    const { id: sourceId, orderId, customerId } = session;
    const { imageAssetId: rawAssetId } = requireReviewable(session, attemptNo);
    const { order, prints } = await this.orders.require(
      orderId,
      session.engravings,
    );
    const cleaned = await this.worker.clean(
      await this.files.read(customerId, rawAssetId),
    );
    const artworkIds = await this.artworks.store(customerId, cleaned, prints);
    const stored = [...artworkIds];
    try {
      const cleanedAssetId = await this.files.store(
        customerId,
        'CLEANED',
        cleaned,
      );
      stored.push(cleanedAssetId);
      // The session was not closed or lost while the worker was busy.
      await this.sessions.change(sourceId, (current) =>
        renewClaim(current, by, Date.now()),
      );
      const { replacedAssetIds } = await this.orders.save({
        sourceId,
        orderId,
        customerId,
        name,
        rawAssetId,
        cleanedAssetId,
        consentVersion: session.consentVersion,
        consentedAt: new Date(session.createdAt),
        capturedByUserId: session.staffUserId,
        engravings: session.engravings.map((place, index) => ({
          ...place,
          artworkAssetId: artworkIds[index],
        })),
      });
      void this.files.discard(replacedAssetIds);
      this.notices.ask(order, 'CONFIRM', `print:${sourceId}`);
    } catch (error: unknown) {
      // An error does not say that nothing was written. While nobody can say it, the files stay.
      const saved = await this.orders.cleanedFileOf(sourceId);
      if (saved === undefined || !stored.includes(saved)) {
        void this.files.discard(stored);
      }
      if (saved === undefined) throw error;
    }
  }

  /** The print is stored: whatever fails here is only logged, and repeated by the next press. */
  private async finish(
    claimed: CaptureSession,
    attemptNo: number,
  ): Promise<CaptureSession> {
    const step = (session: CaptureSession) =>
      finishSession(session, { attemptNo, sourceId: claimed.id });
    let before = claimed;
    let after = step(claimed);
    try {
      ({ before, after } = await this.sessions.change(claimed.id, step));
    } catch (error: unknown) {
      this.logger.warn(
        `Session ${claimed.id} was not finished (${codeOf(error)})`,
      );
    }
    void this.images.discard(droppedImages(before, after));
    await this.device.send(
      after.deviceCode,
      endMessage(after.id, 'COMPLETED', attemptNo),
    );
    return after;
  }

  private async free(sessionId: string, by: string): Promise<void> {
    try {
      await this.sessions.change(sessionId, (session) =>
        freeClaim(session, by),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Session ${sessionId} is free after its claim (${codeOf(error)})`,
      );
    }
  }
}
