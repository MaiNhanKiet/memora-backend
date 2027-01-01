import { ApiProperty } from '@nestjs/swagger';
import { MaxLength } from 'class-validator';
import {
  ORDER_LIMITS,
  ORDER_PAYMENT_STATUSES,
  ORDER_PAYMENT_TYPES,
  type OrderPaymentStatus,
  type OrderPaymentType,
} from '@app/contracts';
import { IsPaymentRedirectUrl } from '../payment-redirect-url';

const REDIRECT_RULE =
  'An http(s) address, or an app address (memora://...) that is in MOBILE_REDIRECT_URIS';

export class OpenDepositBodyDto {
  @ApiProperty({
    example: 'https://memora.vn/orders/done',
    description: `Where PayOS sends the customer after paying. ${REDIRECT_RULE}`,
  })
  @IsPaymentRedirectUrl()
  @MaxLength(ORDER_LIMITS.URL_LENGTH)
  returnUrl!: string;

  @ApiProperty({
    example: 'https://memora.vn/orders/back',
    description: `Where PayOS sends the customer who gives up. ${REDIRECT_RULE}`,
  })
  @IsPaymentRedirectUrl()
  @MaxLength(ORDER_LIMITS.URL_LENGTH)
  cancelUrl!: string;
}

export class OrderPaymentDto {
  @ApiProperty({ format: 'uuid' })
  paymentId!: string;

  @ApiProperty({ enum: ORDER_PAYMENT_TYPES })
  paymentType!: OrderPaymentType;

  @ApiProperty({ example: 690000 })
  amountVnd!: number;

  @ApiProperty({ enum: ORDER_PAYMENT_STATUSES })
  status!: OrderPaymentStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '1798478679785771',
    description: '`orderCode` at PayOS. Null: not paid through PayOS.',
  })
  requestCode!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Until when it can be paid',
  })
  expiresAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  paidAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** The QR of a deposit or of a balance. */
export class DepositDto {
  @ApiProperty({ type: OrderPaymentDto })
  payment!: OrderPaymentDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Text of the VietQR, to draw as a QR code. Null: only `checkoutUrl` is known, or there is no link yet.',
  })
  qrCode!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'https://pay.payos.vn/web/124c33293c43417ab7879e14c8d9eb18',
    description:
      'Page of PayOS. Null: PayOS did not answer; the order stands, ask with `POST /orders/:orderId/payments`.',
  })
  checkoutUrl!: string | null;
}
