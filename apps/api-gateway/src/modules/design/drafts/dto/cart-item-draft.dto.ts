import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID } from 'class-validator';

export class GemstoneSelectionDto {
  @ApiProperty({ description: 'Slot index on the template', example: 1 })
  @IsInt()
  slotNumber!: number;

  @ApiProperty({
    description: 'Selected gemstone option UUID',
    example: 'g1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c',
  })
  @IsUUID()
  gemstoneOptionId!: string;

  @ApiPropertyOptional({
    description:
      'Exact inventory gemstone UUID, required for a certified option',
  })
  @IsOptional()
  @IsUUID()
  certifiedGemstoneId?: string;
}

export class CartItemDraftDto {
  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  draftId!: string;

  @ApiProperty({ example: 'v1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  templateVariantId!: string;

  @ApiProperty({ example: 'RT-CLASSIC-01' })
  templateCode!: string;

  @ApiProperty({ example: 'Classic Solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Yellow Gold 18K' })
  materialName!: string;

  @ApiProperty({ example: 12.0 })
  standardSize!: number;

  @ApiProperty({ example: 13.0 })
  targetSize!: number;

  @ApiProperty({ example: 'SOUNDWAVE' })
  personalizationPackage!: string;

  @ApiProperty({ example: true })
  memoryEnabled!: boolean;

  @ApiPropertyOptional({ example: 'POLISHING_3Y' })
  maintenancePlan?: string;

  @ApiProperty({ type: [GemstoneSelectionDto] })
  gemstoneSelections!: GemstoneSelectionDto[];

  @ApiProperty({ example: 15500000 })
  estimatedPrice!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: '2026-11-14T03:30:00.000Z' })
  estimatedPriceAt!: string;

  @ApiProperty({ example: 'IN_CART' })
  status!: string;

  @ApiProperty({ example: '2026-11-14T03:30:00.000Z' })
  createdAt!: string;

  @ApiProperty({
    example: '2026-11-14T03:35:00.000Z',
    description:
      'Last update time of the draft. Send back as expectedDrafts[].updatedAt when creating the order',
  })
  updatedAt!: string;

  @ApiPropertyOptional({
    description:
      "Present on GET cart only. True when the draft's ring blank and ordinary stones are all currently sellable; false means grey it out.",
    example: true,
  })
  inStock?: boolean;
}
