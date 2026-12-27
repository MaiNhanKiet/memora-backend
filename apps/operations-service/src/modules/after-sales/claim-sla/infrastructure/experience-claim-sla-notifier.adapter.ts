import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type NotificationSenderClient,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';
import type {
  ClaimSlaNotifier,
  ClaimSlaOverdueNotice,
} from '../application/claim-sla.ports';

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

/** CLAIM_SLA_OVERDUE to the Manager of the claim, or to every active Manager. */
@Injectable()
export class ExperienceClaimSlaNotifier implements ClaimSlaNotifier {
  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
  ) {}

  async notifyOverdue(notice: ClaimSlaOverdueNotice): Promise<boolean> {
    if (!this.connection.isConfigured) {
      throw new ServiceUnavailableException(
        'Experience notifications unavailable',
      );
    }
    const client = this.connection.service<NotificationSenderClient>(
      PLATFORM_NOTIFICATION_SERVICE_NAME,
    );
    const { notificationIds = [] } = await firstValueFrom(
      client
        .enqueueNotification(
          {
            eventKey: `CLAIM_SLA_OVERDUE:${notice.claimId}:${notice.milestone}:${notice.level}`,
            notificationType: 'CLAIM_SLA_OVERDUE',
            ...(notice.recipientUserId === undefined
              ? { roleCode: 'MANAGER' }
              : { userId: notice.recipientUserId }),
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
    return notificationIds.length > 0;
  }
}
