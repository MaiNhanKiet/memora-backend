import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AbandonCartBodyDto {
  @ApiProperty({
    format: 'uuid',
    description: 'ID of the cart the customer chose to abandon',
  })
  @IsUUID()
  expectedCartId!: string;
}
