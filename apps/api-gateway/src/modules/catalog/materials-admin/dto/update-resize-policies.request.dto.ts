import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdateResizePoliciesBodyDto {
  @ApiPropertyOptional({
    description:
      'Optional guard: the `updatedAt` of the variant as the client last read it (from the variant list, this response or GET /admin/catalog/resize-policies). If another editor changed it since, nothing is updated and the response is 409 with message VARIANT_CHANGED:<currentUpdatedAt>. Omitted: current behaviour.',
    example: '2026-12-07T08:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;

  @ApiPropertyOptional({
    description: 'Max size expansion allowed in scale',
    example: 2.0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxUpDelta?: number;

  @ApiPropertyOptional({
    description: 'Max size reduction allowed in scale',
    example: 2.0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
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
    description: 'Minimum remaining wall thickness in mm',
    example: 1.2,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minRemainingWallThicknessMm?: number;

  @ApiPropertyOptional({
    description: 'Max safe engraving depth in mm',
    example: 0.3,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxSafeEngravingDepthMm?: number;
}
