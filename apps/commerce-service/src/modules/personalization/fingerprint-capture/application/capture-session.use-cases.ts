import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ENGRAVING_REASONS,
  PRINT_CAPTURE_LIMITS,
  PRINT_CAPTURE_REASONS,
  type PrintAttemptImage,
  type PrintAttemptNextRequest,
  type PrintAttemptRequest,
  type PrintPlace as RequestedPlace,
  type PrintSession,
  type PrintSessionListRequest,
  type PrintSessionListResponse,
  type PrintSessionOpenRequest,
  type PrintSessionRequest,
} from '@app/contracts';
import { refusal } from '../../shared/application/engraving-errors';
import {
  PRINT_FILES,
  type PrintFiles,
} from '../../shared/application/print-files.port';
import type { PrintPlace } from '../../shared/domain/open-print';
import {
  askNext,
  closeSession,
  droppedImages,
  forgetCommand,
  rejectAttempt,
  requireOpen,
  requireReviewable,
  type CaptureSession,
} from '../domain/capture-session';
import {
  endMessage,
  staffRejectedMessage,
  startMessage,
} from '../domain/device-message';
import { AttemptImages } from './attempt-images';
import { CAPTURE_CONFIG, type CaptureConfig } from './capture-config';
import {
  CAPTURE_SESSIONS,
  type CaptureSessions,
} from './capture-sessions.port';
import { DEVICE_CHANNEL, type DeviceChannel } from './device-channel.port';
import { PRINT_ORDERS, type PrintOrders } from './print-orders.port';
import { asAnswer, requireSessionId } from './refused-step';
import { toPrintSession } from './session-view';

const ZONE_CODE_LENGTH = 80;

/** The staff side of a session. The Gateway has checked `fingerprint.capture`. */
@Injectable()
export class CaptureSessionUseCases {
  constructor(
    @Inject(CAPTURE_SESSIONS) private readonly sessions: CaptureSessions,
    @Inject(PRINT_ORDERS) private readonly orders: PrintOrders,
    @Inject(DEVICE_CHANNEL) private readonly device: DeviceChannel,
    @Inject(PRINT_FILES) private readonly files: PrintFiles,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    private readonly images: AttemptImages,
  ) {}

  async open(request: PrintSessionOpenRequest): Promise<PrintSession> {
    const now = Date.now();
    const wanted = this.readRequest(request, now);
    const earlier = await this.sessions.findByRequest(wanted.requestId);
    if (earlier) return repeated(earlier, wanted, now);

    if (request.consentAccepted !== true) {
      throw refusal(PRINT_CAPTURE_REASONS.CONSENT_REQUIRED);
    }
    if (request.consentVersion !== this.config.consentVersion) {
      throw refusal(ENGRAVING_REASONS.CONSENT_VERSION_OUTDATED);
    }
    const { order } = await this.orders.require(
      wanted.orderId,
      wanted.engravings,
    );
    const session = { ...wanted, customerId: order.customerId };
    const outcome = await this.sessions.open(session);
    if (outcome.kind === 'REPEATED') {
      return repeated(outcome.session, wanted, now);
    }
    if (outcome.kind === 'BUSY') {
      throw refusal(PRINT_CAPTURE_REASONS.SESSION_ALREADY_OPEN);
    }
    // A device that hears nothing now gets it after its next hello.
    if (await this.device.send(session.deviceCode, startMessage(session))) {
      return toPrintSession(session, now);
    }
    return toPrintSession(await this.forget(session.id, 1), now);
  }

  async listOpen({
    actor,
    orderId,
  }: PrintSessionListRequest): Promise<PrintSessionListResponse> {
    requireStaff(actor);
    const session = isUUID(orderId)
      ? await this.sessions.ofOrder(orderId.toLowerCase())
      : undefined;
    return { items: session ? [toPrintSession(session, Date.now())] : [] };
  }

  async get({ actor, sessionId }: PrintSessionRequest): Promise<PrintSession> {
    requireStaff(actor);
    return toPrintSession(await this.require(sessionId), Date.now());
  }

  image(request: PrintAttemptRequest): Promise<PrintAttemptImage> {
    requireStaff(request.actor);
    return asAnswer(async () => {
      const session = await this.require(request.sessionId);
      requireOpen(session, Date.now());
      const { attemptNo, imageAssetId } = requireReviewable(
        session,
        request.attemptNo,
      );
      const { url, expiresAt } = await this.files.link(
        session.customerId,
        imageAssetId,
      );
      return {
        attemptNo,
        imageUrl: url,
        expiresAt,
        contentType: 'image/bmp',
      };
    });
  }

  reject(request: PrintAttemptRequest): Promise<PrintSession> {
    requireStaff(request.actor);
    return asAnswer(async () => {
      const now = Date.now();
      const { attemptNo } = request;
      const { before, after } = await this.sessions.change(
        requireSessionId(request.sessionId),
        (session) => rejectAttempt(session, attemptNo, now),
      );
      void this.images.discard(droppedImages(before, after));
      const { deviceCode, attempts } = after;
      const attempt = attempts[attemptNo - 1];
      await this.device.send(deviceCode, staffRejectedMessage(after, attempt));
      if (after.status === 'FAILED') {
        await this.device.send(deviceCode, endMessage(after.id, 'FAILED'));
      }
      return toPrintSession(after, now);
    });
  }

  next(request: PrintAttemptNextRequest): Promise<PrintSession> {
    requireStaff(request.actor);
    return asAnswer(async () => {
      const now = Date.now();
      const requestId = optionalRequestId(request.requestId);
      const { before, after } = await this.sessions.change(
        requireSessionId(request.sessionId),
        (session) => askNext(session, requestId, now),
      );
      if (before === after) {
        return { ...toPrintSession(after, now), commandDelivered: true };
      }
      const attemptNo = after.attempts.length + 1;
      const isSent = await this.device.send(after.deviceCode, {
        kind: 'commands',
        payload: {
          type: 'next',
          sessionId: after.id,
          attemptNo,
          ...(requestId !== undefined && { requestId }),
        },
      });
      const session = isSent ? after : await this.forget(after.id, attemptNo);
      return { ...toPrintSession(session, now), commandDelivered: isSent };
    });
  }

  close(request: PrintSessionRequest): Promise<PrintSession> {
    requireStaff(request.actor);
    return asAnswer(async () => {
      const now = Date.now();
      const { before, after } = await this.sessions.change(
        requireSessionId(request.sessionId),
        (session) => closeSession(session, now),
      );
      if (before !== after) {
        void this.images.discard(droppedImages(before, after));
        await this.device.send(
          after.deviceCode,
          endMessage(after.id, 'CANCELLED'),
        );
      }
      return toPrintSession(after, now);
    });
  }

  private async require(sessionId: string): Promise<CaptureSession> {
    const session = await this.sessions.find(requireSessionId(sessionId));
    if (!session) throw refusal(PRINT_CAPTURE_REASONS.SESSION_NOT_FOUND);
    return session;
  }

  private async forget(
    sessionId: string,
    attemptNo: number,
  ): Promise<CaptureSession> {
    const { after } = await this.sessions.change(sessionId, (session) =>
      forgetCommand(session, attemptNo),
    );
    return after;
  }

  private readRequest(
    request: PrintSessionOpenRequest,
    now: number,
  ): Omit<CaptureSession, 'customerId'> {
    const { orderId, deviceCode } = request;
    const requestId = optionalRequestId(request.requestId);
    if (!isUUID(orderId) || requestId === undefined) {
      throw new BadRequestException('Invalid order or request id');
    }
    if (!this.config.devices.some((item) => item.deviceCode === deviceCode)) {
      throw refusal(PRINT_CAPTURE_REASONS.DEVICE_UNKNOWN);
    }
    return {
      id: randomUUID(),
      requestId,
      orderId: orderId.toLowerCase(),
      engravings: readPlaces(request.engravings),
      deviceCode,
      staffUserId: requireStaff(request.actor),
      consentVersion: request.consentVersion,
      status: 'CREATED',
      createdAt: now,
      expiresAt: now + this.config.sessionMs,
      attempts: [],
      commands: [{ attemptNo: 1, issuedAt: now }],
    };
  }
}

export function requireStaff(actor: PrintSessionRequest['actor']): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}

/** The same request with the same content gives the session it opened, whatever became of it. */
function repeated(
  session: CaptureSession,
  wanted: Omit<CaptureSession, 'customerId'>,
  now: number,
): PrintSession {
  const isSame =
    session.orderId === wanted.orderId &&
    session.deviceCode === wanted.deviceCode &&
    session.staffUserId === wanted.staffUserId &&
    session.consentVersion === wanted.consentVersion &&
    JSON.stringify(session.engravings) === JSON.stringify(wanted.engravings);
  if (!isSame) throw refusal(PRINT_CAPTURE_REASONS.REQUEST_ID_IN_USE);
  return toPrintSession(session, now);
}

/** Always in the same order. */
function readPlaces(places: readonly RequestedPlace[] = []): PrintPlace[] {
  const read = new Map<string, PrintPlace>();
  for (const { ringItemId, zoneCode } of places) {
    if (
      !isUUID(ringItemId) ||
      zoneCode === '' ||
      zoneCode.length > ZONE_CODE_LENGTH
    ) {
      throw new BadRequestException('Invalid engraving');
    }
    const place = { ringItemId: ringItemId.toLowerCase(), zoneCode };
    read.set(`${place.ringItemId}:${zoneCode}`, place);
  }
  if (read.size === 0 || read.size > PRINT_CAPTURE_LIMITS.ENGRAVINGS) {
    throw new BadRequestException(
      `engravings must have 1 to ${PRINT_CAPTURE_LIMITS.ENGRAVINGS} items`,
    );
  }
  return [...read.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, place]) => place);
}

function optionalRequestId(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!isUUID(value)) throw new BadRequestException('Invalid request id');
  return value.toLowerCase();
}
