import { ApiProperty } from '@nestjs/swagger';
import {
  CAPTURE_ATTEMPT_RESULTS,
  CAPTURE_PENDING_COMMAND_STATUSES,
  CAPTURE_SUGGESTIONS,
  CAPTURE_MAX_ATTEMPTS,
  CAPTURE_SESSION_STATUSES,
} from '@app/contracts';

export class CaptureAttemptResponseDto {
  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty({
    enum: CAPTURE_ATTEMPT_RESULTS,
    description:
      'PENDING_REVIEW waits for the staff to reject it or complete the session with this attemptNo',
  })
  result!: string;

  @ApiProperty({ nullable: true, type: Number })
  qualityScore!: number | null;

  @ApiProperty({ format: 'date-time' })
  attemptedAt!: string;

  @ApiProperty({
    enum: CAPTURE_SUGGESTIONS,
    nullable: true,
    type: String,
    description:
      'Quality threshold suggestion only; the staff decides. Null when absent',
  })
  suggestion!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'NOT_SELECTED',
    description:
      'Why a REJECTED / ERROR attempt ended: CAPTURE_FAILED (no usable image), STAFF_REJECTED, ' +
      'NOT_SELECTED (another attempt was picked or the session was closed), EXPIRED. Null otherwise',
  })
  failureReason!: string | null;
}

export class CapturePendingCommandResponseDto {
  @ApiProperty({ example: 2, description: 'The attempt the command asks for' })
  attemptNo!: number;

  @ApiProperty({
    enum: CAPTURE_PENDING_COMMAND_STATUSES,
    description:
      'PUBLISHED: the command was published and no sample for that attempt is stored yet. SAMPLE_RECEIVED: the sample for that attempt is stored. DELIVERED is reserved for a device acknowledgement and is not produced yet (the device sends none).',
  })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  issuedAt!: string;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Always null until a device acknowledgement exists',
  })
  deliveredAt!: string | null;
}

export class CaptureSessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  consentId!: string;

  @ApiProperty({ example: 'store-hcm-01' })
  deviceCode!: string;

  @ApiProperty({ enum: CAPTURE_SESSION_STATUSES })
  status!: string;

  @ApiProperty({ example: 0 })
  attemptCount!: number;

  @ApiProperty({ example: CAPTURE_MAX_ATTEMPTS })
  maxAttempts!: number;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Set once the session is COMPLETED',
  })
  acceptedSourceId!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    enum: ['ACCEPTED', 'PROCESSING', 'READY', 'PROCESSING_FAILED', 'DELETED'],
    description:
      'Processing status of the accepted source. Null before the session is COMPLETED',
  })
  sourceStatus!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'WORKER_UNAVAILABLE',
    description:
      'Set when sourceStatus is PROCESSING_FAILED. WORKER_UNAVAILABLE / WORKER_UNAUTHORIZED / QUEUE_UNAVAILABLE: retry (PERSO-040); other codes: capture again',
  })
  sourceFailureCode!: string | null;

  @ApiProperty({
    type: CapturePendingCommandResponseDto,
    nullable: true,
    description:
      'The command the device was last asked for, while the session is open (CREATED / IN_PROGRESS). Null when the session is closed or no command is recorded. While it is PUBLISHED, next-attempt answers 409 ATTEMPT_PENDING.',
  })
  pendingCommand!: CapturePendingCommandResponseDto | null;

  @ApiProperty({ type: [CaptureAttemptResponseDto] })
  attempts!: CaptureAttemptResponseDto[];
}

export class NextCaptureAttemptResponseDto extends CaptureSessionResponseDto {
  @ApiProperty({
    description:
      'false when the next-attempt command could not be published to the device (the session state is valid; call again or check the device). true when it was published',
  })
  commandDelivered!: boolean;
}
