import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ProvisionUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  roleCode!: string;

  @ApiPropertyOptional({
    description:
      'Generated password, returned only here and only when the request had none. Do not log this value.',
  })
  initialPassword?: string;
}
