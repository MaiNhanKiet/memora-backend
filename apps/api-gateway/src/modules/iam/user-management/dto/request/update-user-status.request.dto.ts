import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

const USER_STATUSES = ['ACTIVE', 'LOCKED', 'DISABLED'] as const;

export class UpdateUserStatusRequestDto {
  @ApiProperty({ enum: USER_STATUSES })
  @IsIn(USER_STATUSES)
  status!: (typeof USER_STATUSES)[number];

  @ApiPropertyOptional({
    enum: USER_STATUSES,
    description:
      'Optional guard: the status the client saw before this change. If the account has another status now (and is not already at the requested one), nothing is changed and the response is 409 with message STATUS_CHANGED:<currentStatus>. Omitted: current behaviour.',
  })
  @IsOptional()
  @IsIn(USER_STATUSES)
  expectedStatus?: (typeof USER_STATUSES)[number];
}
