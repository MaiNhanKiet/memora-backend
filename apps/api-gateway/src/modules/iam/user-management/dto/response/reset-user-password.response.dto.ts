import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ResetUserPasswordResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiPropertyOptional({
    description:
      'Generated password, returned only here and only when the request had none. Give it to the user over a separate channel. Do not log this value.',
  })
  temporaryPassword?: string;
}
