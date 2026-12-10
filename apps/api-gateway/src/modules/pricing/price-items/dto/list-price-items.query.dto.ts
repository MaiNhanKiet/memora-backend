import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class ListPriceItemsQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only the RING_BLANK price item of this template variant (at most one).',
  })
  @IsOptional()
  @IsUUID()
  templateVariantId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only the RING_BLANK price items of every variant of this ring template, any template status.',
  })
  @IsOptional()
  @IsUUID()
  ringTemplateId?: string;

  @ApiPropertyOptional({
    description: 'Filter by price type',
    enum: ['RING_BLANK', 'GEMSTONE', 'CERTIFIED_GEMSTONE', 'PERSONALIZATION'],
  })
  @IsOptional()
  @IsIn(['RING_BLANK', 'GEMSTONE', 'CERTIFIED_GEMSTONE', 'PERSONALIZATION'])
  priceType?: string;

  @ApiPropertyOptional({
    description: 'Filter by status',
    enum: ['ACTIVE', 'INACTIVE'],
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({
    description: 'Maximum records to return',
    default: 20,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Records offset',
    default: 0,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}
