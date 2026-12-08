import { ApiProperty } from '@nestjs/swagger';

export class GoogleMobileStartResponseDto {
  @ApiProperty()
  attemptId!: string;

  @ApiProperty({
    description:
      'Gateway URL to open in the system browser: /api/v1/auth/google?attemptId=...',
  })
  authorizationUrl!: string;

  @ApiProperty({ example: 600, description: 'Attempt lifetime in seconds' })
  expiresIn!: number;
}
