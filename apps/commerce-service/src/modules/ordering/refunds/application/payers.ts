import { Inject, Injectable } from '@nestjs/common';
import type { PayerProblem } from '@app/contracts';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import type { StoredPayment } from '../../shared/domain/stored-order';
import { resolvePayer, type Payer } from '../domain/refund-destination';
import { BANK_DIRECTORY, type BankDirectory } from './bank-accounts.port';

@Injectable()
export class Payers {
  constructor(
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    @Inject(BANK_DIRECTORY) private readonly banks: BankDirectory,
  ) {}

  /** Read from PayOS every time: the whole number of an account is kept nowhere (ORD-15). */
  async of({
    requestCode,
    amountVnd,
  }: Pick<StoredPayment, 'requestCode' | 'amountVnd'>): Promise<
    Payer | { readonly problem: PayerProblem }
  > {
    if (!requestCode) return { problem: 'PAYMENT_NOT_PAID' };
    const [banks, link] = await Promise.all([
      this.banks.list(),
      this.links.findPaid(requestCode).catch(() => 'NO_ANSWER' as const),
    ]);
    if (link === 'NO_ANSWER') return { problem: 'PAYOS_UNAVAILABLE' };
    if (!banks) return { problem: 'BANK_DIRECTORY_UNAVAILABLE' };
    return resolvePayer(link, amountVnd, banks);
  }
}
