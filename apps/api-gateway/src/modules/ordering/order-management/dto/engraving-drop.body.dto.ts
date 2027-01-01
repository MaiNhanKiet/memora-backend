import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ORDER_LIMITS } from '@app/contracts';

export class DropOrderEngravingBodyDto {
  @ApiProperty({
    example: 'Vân tay quá mờ, đã thử ba lần',
    maxLength: ORDER_LIMITS.REASON_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  reason!: string;

  @ApiProperty({
    description: 'The customer agreed to a ring without this engraving',
  })
  @IsBoolean()
  customerAgreed!: boolean;
}
