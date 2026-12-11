import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, Matches } from 'class-validator';

export class ArchivePricingRuleBodyDto {
  @ApiProperty({
    description:
      'Id of the ACTIVE rule the manager is stopping (must equal ruleId). If the rule is no longer ACTIVE: 409 ACTIVE_RULE_CHANGED:<current active id or NONE>.',
    format: 'uuid',
  })
  @IsUUID()
  expectedActiveRuleId!: string;
}

export class ActivatePricingRuleBodyDto {
  @ApiPropertyOptional({
    description:
      'Optional guard: the id of the ACTIVE rule of the same scope (rule type plus delivery zone, cancellation stage, redelivery reason or variant and resize direction) as the manager compared against, or the literal `NONE` when no active rule was expected. If the current active rule differs, nothing is activated and the response is 409 with message ACTIVE_RULE_CHANGED:<currentActiveRuleId or NONE>. Omitted: current behaviour (archives whatever is active in scope).',
    example: 'NONE',
  })
  @IsOptional()
  @Matches(
    /^(NONE|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
    { message: 'expectedActiveRuleId must be a UUID or NONE' },
  )
  expectedActiveRuleId?: string;
}
