import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  CLAIM_COVERAGES,
  CLAIM_LIMITS,
  CLAIM_RESOLUTIONS,
  CLAIM_STATES,
  CLAIM_TRIAGE_ACTIONS,
  CLAIM_WAITS,
  CLAIM_WISHES,
  type ClaimCoverage,
  type ClaimResolution,
  type ClaimState,
  type ClaimTriageAction,
  type ClaimWait,
  type ClaimWish,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import {
  IssuedPartBodyDto,
  MAX_ISSUED_PARTS,
} from '../../../ordering/order-management/dto/admin-orders.body.dto';
import {
  ClaimAnswerBodyDto,
  ClaimPicturesBodyDto,
  Trim,
} from '../../claims/dto/claims.request.dto';

const {
  EXCHANGE_DAYS,
  METAL_GRAMS,
  NOTE_LENGTH,
  QUANTITY,
  RELATION_LENGTH,
  SEARCH_LENGTH,
  SERIAL_LENGTH,
  SERVICES,
  TEXT_LENGTH,
} = CLAIM_LIMITS;

/** Longer than a code with everything a person can put between its characters. */
const CODE_LENGTH = 50;

export class RingLookupQueryDto {
  @ApiProperty({
    maxLength: SERIAL_LENGTH,
    description: 'Engraved in the ring. Small letters work as well.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SERIAL_LENGTH)
  serialNo!: string;
}

export class SendRequesterCodeBodyDto {
  @ApiProperty({ example: 'lan@example.com', maxLength: 255 })
  @Trim()
  @IsEmail()
  @MaxLength(255)
  email!: string;
}

export class CounterRequesterBodyDto {
  @ApiProperty({
    description: '`challengeId` of `POST /admin/claims/requester-codes`',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeId!: string;

  @ApiProperty({
    example: '123456',
    minLength: 6,
    maxLength: 6,
    description: 'The person reads it from their email',
  })
  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit code' })
  code!: string;

  @ApiProperty({
    maxLength: 150,
    example: 'Trần Thị Lan',
    description: 'Used only for a new guest. A known person keeps their name.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fullName!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 20,
    example: '0901234567',
    description: 'Used only for a new guest, and saved as not verified',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string | null;
}

export class RingIntakeBodyDto {
  @ApiProperty({
    enum: [true],
    description: 'The number in the ring was compared with the one here',
  })
  @Equals(true)
  serialChecked!: boolean;

  @ApiProperty({
    maxLength: NOTE_LENGTH,
    example: 'Đai trầy nhẹ, đá chính lỏng',
    description: 'How the ring looks when the store takes it',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  receivedCondition!: string;
}

export class TakeRingBodyDto extends IntersectionType(
  RingIntakeBodyDto,
  ClaimPicturesBodyDto,
) {}

export class CreateCounterClaimBodyDto extends ClaimPicturesBodyDto {
  @ApiProperty({ maxLength: SERIAL_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SERIAL_LENGTH)
  serialNo!: string;

  @ApiProperty({ enum: CLAIM_WISHES })
  @IsIn(CLAIM_WISHES)
  requestedType!: ClaimWish;

  @ApiProperty({ maxLength: TEXT_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LENGTH)
  description!: string;

  @ApiProperty({ type: CounterRequesterBodyDto })
  @ValidateNested()
  @IsNotEmpty()
  @Type(() => CounterRequesterBodyDto)
  requester!: CounterRequesterBodyDto;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: RELATION_LENGTH,
    example: 'Được người mua tặng',
    description:
      'Needed when the person is not the buyer. Ignored for the buyer.',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(RELATION_LENGTH)
  relation?: string | null;

  @ApiPropertyOptional({
    type: RingIntakeBodyDto,
    nullable: true,
    description: 'When the store takes the ring at once',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => RingIntakeBodyDto)
  received?: RingIntakeBodyDto | null;
}

export class ListClaimsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CLAIM_STATES })
  @IsOptional()
  @IsIn(CLAIM_STATES)
  status?: ClaimState;

  @ApiPropertyOptional({
    maxLength: SEARCH_LENGTH,
    description:
      'Claim code, serial number, or name, phone or email of the person',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_LENGTH)
  search?: string;

  @ApiPropertyOptional({
    enum: CLAIM_WAITS,
    description:
      'OVERDUE: the store should have acted. MANAGER: only a Manager decides. STORE: it is the turn of the store.',
  })
  @IsOptional()
  @IsIn(CLAIM_WAITS)
  waiting?: ClaimWait;
}

export class TriageClaimBodyDto {
  @ApiProperty({
    enum: CLAIM_TRIAGE_ACTIONS,
    description:
      'ASK_INFO: more information. ASK_RING: bring the ring. REJECT: no, only without the ring in the store.',
  })
  @IsIn(CLAIM_TRIAGE_ACTIONS)
  action!: ClaimTriageAction;

  @ApiProperty({ maxLength: NOTE_LENGTH, description: 'The customer reads it' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  note!: string;
}

export class ProposedStoneBodyDto {
  @ApiProperty({ format: 'uuid', description: 'From `stones` of the claim' })
  @IsUUID()
  componentId!: string;

  @ApiProperty({ minimum: 1, maximum: QUANTITY })
  @IsInt()
  @Min(1)
  @Max(QUANTITY)
  quantity!: number;
}

export class ProposedServiceBodyDto {
  @ApiProperty({ format: 'uuid', description: 'From `services` of the claim' })
  @IsUUID()
  serviceId!: string;

  @ApiProperty({
    enum: CLAIM_COVERAGES,
    description: 'One of `coverages` of the service',
  })
  @IsIn(CLAIM_COVERAGES)
  coverageType!: ClaimCoverage;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: QUANTITY,
    default: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(QUANTITY)
  quantity?: number | null;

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

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 0.35,
    maximum: METAL_GRAMS,
    description: 'Metal added in the whole line, at most 3 decimals',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(METAL_GRAMS)
  metalGrams?: number | null;

  @ApiPropertyOptional({
    type: [ProposedStoneBodyDto],
    nullable: true,
    description: 'The same stones again, for the whole line',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(QUANTITY)
  @ValidateNested({ each: true })
  @Type(() => ProposedStoneBodyDto)
  stones?: ProposedStoneBodyDto[] | null;
}

export class ProposeResolutionBodyDto {
  @ApiProperty({
    enum: CLAIM_RESOLUTIONS,
    description:
      'One of `proposals` of the claim. RETURN_AS_IS: give the ring back without any work. EXCHANGE: make the same ring again; the old one is written off. REFUND: the ring stays here and the buyer gets money back. The last two need `claim.manage`, and all three the ring in the store.',
  })
  @IsIn(CLAIM_RESOLUTIONS)
  resolution!: ClaimResolution;

  @ApiProperty({ maxLength: NOTE_LENGTH, description: 'The customer reads it' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  note!: string;

  @ApiPropertyOptional({
    type: [ProposedServiceBodyDto],
    nullable: true,
    maxItems: SERVICES,
    description: 'Needed for REPAIR. Prices are never sent.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SERVICES)
  @ValidateNested({ each: true })
  @Type(() => ProposedServiceBodyDto)
  services?: ProposedServiceBodyDto[] | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'The customer stands at the counter and says yes at once. Only with the ring in the store, and for a REFUND only when the buyer sent the claim.',
  })
  @Transform(({ value }: { value: unknown }) => value ?? undefined)
  @IsOptional()
  @IsBoolean()
  customerAgreed?: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 12,
    minimum: 1,
    maximum: EXCHANGE_DAYS,
    description:
      'Needed for EXCHANGE and only there: working days to make the ring',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(EXCHANGE_DAYS)
  days?: number | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'Only for EXCHANGE and REFUND, with the ring taken in: the store lost it or broke it, and `note` says what happened. Needed when `exchangeNeedsStoreFault` or `refundOffer.needsStoreFault`, so always for a ring that is READY_FOR_HANDOVER.',
  })
  @Transform(({ value }: { value: unknown }) => value ?? undefined)
  @IsOptional()
  @IsBoolean()
  storeFault?: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 690000,
    minimum: 1,
    description:
      'Needed for REFUND and only there. At most `refundOffer.maxAmountVnd`. Never with `storeFault`: then `refundOffer.storeFaultAmountVnd` goes back.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountVnd?: number | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Only for REFUND: the payment of the order whose bank account gets the money. Absent: the last one that came in.',
  })
  @IsOptional()
  @IsUUID()
  sourcePaymentId?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'Only for REFUND: the ring cannot be repaired. Needed when `refundOffer.needsNotRepairable`.',
  })
  @Transform(({ value }: { value: unknown }) => value ?? undefined)
  @IsOptional()
  @IsBoolean()
  notRepairable?: boolean;
}

export class RecordAnswerBodyDto extends ClaimAnswerBodyDto {
  @ApiProperty({
    maxLength: NOTE_LENGTH,
    example: 'Khách đồng ý tại quầy',
    description: 'How the customer said it',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  note!: string;
}

export class EscalateClaimBodyDto {
  @ApiProperty({ maxLength: NOTE_LENGTH, description: 'For the Manager' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  reason!: string;
}

export class StopRepairBodyDto {
  @ApiProperty({
    maxLength: NOTE_LENGTH,
    example: 'Đai nứt sâu, không gia công tiếp được',
    description: 'For the staff. The customer reads the next proposal.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  reason!: string;

  @ApiPropertyOptional({
    type: [IssuedPartBodyDto],
    nullable: true,
    description:
      'Every one of `workOrder.issuedParts`, and no other. Leave it out when there is none.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ISSUED_PARTS)
  @ArrayUnique((part: IssuedPartBodyDto) => part?.allocationId)
  @ValidateNested({ each: true })
  @Type(() => IssuedPartBodyDto)
  issuedParts?: IssuedPartBodyDto[] | null;
}

export class CheckPickupCodeBodyDto {
  @ApiProperty({
    maxLength: CODE_LENGTH,
    example: '7K2M-9PABC-DEF23',
    description: 'Scanned or typed. Small letters and spaces work as well.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CODE_LENGTH)
  code!: string;
}

export class HandBackBodyDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: CODE_LENGTH,
    example: '7K2M-9PABC-DEF23',
    description:
      'The code of the customer. Needed for everything but a free service at the counter.',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(CODE_LENGTH)
  code?: string | null;

  @ApiProperty({
    enum: [true],
    description: 'The customer looked at the ring together with the staff',
  })
  @Equals(true)
  ringChecked!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: NOTE_LENGTH })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string | null;
}
