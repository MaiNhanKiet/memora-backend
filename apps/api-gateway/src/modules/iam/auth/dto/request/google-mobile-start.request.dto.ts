import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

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

  @ApiPropertyOptional({
    description:
      'Where the app wants the result, e.g. Linking.createURL("auth"): exp://192.168.1.5:8081/--/auth in Expo Go, memora://auth in the APK. Must match MOBILE_REDIRECT_URIS. The app receives {redirectUri}/{attemptId}?code=... or ?error=.... Omit to use the https App Link (MOBILE_APP_LINK_BASE_URL).',
    maxLength: 512,
    example: 'memora://auth',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  redirectUri?: string;
}
