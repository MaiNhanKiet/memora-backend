import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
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

  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 150,
    description: 'Used only when the guest profile is created by this call',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  fullName?: string;
}
