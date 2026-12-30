import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  GUEST_VERIFICATION_OUTCOME,
  type GuestVerificationOutcome,
} from '@app/contracts';

export class GuestSessionResponseDto {
  @ApiProperty({
    description:
      'Anonymous guest session token (header X-Guest-Session). Returned once.',
  })
  guestSessionToken!: string;

  @ApiProperty({ example: '2026-11-22T00:00:00.000Z' })
  expiresAt!: string;
}

export class EmailCodeChallengeDto {
  @ApiProperty({ description: 'Send it back together with the code' })
  challengeId!: string;

  @ApiProperty({ example: 300, description: 'Until the code stops working' })
  expiresInSeconds!: number;

  @ApiProperty({ example: 60, description: 'Until a new code can be sent' })
  retryAfterSeconds!: number;
}

export class GuestVerificationResponseDto {
  @ApiProperty({
    enum: Object.values(GUEST_VERIFICATION_OUTCOME),
    description:
      'ACCOUNT_EXISTS: the email belongs to a registered account. Offer sign-in.',
  })
  outcome!: GuestVerificationOutcome;

  @ApiProperty({ example: 'lan@example.com' })
  email!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'GUEST_VERIFIED only' })
  userId?: string;

  @ApiPropertyOptional({
    description:
      'GUEST_VERIFIED only. Header X-Guest-Access of the guest routes. Not a login token.',
  })
  guestAccessToken?: string;

  @ApiPropertyOptional({ example: 86400, description: 'GUEST_VERIFIED only' })
  guestAccessExpiresInSeconds?: number;
}
