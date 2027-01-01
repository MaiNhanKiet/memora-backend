import { Inject, Injectable, Logger } from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type NotificationSenderClient,
} from '@app/contracts';
import { codeOf } from './asset-files';
import { EXPERIENCE_GRPC } from './experience-grpc.token';

const NOTICE_TIMEOUT_MS = 5000;

/** Notices to customers and staff. Send them after the commit of what they tell about. */
@Injectable()
export class Notices {
  private readonly logger = new Logger(Notices.name);

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  /** Never rejects: a lost notice must not undo or fail the change. */
  async send(notice: EnqueueNotificationRequest): Promise<void> {
    try {
      const client = this.connection.service<NotificationSenderClient>(
        PLATFORM_NOTIFICATION_SERVICE_NAME,
      );
      await firstValueFrom(
        client
          .enqueueNotification(notice, this.connection.metadata())
          .pipe(timeout(NOTICE_TIMEOUT_MS)),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Notice ${notice.notificationType} was not sent (${codeOf(error)})`,
      );
    }
  }
}
