import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  QC_RESULTS,
  WORK_ORDER_LIMITS,
  WORK_ORDER_STATES,
  type QcResult,
  type WorkOrderState,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

const { INSTRUCTIONS_LENGTH, NOTE_LENGTH, SEARCH_LENGTH } = WORK_ORDER_LIMITS;

const DELAY_REASON =
  'The customer reads it. Required when `dueDate` is later than the day the customer was told; only together with `dueDate`.';

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class WorkOrderParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workOrderId!: string;
}

export class ListRingsToMakeQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;
}

export class ListOwnWorkOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({ enum: WORK_ORDER_STATES })
  @IsOptional()
  @IsIn(WORK_ORDER_STATES)
  status?: WorkOrderState;
}

export class ListWorkOrdersQueryDto extends ListOwnWorkOrdersQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  jewelerUserId?: string;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: only the `late` ones',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  overdue?: boolean;

  @ApiPropertyOptional({
    maxLength: SEARCH_LENGTH,
    description: 'Part of the code of the work order or of the order',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(SEARCH_LENGTH)
  search?: string;
}

class WorkTermsBodyDto {
  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-15',
    description: 'Not in the past',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dueDate?: string;

  @ApiPropertyOptional({
    example: 'Viên chủ lấy lô LOT-CZ-02, đánh bóng mờ mặt ngoài',
    maxLength: INSTRUCTIONS_LENGTH,
    description: 'For the Jeweler',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(INSTRUCTIONS_LENGTH)
  instructions?: string;

  @ApiPropertyOptional({
    example: 'Đá chủ về trễ',
    maxLength: NOTE_LENGTH,
    description: DELAY_REASON,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  delayReason?: string;
}

export class AssignWorkOrderBodyDto extends WorkTermsBodyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'Of the list of Jewelers' })
  @IsUUID()
  jewelerUserId!: string;
}

export class ChangeWorkOrderBodyDto extends WorkTermsBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Another Jeweler: ASSIGNED and IN_PROGRESS only',
  })
  @IsOptional()
  @IsUUID()
  jewelerUserId?: string;
}

export class ResolveWorkOrderIssueBodyDto {
  @ApiPropertyOptional({
    example: 'Đã giữ viên mới, bấm nhận lại vật tư',
    maxLength: NOTE_LENGTH,
    description: 'For the Jeweler',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string;
}

export class ReportWorkIssueBodyDto {
  @ApiProperty({
    example: 'Viên chủ bị nứt khi gắn',
    maxLength: NOTE_LENGTH,
    description: 'For the Manager. A later one takes its place.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_LENGTH)
  note!: string;
}

class QcChecklistBodyDto {
  @ApiProperty({ description: 'The size of the ring' })
  @IsBoolean()
  size!: boolean;

  @ApiProperty({ description: 'Metal, weight and measures' })
  @IsBoolean()
  material!: boolean;

  @ApiProperty({ description: 'Polish and edges' })
  @IsBoolean()
  surface!: boolean;

  @ApiPropertyOptional({
    description: 'Required for a ring with stones, else it is left out',
  })
  @IsOptional()
  @IsBoolean()
  stones?: boolean;

  @ApiPropertyOptional({
    description: 'Required for a ring with an engraving, else it is left out',
  })
  @IsOptional()
  @IsBoolean()
  engraving?: boolean;
}

export class RecordQcCheckBodyDto {
  @ApiProperty({
    enum: QC_RESULTS,
    description: 'PASSED needs everything of `checklist` to be true',
  })
  @IsIn(QC_RESULTS)
  result!: QcResult;

  @ApiProperty({ type: QcChecklistBodyDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => QcChecklistBodyDto)
  checklist!: QcChecklistBodyDto;

  @ApiPropertyOptional({
    example: 'Mặt trong còn xước, đánh bóng lại',
    maxLength: NOTE_LENGTH,
    description: 'Required for FAILED: the Jeweler reads it',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_LENGTH)
  note?: string;
}
