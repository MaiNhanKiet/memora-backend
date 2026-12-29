import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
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
} from 'class-validator';
import {
  CAD_REFERENCE_LENGTH,
  STOCK_LIMITS,
  WORKSHOP_BLANK_CHECKS,
  WORKSHOP_BLANK_FILTERS,
  type WorkshopBlankCheck,
  type WorkshopBlankFilter,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';

const { SUPPLIER_NAME_LENGTH, REASON_MAX_LENGTH, UNIT_COST_VND } = STOCK_LIMITS;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class WorkshopBlankParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workshopBlankId!: string;
}

export class ListWorkshopBlanksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({
    enum: WORKSHOP_BLANK_FILTERS,
    description:
      'TO_ORDER: rings that still need one. Default: every one that was ordered.',
  })
  @IsOptional()
  @IsIn(WORKSHOP_BLANK_FILTERS)
  status?: WorkshopBlankFilter;
}

export class OrderWorkshopBlankBodyDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The CUSTOM_BLANK of the ring, as `status=TO_ORDER` lists it',
  })
  @IsUUID()
  ringItemComponentId!: string;

  @ApiProperty({ example: 'Xưởng A', maxLength: SUPPLIER_NAME_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SUPPLIER_NAME_LENGTH)
  supplierName!: string;

  @ApiProperty({
    example: 1250000,
    minimum: 0,
    description: 'What the workshop takes. The price of the customer stays.',
  })
  @IsInt()
  @Min(0)
  @Max(UNIT_COST_VND)
  unitCostVnd!: number;

  @ApiPropertyOptional({
    example: 'CAD-2612-07',
    maxLength: CAD_REFERENCE_LENGTH,
    description: 'Name or link of the CAD file',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(CAD_REFERENCE_LENGTH)
  cadReference?: string;

  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-10',
    description: 'Not in the past',
  })
  @IsOptional()
  @Matches(DAY)
  expectedAt?: string;
}

export class ChangeWorkshopBlankBodyDto {
  @ApiPropertyOptional({
    example: 'Xưởng B',
    maxLength: SUPPLIER_NAME_LENGTH,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SUPPLIER_NAME_LENGTH)
  supplierName?: string;

  @ApiPropertyOptional({ example: 1300000, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(UNIT_COST_VND)
  unitCostVnd?: number;

  @ApiPropertyOptional({
    example: 'CAD-2612-07b',
    maxLength: CAD_REFERENCE_LENGTH,
    description: 'Empty: removes it',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(CAD_REFERENCE_LENGTH)
  cadReference?: string;

  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-12',
    description: 'Not in the past',
  })
  @IsOptional()
  @Matches(DAY)
  expectedAt?: string;
}

export class CheckWorkshopBlankBodyDto {
  @ApiProperty({ enum: WORKSHOP_BLANK_CHECKS })
  @IsIn(WORKSHOP_BLANK_CHECKS)
  result!: WorkshopBlankCheck;

  @ApiPropertyOptional({
    example: 'Bản nhẫn hẹp hơn bản vẽ 0,4 mm',
    maxLength: REASON_MAX_LENGTH,
    description: 'Required for FAILED',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(REASON_MAX_LENGTH)
  reason?: string;
}

export class CancelWorkshopBlankBodyDto {
  @ApiProperty({
    example: 'Xưởng báo không làm được',
    maxLength: REASON_MAX_LENGTH,
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(REASON_MAX_LENGTH)
  reason!: string;
}

export class WorkshopPersonDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  fullName!: string;
}

export class WorkshopBlankFiguresDto {
  @ApiProperty({ type: String, nullable: true, example: 'Xưởng A' })
  supplierName!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 1200000 })
  unitCostVnd!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 14,
    description: 'Days the workshop needs',
  })
  leadTimeDays!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 4.2 })
  weightG!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 2.4 })
  bandWidthMm!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 1.6 })
  bandThicknessMm!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 8 })
  faceWidthMm!: number | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The day the customer was told',
  })
  promisedDate!: string | null;
}

export class WorkshopBlankDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Null for TO_ORDER, as everything from `supplierName` on',
  })
  workshopBlankId!: string | null;

  @ApiProperty({
    enum: WORKSHOP_BLANK_FILTERS,
    description:
      'QC_PASSED: the ring can be made. ISSUED: the Jeweler has it. A new one can be ordered after QC_FAILED and CANCELLED.',
  })
  status!: WorkshopBlankFilter;

  @ApiProperty({
    description:
      'A Jeweler is making the ring now: only then an ISSUED blank can be reported as broken',
  })
  ringInWork!: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The after-sales claim the ring is made again for now',
  })
  claimId!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'BH7K2M9PAB' })
  claimCode!: string | null;

  @ApiProperty({ format: 'uuid' })
  ringItemComponentId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'MEM7K2M9PAB' })
  orderCode!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 1, description: 'Which ring of the order' })
  itemNo!: number;

  @ApiProperty({ example: 'Nhẫn solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Bạc 925' })
  materialName!: string;

  @ApiProperty({ example: '12' })
  ringSizeCode!: string;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description: 'The approved 3D model. The link ends after ten minutes.',
  })
  model!: CatalogFileDto | null;

  @ApiProperty({
    type: WorkshopBlankFiguresDto,
    description: 'Of the approved quote: what to start from',
  })
  quoted!: WorkshopBlankFiguresDto;

  @ApiProperty({ type: String, nullable: true, example: 'Xưởng A' })
  supplierName!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 1250000 })
  unitCostVnd!: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'CAD-2612-07' })
  cadReference!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  expectedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  checkedAt!: string | null;

  @ApiProperty({ type: WorkshopPersonDto, nullable: true })
  checkedBy!: WorkshopPersonDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Bản nhẫn hẹp hơn bản vẽ 0,4 mm',
    description: 'Of a failed check, or why it was cancelled or scrapped',
  })
  reason!: string | null;

  @ApiProperty({ type: WorkshopPersonDto, nullable: true })
  orderedBy!: WorkshopPersonDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  createdAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updatedAt!: string | null;
}
