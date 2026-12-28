import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MemoryRingGemstoneDto {
  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiProperty({ example: 1 })
  quantity!: number;
}

export class MemoryRingEngravingDto {
  @ApiProperty({ enum: ['FINGERPRINT', 'SOUNDWAVE'] })
  kind!: string;

  @ApiProperty({
    description:
      'Signed read URL of the processed engraving SVG (300 s), the artwork the laser engraves',
  })
  svgUrl!: string;

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty({ example: 'TOP_FACE' })
  surfaceId!: string;

  @ApiProperty({ enum: ['PLANE', 'CYLINDER'] })
  surfaceType!: string;

  @ApiPropertyOptional({ description: 'PLANE surfaces' })
  centerUMm?: number;

  @ApiPropertyOptional({ description: 'CYLINDER surfaces' })
  centerAngleDeg?: number;

  @ApiProperty()
  centerVMm!: number;

  @ApiProperty()
  widthMm!: number;

  @ApiProperty()
  heightMm!: number;

  @ApiProperty()
  rotationDeg!: number;

  @ApiProperty({ description: 'Must equal the template GLB mappingVersion' })
  mappingVersion!: string;

  @ApiPropertyOptional({ description: 'SOUNDWAVE only' })
  waveStyle?: string;
}

export class MemoryRingDisplayDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  ringItemVersionId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'GLB: GET /api/v1/catalog/templates/{ringTemplateId}, field glb (public)',
  })
  ringTemplateId!: string;

  @ApiProperty({ format: 'uuid' })
  templateVariantId!: string;

  @ApiPropertyOptional({ example: 'SIGNET_002_FP' })
  templateCode?: string;

  @ApiPropertyOptional()
  templateName?: string;

  @ApiPropertyOptional({ description: 'Public catalog image of the template' })
  templateImageUrl?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  materialId?: string;

  @ApiPropertyOptional({ example: 'Bạc 925' })
  materialName?: string;

  @ApiProperty({ example: 12 })
  standardSize!: number;

  @ApiProperty({ example: 13, description: 'Ordered ring size' })
  targetSize!: number;

  @ApiProperty({ type: [MemoryRingGemstoneDto] })
  gemstones!: MemoryRingGemstoneDto[];

  @ApiProperty({ enum: ['NONE', 'FINGERPRINT', 'SOUNDWAVE'] })
  personalizationPackage!: string;

  @ApiPropertyOptional({
    type: MemoryRingEngravingDto,
    description:
      'Absent without engraving, or when the artwork cannot be signed now',
  })
  engraving?: MemoryRingEngravingDto;
}

export class MemoryArScanResponseDto {
  @ApiProperty({ description: 'true when the frame shows a scannable ring' })
  matched!: boolean;

  @ApiPropertyOptional({
    description:
      'Opaque scan session token (64 hex) when matched; send it to /memory/ar-scan/{scanToken}/unlock with the PIN',
  })
  scanToken?: string;

  @ApiPropertyOptional({ example: '2026-12-11T10:15:00.000Z' })
  expiresAt?: string;

  @ApiPropertyOptional({ example: 0.82 })
  confidence?: number;

  @ApiProperty({
    type: [Number],
    description:
      'Corners of the engraving in frame pixels: x0, y0, x1, y1, x2, y2, x3, y3 (empty when not matched)',
  })
  quad!: number[];

  @ApiProperty({ example: 1280 })
  frameWidth!: number;

  @ApiProperty({ example: 960 })
  frameHeight!: number;

  @ApiPropertyOptional({
    type: MemoryRingDisplayDto,
    description:
      'When matched: the recognised ring (locked design, configuration, engraving) to draw in 3D before the PIN. No memory content. Absent when it cannot be read now.',
  })
  ring?: MemoryRingDisplayDto;
}
