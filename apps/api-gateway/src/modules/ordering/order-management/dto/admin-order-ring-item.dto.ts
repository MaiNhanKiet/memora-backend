import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const FINAL_QUOTE_RING_ITEM_BLOCKERS = [
  'NO_CURRENT_VERSION',
  'UNSUPPORTED_PERSONALIZATION_PACKAGE',
  'VERSION_STATUS_NOT_READY',
  'DESIGN_NOT_MANAGER_APPROVED',
  'AWAITING_CUSTOMER_CONFIRMATION',
] as const;

export class AdminRingItemCurrentVersionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 2 })
  versionNo!: number;

  @ApiProperty({
    example: 'MANAGER_APPROVED',
    description:
      'DRAFT, SUBMITTED, MANAGER_APPROVED, CHANGES_REQUESTED, WITHDRAWN, SUPERSEDED, REVIEW_NOT_REQUIRED, ...',
  })
  status!: string;

  @ApiProperty({ example: 'INITIAL' })
  revisionKind!: string;

  @ApiPropertyOptional({ example: '2026-12-01T10:00:00.000Z' })
  submittedAt?: string;

  @ApiPropertyOptional({
    example: '2026-12-02T10:00:00.000Z',
    description:
      'When the customer confirmed this version (FINGERPRINT and SOUNDWAVE).',
  })
  customerConfirmedAt?: string;
}

export class AdminOrderRingItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 1 })
  itemNo!: number;

  @ApiProperty({ format: 'uuid' })
  currentVersionId!: string;

  @ApiProperty({ example: 2 })
  versionNo!: number;

  @ApiProperty({ example: 'FINGERPRINT' })
  personalizationPackage!: string;

  @ApiPropertyOptional({ type: AdminRingItemCurrentVersionDto, nullable: true })
  currentVersion!: AdminRingItemCurrentVersionDto | null;

  @ApiProperty({
    nullable: true,
    enum: FINAL_QUOTE_RING_ITEM_BLOCKERS,
    description:
      'null when this ring item satisfies the Final Quote gate. Otherwise the reason: NO_CURRENT_VERSION, UNSUPPORTED_PERSONALIZATION_PACKAGE, VERSION_STATUS_NOT_READY (NONE ring not REVIEW_NOT_REQUIRED), DESIGN_NOT_MANAGER_APPROVED, AWAITING_CUSTOMER_CONFIRMATION (approved but the customer has not confirmed the current version). Same rule Commerce applies when creating a Final Quote.',
  })
  finalQuoteBlocker!: (typeof FINAL_QUOTE_RING_ITEM_BLOCKERS)[number] | null;
}
