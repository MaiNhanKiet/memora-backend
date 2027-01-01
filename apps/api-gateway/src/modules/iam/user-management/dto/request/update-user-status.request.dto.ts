import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { USER_STATUSES, type UserStatus } from '@app/contracts';
import { IsIn, IsOptional } from 'class-validator';

export class UpdateUserStatusRequestDto {
  @ApiProperty({
    enum: USER_STATUSES,
    description:
      'INACTIVE: left the company, keeps the roles. LOCKED: blocked. Both end every session at once.',
  })
  @IsIn(USER_STATUSES)
  status!: UserStatus;

  @ApiPropertyOptional({
    enum: USER_STATUSES,
    description:
      'Optional guard: the status the client saw before this change. If the account has another status now (and is not already at the requested one), nothing is changed and the response is 409 with message STATUS_CHANGED:<currentStatus>. Omitted: current behaviour.',
  })
  @IsOptional()
  @IsIn(USER_STATUSES)
  expectedStatus?: UserStatus;
}
