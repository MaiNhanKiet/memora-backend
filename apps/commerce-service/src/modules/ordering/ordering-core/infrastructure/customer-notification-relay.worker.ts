import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { OutboxRelay, PermanentOutboxError } from '@app/common';
import type {
  CustomerNotice,
  CustomerNotificationType,
} from '../application/customer-notifier.port';
import { ExperienceCustomerNotificationSender } from './experience-customer-notifier.adapter';
import {
  PrismaCustomerNotificationOutboxStore,
  type CustomerNotificationOutboxRow,
} from './prisma-customer-notification-outbox';

const CUSTOMER_NOTIFICATION_TYPES: ReadonlySet<string> =
  new Set<CustomerNotificationType>([
    'PAYMENT_SUCCEEDED',
    'ORDER_PAYMENT_EXPIRED',
    'ORDER_CANCELLED',
    'ORDER_CANCELLATION_APPROVED',
    'ORDER_CANCELLATION_REJECTED',
    'REFUND_PAID',
    'DESIGN_APPROVED',
    'DESIGN_CHANGES_REQUESTED',
    'FINAL_QUOTE_READY',
  ]);

function isCustomerNotificationType(
  value: string,
): value is CustomerNotificationType {
  return CUSTOMER_NOTIFICATION_TYPES.has(value);
}

/** Rebuilds the notice stored in the transition's transaction; a malformed row never succeeds. */
export function toCustomerNotice(
  row: CustomerNotificationOutboxRow,
): CustomerNotice {
  const type = row.notificationType;
  if (!isCustomerNotificationType(type)) {
    throw new PermanentOutboxError('Unknown notification type');
  }
  const variables = row.variables;
  if (
    typeof variables !== 'object' ||
    variables === null ||
    Array.isArray(variables) ||
    Object.values(variables).some((value) => typeof value !== 'string')
  ) {
    throw new PermanentOutboxError('Invalid notification variables');
  }
  const base = {
    type,
    eventId: row.eventId,
    variables: variables as Readonly<Record<string, string>>,
  };
  if (row.subjectKind === 'ORDER') {
    return { ...base, subject: { kind: 'ORDER', orderId: row.subjectId } };
  }
  if (row.subjectKind === 'PAYMENT_TRANSACTION') {
    return {
      ...base,
      subject: { kind: 'PAYMENT_TRANSACTION', transactionId: row.subjectId },
    };
  }
  throw new PermanentOutboxError('Unknown notification subject');
}

/**
 * Plan commerce-notification-outbox (C-3, C-5, C-6): forwards ordering.notification_outbox rows
 * to Experience with the shared OutboxRelay (retry 30 s x 2^n up to 1 hour, 10 attempts, then
 * FAILED with a warning; SENT rows purged daily after 30 days). Without Experience settings no
 * row is claimed, so rows stay PENDING without using attempts. Several Commerce instances can run
 * it at once (claim with SKIP LOCKED). Commerce readiness does not depend on it.
 */
@Injectable()
export class CustomerNotificationRelayWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CustomerNotificationRelayWorker.name);
  readonly relay: OutboxRelay<CustomerNotificationOutboxRow>;

  constructor(
    store: PrismaCustomerNotificationOutboxStore,
    private readonly sender: ExperienceCustomerNotificationSender,
  ) {
    this.relay = new OutboxRelay({
      name: CustomerNotificationRelayWorker.name,
      store,
      send: (row) => sender.send(toCustomerNotice(row)),
      ready: () => sender.configured,
      logger: this.logger,
    });
  }

  onApplicationBootstrap(): void {
    if (!this.sender.configured) {
      this.logger.warn(
        'Experience is not configured: customer notifications stay PENDING in the outbox',
      );
    }
    this.relay.start();
  }

  onModuleDestroy(): Promise<void> {
    return this.relay.stop();
  }
}
