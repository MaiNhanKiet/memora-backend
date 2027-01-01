import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ISSUED_PART_ACTIONS,
  ORDER_LIMITS,
  type IssuedPartAction,
} from '@app/contracts';

export const MAX_ISSUED_PARTS = 500;

export class IssuedPartBodyDto {
  @ApiProperty({ format: 'uuid', description: 'Of a part a Jeweler has' })
  @IsUUID()
  allocationId!: string;

  @ApiProperty({
    enum: ISSUED_PART_ACTIONS,
    description: 'RETURN: back in its lot. SCRAP: broken or used up.',
  })
  @IsIn(ISSUED_PART_ACTIONS)
  action!: IssuedPartAction;
}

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
      'The customer agreed to get less than everything that can go back. Required then, and kept in the events of the order. Not needed to keep the deposit after `depositKeepableFrom`.',
  })
  @IsOptional()
  @IsBoolean()
  customerAgreed?: boolean;

  @ApiPropertyOptional({
    type: [IssuedPartBodyDto],
    description:
      'What happens to each part a Jeweler has: every `allocations` of the order that is ISSUED, and no other. Leave it out when there is none.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ISSUED_PARTS)
  @ArrayUnique((part: IssuedPartBodyDto) => part?.allocationId)
  @ValidateNested({ each: true })
  @Type(() => IssuedPartBodyDto)
  issuedParts?: IssuedPartBodyDto[];
}
