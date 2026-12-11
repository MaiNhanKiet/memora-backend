import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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
}
