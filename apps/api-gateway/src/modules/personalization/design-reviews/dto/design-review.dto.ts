import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  DESIGN_REVIEW_DECISIONS,
  type DesignReviewDecision,
} from '@app/contracts';
import {
  ArCheckResponseDto,
  ArWarningResponseDto,
  StoredPlacementResponseDto,
} from '../../placement/dto/placement.dto';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ListDesignReviewsQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only reviews of this order.',
  })
  @IsOptional()
  @IsUUID()
  orderId?: string;
}

export class DecideDesignReviewRequestDto {
  @ApiProperty({ enum: DESIGN_REVIEW_DECISIONS })
  @IsIn(DESIGN_REVIEW_DECISIONS)
  decision!: DesignReviewDecision;

  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 1000,
    description: 'Required (1..1000 characters) for REQUEST_CHANGES.',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  notes?: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The ring item version the Manager reviewed. A different or no longer current version is 409 VERSION_NOT_CURRENT.',
  })
  @IsUUID()
  expectedRingItemVersionId!: string;
}

export class StartDesignReviewRequestDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The ring item version the Manager is opening. A different or no longer current version is 409 VERSION_NOT_CURRENT.',
  })
  @IsUUID()
  expectedRingItemVersionId!: string;
}

export class DesignReviewSummaryResponseDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Id of the latest customer approval (PERSO-018) of the version. Use it in PERSO-021 and PERSO-022.',
  })
  reviewId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ enum: ['FINGERPRINT', 'SOUNDWAVE'] })
  personalizationPackage!: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'When the customer approved the design that was then submitted.',
  })
  submittedAt!: string;

  @ApiPropertyOptional({
    enum: ['SUBMITTED', 'IN_REVIEW'],
    description: 'Status of the version (queue: SUBMITTED or IN_REVIEW).',
  })
  versionStatus?: string;

  @ApiPropertyOptional({
    example: 2,
    description: 'Version number (V1, V2...).',
  })
  versionNo?: number;

  @ApiPropertyOptional({
    enum: ['INITIAL', 'CUSTOMER_EDIT', 'MANAGER_REQUESTED'],
    description: 'Why this version exists.',
  })
  revisionKind?: string;

  @ApiPropertyOptional({
    type: ArCheckResponseDto,
    description:
      'AR scannability of the placement under review (verdict and when it ran). Absent when it was never checked.',
  })
  arCheck?: ArCheckResponseDto;

  @ApiPropertyOptional({
    type: ArWarningResponseDto,
    description:
      'Only for YEU / KHONG_QUET_DUOC. Information for the Manager, it does not block the decision.',
  })
  arWarning?: ArWarningResponseDto;
}

export class DesignReviewApprovalResponseDto {
  @ApiProperty({ format: 'date-time' })
  approvedAt!: string;

  @ApiProperty({ description: 'Placement hash the customer approved.' })
  placementHash!: string;
}

export class DesignReviewSourceResponseDto {
  @ApiProperty({ format: 'uuid' })
  sourceId!: string;

  @ApiProperty({ enum: ['FINGERPRINT', 'SOUNDWAVE'] })
  sourceType!: string;

  @ApiProperty({ example: 'READY' })
  status!: string;
}

export class DesignReviewPreviewResponseDto {
  @ApiProperty({
    description:
      'Presigned GET URL of the engraving SVG of this exact version. Short-lived; do not cache or log.',
  })
  svgUrl!: string;

  @ApiProperty({ example: 300 })
  expiresInSeconds!: number;

  @ApiProperty({
    description:
      'True when the stored placement hash equals the hash the customer approved.',
  })
  matchesCustomerApproval!: boolean;
}

/** design-review-3d: the template of the reviewed version. */
export class DesignReviewTemplateResponseDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Load the published model with the public GET /api/v1/catalog/templates/{ringTemplateId}/3d-assets (glbUrl).',
  })
  ringTemplateId!: string;

  @ApiProperty({ format: 'uuid' })
  templateVariantId!: string;

  @ApiProperty({
    example: 'SIGNET_001_FP',
    description:
      'Template code. The GLB embeds the engraving JSON (ENGRAVE_SURFACE userData memora_engrave_json, convention v1).',
  })
  templateCode!: string;
}

export class DesignReviewDetailResponseDto extends DesignReviewSummaryResponseDto {
  @ApiPropertyOptional({ type: StoredPlacementResponseDto })
  placement?: StoredPlacementResponseDto;

  @ApiProperty({ description: 'Hash of the stored placement.' })
  placementHash!: string;

  @ApiProperty({ type: DesignReviewApprovalResponseDto })
  customerApproval!: DesignReviewApprovalResponseDto;

  @ApiProperty({
    type: [DesignReviewSourceResponseDto],
    description: 'Sources bound to the ring item (id, type, status only).',
  })
  sources!: DesignReviewSourceResponseDto[];

  @ApiPropertyOptional({
    type: DesignReviewPreviewResponseDto,
    description:
      'Preview of the engraving under review. Omitted when the version has no stored vector asset or the file is missing.',
  })
  preview?: DesignReviewPreviewResponseDto;

  @ApiPropertyOptional({
    type: DesignReviewTemplateResponseDto,
    description:
      'design-review-3d: the ring template of the reviewed version. Absent when Commerce did not send it.',
  })
  template?: DesignReviewTemplateResponseDto;
}

export class DecideDesignReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ enum: ['MANAGER_APPROVED', 'CHANGES_REQUESTED'] })
  status!: string;
}

export class StartDesignReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({ enum: ['IN_REVIEW'] })
  status!: string;
}

export class DesignReviewArScanResponseDto {
  @ApiProperty({
    description:
      'true when the scanner recognised the artwork under review in the frame',
  })
  matched!: boolean;

  @ApiPropertyOptional({ example: 0.82 })
  confidence?: number;

  @ApiPropertyOptional({
    example: 64,
    description: 'RANSAC inliers of the match',
  })
  inliers?: number;

  @ApiPropertyOptional({
    example: 0.71,
    description: 'Template correlation of the match',
  })
  correlation?: number;

  @ApiProperty({
    type: [Number],
    description:
      'Corners of the artwork in frame pixels: x0, y0, x1, y1, x2, y2, x3, y3 (empty when not matched)',
  })
  quad!: number[];

  @ApiProperty({ example: 1280 })
  frameWidth!: number;

  @ApiProperty({ example: 960 })
  frameHeight!: number;

  @ApiProperty({ example: 'ar-sift-1' })
  checkerVersion!: string;
}
