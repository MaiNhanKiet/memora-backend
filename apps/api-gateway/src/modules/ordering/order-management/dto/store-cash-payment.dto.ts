import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class RecordStoreCashPaymentDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Idempotency key and payment transaction id',
  })
  @IsUUID('4')
  requestId!: string;

  @ApiProperty({
    minimum: 1,
    description: 'VND received. Must equal the outstanding final balance.',
  })
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note?: string;
}

export class StoreCashPaymentDto {
  @ApiProperty({ format: 'uuid' })
  transactionId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'FULL_PAYMENT' })
  paymentStage!: string;

  @ApiProperty()
  amount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ enum: ['SUCCEEDED'] })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiProperty({ description: 'Always 0 after a successful cash payment' })
  amountDueAfter!: number;
}
