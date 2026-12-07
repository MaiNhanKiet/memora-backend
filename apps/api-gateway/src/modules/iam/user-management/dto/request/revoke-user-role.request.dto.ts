import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class RevokeUserRoleRequestDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Optional guard: the assignmentId (from GET /admin/users/{userId}/roles) the client intends to revoke. If the active assignment of this role is a different one, nothing is revoked and the response is 409 with message ASSIGNMENT_CHANGED:<currentAssignmentId>. Only that assignment is revoked. Omitted: current behaviour.',
  })
  @IsOptional()
  @IsUUID()
  expectedAssignmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
