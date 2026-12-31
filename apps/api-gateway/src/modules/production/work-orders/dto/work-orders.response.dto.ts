import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PickType,
} from '@nestjs/swagger';
import {
  DESIGN_TYPES,
  ORDER_COMPONENT_TYPES,
  PRICED_ENGRAVING_TYPES,
  QC_RESULTS,
  REWORK_REASONS,
  RING_BLOCK_CODES,
  RING_ENGRAVING_STATUSES,
  RING_ITEM_STATUSES,
  RING_WORK_TYPES,
  WORK_ORDER_STATES,
  type DesignType,
  type OrderComponentType,
  type PricedEngravingType,
  type QcResult,
  type ReworkReason,
  type RingEngravingStatus,
  type RingItemStatus,
  type RingWorkType,
  type WorkOrderState,
} from '@app/contracts';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';

const LINK_ENDS = 'The link ends after ten minutes.';

export class ProductionPersonDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Trần Văn B' })
  fullName!: string;
}

export class MadeRingDto {
  @ApiProperty({ enum: DESIGN_TYPES })
  designType!: DesignType;

  @ApiProperty({ example: 'Nhẫn solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({ type: Number, nullable: true, example: 3.5 })
  weightG!: number | null;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description: `The 3D model. Only with one work order, null in a list. ${LINK_ENDS}`,
  })
  model!: CatalogFileDto | null;
}

export class RingBlockDto {
  @ApiProperty({ enum: Object.values(RING_BLOCK_CODES) })
  code!: string;

  @ApiProperty({
    example: 'Chưa giữ được 1 × CZ tròn 5 mm',
    description: 'Vietnamese, ready to show',
  })
  message!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Id of the part or of the engraving',
  })
  field!: string | null;
}

export class RingToMakeDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 1, description: 'Which ring of the order' })
  itemNo!: number;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ format: 'date-time' })
  depositPaidAt!: string;

  @ApiProperty({ type: MadeRingDto })
  ring!: MadeRingDto;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day the customer was told. Null: a ring without a quote has none.',
  })
  promisedDate!: string | null;

  @ApiProperty({ description: 'It can be given to a Jeweler' })
  ready!: boolean;

  @ApiProperty({
    type: [RingBlockDto],
    description: 'Everything it still waits for. Empty when `ready`.',
  })
  blocks!: RingBlockDto[];

  @ApiProperty({ description: 'It was finished once and came back' })
  isRework!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Đánh bóng lại mặt đá',
    description: 'What the Manager wrote when the ring came back',
  })
  reworkNote!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Whom to choose first: who reviewed the design, else who has the least to do. Null: no Jeweler is active.',
  })
  suggestedJewelerUserId!: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'A `dueDate` to start with: the day the customer was told. Null: there is none, or it is over.',
  })
  suggestedDueDate!: string | null;
}

export class JewelerLoadDto extends ProductionPersonDto {
  @ApiProperty({ example: 2 })
  assigned!: number;

  @ApiProperty({ example: 1 })
  inProgress!: number;

  @ApiProperty({ example: 0 })
  pendingQc!: number;
}

export class WorkOrderSummaryDto {
  @ApiProperty({ format: 'uuid' })
  workOrderId!: string;

  @ApiProperty({ example: 'WO-4H8M2QXT' })
  workOrderCode!: string;

  @ApiProperty({ enum: RING_WORK_TYPES })
  workType!: RingWorkType;

  @ApiProperty({ enum: WORK_ORDER_STATES })
  status!: WorkOrderState;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'BH7K2M9PAB',
    description: 'WARRANTY: the after-sales claim it is for',
  })
  claimCode!: string | null;

  @ApiProperty({
    description: 'WARRANTY: the ring is made again, not repaired',
  })
  isExchange!: boolean;

  @ApiProperty({
    enum: REWORK_REASONS,
    nullable: true,
    description:
      'REWORK: why the ring is made again. LOST: its parcel is gone. REFUSED: the customer did not take it.',
  })
  reworkReason!: ReworkReason | null;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 1, description: 'Which ring of the order' })
  itemNo!: number;

  @ApiProperty({ type: MadeRingDto })
  ring!: MadeRingDto;

  @ApiProperty({ type: ProductionPersonDto })
  jeweler!: ProductionPersonDto;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dueDate!: string | null;

  @ApiProperty({
    description:
      'Open, and `dueDate` is over. Without one the day the customer was told counts.',
  })
  late!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Viên chủ bị nứt khi gắn',
    description: 'An issue a Manager has not resolved yet',
  })
  issueNote!: string | null;

  @ApiProperty({ example: 0, description: 'How often the check failed' })
  failedChecks!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class AdminWorkOrderSummaryDto extends WorkOrderSummaryDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'WARRANTY: opens `GET /admin/claims/:claimId`',
  })
  claimId!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The blank from a workshop the ring has now',
  })
  workshopBlankId!: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description:
      'The day the customer was told. A later `dueDate` needs a `delayReason`.',
  })
  promisedDate!: string | null;
}

class WorkOrderAllocationDto {
  @ApiProperty({ format: 'uuid' })
  allocationId!: string;

  @ApiProperty({ example: 'LOT-CZ-01', description: 'Take it from this lot' })
  lotCode!: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    enum: ['RESERVED', 'ISSUED'],
    description: 'RESERVED: held for the ring. ISSUED: the Jeweler has it.',
  })
  status!: 'RESERVED' | 'ISSUED';

  @ApiProperty({
    description: 'RESERVED in a lot that is blocked: it cannot be issued',
  })
  lotBlocked!: boolean;
}

class WorkshopBlankPartDto {
  @ApiProperty({
    enum: ['ORDERED', 'QC_PASSED', 'ISSUED'],
    description: 'ISSUED: the Jeweler has it',
  })
  status!: 'ORDERED' | 'QC_PASSED' | 'ISSUED';

  @ApiProperty({ type: String, nullable: true, example: 'CAD-2612-07' })
  cadReference!: string | null;
}

class AdminWorkshopBlankPartDto extends WorkshopBlankPartDto {
  @ApiProperty({ type: String, nullable: true, example: 'Xưởng A' })
  supplierName!: string | null;
}

export class WorkOrderPartDto {
  @ApiProperty({ format: 'uuid' })
  componentId!: string;

  @ApiProperty({ enum: ORDER_COMPONENT_TYPES })
  componentType!: OrderComponentType;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'CZ-RD-5',
    description: 'Null for CUSTOM_BLANK',
  })
  sku!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'CZ tròn 5 mm' })
  name!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'MAIN',
    description: 'GEMSTONE: where it is set',
  })
  positionCode!: string | null;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({
    type: [WorkOrderAllocationDto],
    description: 'Broken pieces are left out. Less than `quantity`: missing.',
  })
  allocations!: WorkOrderAllocationDto[];

  @ApiProperty({
    type: WorkshopBlankPartDto,
    nullable: true,
    description: 'CUSTOM_BLANK, once it is ordered',
  })
  workshopBlank!: WorkshopBlankPartDto | null;
}

export class AdminWorkOrderPartDto extends WorkOrderPartDto {
  @ApiProperty({
    type: AdminWorkshopBlankPartDto,
    nullable: true,
    description: 'CUSTOM_BLANK, once it is ordered',
  })
  declare workshopBlank: AdminWorkshopBlankPartDto | null;
}

export class WorkOrderEngravingDto {
  @ApiProperty({ format: 'uuid' })
  engravingId!: string;

  @ApiProperty({ enum: PRICED_ENGRAVING_TYPES })
  engravingType!: PricedEngravingType;

  @ApiProperty({ example: 'INNER_TEXT' })
  zoneCode!: string;

  @ApiProperty({ enum: RING_ENGRAVING_STATUSES })
  status!: RingEngravingStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Mãi yêu',
    description: 'TEXT',
  })
  text!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Cormorant Garamond',
    description: 'TEXT',
  })
  font!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 2,
    description: 'TEXT',
  })
  heightMm!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'BARS',
    description: 'SOUNDWAVE: how it is drawn. FINGERPRINT: the frame.',
  })
  style!: string | null;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description: `The SVG for the machine: the only file of a fingerprint a Jeweler gets. ${LINK_ENDS}`,
  })
  artwork!: CatalogFileDto | null;
}

class ApprovedSpecDto {
  @ApiProperty({ example: 4.2 })
  weightG!: number;

  @ApiProperty({ example: 2.4 })
  bandWidthMm!: number;

  @ApiProperty({ example: 1.6 })
  bandThicknessMm!: number;

  @ApiProperty({ type: Number, nullable: true, example: 8 })
  faceWidthMm!: number | null;
}

class QcChecklistDto {
  @ApiProperty()
  size!: boolean;

  @ApiProperty()
  material!: boolean;

  @ApiProperty()
  surface!: boolean;

  @ApiPropertyOptional({ description: 'A ring with stones' })
  stones?: boolean;

  @ApiPropertyOptional({ description: 'A ring with an engraving' })
  engraving?: boolean;
}

export class QcCheckDto {
  @ApiProperty({ format: 'uuid' })
  checkId!: string;

  @ApiProperty({ enum: QC_RESULTS })
  result!: QcResult;

  @ApiProperty({ type: QcChecklistDto })
  checklist!: QcChecklistDto;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Mặt trong còn xước, đánh bóng lại',
  })
  note!: string | null;

  @ApiProperty({ type: ProductionPersonDto })
  checkedBy!: ProductionPersonDto;

  @ApiProperty({ format: 'date-time' })
  checkedAt!: string;
}

/** No price, no customer and no supplier. */
export class WorkOrderDto extends WorkOrderSummaryDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Đánh bóng mờ mặt ngoài',
  })
  instructions!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Đánh bóng lại mặt đá',
    description: 'REWORK: what the Manager wrote when the ring came back',
  })
  reworkNote!: string | null;

  @ApiProperty({ enum: RING_ITEM_STATUSES })
  ringStatus!: RingItemStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'MR-9D4TK2WC',
    description: 'Of the ring, once it passed the check',
  })
  serialNo!: string | null;

  @ApiProperty({
    type: ApprovedSpecDto,
    nullable: true,
    description: 'What was approved with the quote. Null for a ring of stock.',
  })
  approvedSpec!: ApprovedSpecDto | null;

  @ApiProperty({
    type: [CatalogFileDto],
    description: `WARRANTY: what the staff photographed when they took the ring. ${LINK_ENDS}`,
  })
  pictures!: CatalogFileDto[];

  @ApiProperty({ type: [WorkOrderPartDto] })
  parts!: WorkOrderPartDto[];

  @ApiProperty({ type: [WorkOrderEngravingDto] })
  engravings!: WorkOrderEngravingDto[];

  @ApiProperty({ type: [QcCheckDto], description: 'Oldest first' })
  checks!: QcCheckDto[];
}

export class AdminWorkOrderDto extends IntersectionType(
  WorkOrderDto,
  PickType(AdminWorkOrderSummaryDto, [
    'orderId',
    'claimId',
    'workshopBlankId',
    'promisedDate',
  ] as const),
) {
  @ApiProperty({ type: [AdminWorkOrderPartDto] })
  declare parts: AdminWorkOrderPartDto[];

  @ApiProperty({
    type: ProductionPersonDto,
    nullable: true,
    description: 'Null: the system',
  })
  assignedBy!: ProductionPersonDto | null;
}

export class ProductionCountsDto {
  @ApiProperty({ example: 3, description: 'Rings that wait for a Jeweler' })
  readyToAssign!: number;

  @ApiProperty({
    example: 2,
    description: 'Rings that wait for a part, a workshop blank or an engraving',
  })
  blocked!: number;

  @ApiProperty({ example: 2 })
  assigned!: number;

  @ApiProperty({ example: 4 })
  inProgress!: number;

  @ApiProperty({ example: 1 })
  pendingQc!: number;

  @ApiProperty({ example: 1, description: 'Work orders, as `overdue=true`' })
  late!: number;

  @ApiProperty({ example: 0, description: 'Work orders with an open issue' })
  withIssue!: number;
}
