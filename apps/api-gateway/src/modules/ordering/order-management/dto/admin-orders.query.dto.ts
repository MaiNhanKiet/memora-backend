import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  ORDER_LIMITS,
  ORDER_STATUSES,
  ORDER_WAITS,
  type OrderStatus,
  type OrderWait,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class ListAdminOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  @ApiPropertyOptional({
    example: '0901234567',
    maxLength: ORDER_LIMITS.SEARCH_LENGTH,
    description: 'A part of the order code, or of the recipient or the phone',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ORDER_LIMITS.SEARCH_LENGTH)
  search?: string;

  @ApiPropertyOptional({
    enum: ORDER_WAITS,
    description:
      'STOCK, FINGERPRINT: orders with a ring that waits for a blank or a stone, or for a print. PICKUP, DELIVERY_DATE: the rings are ready and no delivery is booked; they are collected at the store, or the customer has to pick a day.',
  })
  @IsOptional()
  @IsIn(ORDER_WAITS)
  waiting?: OrderWait;
}
