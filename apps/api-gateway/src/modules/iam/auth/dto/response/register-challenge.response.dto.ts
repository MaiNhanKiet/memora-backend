import { ApiProperty } from '@nestjs/swagger';

export class RegisterChallengeResponseDto {
  @ApiProperty({
    description:
      'Send it with the emailed code. It is shown only here, and only its holder can confirm this registration.',
  })
  registrationId!: string;

  @ApiProperty({
    example: 300,
    description: 'Seconds until the registration and its code expire',
  })
  expiresInSeconds!: number;
}
