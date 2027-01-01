import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  NOTIFICATION_EMAIL_STATUSES,
  NOTIFICATION_TYPES,
  OWN_NOTIFICATION_STATUS_FILTERS,
  type NotificationEmailStatus,
  type NotificationType,
} from '@app/contracts';

export const NOTIFICATIONS_DEFAULT_LIMIT = 20;
export const NOTIFICATIONS_MAX_LIMIT = 100;

export class ListOwnNotificationsQueryDto {
  @ApiPropertyOptional({
    description:
      'Opaque cursor from `meta.nextCursor` of the previous page (newest first). Omit for the first page.',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^[A-Za-z0-9_-]+$/)
  cursor?: string;

  @ApiPropertyOptional({
    description: `Page size (1–${NOTIFICATIONS_MAX_LIMIT})`,
    default: NOTIFICATIONS_DEFAULT_LIMIT,
    minimum: 1,
    maximum: NOTIFICATIONS_MAX_LIMIT,
    type: Number,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(NOTIFICATIONS_MAX_LIMIT)
  limit: number = NOTIFICATIONS_DEFAULT_LIMIT;

  @ApiPropertyOptional({
    enum: OWN_NOTIFICATION_STATUS_FILTERS,
    description: '`unread` or `read`; omit to list both',
  })
  @IsOptional()
  @IsIn(OWN_NOTIFICATION_STATUS_FILTERS)
  status?: (typeof OWN_NOTIFICATION_STATUS_FILTERS)[number];

  @ApiPropertyOptional({
    deprecated: true,
    minimum: 1,
    type: Number,
    description:
      'Deprecated offset paging kept one release for the shipper app. When set (and `cursor` is not), `meta` has `page`, `total` and `totalPages` as before.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    deprecated: true,
    type: Boolean,
    description: 'Deprecated: same as `status=unread`',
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

export class NotificationListMetaDto {
  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({
    example: 3,
    description:
      'Unread notifications of the current user, whatever the filter and page',
  })
  unreadCount!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Cursor of the next page; null on the last page',
  })
  nextCursor!: string | null;

  @ApiPropertyOptional({ description: 'Deprecated `page` paging only' })
  page?: number;

  @ApiPropertyOptional({ description: 'Deprecated `page` paging only' })
  total?: number;

  @ApiPropertyOptional({ description: 'Deprecated `page` paging only' })
  totalPages?: number;
}

export class MarkAllNotificationsReadDto {
  @ApiProperty({
    example: 3,
    description: 'Notifications marked read by this call (0 on a repeat)',
  })
  markedCount!: number;
}

export class UnreadNotificationCountDto {
  @ApiProperty({ example: 3 })
  unreadCount!: number;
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
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
  @ApiPropertyOptional({ format: 'date-time' })
  readAt?: string;
  @ApiPropertyOptional({
    example: '/orders/6b0c8f5e-4a51-4d8b-9a59-6f2b8f5f6c11',
    description: 'Relative in-app path to open, when the notification has one',
  })
  actionPath?: string;
}

export class SendTestNotificationDto {
  @ApiProperty({ enum: NOTIFICATION_TYPES })
  @IsIn(NOTIFICATION_TYPES)
  notificationType!: NotificationType;
}

export class TestNotificationDto extends InAppNotificationDto {
  @ApiProperty({
    enum: NOTIFICATION_EMAIL_STATUSES,
    description: 'SENT, FAILED, or NONE when no email was tried',
  })
  emailStatus!: NotificationEmailStatus;
  @ApiPropertyOptional({
    example: 'NO_VERIFIED_EMAIL',
    description:
      'Why the email was not sent: APP_ONLY_TYPE, EMAIL_NOT_CONFIGURED, NO_VERIFIED_EMAIL, or the error code of Resend',
  })
  emailReason?: string;
}
