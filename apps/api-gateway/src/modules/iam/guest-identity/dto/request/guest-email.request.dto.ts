import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class SendGuestEmailCodeRequestDto {
  @ApiProperty({ example: 'lan@example.com', maxLength: 255 })
  @IsEmail()
  @MaxLength(255)
  email!: string;
}

export class VerifyGuestEmailRequestDto {
  @ApiProperty({ description: '`challengeId` of `POST /guest/email/code`' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeId!: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6 })
  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit code' })
  code!: string;
}
