import { Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import type { PaymentClaims } from './payment-claims.port';
import type { PaymentLinks } from './payment-links.port';

/** More than one store gets in half a minute; the rest is next. */
export const BATCH = 100;

/**
 * Settles the payments of one kind that are past their time. One that cannot be settled now is left for
 * later and stops no other.
 */
export abstract class PaymentSweep<T extends { readonly paymentId: string }> {
  private readonly logger = new Logger(this.constructor.name);

  protected constructor(
    private readonly claims: PaymentClaims,
    private readonly links: PaymentLinks,
  ) {}

  /** The oldest first. */
  protected abstract listExpired(now: Date, limit: number): Promise<T[]>;
  /** Asks PayOS first. */
  protected abstract close(payment: T, now: Date): Promise<unknown>;

  async run(now: Date): Promise<void> {
    const expired = await this.listExpired(now, BATCH);
    if (expired.length === 0) return;
    this.links.requireConfigured();
    for (const payment of expired) {
      if (!(await this.claims.take(payment.paymentId))) continue;
      try {
        await this.close(payment, now);
      } catch (error: unknown) {
        this.logger.warn(
          `Payment ${payment.paymentId} is tried again later (${codeOf(error)})`,
        );
      }
    }
  }
}
