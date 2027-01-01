import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IsStrongPassword } from '../../../auth/decorators/is-strong-password.decorator';

export class ResetUserPasswordRequestDto {
  @ApiPropertyOptional({
    minLength: 8,
    maxLength: 128,
    description:
      'The new password. Omitted: IAM generates one and returns it once.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @IsStrongPassword()
  password?: string;
}
