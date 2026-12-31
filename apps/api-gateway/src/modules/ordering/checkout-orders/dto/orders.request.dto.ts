import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  FULFILLMENT_METHODS,
  ORDER_LIMITS,
  ORDER_STATUSES,
  RECIPIENT_PHONE_PATTERN,
  type FulfillmentMethod,
  type OrderStatus,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { OpenDepositBodyDto } from '../../payments/dto/order-payment.dto';

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class DeliveryAddressBodyDto {
  @ApiProperty({
    example: '1 Lê Lợi, Phường Sài Gòn, TP. Hồ Chí Minh',
    maxLength: ORDER_LIMITS.ADDRESS_LENGTH,
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.ADDRESS_LENGTH)
  address!: string;

  @ApiProperty({ example: 10.7731 })
  @IsNumber()
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 106.7031 })
  @IsNumber()
  @IsLongitude()
  lng!: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Gọi trước khi đến',
    maxLength: ORDER_LIMITS.NOTE_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(ORDER_LIMITS.NOTE_LENGTH)
  note?: string | null;
}

class FulfillmentBodyDto {
  @ApiProperty({ enum: FULFILLMENT_METHODS })
  @IsIn(FULFILLMENT_METHODS)
  fulfillmentMethod!: FulfillmentMethod;

  @ApiPropertyOptional({
    type: DeliveryAddressBodyDto,
    nullable: true,
    description: 'Required with DELIVERY, refused with STORE_PICKUP',
  })
  @ValidateIf(
    ({ fulfillmentMethod, deliveryAddress }: FulfillmentBodyDto) =>
      fulfillmentMethod === 'DELIVERY' || (deliveryAddress ?? null) !== null,
  )
  @IsObject()
  @ValidateNested()
  @Type(() => DeliveryAddressBodyDto)
  deliveryAddress?: DeliveryAddressBodyDto | null;
}

export class PreviewOrderBodyDto extends FulfillmentBodyDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: ORDER_LIMITS.ITEMS,
    description: '`itemId` of the cart',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ORDER_LIMITS.ITEMS)
  @IsUUID(undefined, { each: true })
  itemIds!: string[];
}

class RecipientBodyDto {
  @ApiProperty({ example: 'Lan Anh', maxLength: ORDER_LIMITS.NAME_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.NAME_LENGTH)
  recipientName!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '0901234567',
    description:
      'Optional; the shipper calls it. Vietnamese. Spaces, dots and dashes are dropped.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\s.-]/g, '') || null : value,
  )
  @IsOptional()
  @IsString()
  @Matches(RECIPIENT_PHONE_PATTERN, {
    message: '$property must be a Vietnamese phone number',
  })
  recipientPhone?: string | null;
}

export class PlaceOrderBodyDto extends IntersectionType(
  PreviewOrderBodyDto,
  RecipientBodyDto,
  OpenDepositBodyDto,
) {
  @ApiProperty({
    example: 1420000,
    description: '`amounts.totalVnd` the customer saw in the preview',
  })
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  expectedTotalVnd!: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Of the preview. Required when a ring has an engraving.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  engravingToken?: string | null;

  @ApiPropertyOptional({
    description:
      'The customer looked at the engravings and agrees: they cannot change after the deposit',
  })
  @IsOptional()
  @IsBoolean()
  engravingConfirmed?: boolean;

  @ApiPropertyOptional({
    description:
      'The customer agrees to come to the store for the fingerprint. Required when the preview says `needsStoreVisit`.',
  })
  @IsOptional()
  @IsBoolean()
  storeVisitAccepted?: boolean;

  @ApiPropertyOptional({
    example: 60,
    description:
      '`unclaimedOrderDays` of the preview, once the customer agreed to it. Always required: without it, or with another number, the answer is `ORDER_TERMS_NOT_ACCEPTED`.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  acceptedUnclaimedDays?: number;
}

export class ChangeFulfillmentBodyDto extends IntersectionType(
  FulfillmentBodyDto,
  RecipientBodyDto,
) {}

export class CancelOrderBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Mình đổi ý',
    maxLength: ORDER_LIMITS.REASON_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  reason?: string | null;
}

export class ListOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;
}
