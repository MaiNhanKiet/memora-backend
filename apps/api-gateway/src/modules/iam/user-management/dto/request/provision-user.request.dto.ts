import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SYSTEM_ROLE_CODES } from '@app/contracts';
import {
  IsEmail,
  IsIn,
  IsNotIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsStrongPassword } from '../../../auth/decorators/is-strong-password.decorator';

const STAFF_ROLE_CODES = SYSTEM_ROLE_CODES.filter(
  (code) => code !== 'CUSTOMER',
);

export class ProvisionUserRequestDto {
  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  fullName!: string;

  @ApiProperty({ enum: STAFF_ROLE_CODES })
  @IsIn(STAFF_ROLE_CODES)
  @IsNotIn(['CUSTOMER'])
  roleCode!: (typeof STAFF_ROLE_CODES)[number];

  @ApiPropertyOptional({
    minLength: 8,
    maxLength: 128,
    description:
      'First password of the account. Omitted: IAM generates one and returns it once.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @IsStrongPassword()
  password?: string;
}
