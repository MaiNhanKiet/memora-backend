import { ApiProperty } from '@nestjs/swagger';
import {
  CAPTURE_MAX_ATTEMPTS,
  CAPTURE_SESSION_STATUSES,
  CAPTURE_SUGGESTIONS,
  PRINT_ATTEMPT_RESULTS,
  PRINT_COMMAND_STATUSES,
  PRINT_FAILURE_REASONS,
  type CaptureSessionStatus,
  type CaptureSuggestion,
  type PrintAttemptResult,
  type PrintCommandStatus,
  type PrintFailureReason,
} from '@app/contracts';

export class CaptureAttemptResponseDto {
  @ApiProperty({ example: 1 })
  attemptNo!: number;

  @ApiProperty({
    enum: PRINT_ATTEMPT_RESULTS,
    description:
      'PENDING_REVIEW: the staff reject it, or complete the session with it',
  })
  result!: PrintAttemptResult;

  @ApiProperty({ nullable: true, type: Number, example: 187 })
  qualityScore!: number | null;

  @ApiProperty({ format: 'date-time' })
  attemptedAt!: string;

  @ApiProperty({
    enum: CAPTURE_SUGGESTIONS,
    nullable: true,
    type: String,
    description: 'From the quality score alone; the staff decide',
  })
  suggestion!: CaptureSuggestion | null;

  @ApiProperty({
    enum: PRINT_FAILURE_REASONS,
    nullable: true,
    type: String,
    description:
      'Of a REJECTED one. CAPTURE_FAILED: no usable image. NOT_SELECTED: another attempt was accepted, or the session was closed.',
  })
  failureReason!: PrintFailureReason | null;
}

export class CapturePendingCommandResponseDto {
  @ApiProperty({ example: 2, description: 'The attempt the device makes' })
  attemptNo!: number;

  @ApiProperty({
    enum: PRINT_COMMAND_STATUSES,
    description: 'PUBLISHED: the device was asked and has sent nothing yet',
  })
  status!: PrintCommandStatus;

  @ApiProperty({ format: 'date-time' })
  issuedAt!: string;
}

export class CaptureEngravingResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ example: 'INNER_PRINT' })
  zoneCode!: string;
}

export class CaptureSessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ type: [CaptureEngravingResponseDto] })
  engravings!: CaptureEngravingResponseDto[];

  @ApiProperty({ example: 'store-hcm-01' })
  deviceCode!: string;

  @ApiProperty({
    enum: CAPTURE_SESSION_STATUSES,
    description:
      'Open while CREATED or IN_PROGRESS. FAILED: every attempt was used.',
  })
  status!: CaptureSessionStatus;

  @ApiProperty({ example: CAPTURE_MAX_ATTEMPTS })
  maxAttempts!: number;

  @ApiProperty({ type: [CaptureAttemptResponseDto] })
  attempts!: CaptureAttemptResponseDto[];

  @ApiProperty({
    type: CapturePendingCommandResponseDto,
    nullable: true,
    description:
      'What the device was last asked for, while the session is open. While it is PUBLISHED, `next-attempt` answers 409 `ATTEMPT_PENDING`.',
  })
  pendingCommand!: CapturePendingCommandResponseDto | null;

  @ApiProperty({ example: 'v1' })
  consentVersion!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'The new engraving source of the customer. Set by COMPLETED.',
  })
  sourceId!: string | null;
}

export class NextCaptureAttemptResponseDto extends CaptureSessionResponseDto {
  @ApiProperty({
    description:
      'False: the device did not get the command. The session is valid; look at the device and call again.',
  })
  commandDelivered!: boolean;
}
