import { ApiProperty } from '@nestjs/swagger';
import { SYSTEM_ROLE_CODES, type SystemRoleCode } from '@app/contracts';
import { IsIn } from 'class-validator';

export class AssignUserRoleRequestDto {
  @ApiProperty({ enum: SYSTEM_ROLE_CODES })
  @IsIn(SYSTEM_ROLE_CODES)
  roleCode!: SystemRoleCode;
}
