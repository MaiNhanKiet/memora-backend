import { ApiProperty } from '@nestjs/swagger';
import {
  CLAIM_COVERAGES,
  CLAIM_REASONS,
  CLAIM_RESOLUTIONS,
  CLAIM_STATES,
  CLAIM_TIMELINE_CODES,
  CLAIM_WISHES,
  CLAIMANT_ACTIONS,
  type ClaimantAction,
  type ClaimCoverage,
  type ClaimResolution,
  type ClaimState,
  type ClaimTimelineCode,
  type ClaimWish,
} from '@app/contracts';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';

const FOR_THE_BUYER = 'Null for a person who is not the buyer';
export const NEW_CLAIM_REFUSALS = [
  CLAIM_REASONS.RING_NOT_DELIVERED,
  CLAIM_REASONS.RING_REFUNDED,
  CLAIM_REASONS.ALREADY_OPEN,
  CLAIM_REASONS.SERIAL_REPLACED,
];

export class ClaimedRingDto {
  @ApiProperty({ example: 'MEM-2027-000123' })
  serialNo!: string;

  @ApiProperty({ example: 'Aurora' })
  name!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Vàng trắng 18K' })
  materialName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '12' })
  ringSizeCode!: string | null;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description: 'The 3D file. Null: there is none.',
  })
  model!: CatalogFileDto | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: FOR_THE_BUYER,
  })
  orderId!: string | null;

  @ApiProperty({ type: String, nullable: true, description: FOR_THE_BUYER })
  orderCode!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: `${FOR_THE_BUYER}, and for a ring without a warranty`,
  })
  warrantyExpiresAt!: string | null;
}

export class ClaimableRingDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ type: ClaimedRingDto })
  ring!: ClaimedRingDto;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  receivedAt!: string | null;

  @ApiProperty({
    description: 'False: a claim is still possible, the service is not free',
  })
  underWarranty!: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The open claim of this person for the ring',
  })
  openClaimId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: NEW_CLAIM_REFUSALS,
    description: 'Why a new claim is not possible now. Null: it is.',
  })
  refusal!: string | null;
}

export class ClaimLineDto {
  @ApiProperty({ format: 'uuid' })
  serviceId!: string;

  @ApiProperty({ example: 'Đánh bóng và xi lại' })
  serviceName!: string;

  @ApiProperty({
    enum: CLAIM_COVERAGES,
    description: 'Only PAID_MAINTENANCE costs the customer something',
  })
  coverageType!: ClaimCoverage;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({ example: 300000, description: 'Labour for one' })
  unitPriceVnd!: number;

  @ApiProperty({ example: 50000, description: 'Metal and stones of the line' })
  materialFeeVnd!: number;

  @ApiProperty({ example: 350000 })
  totalVnd!: number;

  @ApiProperty({ type: String, nullable: true })
  note!: string | null;
}

export class ClaimProposalDto {
  @ApiProperty({
    enum: CLAIM_RESOLUTIONS,
    description:
      'RETURN_AS_IS: the ring comes back without any work. EXCHANGE: the same ring is made again, and the old one does not come back. REFUND: the store keeps the ring and `amountVnd` goes back to the buyer.',
  })
  resolution!: ClaimResolution;

  @ApiProperty({ description: 'What the store writes about it' })
  note!: string;

  @ApiProperty({ type: [ClaimLineDto] })
  lines!: ClaimLineDto[];

  @ApiProperty({
    example: 350000,
    description:
      'What the customer pays, at the price list of now until the customer agrees. For REFUND what the buyer gets.',
  })
  amountVnd!: number;

  @ApiProperty({ example: 3, description: 'Working days of the work' })
  durationDays!: number;

  @ApiProperty({
    description:
      'The store lost the ring or broke it. EXCHANGE: made again for free, without a warranty too. REFUND: all of the price and the fee that was paid for its repair',
  })
  storeFault!: boolean;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'No promise. Null as long as the store does not have the ring.',
  })
  expectedDate!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  acceptedAt!: string | null;
}

export class ClaimFeeDto {
  @ApiProperty({ example: 350000 })
  amountVnd!: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null: not paid yet',
  })
  paidAt!: string | null;
}

export class ClaimPickupCodeDto {
  @ApiProperty({
    example: '7K2M-9PABC-DEF23',
    description:
      'To draw as a QR code and to show as text. Whoever shows it at the store gets the ring.',
  })
  code!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class ClaimTimelineEntryDto {
  @ApiProperty({ enum: CLAIM_TIMELINE_CODES })
  code!: ClaimTimelineCode;

  @ApiProperty({ format: 'date-time' })
  at!: string;
}

export class ClaimDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ example: 'BH7K2M9PAB' })
  claimCode!: string;

  @ApiProperty({ enum: CLAIM_STATES })
  status!: ClaimState;

  @ApiProperty({ enum: CLAIM_WISHES })
  requestedType!: ClaimWish;

  @ApiProperty()
  description!: string;

  @ApiProperty({ type: ClaimedRingDto })
  ring!: ClaimedRingDto;

  @ApiProperty({ description: 'The store has the ring' })
  ringInStore!: boolean;

  @ApiProperty({
    enum: CLAIMANT_ACTIONS,
    isArray: true,
    description: 'What the customer can do now',
  })
  actions!: ClaimantAction[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the store asks for, or why it says no',
  })
  storeMessage!: string | null;

  @ApiProperty({
    type: [String],
    description: 'What the customer sent afterwards, the oldest first',
  })
  answers!: string[];

  @ApiProperty({ type: ClaimProposalDto, nullable: true })
  proposal!: ClaimProposalDto | null;

  @ApiProperty({
    description:
      'The store proposes money back. Only the buyer sees how much and answers; `proposal` is null for anybody else.',
  })
  ownerDecides!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'MR-9D4TK2WC',
    description:
      'The number in the ring that was made again, once it passed its check. The ring of `ring` does not come back.',
  })
  newSerialNo!: string | null;

  @ApiProperty({
    type: ClaimFeeDto,
    nullable: true,
    description: 'Once the ring is ready, when the work costs something',
  })
  fee!: ClaimFeeDto | null;

  @ApiProperty({ type: [CatalogFileDto] })
  pictures!: CatalogFileDto[];

  @ApiProperty({ type: [ClaimTimelineEntryDto], description: 'Oldest first' })
  timeline!: ClaimTimelineEntryDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closedAt!: string | null;
}

export class ClaimSummaryDto {
  @ApiProperty({ format: 'uuid' })
  claimId!: string;

  @ApiProperty({ example: 'BH7K2M9PAB' })
  claimCode!: string;

  @ApiProperty({ enum: CLAIM_STATES })
  status!: ClaimState;

  @ApiProperty({ enum: CLAIM_WISHES })
  requestedType!: ClaimWish;

  @ApiProperty({ example: 'MEM-2027-000123' })
  serialNo!: string;

  @ApiProperty({ example: 'Aurora' })
  ringName!: string;

  @ApiProperty()
  ringInStore!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closedAt!: string | null;
}

export class OwnClaimListItemDto extends ClaimSummaryDto {
  @ApiProperty({ enum: CLAIMANT_ACTIONS, isArray: true })
  actions!: ClaimantAction[];

  @ApiProperty({
    description:
      'The store proposes money back, and only the buyer answers. False for the buyer.',
  })
  ownerDecides!: boolean;
}
