import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class SyncGuestOrdersRequestDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Client idempotency key. Repeating the same requestId after a successful sync returns the same linked identity.',
  })
  @IsUUID()
  requestId!: string;
}
