import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ConfirmGuestVerificationRequestDto {
  @ApiProperty({
    description:
      'Firebase ID token of the phone sign-in the client just finished (at most 10 minutes old)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  firebaseIdToken!: string;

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
