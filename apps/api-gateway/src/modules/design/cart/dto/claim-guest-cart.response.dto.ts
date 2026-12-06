import { ApiProperty } from '@nestjs/swagger';

class ClaimedCartDraftDto {
  @ApiProperty() sourceDraftId!: string;
  @ApiProperty() draftId!: string;
  @ApiProperty() previousEstimatedPrice!: number;
  @ApiProperty() estimatedPrice!: number;
  @ApiProperty() priceChanged!: boolean;
}

class ClaimGuestCartIssueDto {
  @ApiProperty() draftId!: string;
  @ApiProperty() code!: string;
  @ApiProperty() message!: string;
}

export class ClaimGuestCartResponseDto {
  @ApiProperty() cartId!: string;
  @ApiProperty({ type: [ClaimedCartDraftDto] }) drafts!: ClaimedCartDraftDto[];
  @ApiProperty({ type: [ClaimGuestCartIssueDto] })
  issues!: ClaimGuestCartIssueDto[];
}
