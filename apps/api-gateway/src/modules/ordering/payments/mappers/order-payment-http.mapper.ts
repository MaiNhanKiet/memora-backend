import { toSafeInt64 } from '@app/common';
import type { DepositPayment, OrderPayment } from '@app/contracts';
import type { DepositDto, OrderPaymentDto } from '../dto/order-payment.dto';

export function toOrderPaymentDto(payment: OrderPayment): OrderPaymentDto {
  return {
    paymentId: payment.paymentId,
    paymentType: payment.paymentType,
    amountVnd: toSafeInt64(payment.amountVnd),
    status: payment.status,
    requestCode: payment.requestCode ?? null,
    expiresAt: payment.expiresAt ?? null,
    paidAt: payment.paidAt ?? null,
    createdAt: payment.createdAt,
  };
}

export function toDepositDto({
  payment,
  qrCode,
  checkoutUrl,
}: DepositPayment): DepositDto {
  return {
    payment: toOrderPaymentDto(payment),
    qrCode: qrCode ?? null,
    checkoutUrl: checkoutUrl ?? null,
  };
}
