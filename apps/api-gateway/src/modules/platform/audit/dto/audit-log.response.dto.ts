import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AuditLogItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Người thực hiện. Không có: hệ thống tự làm.',
  })
  actorUserId?: string;

  @ApiProperty({ example: 'ROLE_ASSIGNED', description: 'Việc đã làm' })
  action!: string;

  @ApiProperty({
    example: 'users',
    description: 'Tên bảng bị tác động (users, roles, settings...)',
  })
  entityType!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID bản ghi bị tác động. Cài đặt không có ID.',
  })
  entityId?: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { deposit_percent: [50, 40] },
    description:
      'Mỗi trường đã đổi là `[trước, sau]`; ngoài ra có thể có thông tin đi kèm',
  })
  changes?: Record<string, unknown>;

  @ApiPropertyOptional({ example: '203.0.113.10' })
  ipAddress?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class AuditPaginationMetaDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 5 })
  totalPages!: number;
}

export class ListAuditLogsResponseDto {
  @ApiProperty({
    type: [AuditLogItemDto],
    description: 'Danh sách bản ghi, mới nhất trước',
  })
  items!: AuditLogItemDto[];

  @ApiProperty({
    type: AuditPaginationMetaDto,
    description: 'Thông tin phân trang',
  })
  meta!: AuditPaginationMetaDto;
}
