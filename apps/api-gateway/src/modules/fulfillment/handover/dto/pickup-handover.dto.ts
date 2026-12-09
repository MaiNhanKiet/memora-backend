import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DeliveryAppointmentDto,
  DeliveryChangeAddressDto,
  DeliveryChangeStatusDto,
  PickupAppointmentDto,
} from '../../appointments/dto/pickup-appointment.dto';
import { DeliveryRecipientDto } from '../../delivery/dto/delivery.dto';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreatePickupSessionDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  claimId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  expectedSessionId?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class PickupSessionScopeQueryDto {
  @ApiPropertyOptional({ enum: ['AFTER_SALES'] })
  @IsOptional()
  @IsIn(['AFTER_SALES'])
  scope?: 'AFTER_SALES';
}

export class ListPickupSessionsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderId!: string;
}

export class PickupSessionSummaryDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({
    description: 'CREATED, VERIFIED, COMPLETED, EXPIRED or CANCELLED',
  })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;

  @ApiProperty({
    description:
      'True when POST /admin/fulfillment/handover-sessions with this sessionId as expectedSessionId is accepted',
  })
  replaceable!: boolean;
}

export class PickupSessionSummaryListDto {
  @ApiProperty({ type: [PickupSessionSummaryDto], description: 'Newest first' })
  items!: PickupSessionSummaryDto[];
}

export class VerifyPickupRecipientDto {
  @ApiProperty({ description: 'One-time token read from the customer QR' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  qrToken!: string;
}

export class CompletePickupDto {
  @ApiProperty({
    type: 'array',
    minItems: 1,
    maxItems: 2,
    items: { type: 'string', format: 'uuid' },
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ringItemIds!: string[];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class PickupSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({
    description: 'Live QR available only to the signed-in order owner',
  })
  qrToken?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verificationExpiresAt?: string;
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Set for an AFTER_SALES_RETURN session of a claim (AFTER-024)',
  })
  claimId?: string;
}

export class HandoverRingVersionDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;
}

export class PickupSessionDetailDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({
    description: 'CREATED, VERIFIED, COMPLETED, EXPIRED or CANCELLED',
  })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verifiedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  verificationExpiresAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;

  @ApiProperty({ description: 'Whether the handover record was saved' })
  handoverRecorded!: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  handoverId?: string;

  @ApiProperty({ type: [HandoverRingVersionDto] })
  ringItems!: HandoverRingVersionDto[];
}

export class DeliveryProofDetailDto {
  @ApiPropertyOptional()
  actualRecipientName?: string;

  @ApiPropertyOptional()
  actualRecipientRelation?: string;

  @ApiPropertyOptional({
    type: DeliveryChangeAddressDto,
    description:
      'Effective delivery address and pin when the delivery was completed',
  })
  deliveredAddress?: DeliveryChangeAddressDto;
}

export class PickupReceiptDto {
  @ApiProperty({ format: 'uuid' })
  handoverId!: string;

  @ApiProperty({ format: 'date-time' })
  completedAt!: string;

  @ApiProperty({ enum: ['COMPLETED'] })
  orderStatus!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Set when a claim ring was handed back: the sales order is not changed',
  })
  claimId?: string;
}

export class PickupProgressDto {
  @ApiProperty()
  orderStatus!: string;
  @ApiProperty()
  handoverStatus!: string;
  @ApiPropertyOptional()
  benefitActivationStatus?: string;
  @ApiPropertyOptional({ type: PickupAppointmentDto })
  appointment?: PickupAppointmentDto;
  @ApiProperty({ type: [String] })
  availablePickupDates!: string[];
  @ApiPropertyOptional({ type: DeliveryAppointmentDto })
  deliveryAppointment?: DeliveryAppointmentDto;
  @ApiPropertyOptional({
    type: [String],
    description:
      'Bookable home delivery dates: from E+2 (calendar days) and the D-1 cutoff, at most 30 days after today (Asia/Ho_Chi_Minh), never a Sunday or a business holiday, only days with free trip capacity.',
  })
  availableDeliveryDates?: string[];
  @ApiPropertyOptional({ format: 'uuid' })
  redeliveryId?: string;
  @ApiPropertyOptional()
  redeliveryAmountDue?: number;
  @ApiPropertyOptional({
    enum: ['OPERATIONAL', 'CUSTOMER_REDELIVERY'],
    description:
      'Why the open delivery attempt needs a new date. CUSTOMER_REDELIVERY is a paid second attempt (redeliveryAmountDue applies); OPERATIONAL is a Store-side rebook of the first attempt with no redelivery fee.',
  })
  rebookReason?: 'OPERATIONAL' | 'CUSTOMER_REDELIVERY';
  @ApiPropertyOptional({ type: DeliveryChangeAddressDto })
  deliveryAddress?: DeliveryChangeAddressDto;
  @ApiPropertyOptional({ type: DeliveryRecipientDto })
  deliveryRecipient?: DeliveryRecipientDto;
  @ApiPropertyOptional({ type: DeliveryChangeStatusDto })
  deliveryChange?: DeliveryChangeStatusDto;
  @ApiPropertyOptional({ type: DeliveryProofDetailDto })
  deliveryProof?: DeliveryProofDetailDto;
  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  sessionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  handoverId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  completedAt?: string;
}

export class IssueDeliveryQrReissueDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  expectedSessionId!: string;
}

export class ReissueDeliveryQrDto extends IssueDeliveryQrReissueDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;

  @ApiProperty()
  @Matches(/^\d{6}$/)
  otp!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  requestId!: string;
}

export class DeliveryQrReissueChallengeDto {
  @ApiProperty({ format: 'uuid' })
  challengeId!: string;
  @ApiProperty()
  expiresInSeconds!: number;
  @ApiProperty()
  retryAfterSeconds!: number;
  @ApiProperty()
  maskedEmail!: string;
}

export class ReissueDeliveryQrResultDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;
  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}
