import { ApiProperty } from '@nestjs/swagger';
import { GUEST_EMAIL_OUTCOME, type GuestEmailOutcome } from '@app/contracts';

export class EmailCodeChallengeDto {
  @ApiProperty({ description: 'Send it back together with the code' })
  challengeId!: string;

  @ApiProperty({ example: 300, description: 'Until the code stops working' })
  expiresInSeconds!: number;

  @ApiProperty({ example: 60, description: 'Until a new code can be sent' })
  retryAfterSeconds!: number;
}

export class GuestEmailResponseDto {
  @ApiProperty({ enum: Object.values(GUEST_EMAIL_OUTCOME) })
  outcome!: GuestEmailOutcome;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'GUEST_VERIFIED only. Header X-Guest-Access of the claim routes. Not a login token.',
  })
  guestAccessToken!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 86400 })
  guestAccessExpiresInSeconds!: number | null;
}
