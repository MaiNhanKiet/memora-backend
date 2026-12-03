import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  CaptureDevice,
  ListCaptureDevicesRequest,
  ListCaptureDevicesResponse,
} from '@app/contracts';
import {
  CAPTURE_DEVICE_PRESENCE_STORE,
  computePresence,
  type CaptureDevicePresenceRecord,
  type CaptureDevicePresenceStore,
} from './capture-device-presence';
import {
  CAPTURE_CONFIG,
  expiryWindow,
  type CaptureConfig,
} from './capture.config';
import { sessionExpiresAt } from './capture.mapper';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
  type CaptureSessionRecord,
} from './capture.repository';

/**
 * PERSO-047: every registered capture device, in OPERATIONS_CAPTURE_DEVICE_CODES order,
 * with its presence and its open session (the one that makes CreateCaptureSession return
 * SESSION_ALREADY_OPEN). Two queries for the whole list. No customer data.
 */
@Injectable()
export class ListCaptureDevicesUseCase {
  constructor(
    @Inject(CAPTURE_DEVICE_PRESENCE_STORE)
    private readonly presence: CaptureDevicePresenceStore,
    @Inject(CAPTURE_REPOSITORY) private readonly sessions: CaptureRepository,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
  ) {}

  async execute(
    request: ListCaptureDevicesRequest,
  ): Promise<ListCaptureDevicesResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const codes = [...this.config.allowedDeviceCodes];
    const now = new Date();
    const [records, open] = await Promise.all([
      this.presence.findMany(codes),
      this.sessions.findOpenSessionsForDevices(
        codes,
        expiryWindow(this.config, now),
      ),
    ]);
    const presenceByCode = new Map<string, CaptureDevicePresenceRecord>(
      records.map((record) => [record.deviceCode, record]),
    );
    // Sessions come newest first: keep the first per device.
    const openByCode = new Map<string, CaptureSessionRecord>();
    for (const session of open) {
      if (!openByCode.has(session.deviceCode)) {
        openByCode.set(session.deviceCode, session);
      }
    }
    return {
      devices: codes.map((code) =>
        this.toDevice(
          code,
          presenceByCode.get(code),
          openByCode.get(code),
          now,
        ),
      ),
      serverTime: now.toISOString(),
    };
  }

  private toDevice(
    deviceCode: string,
    record: CaptureDevicePresenceRecord | undefined,
    session: CaptureSessionRecord | undefined,
    now: Date,
  ): CaptureDevice {
    const state = computePresence(record, now);
    return {
      deviceCode,
      label: this.config.deviceLabels.get(deviceCode) ?? deviceCode,
      presence: state.presence,
      ...(state.transport === null ? {} : { transport: state.transport }),
      ...(record?.firmwareVersion == null
        ? {}
        : { firmwareVersion: record.firmwareVersion }),
      ...(record?.lastSeenAt == null
        ? {}
        : { lastSeenAt: record.lastSeenAt.toISOString() }),
      ...(state.offlineSince === null
        ? {}
        : { offlineSince: state.offlineSince.toISOString() }),
      ...(session === undefined
        ? {}
        : {
            openSession: {
              sessionId: session.id,
              status: session.status,
              orderId: session.orderId,
              expiresAt: sessionExpiresAt(session, this.config).toISOString(),
            },
          }),
    };
  }
}
