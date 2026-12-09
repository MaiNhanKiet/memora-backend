import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  Min,
  ValidateNested,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  IsUUID,
} from 'class-validator';

export class RingItemGemstoneSelectionBodyDto {
  @ApiProperty({ example: 1, description: 'Existing slot of this version' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  slotNumber!: number;

  @ApiProperty({
    format: 'uuid',
    description:
      'Ordinary (not certified-required) option compatible with the slot group of the version variant',
  })
  @IsUUID()
  gemstoneOptionId!: string;
}

/**
 * ORDER-009 body. gemstoneSelections may swap the option of existing slots of a DRAFT version
 * (ordinary stones only, same slots and groups, no stock check); certified stones, slot count
 * and positions cannot change here.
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
    description:
      'Updated target size in scale (DRAFT version only). Must be greater than 0: 0 or a negative value returns 400.',
    example: 14.5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  targetSize?: number;

  @ApiPropertyOptional({
    description: 'Reason for version update',
    example: 'Customer requested size increase before final quote',
  })
  @IsOptional()
  @IsString()
  changeReason?: string;

  @ApiPropertyOptional({
    description:
      'Digital Memory on/off; false is applied (turns it off). Sent alone (no targetSize, changeReason or gemstoneSelections) it may change on a FINGERPRINT/SOUNDWAVE ring in any version status until the Final Confirmation, without a new version, without using the edit quota and without changing the price (409 MEMORY_CHANGE_LOCKED afterwards). NONE rings cannot enable it (400).',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  memoryEnabled?: boolean;

  @ApiPropertyOptional({
    type: [RingItemGemstoneSelectionBodyDto],
    description:
      'Swap the option of existing ordinary stone slots of the DRAFT version. 400 for a slot the version does not have, an incompatible or certified-required option, or a slot holding a certified stone. Slots not listed are unchanged.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RingItemGemstoneSelectionBodyDto)
  gemstoneSelections?: RingItemGemstoneSelectionBodyDto[];
}

export class OpenRingItemDesignDraftBodyDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The current version the client is looking at. Another current version returns 409 VERSION_CHANGED:<currentVersionId>.',
  })
  @IsUUID()
  expectedVersionId!: string;
}

export class ConfirmRingItemDesignBodyDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The current MANAGER_APPROVED version being confirmed. Another current version returns 409 VERSION_CHANGED:<currentVersionId>.',
  })
  @IsUUID()
  expectedVersionId!: string;
}

export class DiscardRingItemDesignDraftQueryDto {
  @ApiProperty({ format: 'uuid', description: 'The open draft version id' })
  @IsUUID()
  expectedDraftVersionId!: string;
}

export class RingItemDesignEditStateDto {
  @ApiProperty({ example: 1 })
  customerEditQuota!: number;

  @ApiProperty({ example: 0 })
  customerEditUsed!: number;

  @ApiProperty({ description: 'Edit & Resubmit button (uses the quota)' })
  canOpenCustomerEdit!: boolean;

  @ApiProperty({ description: 'Revise after REQUEST_CHANGES (free)' })
  canOpenRequestedRevision!: boolean;

  @ApiProperty()
  canDiscardDraft!: boolean;

  @ApiProperty({
    description: 'Current version is MANAGER_APPROVED and not confirmed',
  })
  canConfirm!: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  openDraftVersionId?: string;

  @ApiPropertyOptional()
  confirmedAt?: string;

  @ApiProperty({
    description:
      'The design lifecycle no longer applies (order past the design phase)',
  })
  locked!: boolean;
}

export class RingItemVersionStatusResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty()
  versionNo!: number;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  previousStatus!: string;

  @ApiProperty()
  changed!: boolean;

  @ApiProperty({
    format: 'uuid',
    description:
      'Open: the base version. Discard: the version that is current again.',
  })
  parentVersionId!: string;
}

export class ConfirmRingItemDesignResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty()
  confirmedAt!: string;

  @ApiProperty({ description: 'false on an idempotent repeat' })
  changed!: boolean;
}

export class RingItemVersionGemstoneDto {
  @ApiProperty({ example: 1 })
  slotNumber!: number;

  @ApiProperty({ format: 'uuid' })
  gemstoneSlotId!: string;

  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiProperty({ example: 'DIAMOND' })
  gemstoneType!: string;

  @ApiProperty({ example: 'Round Diamond 3.0 mm' })
  gemstoneName!: string;

  @ApiProperty({ example: 'ROUND' })
  shape!: string;

  @ApiProperty({ example: 0.1 })
  caratWeight!: number;

  @ApiProperty({ example: 'D' })
  color!: string;

  @ApiProperty({ example: 'VS1' })
  clarity!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  certifiedGemstoneId?: string;

  @ApiPropertyOptional({ example: 'GIA-2141438171' })
  certificateNumber?: string;

  @ApiProperty({
    example: 'Round Diamond 3.0 mm',
    description: 'Same value as gemstoneName',
  })
  optionName!: string;
}

/** One version of ORDER-008. Field names are the gRPC wire names. */
export class RingItemVersionSummaryDto {
  @ApiProperty({ format: 'uuid', description: 'Version UUID' })
  id!: string;

  @ApiProperty({ description: 'Version number (1-based)', example: 1 })
  versionNo!: number;

  @ApiProperty({ example: 'MANAGER_APPROVED' })
  status!: string;

  @ApiProperty({
    description:
      "True for the ring item's current version, false for the others (always present)",
  })
  isCurrent!: boolean;

  @ApiProperty({ description: 'Target ring size', example: 14.5 })
  targetSize!: number;

  @ApiProperty({ enum: ['NONE', 'FINGERPRINT', 'SOUNDWAVE'] })
  personalizationPackage!: string;

  @ApiProperty({
    description: 'Digital Memory flag of this version (always present)',
  })
  memoryEnabled!: boolean;

  @ApiPropertyOptional({ description: 'Reason for change' })
  changeReason?: string;

  @ApiProperty({ format: 'uuid' })
  templateVariantId!: string;

  @ApiProperty()
  templateCode!: string;

  @ApiProperty()
  templateName!: string;

  @ApiProperty()
  materialName!: string;

  @ApiProperty({
    type: [RingItemVersionGemstoneDto],
    description: 'Stones of this version by slot',
  })
  gemstones!: RingItemVersionGemstoneDto[];

  @ApiProperty({ description: 'Creation ISO timestamp' })
  createdAt!: string;

  @ApiProperty({
    description:
      'Content revision (hash of target size, memory flag, change reason and stones). Send it back as expectedRevision on PATCH versions/current.',
  })
  revision!: string;

  @ApiPropertyOptional({
    enum: ['INITIAL', 'CUSTOMER_EDIT', 'MANAGER_REQUESTED'],
  })
  revisionKind?: string;

  @ApiPropertyOptional({ description: 'When the version became SUBMITTED' })
  submittedAt?: string;

  @ApiPropertyOptional({
    description: 'When the customer confirmed the approved design',
  })
  customerConfirmedAt?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  parentVersionId?: string;
}

export class ListRingItemVersionsResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({
    description: 'Version history, oldest first',
    type: [RingItemVersionSummaryDto],
  })
  versions!: RingItemVersionSummaryDto[];

  @ApiPropertyOptional({
    type: RingItemDesignEditStateDto,
    description: 'Absent for NONE ring items',
  })
  designEdit?: RingItemDesignEditStateDto;
}

/** ORDER-009 response. Field names are the gRPC wire names. */
export class UpdateCurrentRingItemVersionResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Ring Item UUID' })
  ringItemId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The current version that was updated (no new version is created)',
  })
  versionId!: string;

  @ApiProperty({ description: 'Version number', example: 1 })
  versionNo!: number;

  @ApiProperty({ example: 'DRAFT' })
  status!: string;

  @ApiProperty({ description: 'Target size after the update', example: 14.5 })
  targetSize!: number;

  @ApiPropertyOptional({ description: 'Reason for change' })
  changeReason?: string;

  @ApiProperty({
    description:
      'ISO timestamp. ring_item_versions has no updated_at column: this is the creation time of the version.',
  })
  updatedAt!: string;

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
