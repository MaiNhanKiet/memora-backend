import { ApiProperty } from '@nestjs/swagger';

export class ResetUserPasswordResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({
    description:
      'One-time temporary password of the staff account. Shown once; give it to the user over a separate channel. Do not log this value.',
  })
  temporaryPassword!: string;
}
