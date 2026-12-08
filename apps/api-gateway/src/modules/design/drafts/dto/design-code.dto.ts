import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { GemstoneSelectionDto } from '../../cart/dto/add-cart-item.request.dto';
import { CartItemDraftDto } from '../../cart/dto/cart.response.dto';

export class DesignCodeBodyDto {
  @ApiProperty({
    description: 'Design Code issued by DESIG-009',
    minLength: 1,
    maxLength: 80,
  })
  @IsString()
  @Length(1, 80)
  code!: string;

  @ApiPropertyOptional({ type: [GemstoneSelectionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => GemstoneSelectionDto)
  gemstoneSelections?: GemstoneSelectionDto[];
}

export class RedeemDesignCodeBodyDto extends DesignCodeBodyDto {
  @ApiPropertyOptional({ description: 'Estimated price shown in preview' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  previewEstimatedPrice?: number;

  @ApiPropertyOptional({
    description:
      'Optional guard: sourceRevision returned by preview. If the source design changed since, nothing is copied and the response is 409 with message DESIGN_CODE_CHANGED:<currentRevision>. Omitted: current behaviour.',
    example: '3f2a9c1d8b7e6a50',
  })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  expectedSourceRevision?: string;
}

export class PreviewDesignCodeResponseDto {
  @ApiProperty() templateVariantId!: string;
  @ApiProperty() targetSize!: number;
  @ApiProperty() personalizationPackage!: string;
  @ApiPropertyOptional() maintenancePlan?: string;
  @ApiProperty({ type: [GemstoneSelectionDto] })
  gemstoneSelections!: GemstoneSelectionDto[];
  @ApiProperty({ type: [Number] }) requiredCertifiedSlots!: number[];
  @ApiPropertyOptional({
    description: 'Omitted until required certified gemstones are selected',
  })
  estimatedPrice?: number;
  @ApiProperty({ example: 'VND' }) currency!: string;
  @ApiProperty() expiresAt!: string;
  @ApiProperty({
    description:
      'Fingerprint of the source design configuration; send it as expectedSourceRevision when redeeming',
  })
  sourceRevision!: string;
}

export class RedeemDesignCodeResponseDto {
  @ApiProperty({ type: CartItemDraftDto }) draft!: CartItemDraftDto;
  @ApiProperty() estimatedPrice!: number;
  @ApiProperty({ example: 'VND' }) currency!: string;
  @ApiProperty() priceChanged!: boolean;
  @ApiPropertyOptional() previousEstimatedPrice?: number;
}
