import { ApiProperty } from '@nestjs/swagger';

/** Answer of both the assign and the revoke route. */
export class UserRoleResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'MANAGER' })
  roleCode!: string;
}
