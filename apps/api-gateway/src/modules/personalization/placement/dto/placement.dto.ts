import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AR_CHECK_VERDICTS,
  AR_WARNING_SUGGESTIONS,
  PLACEMENT_PREVIEW_UNAVAILABLE_REASONS,
  SOUNDWAVE_SEGMENT_MS,
  SOUNDWAVE_WAVECODE_STYLES,
} from '@app/contracts';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';

/**
 * PERSO-016 / PERSO-017 body.
 * FINGERPRINT: surfaceId?, centerUMm (PLANE) or centerAngleDeg (CYLINDER), centerVMm, sizeMm, rotationDeg.
 * SOUNDWAVE: only segmentStartMs and waveStyle, both optional. The service decides which fields apply to the package.
 */
export class PlacementRequestDto {
  @ApiPropertyOptional({
    description:
      'Surface id from the placement constraints. Optional when the template has exactly one surface.',
  })
  @IsOptional()
  @IsString()
  surfaceId?: string;

  @ApiPropertyOptional({
    description: 'Horizontal centre in mm (PLANE surface only).',
  })
  @IsOptional()
  @IsNumber()
  centerUMm?: number;

  @ApiPropertyOptional({
    description: 'Centre angle in degrees (CYLINDER surface only).',
  })
  @IsOptional()
  @IsNumber()
  centerAngleDeg?: number;

  @ApiPropertyOptional({ description: 'Vertical centre in mm.' })
  @IsOptional()
  @IsNumber()
  centerVMm?: number;

  @ApiPropertyOptional({ description: 'Side of the square artwork in mm.' })
  @IsOptional()
  @IsNumber()
  sizeMm?: number;

  @ApiPropertyOptional({
    description: 'Counter-clockwise rotation in degrees.',
  })
  @IsOptional()
  @IsNumber()
  rotationDeg?: number;

  @ApiPropertyOptional({
    description: `SOUNDWAVE only: start of this ring's ${SOUNDWAVE_SEGMENT_MS} ms segment. Optional: defaults to the segment of the shared source (PERSO-010 / PERSO-035). Must be >= 0 and segmentStartMs + ${SOUNDWAVE_SEGMENT_MS} must not exceed the audio duration (else SEGMENT_OUT_OF_RANGE).`,
    minimum: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  segmentStartMs?: number;

  @ApiPropertyOptional({
    enum: SOUNDWAVE_WAVECODE_STYLES,
    description:
      'SOUNDWAVE only: wave style of this ring. Optional: defaults to the accepted (else current) style of the shared source. A style different from the source default is not blocked by the source-level style lock.',
  })
  @IsOptional()
  @IsIn(SOUNDWAVE_WAVECODE_STYLES)
  waveStyle?: string;
}

/** PERSO-016 body: the placement fields plus the optional optimistic-concurrency version id. */
export class SavePlacementRequestDto extends PlacementRequestDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Ring item version the client is editing. When present and it is not the current version, the call is 409 VERSION_NOT_CURRENT.',
  })
  @IsOptional()
  @IsUUID()
  expectedVersionId?: string;
}

export class ApproveDesignRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemVersionId!: string;

  @ApiProperty({
    example: 'a'.repeat(64),
    description:
      'The placementHash returned by PERSO-015, PERSO-016 or PERSO-017.',
  })
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  placementHash!: string;
}

export class SubmitDesignRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ringItemVersionId!: string;

  @ApiPropertyOptional({
    description:
      'Optional guard: the placementHash the customer approved. If the stored placement is different, nothing is submitted and the response is 409 with message PLACEMENT_CHANGED:<currentHash> (PLACEMENT_CHANGED:none when no placement is stored). Omitted: current behaviour.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  expectedPlacementHash?: string;
}

export class PlacementSurfaceResponseDto {
  @ApiProperty()
  surfaceId!: string;

  @ApiProperty({ enum: ['PLANE', 'CYLINDER', 'UNROLLED_ARC'] })
  surfaceType!: string;
}

export class PlacementDefaultResponseDto {
  @ApiPropertyOptional()
  centerUMm?: number;

  @ApiProperty()
  centerVMm!: number;

  @ApiProperty()
  sizeMm!: number;

  @ApiProperty()
  rotationDeg!: number;
}

export class PlacementConstraintsResponseDto {
  @ApiProperty({ type: [PlacementSurfaceResponseDto] })
  surfaces!: PlacementSurfaceResponseDto[];

  @ApiPropertyOptional()
  sizeMinMm?: number;

  @ApiPropertyOptional()
  sizeMaxMm?: number;

  @ApiPropertyOptional()
  rotationMinDeg?: number;

  @ApiPropertyOptional()
  rotationMaxDeg?: number;

  @ApiPropertyOptional({ type: PlacementDefaultResponseDto })
  defaultPlacement?: PlacementDefaultResponseDto;

  @ApiProperty()
  mappingVersion!: string;

  @ApiProperty()
  constraintsHash!: string;
}

export class ArCheckResponseDto {
  @ApiProperty({
    enum: AR_CHECK_VERDICTS,
    description:
      'Whether the AR scanner can read the engraving. PENDING: the check did not finish yet (it is repeated when the design is submitted). Information only, it never blocks anything.',
  })
  verdict!: string;

  @ApiPropertyOptional({
    description:
      'Human readable verdict from the checker. Only present on the response of the save that ran the check.',
  })
  label?: string;

  @ApiPropertyOptional({
    description:
      'Simulated photos the scanner matched (of total). Only on the save response.',
  })
  passed?: number;

  @ApiPropertyOptional({ description: 'Simulated photos taken (8).' })
  total?: number;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'When the check ran. Absent for PENDING.',
  })
  checkedAt?: string;
}

export class ArWarningResponseDto {
  @ApiProperty({ enum: ['YEU', 'KHONG_QUET_DUOC'] })
  verdict!: string;

  @ApiProperty({
    enum: AR_WARNING_SUGGESTIONS,
    description:
      'SOUNDWAVE: CHANGE_STYLE (HAIRLINE / OSCILLOSCOPE) or CHOOSE_ANOTHER_SEGMENT (CLASSIC). FINGERPRINT: ENLARGE (placed under 8 mm) or CHOOSE_ANOTHER_VERSION.',
  })
  suggestion!: string;
}

export class StoredPlacementResponseDto {
  @ApiProperty()
  surfaceId!: string;

  @ApiProperty({ enum: ['PLANE', 'CYLINDER', 'UNROLLED_ARC'] })
  surfaceType!: string;

  @ApiPropertyOptional()
  centerUMm?: number;

  @ApiPropertyOptional()
  centerAngleDeg?: number;

  @ApiProperty()
  centerVMm!: number;

  @ApiProperty()
  sizeMm!: number;

  @ApiProperty()
  rotationDeg!: number;

  @ApiPropertyOptional()
  segmentStartMs?: number;

  @ApiPropertyOptional()
  segmentEndMs?: number;

  @ApiPropertyOptional({
    enum: SOUNDWAVE_WAVECODE_STYLES,
    description: 'SOUNDWAVE only: wave style of this ring item version.',
  })
  waveStyle?: string;

  @ApiProperty({
    description: 'Send it back in PERSO-018 to approve exactly this placement.',
  })
  placementHash!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiPropertyOptional({
    type: ArCheckResponseDto,
    description:
      'AR scannability of this placement. Absent when it was never checked (check switched off).',
  })
  arCheck?: ArCheckResponseDto;

  @ApiPropertyOptional({
    type: ArWarningResponseDto,
    description:
      'Only when arCheck.verdict is YEU or KHONG_QUET_DUOC. A warning: saving, approving and submitting still work.',
  })
  arWarning?: ArWarningResponseDto;
}

export class PlacementPreviewResponseDto {
  @ApiProperty({
    description:
      'Short-lived signed URL of the SVG of the stored placement. Never log or cache it.',
  })
  svgUrl!: string;

  @ApiProperty({ example: 300 })
  expiresInSeconds!: number;

  @ApiProperty({
    format: 'uuid',
    description:
      'The ring item version the SVG belongs to (same as the response).',
  })
  ringItemVersionId!: string;

  @ApiProperty({ description: 'Hash of the stored placement the SVG shows.' })
  placementHash!: string;
}

export class PlacementResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ enum: ['FINGERPRINT', 'SOUNDWAVE'] })
  personalizationPackage!: string;

  @ApiProperty()
  versionStatus!: string;

  @ApiProperty({ format: 'uuid' })
  sourceId!: string;

  @ApiProperty({
    description: 'False when the version can no longer be changed.',
  })
  editable!: boolean;

  @ApiProperty({ type: PlacementConstraintsResponseDto })
  constraints!: PlacementConstraintsResponseDto;

  @ApiPropertyOptional({ type: StoredPlacementResponseDto })
  placement?: StoredPlacementResponseDto;

  @ApiPropertyOptional({
    type: PlacementPreviewResponseDto,
    description:
      'Signed SVG preview of the stored placement of this exact version. Absent without a stored placement or when previewUnavailableReason is set.',
  })
  preview?: PlacementPreviewResponseDto;

  @ApiPropertyOptional({
    enum: PLACEMENT_PREVIEW_UNAVAILABLE_REASONS,
    description:
      'Why preview is absent although a placement is stored: CONSENT_REVOKED (consent no longer accepted or no active binding) or PREVIEW_NOT_READY (the file is missing or could not be signed). The placement itself is still returned.',
  })
  previewUnavailableReason?: string;
}

export class PlacementViolationResponseDto {
  @ApiProperty({ example: 'OUTSIDE_BOUNDARY' })
  code!: string;

  @ApiProperty()
  message!: string;
}

export class ValidatePlacementResponseDto {
  @ApiProperty()
  valid!: boolean;

  @ApiProperty({ type: [PlacementViolationResponseDto] })
  violations!: PlacementViolationResponseDto[];

  @ApiPropertyOptional({ description: 'Only when valid.' })
  placementHash?: string;
}

export class DesignTransitionResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ example: 'READY_FOR_REVIEW' })
  status!: string;
}
