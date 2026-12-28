import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class VerifyMyPhoneRequestDto {
  @ApiProperty({
    description:
      'Firebase ID token of the phone sign-in the client just finished (at most 10 minutes old)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  firebaseIdToken!: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Consent to move the orders and designs of the guest profile with this phone into the account',
  })
  @IsOptional()
  @IsBoolean()
  mergeGuestData?: boolean;
}
