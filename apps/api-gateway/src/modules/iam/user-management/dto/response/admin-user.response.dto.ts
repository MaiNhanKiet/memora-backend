import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AdminUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ enum: ['ACTIVE', 'LOCKED', 'DISABLED'] })
  status!: string;

  @ApiProperty({ enum: ['LOCAL', 'GOOGLE', 'HYBRID'] })
  authProvider!: string;

  @ApiPropertyOptional()
  emailVerifiedAt?: string;

  @ApiPropertyOptional()
  lastLoginAt?: string;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;

  @ApiPropertyOptional({
    enum: ['STAFF', 'FORMER_STAFF', 'CUSTOMER'],
    description:
      'Only on GET /admin/users. STAFF: an active staff role (any role other than CUSTOMER), shown in Teams even when locked or also a customer. FORMER_STAFF: every staff role was revoked. CUSTOMER: never had a staff role.',
  })
  accountType?: 'STAFF' | 'FORMER_STAFF' | 'CUSTOMER';

  @ApiPropertyOptional({
    type: [String],
    description: 'Only on GET /admin/users: active role codes, sorted.',
    example: ['MANAGER'],
  })
  roleCodes?: string[];
}
