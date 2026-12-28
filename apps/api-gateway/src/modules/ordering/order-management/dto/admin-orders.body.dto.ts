import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ORDER_LIMITS } from '@app/contracts';

export class CancelAdminOrderBodyDto {
  @ApiProperty({
    example: 'Khách đổi ý, đã gọi điện xác nhận',
    maxLength: ORDER_LIMITS.REASON_LENGTH,
    description: 'The customer reads it',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  reason!: string;

  @ApiProperty({
    example: 690000,
    minimum: 0,
    description: 'At most what was paid and not given back. 0 for no refund.',
  })
  @IsInt()
  @Min(0)
  refundAmountVnd!: number;

  @ApiPropertyOptional({
    description:
      'The customer agreed to get less than everything that can go back. Required then, and kept in the events of the order.',
  })
  @IsOptional()
  @IsBoolean()
  customerAgreed?: boolean;
}
