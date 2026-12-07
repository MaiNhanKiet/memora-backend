import { ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_PAGINATION_LIMIT } from '@app/common';
import { Type } from 'class-transformer';
import { Equals, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class ListCertifiedGemstoneAvailabilityQueryDto {
  @ApiPropertyOptional({
    description: 'Filter by gemstone option ID',
    example: '22222222-2222-2222-2222-222222222222',
  })
  @IsOptional()
  @IsUUID()
  gemstoneOptionId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Selected variant, supplied together with slotNumber',
  })
  @IsOptional()
  @IsUUID()
  templateVariantId?: string;

  @ApiPropertyOptional({
    description: 'Slot number from CATAL-003; supply templateVariantId too',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  slotNumber?: number;

  @ApiPropertyOptional({
    description: 'Only AVAILABLE is supported on this public endpoint',
    enum: ['AVAILABLE'],
    default: 'AVAILABLE',
  })
  @IsOptional()
  @Equals('AVAILABLE')
  status?: string = 'AVAILABLE';

  @ApiPropertyOptional({
    description: 'Maximum records to return',
    default: 20,
    minimum: 1,
    maximum: MAX_PAGINATION_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGINATION_LIMIT)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Records offset',
    default: 0,
    minimum: 0,
    maximum: 2147483647,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  offset?: number = 0;
}
