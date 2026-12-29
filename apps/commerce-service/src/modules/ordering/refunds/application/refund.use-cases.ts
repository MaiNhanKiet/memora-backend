import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_REASONS,
  REFUND_LIMITS,
  REFUND_REASONS,
  type ManualRefundRequest,
  type OrderStaffRequest,
  type PayoutAccount,
  type PayoutFailedRequest,
  type PayoutPreview,
  type PayoutSendRequest,
  type RefundDestinationItem,
  type RefundDestinations,
  type RefundOpenRequest,
  type StaffPayment,
  type StaffPaymentRequest,
  type VerifiedActor,
} from '@app/contracts';
import { EvidenceFiles } from '../../../shared/experience-grpc/evidence-files';
import { outage } from '../../../shared/outage';
import { BalanceSettlement } from '../../balances/application/balance-settlement';
import { ClaimFeeSettlement } from '../../claim-fees/application/claim-fee-settlement';
import { DepositSettlement } from '../../deposits/application/deposit-settlement';
import { refusal } from '../../shared/application/order-errors';
import { amountsOf } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import {
  returnedOf,
  type StoredPayment,
} from '../../shared/domain/stored-order';
import {
  isRefund,
  type PaymentRecord,
  type Refund,
} from '../domain/payment-record';
import { ASK_FOR_MS, payoutReference } from '../domain/payout';
import { last4 } from '../domain/refund-destination';
import { refundLimit } from '../domain/refund-limit';
import { Payers } from './payers';
import { PAYMENT_RECORDS, type PaymentRecords } from './payment-records.port';
import { toBankAccount, toBlocker, toStaffPayment } from './payment-view';
import { PayoutCheck } from './payout-check';
import { PayoutSettlement } from './payout-settlement';
import { PAYOUTS, type Payouts } from './payouts.port';
import { REFUND_REPOSITORY, type RefundRepository } from './refund.repository';

/** The Gateway has checked `order.manage`. */
@Injectable()
export class RefundUseCases {
  constructor(
    private readonly orders: OrderViews,
    @Inject(PAYMENT_RECORDS) private readonly payments: PaymentRecords,
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(PAYOUTS) private readonly payouts: Payouts,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    private readonly payers: Payers,
    private readonly check: PayoutCheck,
    private readonly settlement: PayoutSettlement,
    private readonly deposits: DepositSettlement,
    private readonly balances: BalanceSettlement,
    private readonly fees: ClaimFeeSettlement,
    private readonly evidence: EvidenceFiles,
  ) {}

  async destinations({
    orderId,
  }: OrderStaffRequest): Promise<RefundDestinations> {
    const order = await this.orders.require(orderId);
    const { payments, status } = order;
    const received = payments.filter(
      (payment) =>
        payment.status === 'SUCCEEDED' &&
        (payment.type === 'DEPOSIT' ||
          payment.type === 'BALANCE' ||
          (payment.type === 'SERVICE_FEE' && extraOf(payment) > 0n)),
    );
    return {
      refundableVnd: String(
        // A refund for a returned ring that failed is opened again with the same amount.
        payments.find(
          ({ isForReturn, status: state }) => isForReturn && state === 'FAILED',
        )?.amountVnd ??
          refundLimit({
            status,
            totalVnd: BigInt(amountsOf(order).totalVnd),
            payments,
            returnedVnd: returnedOf(payments, ['SUCCEEDED', 'PENDING']),
          }),
      ),
      openRefundId: payments.find(
        ({ type, status: state }) => type === 'REFUND' && state === 'PENDING',
      )?.id,
      items: await Promise.all(
        received.map((payment) => this.toDestination(payment)),
      ),
    };
  }

  async open(request: RefundOpenRequest): Promise<StaffPayment> {
    const actorUserId = managerOf(request.actor);
    const { id: orderId } = await this.orders.require(request.orderId);
    const amountVnd = Number(request.amountVnd ?? 0);
    const reason = textOf(request.reason, ORDER_LIMITS.REASON_LENGTH);
    const sourcePaymentId = request.sourcePaymentId?.toLowerCase();
    if (!Number.isSafeInteger(amountVnd) || amountVnd < 1) {
      throw new BadRequestException('Invalid amount');
    }
    const opened = await this.refunds.open({
      orderId,
      amountVnd: BigInt(amountVnd),
      reason,
      sourcePaymentId: sourcePaymentId || undefined,
      actorUserId,
      now: new Date(),
    });
    if ('refused' in opened) throw refusal(opened.refused);
    return this.show(opened.refundId);
  }

  async preview(request: StaffPaymentRequest): Promise<PayoutPreview> {
    managerOf(request.actor);
    const refund = await this.requireRefund(request.paymentId);
    const payment = toStaffPayment(refund);
    if (refund.status !== 'PENDING') {
      return { payment, blockers: [toBlocker('REFUND_CLOSED')] };
    }
    if (refund.refund.payout) {
      return { payment, blockers: [toBlocker('REFUND_PAYOUT_SENT')] };
    }
    const { payer, blockers, ...checked } = await this.check.run(refund);
    return {
      payment,
      account: payer && toBankAccount(payer),
      nameCheck: checked.nameCheck,
      nameAtBank: checked.nameAtBank,
      feeVnd: checked.feeVnd?.toString(),
      balanceVnd: checked.balanceVnd?.toString(),
      blockers: blockers.map(toBlocker),
      canSend: blockers.length === 0,
    };
  }

  /**
   * That it is sent is committed before PayOS is called, and only the call that wrote it sends: a
   * second press, another instance or a crash in between can never send it again.
   */
  async send(request: PayoutSendRequest): Promise<StaffPayment> {
    const managerId = managerOf(request.actor);
    const refund = await this.requireRefund(request.paymentId);
    if (refund.refund.payout) return toStaffPayment(refund);
    if (refund.status !== 'PENDING') throw refusal(REFUND_REASONS.CLOSED);
    if (!this.payouts.canSend()) {
      throw outage(REFUND_REASONS.PAYOUT_UNAVAILABLE);
    }
    const { payer, nameCheck, nameAtBank, feeVnd, blockers } =
      await this.check.run(refund);
    if (!payer || blockers.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        REFUND_REASONS.PAYOUT_BLOCKED,
        blockers.map(toBlocker),
      );
    }
    const isVerified = nameCheck === 'MATCHED';
    if (!isVerified && request.confirmAccountName !== true) {
      throw refusal(REFUND_REASONS.NAME_NOT_CONFIRMED);
    }
    const { bank, accountNumber } = payer;
    const isOurs = await this.refunds.begin(
      refund.id,
      {
        bankBin: bank.bin,
        bankName: bank.shortName,
        accountLast4: last4(accountNumber),
        recipientName: nameAtBank ?? payer.accountName,
        nameVerified: isVerified,
        estimatedFeeVnd: feeVnd,
        submittedAt: new Date(),
      },
      managerId,
    );
    if (isOurs) {
      await this.settlement.send(refund.id, {
        reference: payoutReference(refund.id),
        idempotencyKey: refund.id,
        amountVnd: refund.amountVnd,
        description: `HOAN ${refund.orderCode}`,
        bankBin: bank.bin,
        accountNumber,
      });
    }
    const after = await this.requireRefund(refund.id);
    // Somebody paid it by hand while the account was looked up.
    if (!after.refund.payout) throw refusal(REFUND_REASONS.CLOSED);
    return toStaffPayment(after);
  }

  async refresh(request: StaffPaymentRequest): Promise<StaffPayment> {
    managerOf(request.actor);
    const payment = await this.requirePayment(request.paymentId);
    if (payment.type === 'DEPOSIT') await this.askForDeposit(payment);
    else if (payment.type === 'BALANCE') await this.askForBalance(payment);
    else if (payment.type === 'SERVICE_FEE') await this.askForFee(payment);
    else if (isRefund(payment)) await this.askForPayout(payment);
    else throw refusal(REFUND_REASONS.NOT_REFRESHABLE);
    return this.show(payment.id);
  }

  async payByHand(request: ManualRefundRequest): Promise<StaffPayment> {
    const managerId = managerOf(request.actor);
    const transactionCode = textOf(
      request.transactionCode,
      REFUND_LIMITS.TRANSACTION_CODE_LENGTH,
    );
    const evidenceAssetId = request.evidenceAssetId.toLowerCase();
    if (!isUUID(evidenceAssetId)) {
      throw new BadRequestException('Invalid evidence');
    }
    const refund = await this.requireRefund(request.paymentId);
    if (refund.refund.payout) throw refusal(REFUND_REASONS.PAYOUT_SENT);
    if (refund.status !== 'PENDING') throw refusal(REFUND_REASONS.CLOSED);
    if (!(await this.evidence.isUsable(evidenceAssetId, managerId))) {
      throw refusal(REFUND_REASONS.EVIDENCE_NOT_USABLE);
    }
    const paid = await this.refunds.payByHand({
      refundId: refund.id,
      transactionCode,
      evidenceAssetId,
      actorUserId: managerId,
      now: new Date(),
    });
    if ('refused' in paid) throw refusal(paid.refused);
    this.settlement.tell(paid);
    return this.show(refund.id);
  }

  async markFailed(request: PayoutFailedRequest): Promise<StaffPayment> {
    const managerId = managerOf(request.actor);
    const note = textOf(request.note, ORDER_LIMITS.REASON_LENGTH);
    const refund = await this.requireRefund(request.paymentId);
    const { payout } = refund.refund;
    if (refund.status !== 'PENDING') throw refusal(REFUND_REASONS.CLOSED);
    if (!payout) throw refusal(REFUND_REASONS.PAYOUT_NOT_SENT);
    if (Date.now() - payout.submittedAt.getTime() < ASK_FOR_MS) {
      throw refusal(REFUND_REASONS.TOO_EARLY);
    }
    if (await this.settlement.ask(refund)) {
      throw refusal(REFUND_REASONS.PAYOUT_KNOWN);
    }
    await this.settlement.apply(
      refund.id,
      { kind: 'FAILED', payoutId: refund.refund.payoutId, reason: note },
      managerId,
    );
    const after = await this.show(refund.id);
    // The sweep heard of it at the same moment.
    if (after.status === 'PENDING') throw refusal(REFUND_REASONS.PAYOUT_KNOWN);
    return after;
  }

  async account(): Promise<PayoutAccount> {
    const { balanceVnd, ...account } = await this.payouts.account();
    return {
      balanceVnd: String(balanceVnd),
      ...account,
      canSend: this.payouts.canSend(),
    };
  }

  private async toDestination(
    payment: StoredPayment,
  ): Promise<RefundDestinationItem> {
    const found = await this.payers.of(payment);
    return {
      paymentId: payment.id,
      paymentType: payment.type,
      amountVnd: String(payment.amountVnd),
      paidAt: payment.paidAt?.toISOString() ?? '',
      refundableVnd:
        payment.type === 'SERVICE_FEE' ? String(extraOf(payment)) : undefined,
      ...('problem' in found
        ? { problem: found.problem }
        : { account: toBankAccount(found) }),
    };
  }

  private async askForDeposit({ requestCode }: PaymentRecord): Promise<void> {
    if (!requestCode) return;
    const state = await this.links.find(requestCode);
    if (!state || state.paidVnd === 0n) return;
    await this.deposits.receive(
      { requestCode, amountVnd: state.paidVnd, ...state.transfer },
      new Date(),
    );
  }

  private async askForBalance({ requestCode }: PaymentRecord): Promise<void> {
    if (requestCode) await this.balances.ask(requestCode, new Date());
  }

  private async askForFee({ requestCode }: PaymentRecord): Promise<void> {
    if (requestCode) await this.fees.ask(requestCode, new Date());
  }

  private async askForPayout(refund: Refund): Promise<void> {
    if (!refund.refund.payout) {
      throw refusal(
        refund.status === 'PENDING'
          ? REFUND_REASONS.PAYOUT_NOT_SENT
          : REFUND_REASONS.CLOSED,
      );
    }
    const isKnown = await this.settlement.ask(refund);
    if (!isKnown && refund.status === 'PENDING') {
      throw refusal(REFUND_REASONS.PAYOUT_UNKNOWN);
    }
  }

  private async show(paymentId: string): Promise<StaffPayment> {
    return toStaffPayment(await this.requirePayment(paymentId));
  }

  private async requireRefund(paymentId: string): Promise<Refund> {
    const payment = await this.requirePayment(paymentId);
    if (!isRefund(payment)) throw refusal(REFUND_REASONS.NOT_A_REFUND);
    return payment;
  }

  private async requirePayment(paymentId: string): Promise<PaymentRecord> {
    const payment = isUUID(paymentId)
      ? await this.payments.find(paymentId.toLowerCase())
      : undefined;
    if (!payment) throw refusal(ORDER_REASONS.PAYMENT_NOT_FOUND);
    return payment;
  }
}

function extraOf({ fee }: StoredPayment): bigint {
  return fee?.extraVnd ?? 0n;
}

function managerOf(actor: VerifiedActor): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}

function textOf(value: string, maxLength: number): string {
  const text = value.trim();
  if (text === '' || text.length > maxLength) {
    throw new BadRequestException('A text is missing or too long');
  }
  return text;
}
