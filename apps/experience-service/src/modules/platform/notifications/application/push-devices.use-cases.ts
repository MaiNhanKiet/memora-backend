import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PUSH_APP_VERSION_MAX_LENGTH,
  PUSH_DEVICE_PLATFORMS,
  PUSH_FCM_TOKEN_PATTERN,
  PUSH_INSTALLATION_ID_PATTERN,
  type OwnPushDevice,
  type PushDevicePlatform,
  type RegisterOwnPushDeviceRequest,
} from '@app/contracts';
import type { InboxActor } from './in-app-notifications.use-cases';

export interface RegisteredPushDevice {
  readonly installationId: string;
  readonly platform: PushDevicePlatform;
  readonly appVersion: string | undefined;
  readonly lastSeenAt: Date;
}

export interface PushDeviceRepository {
  /**
   * Upsert by installation id, owned by the verified user: a new token replaces the old one, an
   * installation of another user moves to this user, the device becomes active. Another
   * installation that still holds the same token is retired (deactivated).
   */
  register(input: {
    readonly userId: string;
    readonly customerIdentityId: string | undefined;
    readonly installationId: string;
    readonly fcmToken: string;
    readonly platform: PushDevicePlatform;
    readonly appVersion: string | undefined;
    readonly now: Date;
  }): Promise<RegisteredPushDevice>;
  /**
   * Deactivates the installation when it belongs to the user (idempotent). False when the
   * installation is unknown or belongs to another user.
   */
  unregister(
    userId: string,
    installationId: string,
    now: Date,
  ): Promise<boolean>;
}

export const PUSH_DEVICE_REPOSITORY = Symbol('PUSH_DEVICE_REPOSITORY');

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Proto3 sends '' for an absent optional string. */
function optionalText(value: string | undefined | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Push devices of the signed-in user (plan section 5). The owner is always the verified actor;
 * the token is never returned. Registering works whatever PUSH_ENABLED says, so devices are ready
 * when push is turned on.
 */
@Injectable()
export class PushDevicesUseCases {
  constructor(
    @Inject(PUSH_DEVICE_REPOSITORY)
    private readonly repository: PushDeviceRepository,
  ) {}

  async register(
    actor: InboxActor,
    request: Omit<RegisterOwnPushDeviceRequest, 'actor'>,
  ): Promise<OwnPushDevice> {
    const installationId = this.installationId(request.installationId);
    const fcmToken =
      typeof request.fcmToken === 'string' ? request.fcmToken.trim() : '';
    if (!PUSH_FCM_TOKEN_PATTERN.test(fcmToken))
      throw new BadRequestException('Invalid FCM token');
    if (
      !(PUSH_DEVICE_PLATFORMS as readonly string[]).includes(request.platform)
    )
      throw new BadRequestException('Invalid push device platform');
    const appVersion = optionalText(request.appVersion);
    if (
      appVersion !== undefined &&
      (appVersion.length > PUSH_APP_VERSION_MAX_LENGTH ||
        CONTROL_CHARS.test(appVersion))
    )
      throw new BadRequestException('Invalid app version');

    const device = await this.repository.register({
      userId: actor.userId,
      customerIdentityId: actor.customerIdentityId,
      installationId,
      fcmToken,
      platform: request.platform,
      appVersion,
      now: new Date(),
    });
    return {
      installationId: device.installationId,
      platform: device.platform,
      ...(device.appVersion !== undefined && { appVersion: device.appVersion }),
      registeredAt: device.lastSeenAt.toISOString(),
    };
  }

  /** Owner only; another user's or an unknown installation answers NOT_FOUND. */
  async unregister(actor: InboxActor, installationId: string) {
    const id = this.installationId(installationId);
    const done = await this.repository.unregister(actor.userId, id, new Date());
    if (!done) throw new NotFoundException('Push device not found');
    return { installationId: id };
  }

  private installationId(value: string): string {
    const id = typeof value === 'string' ? value.trim() : '';
    if (!PUSH_INSTALLATION_ID_PATTERN.test(id))
      throw new BadRequestException('Invalid installation ID');
    return id;
  }
}
