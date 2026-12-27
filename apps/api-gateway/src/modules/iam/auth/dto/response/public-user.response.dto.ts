import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ACCOUNT_TYPES, USER_STATUSES, type AccountType } from '@app/contracts';

export class PublicUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ enum: ACCOUNT_TYPES })
  accountType!: AccountType;

  @ApiProperty({ enum: USER_STATUSES })
  status!: string;

  @ApiPropertyOptional({ example: 'ada@example.com' })
  email?: string;

  @ApiProperty()
  emailVerified!: boolean;

  @ApiPropertyOptional({ format: 'date-time' })
  emailVerifiedAt?: string;

  @ApiPropertyOptional({ example: '+84912345678' })
  phone?: string;

  @ApiProperty()
  phoneVerified!: boolean;

  @ApiPropertyOptional({ format: 'date-time' })
  phoneVerifiedAt?: string;

  @ApiProperty()
  hasPassword!: boolean;

  @ApiProperty()
  googleLinked!: boolean;

  @ApiPropertyOptional({ format: 'date-time' })
  lastLoginAt?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
