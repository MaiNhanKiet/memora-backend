import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ACCOUNT_TYPES, USER_STATUSES, type AccountType } from '@app/contracts';

export class AdminUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ enum: ACCOUNT_TYPES })
  accountType!: AccountType;

  @ApiProperty({ enum: USER_STATUSES })
  status!: string;

  @ApiPropertyOptional()
  email?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  emailVerifiedAt?: string;

  @ApiPropertyOptional({ example: '+84******678' })
  phoneMasked?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  phoneVerifiedAt?: string;

  @ApiProperty()
  hasPassword!: boolean;

  @ApiProperty()
  googleLinked!: boolean;

  @ApiProperty({ type: [String], example: ['MANAGER'] })
  roleCodes!: string[];

  @ApiPropertyOptional({ format: 'date-time' })
  lastLoginAt?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
