import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  DESIGN_LIMITS,
  SOUNDWAVE_DEFAULT_WAVECODE_STYLE,
  SOUNDWAVE_SEGMENT_MS,
  SOUNDWAVE_WAVECODE_STYLES,
  type SoundwaveWavecodeStyle,
} from '@app/contracts';

export class EngravingWaveQueryDto {
  @ApiPropertyOptional({
    enum: SOUNDWAVE_WAVECODE_STYLES,
    default: SOUNDWAVE_DEFAULT_WAVECODE_STYLE,
  })
  @IsOptional()
  @IsIn(SOUNDWAVE_WAVECODE_STYLES)
  style?: SoundwaveWavecodeStyle;

  @ApiPropertyOptional({
    type: Number,
    example: 1200,
    default: 0,
    minimum: 0,
    maximum: DESIGN_LIMITS.SEGMENT_START_MS,
    description: `Start of the engraved part, which is always ${SOUNDWAVE_SEGMENT_MS} ms long`,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(DESIGN_LIMITS.SEGMENT_START_MS)
  segmentStartMs?: number;
}

export class EngravingWaveDto {
  @ApiProperty({ description: 'The drawing, as an SVG document' })
  svg!: string;

  @ApiProperty({ enum: SOUNDWAVE_WAVECODE_STYLES })
  style!: SoundwaveWavecodeStyle;

  @ApiProperty({ example: 1200 })
  segmentStartMs!: number;
}
