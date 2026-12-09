import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { PaginationMetaDto } from '../../../../common/docs/api-success-response';

export class ListOwnNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'true: only notifications not read yet',
    type: Boolean,
    default: false,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  unread?: boolean;
}

export class NotificationListMetaDto extends PaginationMetaDto {
  @ApiProperty({
    example: 3,
    description:
      'Unread notifications of the current user, whatever the filter and page',
  })
  unreadCount!: number;
}

export class MarkAllNotificationsReadDto {
  @ApiProperty({
    example: 3,
    description: 'Notifications marked read by this call (0 on a repeat)',
  })
  markedCount!: number;
}

export class InAppNotificationDto {
  @ApiProperty({ format: 'uuid' })
  notificationId!: string;
  @ApiProperty()
  notificationType!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty()
  body!: string;
  @ApiPropertyOptional()
  referenceType?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  referenceId?: string;
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
  @ApiPropertyOptional({ format: 'date-time' })
  readAt?: string;
}
