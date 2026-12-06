import { ApiProperty } from '@nestjs/swagger';

class LockedRingDto {
  @ApiProperty() ringItemId!: string;
  @ApiProperty() ringItemVersionId!: string;
}

export class ProductionLockDto {
  @ApiProperty() orderId!: string;
  @ApiProperty() lockId!: string;
  @ApiProperty() lockVersion!: number;
  @ApiProperty() status!: string;
  @ApiProperty() lockedAt!: string;
  @ApiProperty() finalConfirmationId!: string;
  @ApiProperty() quoteId!: string;
  @ApiProperty({ type: [LockedRingDto] }) items!: LockedRingDto[];
}
