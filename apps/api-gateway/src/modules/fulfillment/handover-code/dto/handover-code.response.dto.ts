import { ApiProperty } from '@nestjs/swagger';

export class HandoverCodeDto {
  @ApiProperty({
    nullable: true,
    type: String,
    example: '048213',
    description:
      'Six digits, for the shipper when the customer has the rings; the QR on the page holds the same digits. `null` while it is locked.',
  })
  code!: string | null;

  @ApiProperty({
    description: 'Too many wrong tries: the store makes a new one',
  })
  isLocked!: boolean;
}
