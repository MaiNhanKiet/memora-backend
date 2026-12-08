import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type EnqueueNotificationResponse,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';
import type {
  ClaimSlaNotifier,
  ClaimSlaOverdueNotice,
} from '../application/claim-sla.ports';

interface NotificationClient {
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Observable<EnqueueNotificationResponse>;
}

const MILESTONE_LABELS: Readonly<Record<string, string>> = {
  TRIAGE: 'tiếp nhận',
  DECISION: 'quyết định của Quản lý',
  INSPECTION: 'kiểm định nhẫn',
  QUOTE: 'báo giá dịch vụ',
  COMPLETION: 'hoàn tất xử lý',
};

const DUE_FORMAT = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** Email through the existing Operations to Experience notification delivery (CLAIM_SLA_OVERDUE). */
@Injectable()
export class ExperienceClaimSlaNotifier implements ClaimSlaNotifier {
  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  async notifyOverdue(notice: ClaimSlaOverdueNotice): Promise<void> {
    if (!this.connection.isConfigured) {
      throw new ServiceUnavailableException(
        'Experience notifications unavailable',
      );
    }
    const recipient = createHash('sha256')
      .update(notice.recipientEmail.toLowerCase())
      .digest('hex')
      .slice(0, 12);
    const client = this.connection.service<NotificationClient>(
      PLATFORM_NOTIFICATION_SERVICE_NAME,
    );
    await firstValueFrom(
      client
        .enqueueNotification(
          {
            dedupeKey: `CLAIM_SLA_OVERDUE:${notice.claimId}:${notice.milestone}:${notice.level}:${recipient}`,
            notificationType: 'CLAIM_SLA_OVERDUE',
            recipientEmail: notice.recipientEmail,
            ...(notice.recipientUserId !== undefined && {
              recipientUserId: notice.recipientUserId,
            }),
            referenceType: 'CLAIM',
            referenceId: notice.claimId,
            variables: {
              claimNo: notice.claimNo,
              milestoneLabel:
                MILESTONE_LABELS[notice.milestone] ?? notice.milestone,
              dueAt: DUE_FORMAT.format(notice.dueAt),
              escalationNote:
                notice.level === 'OWNER'
                  ? 'Bạn là Quản lý phụ trách claim này.'
                  : 'Claim đã quá hạn thêm một ngày làm việc hoặc chưa có Quản lý phụ trách, nên được chuyển đến tất cả Quản lý.',
              actionPath: `/admin/claims/${notice.claimId}`,
            },
          },
          this.connection.metadata(),
        )
        .pipe(timeout(3000)),
    );
  }
}
