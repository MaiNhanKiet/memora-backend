import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  IsUUID,
} from 'class-validator';

/**
 * ORDER-009 body. Gemstones cannot change here: after ordering, a gemstone
 * change goes through a design change request (MF02-AF02), so this body
 * carries no gemstoneSelections and a request that sends it is rejected (400).
 */
export class UpdateCurrentRingItemVersionBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Optional guard: the current version id as the client last saw it. If the current version is another one, nothing is changed and the response is 409 with message VERSION_CHANGED:<currentVersionId>. Omitted: current behaviour.',
  })
  @IsOptional()
  @IsUUID()
  expectedVersionId?: string;

  @ApiPropertyOptional({
    description:
      'Optional guard: the content `revision` of the current version as the client last read it (GET .../versions or the previous PATCH). If the content changed since, nothing is written and the response is 409 with message VERSION_CONTENT_CHANGED:<currentRevision>. Omitted: current behaviour.',
    example: '3f2a9c1d8b7e6a50',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedRevision?: string;

  @ApiPropertyOptional({
    description: 'Updated target size in scale',
    example: 14.5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  targetSize?: number;

  @ApiPropertyOptional({
    description: 'Reason for version update',
    example: 'Customer requested size increase before final quote',
  })
  @IsOptional()
  @IsString()
  changeReason?: string;

  @ApiPropertyOptional({
    description: 'Whether digital memory feature is enabled',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  memoryEnabled?: boolean;
}

export class RingItemVersionGemstoneDto {
  @ApiProperty({ example: 1 })
  slotNumber!: number;

  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiProperty({ example: 'Round Diamond 3.0 mm' })
  optionName!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiPropertyOptional({ example: 'GIA-2141438171' })
  certificateNumber?: string;
}

export class RingItemVersionSummaryDto {
  @ApiProperty({ description: 'Version UUID' })
  versionId!: string;

  @ApiProperty({ description: 'Ring Item UUID' })
  ringItemId!: string;

  @ApiProperty({ description: 'Version number (1-based)' })
  versionNumber!: number;

  @ApiProperty({ description: 'Whether this is the current active version' })
  isCurrent!: boolean;

  @ApiProperty({ description: 'Target ring size' })
  targetSize!: number;

  @ApiPropertyOptional({ description: 'Reason for change' })
  changeReason?: string;

  @ApiProperty({ description: 'Creation ISO timestamp' })
  createdAt!: string;

  @ApiProperty({
    description:
      'Content revision (hash of target size, memory flag, change reason). Send it back as expectedRevision on PATCH versions/current.',
  })
  revision!: string;

  @ApiProperty({
    type: [RingItemVersionGemstoneDto],
    description:
      'Stones of this version by slot. The response carries more per-stone fields (type, shape, carat weight, color, clarity, gemstoneSlotId).',
  })
  gemstones!: RingItemVersionGemstoneDto[];
}

export class ListRingItemVersionsResponseDto {
  @ApiProperty({
    description: 'List of historical versions',
    type: [RingItemVersionSummaryDto],
  })
  versions!: RingItemVersionSummaryDto[];
}

export class UpdateCurrentRingItemVersionResponseDto {
  @ApiProperty({ description: 'Order UUID' })
  orderId!: string;

  @ApiProperty({ description: 'Ring Item UUID' })
  ringItemId!: string;

  @ApiProperty({ description: 'New Version UUID' })
  newVersionId!: string;

  @ApiProperty({ description: 'New version number' })
  versionNumber!: number;

  @ApiProperty({ description: 'Updated target size' })
  targetSize!: number;

  @ApiProperty({
    description: 'Content revision after this update',
  })
  revision!: string;
}

export class RingItemMemoryCardDto {
  @ApiProperty({ example: 'm1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'PENDING' })
  status!: string;
}

class RingItemReplacementCertificateDto {
  @ApiProperty({ format: 'uuid' })
  gemstoneSlotId!: string;

  @ApiProperty()
  lockedCertificateProvider!: string;

  @ApiProperty()
  lockedCertificateNumber!: string;

  @ApiProperty()
  certificateProvider!: string;

  @ApiProperty()
  certificateNumber!: string;
}

export class RingItemDetailResponseDto {
  @ApiProperty({ example: 'r1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'o1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  orderId!: string;

  @ApiProperty({ example: 1 })
  itemNo!: number;

  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  sourceRingDesignDraftId!: string;

  @ApiProperty({ example: 'v1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  currentVersionId!: string;

  @ApiProperty({ example: 1 })
  versionNo!: number;

  @ApiProperty({ example: 'RT-CLASSIC-01' })
  templateCode!: string;

  @ApiProperty({ example: 'Classic Solitaire' })
  templateName!: string;

  @ApiProperty({ example: 'Yellow Gold 18K' })
  materialName!: string;

  @ApiProperty({ example: 13.0 })
  targetSize!: number;

  @ApiProperty({ example: 'SOUNDWAVE' })
  personalizationPackage!: string;

  @ApiProperty({ example: true })
  memoryEnabled!: boolean;

  @ApiPropertyOptional({ example: 'POLISHING_3Y' })
  maintenancePlan?: string;

  @ApiPropertyOptional({ type: [RingItemReplacementCertificateDto] })
  replacementCertificates?: RingItemReplacementCertificateDto[];

  @ApiPropertyOptional({ type: RingItemMemoryCardDto })
  memoryCard?: RingItemMemoryCardDto;

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  createdAt!: string;
}
