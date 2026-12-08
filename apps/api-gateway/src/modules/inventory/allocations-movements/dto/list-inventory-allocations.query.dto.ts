import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class ListInventoryAllocationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Order UUID. Send orderId or ringItemId (at least one).',
  })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ring item UUID. Send orderId or ringItemId (at least one).',
  })
  @IsOptional()
  @IsUUID()
  ringItemId?: string;

  @ApiPropertyOptional({
    enum: ['HOLD', 'RESERVED', 'ALLOCATED', 'CONSUMED', 'RELEASED'],
  })
  @IsOptional()
  @IsIn(['HOLD', 'RESERVED', 'ALLOCATED', 'CONSUMED', 'RELEASED'])
  status?: string;
}
