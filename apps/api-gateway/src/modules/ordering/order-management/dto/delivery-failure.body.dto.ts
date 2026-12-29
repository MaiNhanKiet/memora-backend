import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  DELIVERY_FAILURE_ACTIONS,
  FAULT_PARTIES,
  ORDER_LIMITS,
  type DeliveryFailureAction,
  type FaultParty,
} from '@app/contracts';

export class ResolveDeliveryFailureBodyDto {
  @ApiProperty({
    enum: DELIVERY_FAILURE_ACTIONS,
    description:
      'REDELIVER: the rings are fine and are delivered once more. REWORK: a Jeweler works on them first. Of a lost parcel only REWORK: all rings are made again from new parts.',
  })
  @IsIn(DELIVERY_FAILURE_ACTIONS)
  action!: DeliveryFailureAction;

  @ApiProperty({
    enum: FAULT_PARTIES,
    description:
      'The final word: it replaces what the delivery says until now. After too many failures by the customer the rings are only collected. A lost parcel is the fault of MEMORA.',
  })
  @IsIn(FAULT_PARTIES)
  faultParty!: FaultParty;

  @ApiProperty({
    maxLength: ORDER_LIMITS.REASON_LENGTH,
    example: 'Đã kiểm tra, nhẫn đúng với đơn',
    description: 'Only the shop reads it',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  note!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    isArray: true,
    description:
      'Only with REWORK: the rings to work on. Needed when the order has more than one, and not when the parcel is lost.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ORDER_LIMITS.RINGS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ringItemIds?: string[];
}
