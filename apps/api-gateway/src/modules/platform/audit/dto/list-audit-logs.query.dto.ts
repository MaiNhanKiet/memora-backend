import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListAuditLogsQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Người thực hiện' })
  @IsOptional()
  @IsUUID()
  actorUserId?: string;

  @ApiPropertyOptional({
    maxLength: 50,
    example: 'users',
    description: 'Tên bảng bị tác động (users, roles, settings...)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z_]{1,50}$/)
  entityType?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID bản ghi bị tác động',
  })
  @IsOptional()
  @IsUUID()
  entityId?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    example: 'ROLE_ASSIGNED',
    description: 'Việc đã làm',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9_]{1,100}$/)
  action?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    example: 'deposit_percent',
    description:
      'Chỉ lấy bản ghi có đổi trường này. Lịch sử một cài đặt: `entityType=settings&field=<key>`.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^[A-Za-z0-9_]+$/)
  field?: string;

  @ApiPropertyOptional({
    description: 'Từ thời điểm (ISO 8601)',
    example: '2026-12-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({
    description: 'Đến thời điểm (ISO 8601)',
    example: '2026-12-31T23:59:59.999Z',
  })
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
