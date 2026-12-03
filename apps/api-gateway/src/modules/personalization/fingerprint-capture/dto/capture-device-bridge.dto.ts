import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  CAPTURE_DEVICE_MESSAGE_KINDS,
  CAPTURE_DEVICE_PRESENCE_STATES,
  CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
  CAPTURE_DEVICE_TRANSPORTS,
} from '@app/contracts';

/** PERSO-046 query. */
export class PullDeviceMessagesQueryDto {
  @ApiPropertyOptional({
    description:
      'Last seq received. -1 (default) starts at the current cursor without old messages.',
    example: 1042,
    default: -1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-1)
  @Max(Number.MAX_SAFE_INTEGER)
  after?: number;

  @ApiPropertyOptional({
    description: 'Seconds to wait when nothing is new.',
    minimum: 0,
    maximum: CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
    default: CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS)
  wait?: number;
}

export class CaptureDeviceMessageDto {
  @ApiProperty({ example: 1043 })
  seq!: number;

  @ApiProperty({
    enum: CAPTURE_DEVICE_MESSAGE_KINDS,
    description: 'MQTT topic name the message stands for',
  })
  t!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'The exact MQTT payload: start/next/end command or attempt result. Write it to USB as @MEMORA {"t":t,"d":deviceCode,"p":p}.',
    example: {
      type: 'start',
      sessionId: '9bf6c1d2-3e4f-4a5b-8c6d-7e8f9a0ba864',
      expiresAt: '2026-11-15T07:57:14.000Z',
      maxAttempts: 3,
    },
  })
  p!: Record<string, unknown>;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class PullDeviceMessagesResponseDto {
  @ApiProperty({ type: [CaptureDeviceMessageDto] })
  messages!: CaptureDeviceMessageDto[];

  @ApiProperty({
    example: 1043,
    description: 'Send as `after` on the next call; store it per device.',
  })
  nextAfter!: number;

  @ApiProperty({
    format: 'date-time',
    description: 'Server clock; the bridge passes it to the device in `ping`.',
  })
  serverTime!: string;
}

export class DeviceAttemptAcceptedResponseDto {
  @ApiProperty({ example: true })
  accepted!: true;
}

/** PERSO-047: the open session occupying a device. No customer data. */
export class CaptureDeviceOpenSessionDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ enum: ['CREATED', 'IN_PROGRESS'] })
  status!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class CaptureDeviceDto {
  @ApiProperty({ example: 'esp32-store-01' })
  deviceCode!: string;

  @ApiProperty({
    example: 'Quầy 1',
    description: 'OPERATIONS_CAPTURE_DEVICE_LABELS, or the device code',
  })
  label!: string;

  @ApiProperty({
    enum: CAPTURE_DEVICE_PRESENCE_STATES,
    description:
      'ONLINE: MQTT status online, or a USB bridge request within 60 s. OFFLINE: MQTT status offline or USB silent for 60 s. UNKNOWN: never seen, or old firmware without the status topic.',
  })
  presence!: string;

  @ApiProperty({
    enum: CAPTURE_DEVICE_TRANSPORTS,
    nullable: true,
    type: String,
    description: 'Path of the online signal, else of the last signal',
  })
  transport!: string | null;

  @ApiProperty({ example: '1.0.0', nullable: true, type: String })
  firmwareVersion!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  lastSeenAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Only for OFFLINE',
  })
  offlineSince!: string | null;

  @ApiProperty({
    type: CaptureDeviceOpenSessionDto,
    nullable: true,
    description: 'null = the device is free',
  })
  openSession!: CaptureDeviceOpenSessionDto | null;
}

export class ListCaptureDevicesResponseDto {
  @ApiProperty({ type: [CaptureDeviceDto] })
  devices!: CaptureDeviceDto[];

  @ApiProperty({ format: 'date-time' })
  serverTime!: string;
}
