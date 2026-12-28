import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  FINGERPRINT_SHAPES,
  PRICED_ENGRAVING_TYPES,
  SOUNDWAVE_WAVECODE_STYLES,
  type FingerprintShape,
  type PricedEngravingType,
  type SoundwaveWavecodeStyle,
} from '@app/contracts';

export class StonePlacementDto {
  @ApiProperty({
    type: [Number],
    example: [0, 10.2, 0],
    description: 'x, y, z in millimetres',
  })
  position!: number[];

  @ApiProperty({
    type: [Number],
    example: [0, 0, 0],
    description: 'x, y, z in degrees',
  })
  rotation!: number[];
}

export class EngravingPlacementDto extends StonePlacementDto {
  @ApiProperty({ example: 6 })
  widthMm!: number;
}

/** Only the fields of its type are there. */
export class DesignEngravingDto {
  @ApiProperty({ enum: PRICED_ENGRAVING_TYPES })
  engravingType!: PricedEngravingType;

  @ApiProperty({ example: 'INNER_TEXT' })
  zoneCode!: string;

  @ApiPropertyOptional({
    example: 'A & B',
    description: 'TEXT. Empty: not written yet',
  })
  text?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Great Vibes',
    description: 'TEXT',
  })
  font?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 2,
    description: 'TEXT',
  })
  heightMm?: number | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'SOUNDWAVE. Null: no recording chosen yet. FINGERPRINT. Null: it is taken in the store. Absent for staff.',
  })
  engravingSourceId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Lời hứa',
    description: 'SOUNDWAVE, FINGERPRINT. Null: none chosen, or it was deleted',
  })
  sourceName?: string | null;

  @ApiPropertyOptional({
    enum: [...SOUNDWAVE_WAVECODE_STYLES, ...FINGERPRINT_SHAPES],
    description:
      'SOUNDWAVE: the first three. FINGERPRINT: the others, the frame of the print',
  })
  style?: SoundwaveWavecodeStyle | FingerprintShape;

  @ApiPropertyOptional({ example: 1200, description: 'SOUNDWAVE' })
  segmentStartMs?: number;

  @ApiProperty({
    type: EngravingPlacementDto,
    nullable: true,
    description: 'CUSTOM only. Null: where the zone of the blank is',
  })
  placement!: EngravingPlacementDto | null;
}
