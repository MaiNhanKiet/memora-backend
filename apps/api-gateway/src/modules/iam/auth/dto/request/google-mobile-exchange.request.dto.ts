import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class GoogleMobileExchangeRequestDto {
  @ApiProperty({ description: 'Attempt id from the start response' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  attemptId!: string;

  @ApiProperty({ description: 'Single-use code received on the App Link' })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{32,128}$/)
  code!: string;

  @ApiProperty({
    description: 'PKCE code verifier whose S256 challenge started the attempt',
    minLength: 43,
    maxLength: 128,
  })
  @IsString()
  @Matches(/^[A-Za-z0-9._~-]{43,128}$/)
  codeVerifier!: string;
}
