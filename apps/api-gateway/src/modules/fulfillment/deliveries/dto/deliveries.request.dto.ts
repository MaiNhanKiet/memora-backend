import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  DELIVERY_STATES,
  FAULT_PARTIES,
  PARCEL_CONDITIONS,
  STAFF_DELIVERY_LIMITS,
  type DeliveryState,
  type FaultParty,
  type ParcelCondition,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

const { NOTE_LENGTH, REASON_LENGTH, SEARCH_LENGTH } = STAFF_DELIVERY_LIMITS;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ListDeliveriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DELIVERY_STATES })
  @IsOptional()
  @IsIn(DELIVERY_STATES)
  status?: DeliveryState;

  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-11',
    description: 'The first delivery day',
  })
  @IsOptional()
  @Matches(DAY)
  from?: string;

  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-17',
    description: 'The last delivery day, included',
  })
  @IsOptional()
  @Matches(DAY)
  to?: string;

  @ApiPropertyOptional({
    example: '0901234567',
    maxLength: SEARCH_LENGTH,
    description: 'A part of the order code, or of the recipient or the phone',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_LENGTH)
  search?: string;
}

export class DeliveryParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  deliveryId!: string;
}

export class CancelDeliveryBodyDto {
  @ApiProperty({
    maxLength: REASON_LENGTH,
    example: 'Đường ngập, không giao được trong ngày',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(REASON_LENGTH)
  reason!: string;
}

export class ReturnIntactDeliveryBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'Only the shop reads it.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string | null;
}

export class ReturnDeliveryBodyDto {
  @ApiProperty({
    enum: PARCEL_CONDITIONS,
    description: 'LOST: the rings do not come back; needs a `note`',
  })
  @IsIn(PARCEL_CONDITIONS)
  condition!: ParcelCondition;

  @ApiPropertyOptional({
    enum: FAULT_PARTIES,
    nullable: true,
    description:
      'Needed while `faultParty` of the delivery is `null`; otherwise it corrects it. LOST is always MEMORA: leave it out.',
  })
  @IsOptional()
  @IsIn(FAULT_PARTIES)
  faultParty?: FaultParty | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'Only the shop reads it. Needed for LOST.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string | null;
}
