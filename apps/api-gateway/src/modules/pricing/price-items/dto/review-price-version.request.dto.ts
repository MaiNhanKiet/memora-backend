import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

export class ApprovePriceVersionBodyDto {
  @ApiPropertyOptional({
    description: 'Approval review notes',
    example: 'Approved based on updated gold spot price',
  })
  @IsOptional()
  @IsString()
  reviewNote?: string;

  @ApiPropertyOptional({
    description:
      'Optional guard: the id of the ACTIVE version of this price item as the manager compared against, or the literal `NONE` when no active version was expected. If the current active version differs, nothing is approved and the response is 409 with message ACTIVE_PRICE_CHANGED:<currentActiveVersionId or NONE>. Omitted: current behaviour (supersedes whatever is active).',
    example: 'NONE',
  })
  @IsOptional()
  @Matches(
    /^(NONE|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
    { message: 'expectedActiveVersionId must be a UUID or NONE' },
  )
  expectedActiveVersionId?: string;
}

export class RejectPriceVersionBodyDto {
  @ApiPropertyOptional({
    description: 'Rejection reason',
    example: 'Price too low compared to market floor',
  })
  @IsOptional()
  @IsString()
  reviewNote?: string;
}
