import { Injectable } from '@nestjs/common';
import type { PushDevicePlatform } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  PushDeviceRepository,
  RegisteredPushDevice,
} from '../application/push-devices.use-cases';

/**
 * platform.push_devices. Rows are deactivated, never deleted: PUSH deliveries keep pointing at the
 * device they were sent to.
 */
@Injectable()
export class PrismaPushDeviceRepository implements PushDeviceRepository {
  constructor(private readonly prisma: PrismaService) {}

  register(input: {
    userId: string;
    customerIdentityId: string | undefined;
    installationId: string;
    fcmToken: string;
    platform: PushDevicePlatform;
    appVersion: string | undefined;
    now: Date;
  }): Promise<RegisteredPushDevice> {
    return this.prisma.$transaction(async (tx) => {
      // fcm_token is unique: another installation still holding this token (reinstall with a new
      // installation id) is retired. Its token is replaced by a unique placeholder that FCM never
      // receives, and it stops receiving push.
      const holders = await tx.push_devices.findMany({
        where: {
          fcm_token: input.fcmToken,
          installation_id: { not: input.installationId },
        },
        select: { id: true },
      });
      for (const holder of holders) {
        await tx.push_devices.update({
          where: { id: holder.id },
          data: {
            fcm_token: `retired:${holder.id}`,
            active: false,
            updated_at: input.now,
          },
        });
      }
      const owner = {
        user_id: input.userId,
        customer_identity_id: input.customerIdentityId ?? null,
        fcm_token: input.fcmToken,
        platform: input.platform,
        app_version: input.appVersion ?? null,
        active: true,
        last_seen_at: input.now,
        updated_at: input.now,
      };
      const row = await tx.push_devices.upsert({
        where: { installation_id: input.installationId },
        create: {
          ...owner,
          installation_id: input.installationId,
          created_at: input.now,
        },
        // Same installation: new token, or a new owner after an account switch.
        update: owner,
      });
      return {
        installationId: row.installation_id,
        platform: row.platform as PushDevicePlatform,
        appVersion: row.app_version ?? undefined,
        lastSeenAt: row.last_seen_at,
      };
    });
  }

  async unregister(
    userId: string,
    installationId: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.push_devices.updateMany({
      where: { installation_id: installationId, user_id: userId },
      data: { active: false, updated_at: now },
    });
    return count > 0;
  }
}
