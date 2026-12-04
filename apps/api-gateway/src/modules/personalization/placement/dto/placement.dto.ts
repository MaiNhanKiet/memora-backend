import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
 * SOUNDWAVE: only segmentStartMs. The service decides which fields apply to the package.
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
    description:
      'SOUNDWAVE only: must equal the current segment start (change it with PERSO-035).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  segmentStartMs?: number;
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

  @ApiProperty({
    description: 'Send it back in PERSO-018 to approve exactly this placement.',
  })
  placementHash!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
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
