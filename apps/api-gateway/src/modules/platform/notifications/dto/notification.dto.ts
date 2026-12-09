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
  OWN_NOTIFICATION_STATUS_FILTERS,
  PUSH_APP_VERSION_MAX_LENGTH,
  PUSH_DEVICE_PLATFORMS,
  PUSH_FCM_TOKEN_PATTERN,
  PUSH_INSTALLATION_ID_PATTERN,
  type PushDevicePlatform,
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
  @ApiPropertyOptional()
  referenceType?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  referenceId?: string;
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

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterPushDeviceDto {
  @ApiProperty({
    description:
      'Stable id of this app installation (Firebase installation id or a UUID kept by the app), 8–100 chars of [A-Za-z0-9._:-]',
    example: 'cK1v9Xz3QkW2mN8pR4sT6u',
    minLength: 8,
    maxLength: 100,
  })
  @Transform(trimmed)
  @IsString()
  @Matches(PUSH_INSTALLATION_ID_PATTERN)
  installationId!: string;

  @ApiProperty({
    description:
      'FCM registration token of this installation. Write-only: never returned.',
    maxLength: 4096,
  })
  @Transform(trimmed)
  @IsString()
  @Matches(PUSH_FCM_TOKEN_PATTERN)
  fcmToken!: string;

  @ApiProperty({ enum: PUSH_DEVICE_PLATFORMS })
  @IsIn(PUSH_DEVICE_PLATFORMS)
  platform!: PushDevicePlatform;

  @ApiPropertyOptional({
    example: '1.4.2 (142)',
    maxLength: PUSH_APP_VERSION_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(PUSH_APP_VERSION_MAX_LENGTH)
  // eslint-disable-next-line no-control-regex
  @Matches(/^[^\u0000-\u001f\u007f]*$/)
  appVersion?: string;
}

export class PushInstallationParamDto {
  @ApiProperty({ minLength: 8, maxLength: 100 })
  @IsString()
  @Matches(PUSH_INSTALLATION_ID_PATTERN)
  installationId!: string;
}

export class PushDeviceDto {
  @ApiProperty()
  installationId!: string;
  @ApiProperty({ enum: PUSH_DEVICE_PLATFORMS })
  platform!: PushDevicePlatform;
  @ApiPropertyOptional()
  appVersion?: string;
  @ApiProperty({
    format: 'date-time',
    description: 'Time of this registration',
  })
  registeredAt!: string;
}
