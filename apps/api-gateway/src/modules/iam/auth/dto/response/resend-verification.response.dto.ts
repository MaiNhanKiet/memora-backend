import { ApiProperty } from '@nestjs/swagger';

export class ResendVerificationResponseDto {
  @ApiProperty({
    example: 300,
    description: 'Seconds until the registration and its new code expire',
  })
  expiresInSeconds!: number;
}
