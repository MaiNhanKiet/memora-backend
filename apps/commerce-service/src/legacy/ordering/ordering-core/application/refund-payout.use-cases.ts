import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  REFUND_PAYOUT_LIST_MAX_LIMIT,
  REFUND_PAYOUT_LIST_STATUSES,
  type CreateRefundPayoutRequest,
  type GetPayoutWalletBalanceRequest,
  type ListRefundPayoutsRequest,
  type ListRefundPayoutsResponse,
  type PayoutWalletBalance,
  type PreviewRefundPayoutRequest,
  type RefreshRefundPayoutRequest,
  type RefundPayoutDestination,
  type RefundPayoutLookup,
  type RefundPayoutPreview,
  type RefundPayoutView,
} from '@app/contracts';
import { accountLast4, namesMatch } from '../domain/refund-destination';
import {
  RECONCILE_TICK_MS,
  SUBMITTING_GRACE_MS,
  isUnresolvedPayout,
  UNRESOLVED_PAYOUT_STATUSES,
  mapPayoutSnapshot,
  reconcileSchedule,
  type PayoutSnapshot,
  type PayoutUpdate,
} from '../domain/refund-payout-status';
import { AccountLookupVerifications } from './account-lookup-verifications';
import {
  OPERATIONS_CLAIM_ACCESS,
  type OperationsClaimAccess,
} from './operations-claim-access.port';
import {
  PAYOUT_GATEWAY,
  PayoutRejectedError,
  type PayoutGateway,
  type PayoutRequest,
} from './payout.gateway';
import { requireRefundAuthorization } from './refund-authorization';
import {
  ACCOUNT_NAME_LOOKUP,
  AccountLookupError,
  BANK_DIRECTORY,
  type AccountNameLookup,
  type BankDirectory,
} from './refund-destination.ports';
import { RefundDestinationsUseCases } from './refund-destinations.use-cases';
import {
  REFUND_PAYOUT_REPOSITORY,
  type PayoutRefund,
  type RefundPayoutRecord,
  type RefundPayoutRepository,
} from './refund-payout.repository';

/** Due payouts handled per worker pass. */
export const RECONCILE_BATCH = 20;

export function toRefundPayoutView(
  record: RefundPayoutRecord,
): RefundPayoutView {
  return {
    payoutId: record.id,
    refundTransactionId: record.refundTransactionId,
    refundStatus: record.refundStatus,
    sourceTransactionId: record.sourceTransactionId,
    referenceId: record.referenceId,
    providerPayoutId: record.providerPayoutId,
    amount: record.amount,
    currency: record.currency,
    estimatedFee: record.estimatedFee,
    toBin: record.toBin,
    accountLast4: record.accountLast4,
    recipientName: record.recipientName,
    lookupVerified: record.lookupVerified,
    status: record.status,
    approvalState: record.approvalState,
    errorCode: record.errorCode,
    bankReference: record.bankReference,
    requestedByUserId: record.requestedByUserId,
    attentionReason: record.attentionReason,
    nextCheckAt: record.nextCheckAt?.toISOString(),
    submittedAt: record.submittedAt?.toISOString(),
    completedAt: record.completedAt?.toISOString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    ...(record.orderId && { orderId: record.orderId }),
    ...(record.claimId && { claimId: record.claimId }),
  };
}

/** ASCII, at most 25 characters (PayOS transfer content). */
export function payoutDescription(refundTransactionId: string): string {
  return `MEMORA HOAN ${refundTransactionId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function payoutFingerprint(refundTransactionId: string, managerId: string) {
  return createHash('sha256')
    .update(
      JSON.stringify({ refundTransactionId, requestedByUserId: managerId }),
    )
    .digest('hex');
}

function uuid(value: string | undefined, label: string): string {
  if (!value || !isUUID(value))
    throw new BadRequestException(`${label} must be a UUID`);
  return value.toLowerCase();
}

/**
 * C3 (WP10): one Manager approves and sends a refund through PayOS Payout from MEMORA's payout
 * account (MEMORA pays the fee). SUCCEEDED settles the refund like `confirm-settlement`; any
 * failure returns it to the manual path. Never creates a replacement payout automatically.
 */
@Injectable()
export class RefundPayoutUseCases {
  private readonly logger = new Logger(RefundPayoutUseCases.name);

  constructor(
    @Inject(REFUND_PAYOUT_REPOSITORY)
    private readonly repository: RefundPayoutRepository,
    @Inject(PAYOUT_GATEWAY) private readonly payouts: PayoutGateway,
    @Inject(BANK_DIRECTORY) private readonly banks: BankDirectory,
    @Inject(ACCOUNT_NAME_LOOKUP) private readonly lookup: AccountNameLookup,
    @Inject(OPERATIONS_CLAIM_ACCESS)
    private readonly claims: OperationsClaimAccess,
    private readonly destinations: RefundDestinationsUseCases,
    private readonly verifications: AccountLookupVerifications,
  ) {}

  async preview(
    request: PreviewRefundPayoutRequest,
  ): Promise<RefundPayoutPreview> {
    requireUserActor(parseVerifiedActor(request.actor));
    const refundId = uuid(request.refundTransactionId, 'Refund transaction id');
    const refund = await this.repository.findRefund(refundId);
    const latest = await this.repository.findLatestPayout(refundId);
    const ledger = await this.repository.readLedger(refund.scope, refund.id);
    const refundable = Math.max(
      0,
      ledger.collected - ledger.refunded - ledger.inFlight,
    );
    const status = this.lookup.status();
    let lookup: RefundPayoutLookup = {
      mode: status.mode,
      ...(status.mode === 'REQUIRED' && { provider: status.provider }),
    };
    const blockers = await this.refundBlockers(refund, latest);
    if (refund.amount > refundable) blockers.push('REFUND_EXCEEDS_COLLECTED');
    if (status.mode === 'MISCONFIGURED')
      blockers.push('ACCOUNT_LOOKUP_MISCONFIGURED');
    const result = (extra: Partial<RefundPayoutPreview> = {}) => ({
      refundTransactionId: refund.id,
      refundStatus: refund.status,
      amount: refund.amount,
      currency: refund.currency,
      payoutEnabled: this.payouts.enabled,
      refundableAmount: refundable,
      ...(latest && { latestPayout: toRefundPayoutView(latest) }),
      ...extra,
      lookup,
      blockers,
      canSubmit: blockers.length === 0,
    });
    // External reads (PayOS, VietQR, lookup) only when nothing else blocks the payout.
    if (blockers.length) return result();
    const banks = await this.banks.getBanks();
    if (!banks) {
      blockers.push('BANK_DIRECTORY_UNAVAILABLE');
      return result();
    }
    const choice = await this.destinations.chooseForRefund(refund, banks);
    if (!choice.ok) {
      blockers.push(choice.code);
      return result();
    }
    const { payer } = choice.candidate;
    const destination: RefundPayoutDestination = {
      sourceTransactionId: choice.candidate.sourceTransactionId,
      selection: choice.selection,
      bankBin: payer.bin,
      bankName: payer.bankName,
      accountLast4: accountLast4(payer.accountNumber),
      payerName: payer.accountName,
      confirmationNote: refund.destination?.confirmationNote,
    };
    if (status.mode === 'REQUIRED') {
      if (!banks.find((bank) => bank.bin === payer.bin)?.lookupSupported) {
        blockers.push('ACCOUNT_LOOKUP_UNSUPPORTED_BANK');
      } else {
        try {
          const verified = await this.verifications.verify(
            refund.id,
            payer.bin,
            payer.accountNumber,
          );
          const matches = namesMatch(verified.accountName, payer.accountName);
          lookup = {
            ...lookup,
            verificationId: verified.verificationId,
            accountName: verified.accountName,
            nameMatches: matches,
            expiresAt: verified.expiresAt.toISOString(),
          };
          if (!matches)
            blockers.push(
              payer.accountName
                ? 'ACCOUNT_NAME_MISMATCH'
                : 'PAYER_NAME_MISSING',
            );
        } catch (error: unknown) {
          lookup = {
            ...lookup,
            errorCode:
              error instanceof AccountLookupError
                ? error.code
                : 'LOOKUP_FAILED',
          };
          blockers.push('ACCOUNT_LOOKUP_FAILED');
        }
      }
    }
    const payoutRequest: PayoutRequest = {
      referenceId: 'preview',
      amount: refund.amount,
      description: payoutDescription(refund.id),
      toBin: payer.bin,
      toAccountNumber: payer.accountNumber,
    };
    const [balance, fee] = await Promise.all([
      this.payouts.balance().then(
        (value) => value,
        () => undefined,
      ),
      this.payouts.estimateFee(payoutRequest).then(
        (estimatedFee) => ({ estimatedFee }),
        () => ({ errorCode: 'FEE_ESTIMATE_UNAVAILABLE' }),
      ),
    ]);
    if (!balance) blockers.push('PAYOUT_BALANCE_UNAVAILABLE');
    else if (balance.balance < refund.amount)
      blockers.push('PAYOUT_BALANCE_INSUFFICIENT');
    return result({
      destination,
      fee,
      ...(balance && {
        balance: {
          balance: balance.balance,
          currency: balance.currency,
          sufficient: balance.balance >= refund.amount,
        },
      }),
    });
  }

  async create(request: CreateRefundPayoutRequest): Promise<RefundPayoutView> {
    const managerId = requireUserActor(
      parseVerifiedActor(request.actor),
    ).userId;
    const refundId = uuid(request.refundTransactionId, 'Refund transaction id');
    const requestId = uuid(request.requestId, 'Request id');
    const verificationId = request.lookupVerificationId?.trim()
      ? uuid(request.lookupVerificationId.trim(), 'Lookup verification id')
      : undefined;
    const fingerprint = payoutFingerprint(refundId, managerId);
    const replay = await this.repository.findByIdempotencyKey(requestId);
    if (replay) return this.replay(replay, fingerprint);

    const refund = await this.repository.findRefund(refundId);
    const latest = await this.repository.findLatestPayout(refundId);
    const [blocker] = await this.refundBlockers(refund, latest);
    if (blocker) throw new ConflictException(blocker);
    const banks = await this.banks.getBanks();
    if (!banks)
      throw new ServiceUnavailableException('BANK_DIRECTORY_UNAVAILABLE');
    // Destination read again from PayOS now; a client never sends an account number.
    const choice = await this.destinations.chooseForRefund(refund, banks);
    if (!choice.ok) throw new ConflictException(choice.code);
    const { payer } = choice.candidate;
    const verifiedName = this.verifications.require(verificationId, {
      refundTransactionId: refundId,
      bin: payer.bin,
      accountNumber: payer.accountNumber,
      payerName: payer.accountName,
    });
    const balance = await this.payouts.balance().catch(() => {
      throw new ServiceUnavailableException('PAYOUT_BALANCE_UNAVAILABLE');
    });
    if (!(balance.balance >= refund.amount))
      throw new ConflictException('PAYOUT_BALANCE_INSUFFICIENT');

    const id = randomUUID();
    const payoutRequest: PayoutRequest = {
      referenceId: `mr_${id.replace(/-/g, '')}`,
      amount: refund.amount,
      description: payoutDescription(refundId),
      toBin: payer.bin,
      toAccountNumber: payer.accountNumber,
    };
    const estimatedFee = await this.payouts
      .estimateFee(payoutRequest)
      .catch(() => undefined);
    const begun = await this.repository.begin({
      id,
      refundTransactionId: refundId,
      sourceTransactionId: choice.candidate.sourceTransactionId,
      referenceId: payoutRequest.referenceId,
      idempotencyKey: requestId,
      requestFingerprint: fingerprint,
      amount: refund.amount,
      currency: refund.currency,
      estimatedFee,
      toBin: payer.bin,
      accountLast4: accountLast4(payer.accountNumber),
      recipientName: verifiedName ?? payer.accountName,
      lookupVerified: verifiedName !== undefined,
      requestedByUserId: managerId,
      nextCheckAt: new Date(Date.now() + SUBMITTING_GRACE_MS),
    });
    if ('existing' in begun) return this.replay(begun.existing, fingerprint);

    let update: PayoutUpdate;
    try {
      const snapshot = await this.payouts.create(payoutRequest, requestId);
      update = mapPayoutSnapshot(payoutRequest, snapshot);
    } catch (error: unknown) {
      // A rejection is final (nothing was created); anything else may have moved money.
      update =
        error instanceof PayoutRejectedError
          ? { status: 'FAILED', errorCode: error.code }
          : { status: 'UNKNOWN', errorCode: 'PAYOS_NO_ANSWER' };
      this.logger.warn({
        event: 'refund_payout_create_unconfirmed',
        payoutId: id,
        refundTransactionId: refundId,
        outcome: update.status,
      });
    }
    const now = new Date();
    const saved = await this.repository.apply(id, update, {
      now,
      nextCheckAt: new Date(now.getTime() + RECONCILE_TICK_MS),
      countCheck: false,
    });
    return toRefundPayoutView(saved);
  }

  /**
   * payout-wallet-and-reconcile: the PayOS payout wallet, read only. Not configured answers
   * configured: false without a balance; PayOS unavailable is 503. Never the full account number.
   */
  async walletBalance(
    request: GetPayoutWalletBalanceRequest,
  ): Promise<PayoutWalletBalance> {
    requireUserActor(parseVerifiedActor(request.actor));
    const checkedAt = new Date().toISOString();
    const { configured, enabled } = this.payouts;
    if (!configured) return { configured, enabled, checkedAt };
    const balance = await this.payouts.balance().catch(() => {
      throw new ServiceUnavailableException('PAYOUT_BALANCE_UNAVAILABLE');
    });
    return {
      configured,
      enabled,
      balance: balance.balance,
      currency: balance.currency,
      ...(balance.accountName && { accountName: balance.accountName }),
      ...(balance.accountLast4 && { accountLast4: balance.accountLast4 }),
      checkedAt,
    };
  }

  /**
   * payout-wallet-and-reconcile: payouts to reconcile, oldest first (default: the unresolved
   * ones). Read only: each row is checked with RefreshRefundPayout, never sent again from here.
   */
  async listPayouts(
    request: ListRefundPayoutsRequest,
  ): Promise<ListRefundPayoutsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const statuses = request.statuses?.length
      ? [...new Set(request.statuses)]
      : [...UNRESOLVED_PAYOUT_STATUSES];
    const { page, limit } = request;
    if (
      statuses.some(
        (status) =>
          !(REFUND_PAYOUT_LIST_STATUSES as readonly string[]).includes(status),
      ) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > REFUND_PAYOUT_LIST_MAX_LIMIT
    )
      throw new BadRequestException('Invalid payout filters');
    const [result, unresolvedCount, banks] = await Promise.all([
      this.repository.listPayouts(statuses, (page - 1) * limit, limit),
      this.repository.countPayouts(UNRESOLVED_PAYOUT_STATUSES),
      // Best effort: the bank short name only labels the row.
      this.banks.getBanks().catch(() => undefined),
    ]);
    return {
      items: result.items.map((record) => {
        const bank = banks?.find(({ bin }) => bin === record.toBin);
        return {
          ...toRefundPayoutView(record),
          ...(bank && { bankName: bank.shortName || bank.name }),
        };
      }),
      page,
      limit,
      total: result.total,
      unresolvedCount,
    };
  }

  /** Manager refresh: read the payout from PayOS now and apply it. */
  async refresh(
    request: RefreshRefundPayoutRequest,
  ): Promise<RefundPayoutView> {
    requireUserActor(parseVerifiedActor(request.actor));
    const id = uuid(request.payoutId, 'Payout id');
    const payout = await this.repository.findPayout(id);
    if (!payout) throw new NotFoundException('Payout not found');
    if (!this.payouts.configured)
      throw new ConflictException('PAYOUT_NOT_CONFIGURED');
    let snapshot: PayoutSnapshot | undefined;
    try {
      snapshot = await this.fetch(payout);
    } catch {
      throw new ServiceUnavailableException(
        'PayOS payout status is unavailable',
      );
    }
    // Never create a replacement: reconcile in the PayOS dashboard instead.
    if (!snapshot) throw new ConflictException('PAYOUT_NOT_FOUND_AT_PROVIDER');
    const now = new Date();
    const schedule = reconcileSchedule(
      payout.submittedAt ?? payout.createdAt,
      now,
    );
    const saved = await this.repository.apply(
      id,
      mapPayoutSnapshot(payout, snapshot),
      {
        now,
        nextCheckAt: schedule.stop ? now : schedule.nextCheckAt,
        countCheck: true,
      },
    );
    return toRefundPayoutView(saved);
  }

  /** Worker pass: reconcile due PROCESSING/UNKNOWN (and lost SUBMITTING) payouts. */
  async reconcileDue(now = new Date()): Promise<number> {
    if (!this.payouts.configured) return 0;
    const due = await this.repository.claimDue(
      now,
      RECONCILE_BATCH,
      new Date(now.getTime() + RECONCILE_TICK_MS),
    );
    for (const payout of due) {
      try {
        await this.reconcileOne(payout, now);
      } catch (error: unknown) {
        this.logger.warn({
          event: 'refund_payout_reconcile_failed',
          payoutId: payout.id,
          errorType: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    }
    return due.length;
  }

  private async reconcileOne(payout: RefundPayoutRecord, now: Date) {
    const schedule = reconcileSchedule(
      payout.submittedAt ?? payout.createdAt,
      now,
    );
    const nextCheckAt = schedule.stop ? now : schedule.nextCheckAt;
    let snapshot: PayoutSnapshot | undefined;
    try {
      snapshot = await this.fetch(payout);
    } catch {
      snapshot = undefined;
    }
    let status = payout.status;
    if (snapshot) {
      const saved = await this.repository.apply(
        payout.id,
        mapPayoutSnapshot(payout, snapshot),
        { now, nextCheckAt, countCheck: true },
      );
      status = saved.status;
    } else {
      await this.repository.reschedule(payout.id, { now, nextCheckAt });
    }
    if (!schedule.stop || !isUnresolvedPayout(status)) return;
    const stopped = await this.repository.stopReconcile(payout.id, now);
    if (stopped)
      // Commerce has no notification channel: the Manager sees attentionReason
      // RECONCILE_TIMEOUT on the payout (preview, refresh) and this warning is logged.
      this.logger.warn({
        event: 'refund_payout_needs_manager',
        payoutId: payout.id,
        refundTransactionId: payout.refundTransactionId,
        status: stopped.status,
        attentionReason: stopped.attentionReason,
      });
  }

  private fetch(payout: RefundPayoutRecord) {
    return payout.providerPayoutId
      ? this.payouts.get(payout.providerPayoutId)
      : this.payouts.findByReference(payout.referenceId);
  }

  private replay(record: RefundPayoutRecord, fingerprint: string) {
    if (record.requestFingerprint !== fingerprint)
      throw new ConflictException('PAYOUT_REQUEST_ID_REUSED');
    return toRefundPayoutView(record);
  }

  /** Reasons, in priority order, why this refund cannot be paid out now. */
  private async refundBlockers(
    refund: PayoutRefund,
    latest: RefundPayoutRecord | undefined,
  ): Promise<string[]> {
    if (!this.payouts.enabled) return ['PAYOUT_DISABLED'];
    if (latest && isUnresolvedPayout(latest.status))
      return ['PAYOUT_UNRESOLVED'];
    if (latest?.status === 'SUCCEEDED') return ['REFUND_ALREADY_PAID_OUT'];
    if (refund.status !== 'PENDING') return ['REFUND_NOT_PENDING'];
    if (refund.manualSettlementStarted)
      return ['MANUAL_SETTLEMENT_IN_PROGRESS'];
    if (
      refund.currency !== 'VND' ||
      !Number.isSafeInteger(refund.amount) ||
      refund.amount < 1
    )
      return ['REFUND_AMOUNT_NOT_PAYABLE'];
    try {
      await requireRefundAuthorization(this.claims, refund.target, refund.id);
    } catch (error: unknown) {
      if (error instanceof ConflictException) return ['REFUND_NOT_AUTHORIZED'];
      throw error;
    }
    return [];
  }
}
