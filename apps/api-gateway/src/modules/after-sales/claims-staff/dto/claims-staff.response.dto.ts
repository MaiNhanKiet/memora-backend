import { ApiProperty, OmitType } from '@nestjs/swagger';
import {
  CARE_SERVICE_TYPES,
  CLAIM_COVERAGES,
  CLAIM_RESOLUTIONS,
  CLAIM_STAFF_ACTIONS,
  CLAIM_START_BLOCKS,
  ORDER_PAYMENT_STATUSES,
  WORK_ORDER_STATES,
  type CareServiceType,
  type ClaimCoverage,
  type ClaimResolution,
  type ClaimStaffAction,
  type ClaimStartBlock,
  type OrderPaymentStatus,
  type WorkOrderState,
} from '@app/contracts';
import {
  ClaimDto,
  ClaimedRingDto,
  ClaimFeeDto,
  ClaimLineDto,
  ClaimProposalDto,
  ClaimSummaryDto,
  NEW_CLAIM_REFUSALS,
} from '../../claims/dto/claims.response.dto';

const NO_PRICE = 'Null: no price is in effect, so it cannot be proposed';

export class ClaimPersonDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ description: 'False: a guest' })
  hasAccount!: boolean;
}

export class StaffClaimListItemDto extends ClaimSummaryDto {
  @ApiProperty()
  requesterName!: string;

  @ApiProperty({ type: String, nullable: true })
  requesterPhone!: string | null;

  @ApiProperty({ type: String, nullable: true })
  requesterEmail!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null while the store waits for the customer',
  })
  dueAt!: string | null;

  @ApiProperty()
  overdue!: boolean;

  @ApiProperty({ description: 'Only a Manager decides' })
  needsManager!: boolean;

  @ApiProperty({
    type: ClaimFeeDto,
    nullable: true,
    description:
      'As in the claim itself. Null: there is no fee, or the ring is not ready yet.',
  })
  fee!: ClaimFeeDto | null;

  @ApiProperty({
    enum: CLAIM_RESOLUTIONS,
    nullable: true,
    description: 'What was proposed last, answered or not. Null: nothing yet.',
  })
  resolution!: ClaimResolution | null;
}

export class ClaimServiceOptionDto {
  @ApiProperty({ format: 'uuid' })
  serviceId!: string;

  @ApiProperty({ example: 'PM_POLISH' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: CARE_SERVICE_TYPES })
  serviceType!: CareServiceType;

  @ApiProperty({ example: 300000 })
  priceVnd!: number;

  @ApiProperty({ example: 3, description: 'Working days' })
  durationDays!: number;

  @ApiProperty({
    enum: CLAIM_COVERAGES,
    isArray: true,
    description: 'What a line with this service can be for this ring',
  })
  coverages!: ClaimCoverage[];

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The work of an earlier claim is under its own warranty until then',
  })
  serviceWarrantyUntil!: string | null;
}

export class ClaimMetalPriceDto {
  @ApiProperty({ example: 'Vàng trắng 18K' })
  materialName!: string;

  @ApiProperty({ type: Number, nullable: true, description: NO_PRICE })
  pricePerGramVnd!: number | null;
}

export class ClaimStonePriceDto {
  @ApiProperty({ format: 'uuid' })
  componentId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'MAIN' })
  positionCode!: string;

  @ApiProperty({ description: 'Stones the ring has at this place' })
  quantity!: number;

  @ApiProperty({
    description:
      'Of those, the ones that are gone since a repair was stopped: the next proposal should replace them',
  })
  missing!: number;

  @ApiProperty({ type: Number, nullable: true, description: NO_PRICE })
  priceVnd!: number | null;
}

export class ClaimLineStoneDto {
  @ApiProperty({ format: 'uuid' })
  componentId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'MAIN' })
  positionCode!: string;

  @ApiProperty()
  quantity!: number;
}

export class StaffClaimLineDto extends ClaimLineDto {
  @ApiProperty({ type: Number, nullable: true, example: 0.35 })
  metalGrams!: number | null;

  @ApiProperty({ type: [ClaimLineStoneDto] })
  stones!: ClaimLineStoneDto[];
}

export class StaffClaimProposalDto extends OmitType(ClaimProposalDto, [
  'lines',
]) {
  @ApiProperty({ type: [StaffClaimLineDto] })
  lines!: StaffClaimLineDto[];

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Only for REFUND: the payment that was chosen, if any',
  })
  sourcePaymentId!: string | null;

  @ApiProperty({
    description: 'Only for REFUND: the Manager says it cannot be repaired',
  })
  notRepairable!: boolean;
}

export class ClaimRefundOfferDto {
  @ApiProperty({
    example: 1200000,
    description:
      'The most that can go back now: the price of the ring without what went back for it before, and never more than is left of the order',
  })
  maxAmountVnd!: number;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'A claim sent until this day gets money back without another reason',
  })
  directReturnUntil!: string | null;

  @ApiProperty({
    description: 'The claim came later: `notRepairable` has to be true',
  })
  needsNotRepairable!: boolean;

  @ApiProperty({
    description:
      'REFUND only with `storeFault`, when the store lost the ring or broke it',
  })
  needsStoreFault!: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1450000,
    description:
      'What goes back with `storeFault`: `maxAmountVnd` and the fee that was paid for the repair. Null: the store does not have the ring.',
  })
  storeFaultAmountVnd!: number | null;
}

export class ClaimRefundDto {
  @ApiProperty({ format: 'uuid' })
  paymentId!: string;

  @ApiProperty({ example: 1200000 })
  amountVnd!: number;

  @ApiProperty({
    enum: ORDER_PAYMENT_STATUSES,
    description:
      'PENDING: send it as any other refund of the order. FAILED: open a refund of the same amount with `POST /admin/orders/{orderId}/refunds`; it takes the place of this one.',
  })
  status!: OrderPaymentStatus;
}

export class ClaimEscalationDto {
  @ApiProperty()
  reason!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;

  @ApiProperty({ type: String, nullable: true })
  by!: string | null;
}

export class ClaimIssuedPartDto {
  @ApiProperty({ format: 'uuid' })
  allocationId!: string;

  @ApiProperty({ example: 'CZ tròn 5 mm' })
  name!: string;

  @ApiProperty({ type: String, nullable: true, example: 'MAIN' })
  positionCode!: string | null;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({ example: 'LOT-CZ-01' })
  lotCode!: string;
}

export class ClaimWorkOrderDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty({ example: 'WO-4H8M2QXT' })
  workOrderCode!: string;

  @ApiProperty({ enum: WORK_ORDER_STATES })
  status!: WorkOrderState;

  @ApiProperty({ example: 'Trần Văn B' })
  jewelerName!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dueDate!: string | null;

  @ApiProperty({
    type: [ClaimIssuedPartDto],
    description:
      'What the Jeweler has. STOP_REPAIR needs RETURN or SCRAP for each.',
  })
  issuedParts!: ClaimIssuedPartDto[];
}

export class StaffClaimDto extends OmitType(ClaimDto, ['proposal']) {
  @ApiProperty({ type: StaffClaimProposalDto, nullable: true })
  proposal!: StaffClaimProposalDto | null;

  @ApiProperty({
    type: StaffClaimProposalDto,
    nullable: true,
    description:
      'A proposal nobody agreed to that no longer waits for an answer, to send again',
  })
  lastProposal!: StaffClaimProposalDto | null;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The number the ring has now, when it was made again',
  })
  currentSerialNo!: string | null;

  @ApiProperty({ type: ClaimPersonDto })
  requester!: ClaimPersonDto;

  @ApiProperty({ type: ClaimPersonDto, description: 'The buyer' })
  owner!: ClaimPersonDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Set when the requester is not the buyer',
  })
  relation!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the store took the ring',
  })
  receivedAt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  receivedCondition!: string | null;

  @ApiProperty({ type: String, nullable: true })
  receivedBy!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null while the store waits for the customer',
  })
  dueAt!: string | null;

  @ApiProperty()
  overdue!: boolean;

  @ApiProperty({
    type: ClaimEscalationDto,
    nullable: true,
    description: 'From then on only a Manager decides',
  })
  escalation!: ClaimEscalationDto | null;

  @ApiProperty({
    description: 'Agreed and the ring is here: the work order comes next',
  })
  readyToStart!: boolean;

  @ApiProperty({
    enum: CLAIM_START_BLOCKS,
    nullable: true,
    description:
      'Why `readyToStart` has no work order yet. It starts by itself as soon as a Jeweler and everything it needs are there.',
  })
  startBlockedBy!: ClaimStartBlock | null;

  @ApiProperty({
    type: ClaimWorkOrderDto,
    nullable: true,
    description:
      'The work order of the claim, also after it is COMPLETED. Null again after the repair was stopped.',
  })
  workOrder!: ClaimWorkOrderDto | null;

  @ApiProperty({
    enum: CLAIM_STAFF_ACTIONS,
    isArray: true,
    description:
      'What the state allows. With `escalation` only TAKE_RING is for the staff, the rest for a Manager.',
  })
  staffActions!: ClaimStaffAction[];

  @ApiProperty({
    description:
      'HAND_BACK works only with `code` of the customer. False: a free service at the counter, or HAND_BACK is not possible now.',
  })
  needsPickupCode!: boolean;

  @ApiProperty({
    enum: CLAIM_RESOLUTIONS,
    isArray: true,
    description:
      'What can be proposed now. EXCHANGE and REFUND only by a Manager.',
  })
  proposals!: ClaimResolution[];

  @ApiProperty({
    description:
      'No warranty covers the ring: EXCHANGE only with `storeFault`, when the store lost it or broke it',
  })
  exchangeNeedsStoreFault!: boolean;

  @ApiProperty({
    type: ClaimRefundOfferDto,
    nullable: true,
    description: 'For a REFUND, as long as one can be proposed',
  })
  refundOffer!: ClaimRefundOfferDto | null;

  @ApiProperty({
    type: ClaimRefundDto,
    nullable: true,
    description: 'The money that goes back for this claim',
  })
  refund!: ClaimRefundDto | null;

  @ApiProperty()
  underWarranty!: boolean;

  @ApiProperty({
    type: [ClaimServiceOptionDto],
    description: 'What a proposal can use',
  })
  services!: ClaimServiceOptionDto[];

  @ApiProperty({ type: ClaimMetalPriceDto, nullable: true })
  metal!: ClaimMetalPriceDto | null;

  @ApiProperty({ type: [ClaimStonePriceDto] })
  stones!: ClaimStonePriceDto[];
}

export class RingLookupDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ type: ClaimedRingDto })
  ring!: ClaimedRingDto;

  @ApiProperty({ description: 'The buyer' })
  ownerName!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  receivedAt!: string | null;

  @ApiProperty()
  underWarranty!: boolean;

  @ApiProperty({
    type: [ClaimServiceOptionDto],
    description: 'Services that are still under their own warranty',
  })
  services!: ClaimServiceOptionDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    enum: NEW_CLAIM_REFUSALS,
    description: 'Why a new claim is not possible now. Null: it is.',
  })
  refusal!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Set when this number was replaced by another one',
  })
  currentSerialNo!: string | null;

  @ApiProperty({
    type: [StaffClaimListItemDto],
    description: 'Newest first, the open one too',
  })
  claims!: StaffClaimListItemDto[];
}

export class ClaimStageCountsDto {
  @ApiProperty()
  submitted!: number;

  @ApiProperty()
  needsInfo!: number;

  @ApiProperty()
  waitingProduct!: number;

  @ApiProperty()
  underReview!: number;

  @ApiProperty()
  waitingConfirmation!: number;

  @ApiProperty()
  inProcess!: number;

  @ApiProperty()
  refundPending!: number;

  @ApiProperty()
  readyForHandover!: number;

  @ApiProperty()
  closed!: number;

  @ApiProperty()
  rejected!: number;

  @ApiProperty()
  cancelled!: number;

  @ApiProperty({ description: 'Also counted in their state' })
  overdue!: number;

  @ApiProperty({
    description: 'Open and handed to a Manager. Also counted in their state.',
  })
  needsManager!: number;
}

export class ClaimEventActorDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  fullName!: string;
}

export class ClaimEventDto {
  @ApiProperty({ format: 'uuid' })
  eventId!: string;

  @ApiProperty({ example: 'CLAIM_PROPOSED' })
  action!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;

  @ApiProperty({
    type: ClaimEventActorDto,
    nullable: true,
    description: 'Null: the system',
  })
  actor!: ClaimEventActorDto | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    example: { status: ['UNDER_REVIEW', 'WAITING_CONFIRMATION'] },
    description:
      'Fields that changed as `[before, after]`, and what was written with the step',
  })
  changes!: Record<string, unknown> | null;
}
