import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class LockedRingDto {
  @ApiProperty() ringItemId!: string;
  @ApiProperty() ringItemVersionId!: string;
}

export class ProductionLockDto {
  @ApiProperty() orderId!: string;
  @ApiPropertyOptional({ description: 'Absent while status is NOT_LOCKED' })
  lockId?: string;
  @ApiPropertyOptional({ description: 'Absent while status is NOT_LOCKED' })
  lockVersion?: number;
  @ApiProperty({ enum: ['ACTIVE', 'NOT_LOCKED'] }) status!: string;
  @ApiPropertyOptional({ description: 'Absent while status is NOT_LOCKED' })
  lockedAt?: string;
  @ApiProperty() finalConfirmationId!: string;
  @ApiProperty() quoteId!: string;
  @ApiProperty({ type: [LockedRingDto] }) items!: LockedRingDto[];
  @ApiPropertyOptional({
    enum: ['CONFLICT', 'RETRYING'],
    description:
      'Only when status is NOT_LOCKED. CONFLICT: a business precondition failed (see blockedCode). RETRYING: preconditions hold and the lock is still pending; poll again.',
  })
  blockedReason?: string;
  @ApiPropertyOptional({
    description:
      'Short code or message of the failed precondition, or PRODUCTION_LOCK_PENDING when RETRYING',
  })
  blockedCode?: string;
}
