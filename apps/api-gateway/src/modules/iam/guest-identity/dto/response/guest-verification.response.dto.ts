import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  GUEST_VERIFICATION_OUTCOME,
  type GuestVerificationOutcome,
} from '@app/contracts';

export class GuestVerificationResponseDto {
  @ApiProperty({
    enum: Object.values(GUEST_VERIFICATION_OUTCOME),
    description:
      'ACCOUNT_EXISTS: the phone belongs to a registered account. Offer sign-in, or continue with the guest session.',
  })
  outcome!: GuestVerificationOutcome;

  @ApiProperty({ example: '+84912345678' })
  phone!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'GUEST_VERIFIED only' })
  userId?: string;

  @ApiPropertyOptional({
    description:
      'GUEST_VERIFIED only. Guest access token for guest order routes (header X-Guest-Access). Not a login token.',
  })
  guestAccessToken?: string;

  @ApiPropertyOptional({ example: 86400, description: 'GUEST_VERIFIED only' })
  guestAccessExpiresInSeconds?: number;

  @ApiPropertyOptional({
    description:
      'ACCOUNT_EXISTS only, when the request had no X-Guest-Session: a new guest session.',
  })
  guestSessionToken?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  guestSessionExpiresAt?: string;
}

export class GuestSessionResponseDto {
  @ApiProperty({
    description:
      'Anonymous guest session token (header X-Guest-Session). Returned once.',
  })
  guestSessionToken!: string;

  @ApiProperty({ example: '2026-11-22T00:00:00.000Z' })
  expiresAt!: string;
}
