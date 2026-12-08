import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Matches } from 'class-validator';

export class GoogleMobileStartRequestDto {
  @ApiProperty({
    description:
      'PKCE S256 challenge: base64url(sha256(codeVerifier)), 43-128 base64url characters',
    minLength: 43,
    maxLength: 128,
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43,128}$/)
  codeChallenge!: string;

  @ApiProperty({ enum: ['S256'] })
  @IsIn(['S256'])
  codeChallengeMethod!: 'S256';
}
