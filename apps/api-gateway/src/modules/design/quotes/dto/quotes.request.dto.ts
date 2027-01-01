import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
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
import { applyDecorators } from '@nestjs/common';
import {
  ASSESS_RESULTS,
  MAX_PRICE_VND,
  QUOTE_LIMITS,
  QUOTE_STAGES,
  type AssessResult,
  type QuoteStage,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

// Types and sizes only. What goes together is checked by Commerce.

const IsDecimal = (max: number) =>
  applyDecorators(IsNumber({ maxDecimalPlaces: 3 }), IsPositive(), Max(max));

const IsWhole = (min: number, max: number) =>
  applyDecorators(IsInt(), Min(min), Max(max));

export class RequestQuoteBodyDto {
  @ApiPropertyOptional({
    maxLength: QUOTE_LIMITS.NOTE_LENGTH,
    example: 'Mình cần nhẫn trước ngày 20/1',
  })
  @IsOptional()
  @IsString()
  @MaxLength(QUOTE_LIMITS.NOTE_LENGTH)
  customerNote?: string;
}

export class RejectQuoteBodyDto {
  @ApiPropertyOptional({
    maxLength: QUOTE_LIMITS.REASON_LENGTH,
    example: 'Giá cao hơn dự tính',
  })
  @IsOptional()
  @IsString()
  @MaxLength(QUOTE_LIMITS.REASON_LENGTH)
  reason?: string;
}

export class ListQuoteRequestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({
    enum: QUOTE_STAGES,
    description:
      'WAITING_REVIEW: for a Jeweler. WAITING_PRICE: for a Manager. A request with a quote stays QUOTED.',
  })
  @IsOptional()
  @IsIn(QUOTE_STAGES)
  stage?: QuoteStage;
}

export class TechnicalSpecBodyDto {
  @ApiProperty({ example: 6, description: 'One ring, without its stones' })
  @IsDecimal(QUOTE_LIMITS.WEIGHT_G)
  weightG!: number;

  @ApiProperty({ example: 3 })
  @IsDecimal(QUOTE_LIMITS.MEASURE_MM)
  bandWidthMm!: number;

  @ApiProperty({ example: 2 })
  @IsDecimal(QUOTE_LIMITS.MEASURE_MM)
  bandThicknessMm!: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsDecimal(QUOTE_LIMITS.MEASURE_MM)
  faceWidthMm?: number;

  @ApiProperty({
    example: 5,
    minimum: 1,
    maximum: QUOTE_LIMITS.CRAFT_DAYS,
    description:
      'Days the Jeweler needs, without waiting for a workshop. The Manager sets the date from it.',
  })
  @IsWhole(1, QUOTE_LIMITS.CRAFT_DAYS)
  craftDays!: number;
}

export class AssessQuoteRequestBodyDto {
  @ApiProperty({ enum: ASSESS_RESULTS })
  @IsIn(ASSESS_RESULTS)
  result!: AssessResult;

  @ApiPropertyOptional({
    type: TechnicalSpecBodyDto,
    description: 'Required for APPROVED, not allowed for the others',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => TechnicalSpecBodyDto)
  technicalSpec?: TechnicalSpecBodyDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only for APPROVED: a blank of the catalog in the metal the customer chose. Absent: a workshop makes the blank.',
  })
  @IsOptional()
  @IsUUID()
  approvedVariantId?: string;

  @ApiPropertyOptional({
    maxLength: QUOTE_LIMITS.NOTE_LENGTH,
    description:
      'Required for NEEDS_CHANGES and REJECTED: the customer reads it. For APPROVED only staff do.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(QUOTE_LIMITS.NOTE_LENGTH)
  reviewNote?: string;
}

export class WorkshopQuoteBodyDto {
  @ApiProperty({ maxLength: QUOTE_LIMITS.SUPPLIER_LENGTH, example: 'Xưởng B' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(QUOTE_LIMITS.SUPPLIER_LENGTH)
  supplierName!: string;

  @ApiProperty({ example: 900000, minimum: 0, maximum: MAX_PRICE_VND })
  @IsWhole(0, MAX_PRICE_VND)
  blankCostVnd!: number;

  @ApiProperty({ example: 7, minimum: 1, maximum: QUOTE_LIMITS.LEAD_TIME_DAYS })
  @IsWhole(1, QUOTE_LIMITS.LEAD_TIME_DAYS)
  leadTimeDays!: number;
}

export class QuoteDraftBodyDto {
  @ApiProperty({
    example: 700000,
    minimum: 0,
    maximum: MAX_PRICE_VND,
    description:
      'Setting the stones included. The LABOR line of `estimate` is a good start.',
  })
  @IsWhole(0, MAX_PRICE_VND)
  laborVnd!: number;

  @ApiProperty({
    format: 'date',
    example: '2027-01-15',
    description: 'Today or later, in Vietnam',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expectedCompletionDate!: string;

  @ApiPropertyOptional({
    maxLength: QUOTE_LIMITS.NOTE_LENGTH,
    description:
      'The customer reads it: never write the workshop or a cost here (DES-15)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(QUOTE_LIMITS.NOTE_LENGTH)
  managerNote?: string;

  @ApiPropertyOptional({
    type: WorkshopQuoteBodyDto,
    description:
      'Required exactly when the request has no `approvedBlank`. A cost: it is not added to the price, and the customer never sees it.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => WorkshopQuoteBodyDto)
  workshopQuote?: WorkshopQuoteBodyDto;

  @ApiPropertyOptional({
    example: 3,
    minimum: 1,
    maximum: QUOTE_LIMITS.VALID_DAYS,
    description: 'Absent: the setting `quote_valid_days`',
  })
  @IsOptional()
  @IsWhole(1, QUOTE_LIMITS.VALID_DAYS)
  validDays?: number;
}

export class ReturnQuoteRequestBodyDto {
  @ApiProperty({
    maxLength: QUOTE_LIMITS.REASON_LENGTH,
    example: 'Khối lượng có vẻ quá cao so với phôi cùng mẫu',
    description: 'For the Jeweler. The customer never sees it.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(QUOTE_LIMITS.REASON_LENGTH)
  reason!: string;
}
