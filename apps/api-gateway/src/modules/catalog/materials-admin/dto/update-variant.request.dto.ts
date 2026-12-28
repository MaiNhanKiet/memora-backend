import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { CATALOG_COLLECTION_CODES } from '@app/contracts';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class UpdateVariantBodyDto {
  @ApiPropertyOptional({
    description:
      'Optional guard: the `updatedAt` of the variant as the client last read it (from the variant list, this response or GET /admin/catalog/resize-policies). If another editor changed it since, nothing is updated and the response is 409 with message VARIANT_CHANGED:<currentUpdatedAt>. Omitted: current behaviour.',
    example: '2026-12-07T08:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;

  @ApiPropertyOptional({
    description:
      'Optional guard: the `updatedAt` of the parent template as the client last read it (GET /admin/catalog/templates/{id}). If the template changed since, nothing is written and the response is 409 with message TEMPLATE_CHANGED:<currentUpdatedAt>. Omitted: current behaviour.',
    example: '2026-12-07T08:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  expectedTemplateUpdatedAt?: string;

  @ApiPropertyOptional({
    description: 'Standard base size in scale',
    example: 14.0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  standardSize?: number;

  @ApiPropertyOptional({
    description: 'Max size expansion allowed',
    example: 2.5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxUpDelta?: number;

  @ApiPropertyOptional({
    description: 'Max size reduction allowed',
    example: 2.0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxDownDelta?: number;

  @ApiPropertyOptional({
    description: 'Physical resize method',
    example: 'STRETCH_COMPRESS',
  })
  @IsOptional()
  @IsString()
  resizeMethod?: string;

  @ApiPropertyOptional({
    description: 'Whether adding metal is permitted',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  addedMetalAllowed?: boolean;

  @ApiPropertyOptional({
    description: 'Local wall thickness in mm',
    example: 1.8,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  localWallThicknessMm?: number;

  @ApiPropertyOptional({
    description: 'Minimum remaining wall thickness in mm',
    example: 1.2,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minRemainingWallThicknessMm?: number;

  @ApiPropertyOptional({
    description: 'Max safe engraving depth in mm',
    example: 0.35,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxSafeEngravingDepthMm?: number;

  @ApiPropertyOptional({
    enum: ['ACTIVE', 'INACTIVE'],
    example: 'INACTIVE',
    description:
      'ACTIVE sells the variant, INACTIVE stops selling it (stock, prices and stones stay). Resending the stored status alone is a no-op (200, updatedAt unchanged).',
  })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: string;

  @ApiPropertyOptional({
    description:
      'Retail collections this variant is sold in. Replaces the whole list; [] removes the variant from every collection; omitted leaves it unchanged. Each code must be unique.',
    enum: CATALOG_COLLECTION_CODES,
    isArray: true,
    example: ['AURELIA'],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(CATALOG_COLLECTION_CODES, { each: true })
  collectionCodes?: string[];
}
