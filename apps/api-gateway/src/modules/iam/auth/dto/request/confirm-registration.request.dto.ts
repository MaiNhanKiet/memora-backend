import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class ConfirmRegistrationRequestDto {
  @ApiProperty({ description: 'data.registrationId of POST /auth/register' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  registrationId!: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6 })
  @Matches(/^\d{6}$/, { message: 'otp must be a 6-digit code' })
  otp!: string;
}
