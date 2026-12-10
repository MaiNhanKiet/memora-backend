import { Inject, Injectable } from '@nestjs/common';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { PermanentOutboxError, type OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_NOTIFICATION_SERVICE_NAME,
  type EnqueueNotificationRequest,
  type EnqueueNotificationResponse,
} from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';
import type { CustomerNotice } from '../application/customer-notifier.port';
import {
  OPERATIONS_CLAIM_ACCESS,
  type OperationsClaimAccess,
} from '../application/operations-claim-access.port';

interface NotificationClient {
  enqueueNotification(
    request: EnqueueNotificationRequest,
    metadata?: Metadata,
  ): Observable<EnqueueNotificationResponse>;
}

interface ResolvedRecipient {
  readonly customerIdentityId: string;
  readonly orderCode: string;
  readonly referenceType: 'ORDER' | 'CLAIM';
  readonly referenceId: string;
  readonly actionPath: string;
}

/**
 * Sends one Commerce customer notice to Experience EnqueueNotification (inbox only, no email); used
 * by the outbox relay (plan commerce-notification-outbox, C-3). The recipient is resolved when
 * sending: the order owner's customer identity (orders.owner_customer_identity_id), or the claim
 * owner from Operations for claim payments and refunds. Throws on failure so the relay retries
 * (transient gRPC errors) or fails the row (permanent errors, recipient not found).
 */
@Injectable()
export class ExperienceCustomerNotificationSender {
  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly connection: OutboundGrpcConnection,
    private readonly prisma: PrismaService,
    @Inject(OPERATIONS_CLAIM_ACCESS)
    private readonly claims: OperationsClaimAccess,
  ) {}

  /** False without Experience settings: the relay then leaves rows PENDING. */
  get configured(): boolean {
    return this.connection.isConfigured;
  }

  async send(notice: CustomerNotice): Promise<void> {
    const recipient = await this.resolve(notice);
    if (recipient === undefined) {
      throw new PermanentOutboxError(`Recipient of ${notice.type} not found`);
    }
    await firstValueFrom(
      this.connection
        .service<NotificationClient>(PLATFORM_NOTIFICATION_SERVICE_NAME)
        .enqueueNotification(
          {
            dedupeKey: notice.eventId,
            notificationType: notice.type,
            recipientCustomerIdentityId: recipient.customerIdentityId,
            referenceType: recipient.referenceType,
            referenceId: recipient.referenceId,
            variables: {
              ...notice.variables,
              orderCode: recipient.orderCode,
              actionPath: recipient.actionPath,
            },
          },
          this.connection.metadata(),
        )
        .pipe(timeout(3000)),
    );
  }

  private async resolve(
    notice: CustomerNotice,
  ): Promise<ResolvedRecipient | undefined> {
    if (notice.subject.kind === 'ORDER') {
      return this.forOrder(notice.subject.orderId);
    }
    const transaction = await this.prisma.payment_transactions.findUnique({
      where: { id: notice.subject.transactionId },
      select: { order_id: true, claim_id: true },
    });
    if (transaction?.order_id) {
      return this.forOrder(transaction.order_id);
    }
    if (transaction?.claim_id) {
      return this.forClaim(transaction.claim_id);
    }
    return undefined;
  }

  private async forOrder(
    orderId: string,
  ): Promise<ResolvedRecipient | undefined> {
    const order = await this.prisma.orders.findUnique({
      where: { id: orderId },
      select: { order_no: true, owner_customer_identity_id: true },
    });
    return order === null
      ? undefined
      : {
          customerIdentityId: order.owner_customer_identity_id,
          orderCode: order.order_no,
          referenceType: 'ORDER',
          referenceId: orderId,
          actionPath: `/orders/${orderId}`,
        };
  }

  /** Claims live in Operations: owner from the claim, order code from the claim's order. */
  private async forClaim(
    claimId: string,
  ): Promise<ResolvedRecipient | undefined> {
    const claim = await this.claims.getExecutionContext(claimId);
    const order = await this.prisma.orders.findUnique({
      where: { id: claim.orderId },
      select: { order_no: true },
    });
    if (order === null || !claim.ownerIdentityId) {
      return undefined;
    }
    return {
      customerIdentityId: claim.ownerIdentityId,
      orderCode: order.order_no,
      referenceType: 'CLAIM',
      referenceId: claimId,
      actionPath: `/claims/${claimId}`,
    };
  }
}
