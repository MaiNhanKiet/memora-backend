import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { POLISHING_3Y_PLAN_CODE } from '@app/contracts';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { GemstoneSelectionDto } from '../../../design/cart/dto/add-cart-item.request.dto';

export class EstimatePriceBodyDto {
  @ApiProperty({
    description: 'Template Variant UUID',
    example: 'v1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c',
  })
  @IsUUID()
  templateVariantId!: string;

  @ApiProperty({
    description: 'Target desired size for the ring',
    example: 13.0,
  })
  @IsNumber()
  targetSize!: number;

  @ApiPropertyOptional({
    description: 'Array of selected gemstone option UUIDs',
    type: [String],
    example: ['g1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  gemstoneOptionIds?: string[];

  @ApiPropertyOptional({
    type: [GemstoneSelectionDto],
    description:
      'Stone selections by slot, including a specific certified stone when required',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GemstoneSelectionDto)
  gemstoneSelections?: GemstoneSelectionDto[];

  @ApiPropertyOptional({
    description: 'Personalization package (NONE, FINGERPRINT, SOUNDWAVE)',
    example: 'SOUNDWAVE',
  })
  @IsOptional()
  @IsString()
  personalizationPackage?: string;

  @ApiPropertyOptional({
    description: 'Maintenance plan selected for this ring',
    enum: ['NONE', POLISHING_3Y_PLAN_CODE],
    default: 'NONE',
  })
  @IsOptional()
  @IsIn(['NONE', POLISHING_3Y_PLAN_CODE])
  maintenancePlan?: string;
}
