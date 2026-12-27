import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ResendVerificationRequestDto {
  @ApiProperty({ description: 'data.registrationId of POST /auth/register' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  registrationId!: string;
}
