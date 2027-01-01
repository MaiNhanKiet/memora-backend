import { Injectable } from '@nestjs/common';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import { Notices } from '../../../shared/experience-grpc/notices';
import type { NoticedRefund, RefundChange } from './refund.repository';

/** Sent after the commit. Nobody waits for a notice, and a lost one fails nothing. */
@Injectable()
export class RefundNotices {
  constructor(private readonly notices: Notices) {}

  changed({ kind, refund, closedClaim }: RefundChange): void {
    if (kind !== 'SUCCEEDED') {
      this.needsReview(refund, kind);
      return;
    }
    const { claim } = refund;
    void this.notices.send({
      eventKey: `refund:${refund.refundId}:paid`,
      notificationType: 'REFUND_PAID',
      userId: claim?.requesterId ?? refund.customerId,
      variables: {
        ...(claim ? { claimNo: claim.code } : { orderCode: refund.orderCode }),
        amount: vnd(refund.amountVnd),
        actionPath: claim ? `/claims/${claim.id}` : `/orders/${refund.orderId}`,
      },
    });
    if (!closedClaim) return;
    void this.notices.send({
      eventKey: `refund:${refund.refundId}:claim-closed`,
      notificationType: 'CLAIM_CLOSED',
      userId: closedClaim.requesterId,
      variables: {
        claimNo: closedClaim.code,
        actionPath: `/claims/${closedClaim.id}`,
      },
    });
  }

  /** The key makes it one notice, however often it is sent. */
  needsReview(
    refund: Omit<NoticedRefund, 'customerId'>,
    why: 'FAILED' | 'CONTRADICTED' | 'NO_RESULT',
  ): void {
    void this.notices.send({
      eventKey: `refund:${refund.refundId}:${why.toLowerCase()}`,
      notificationType: 'REFUND_NEEDS_REVIEW',
      roleCode: 'MANAGER',
      variables: {
        orderCode: refund.orderCode,
        amount: vnd(refund.amountVnd),
        actionPath: `/admin/orders/${refund.orderId}`,
      },
    });
  }
}
