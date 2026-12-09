import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  RecordStoreCashPaymentRequest,
  StoreCashPaymentResponse,
} from '@app/contracts';
import {
  STORE_CASH_PAYMENT_REPOSITORY,
  type StoreCashPaymentRepository,
} from './store-cash-payment.repository';

const MAX_NOTE = 500;
/** D6 (2026-12-09): store cash collection is switched off; PayOS only. Flip to re-enable. */
const STORE_CASH_ENABLED = false;

/**
 * G10.2 (BM04 F-06, MF03-BR05). Store staff records cash for the final balance of an All-NONE
 * PICKUP order. The Gateway checks ORDER_MANAGE_OPERATIONS; the rules live in the repository
 * transaction because they depend on the locked order.
 */
@Injectable()
export class RecordStoreCashPaymentUseCase {
  constructor(
    @Inject(STORE_CASH_PAYMENT_REPOSITORY)
    private readonly repository: StoreCashPaymentRepository,
  ) {}

  async execute(
    request: RecordStoreCashPaymentRequest,
  ): Promise<StoreCashPaymentResponse> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const note = request.note?.trim();
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId, '4') ||
      !Number.isSafeInteger(request.amount) ||
      request.amount <= 0 ||
      (note !== undefined && (note === '' || note.length > MAX_NOTE))
    ) {
      throw new BadRequestException('Invalid cash payment request');
    }
    if (!STORE_CASH_ENABLED) {
      throw new ConflictException('CASH_NOT_ALLOWED');
    }
    return this.repository.record({
      orderId: request.orderId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      amount: request.amount,
      note,
      recordedByUserId: userId,
    });
  }
}
