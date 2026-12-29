import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  DELIVERY_REQUEST_LIMITS,
  DELIVERY_REQUEST_STATES,
  DELIVERY_REQUEST_TYPES,
  DELIVERY_SHIFTS,
  type DeliveryRequestState,
  type DeliveryRequestType,
  type DeliveryShift,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { DeliveryAddressBodyDto } from '../../../ordering/checkout-orders/dto/orders.request.dto';

const { DECIDED, NOTE_LENGTH } = DELIVERY_REQUEST_LIMITS;

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class OwnDeliveryRequestParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;
}

export class DeliveryRequestParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;
}

export class CreateDeliveryRequestBodyDto {
  @ApiProperty({
    enum: DELIVERY_REQUEST_TYPES,
    description:
      'SAME_DAY: the rings of a later booking already this afternoon. SUPPORT: no free day suits, or the address is too far for the fees.',
  })
  @IsIn(DELIVERY_REQUEST_TYPES)
  requestType!: DeliveryRequestType;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    example: 'Tôi chỉ có nhà sau 18 giờ',
    description: 'Needed for SUPPORT',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  customerNote?: string | null;

  @ApiPropertyOptional({
    type: DeliveryAddressBodyDto,
    nullable: true,
    description:
      'SUPPORT, while the balance is not paid: an address beyond the last fee. The order keeps its own until the customer accepts a proposal.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryAddressBodyDto)
  deliveryAddress?: DeliveryAddressBodyDto | null;
}

export class RespondDeliveryProposalBodyDto {
  @ApiProperty()
  @IsBoolean()
  accept!: boolean;
}

export class ListDeliveryRequestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DELIVERY_REQUEST_TYPES })
  @IsOptional()
  @IsIn(DELIVERY_REQUEST_TYPES)
  requestType?: DeliveryRequestType;

  @ApiPropertyOptional({ enum: DELIVERY_REQUEST_STATES })
  @IsOptional()
  @IsIn(DELIVERY_REQUEST_STATES)
  status?: DeliveryRequestState;
}

export class ProposeDeliveryBodyDto {
  @ApiProperty({ format: 'date', example: '2027-01-15' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  deliveryDate!: string;

  @ApiProperty({ enum: DELIVERY_SHIFTS })
  @IsIn(DELIVERY_SHIFTS)
  shift!: DeliveryShift;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 90000,
    minimum: 0,
    description:
      'Needed when the request has an address of its own, refused when the balance is paid. Without it: the fee of the order.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  feeVnd?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'The customer reads it',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string | null;
}

export class RejectDeliveryRequestBodyDto {
  @ApiProperty({
    maxLength: NOTE_LENGTH,
    example: 'Cửa hàng chưa giao tới khu vực này',
    description: 'The customer reads it',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  replyNote!: string;
}

export class DecideSameDayBodyDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: DECIDED,
    description:
      'The `requestId` of those that come this afternoon. Every other request of today is declined.',
  })
  @IsArray()
  @ArrayMaxSize(DECIDED)
  @IsUUID(undefined, { each: true })
  approve!: string[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: NOTE_LENGTH,
    description: 'For those that are declined; needed when there is one',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  replyNote?: string | null;
}
