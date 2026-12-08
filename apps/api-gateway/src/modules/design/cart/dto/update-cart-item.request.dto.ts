import { ApiPropertyOptional } from '@nestjs/swagger';
import { POLISHING_3Y_PLAN_CODE } from '@app/contracts';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { GemstoneSelectionDto } from './add-cart-item.request.dto';

export class UpdateCartItemBodyDto {
  @ApiPropertyOptional({
    description:
      'Switch the item to another ACTIVE variant of the same ring template (for example another material). ' +
      'Current gemstone selections and target size are re-checked against the new variant unless replacements are sent in the same request. ' +
      'Nothing is saved when they no longer fit: the API returns 409 VARIANT_CHANGE_CONFLICT:<json>.',
    format: 'uuid',
    example: '5b7f2c9e-8a41-4d36-9f0e-2c1a7b3d4e5f',
  })
  @IsOptional()
  @IsUUID()
  templateVariantId?: string;

  @ApiPropertyOptional({
    description:
      'Replacement gemstone selections. An empty array clears the selection.',
    type: [GemstoneSelectionDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GemstoneSelectionDto)
  gemstoneSelections?: GemstoneSelectionDto[];

  @ApiPropertyOptional({
    description: 'New target size for the ring',
    example: 12.5,
  })
  @IsOptional()
  @IsNumber()
  targetSize?: number;

  @ApiPropertyOptional({
    description: 'Personalization package (NONE, FINGERPRINT, SOUNDWAVE)',
    example: 'NONE',
  })
  @IsOptional()
  @IsString()
  personalizationPackage?: string;

  @ApiPropertyOptional({
    description: 'Whether to enable Digital Memory',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  memoryEnabled?: boolean;

  @ApiPropertyOptional({
    description: 'Omit to keep the current plan, or use NONE to remove it',
    enum: ['NONE', POLISHING_3Y_PLAN_CODE],
    example: POLISHING_3Y_PLAN_CODE,
  })
  @IsOptional()
  @IsIn(['NONE', POLISHING_3Y_PLAN_CODE])
  maintenancePlan?: string;
}
