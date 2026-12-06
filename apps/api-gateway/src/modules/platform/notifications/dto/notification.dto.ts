import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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
