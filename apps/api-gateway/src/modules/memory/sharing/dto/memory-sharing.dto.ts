import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { DESIGN_TYPES, type DesignType } from '@app/contracts';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';
import { StonePlacementDto } from '../../../design/shared/dto/design-parts.response.dto';

export class ScanTokenParamDto {
  @ApiProperty({ description: 'From `POST /memory/ar-scan`, 15 minutes' })
  @Matches(/^[0-9a-f]{64}$/)
  scanToken!: string;
}

export class MemoryUnlockDto {
  @ApiProperty({
    description:
      'For the header `X-Memory-Unlock`. It ends earlier when the PIN is changed or removed.',
  })
  unlockToken!: string;

  @ApiProperty({ example: 900 })
  expiresInSeconds!: number;
}

export class ScannedStoneDto {
  @ApiProperty()
  positionCode!: string;

  @ApiProperty({ format: 'uuid' })
  gemstoneId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  quantity!: number;

  @ApiProperty({
    type: [StonePlacementDto],
    description: 'Empty for a ring of the catalog: its template says where',
  })
  placements!: StonePlacementDto[];
}

export class ScannedEngravingDto {
  @ApiProperty()
  zoneCode!: string;

  @ApiProperty({ type: String, nullable: true })
  style!: string | null;

  @ApiProperty({ type: CatalogFileDto, description: 'SVG, in millimetres' })
  artwork!: CatalogFileDto;

  @ApiProperty({
    type: StonePlacementDto,
    nullable: true,
    description: 'Null for a ring of the catalog: the zone says where',
  })
  placement!: StonePlacementDto | null;

  @ApiProperty({ type: Number, nullable: true })
  widthMm!: number | null;
}

export class ScannedRingDto {
  @ApiProperty({ enum: DESIGN_TYPES })
  designType!: DesignType;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  templateId!: string | null;

  @ApiProperty()
  templateName!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  materialId!: string | null;

  @ApiProperty()
  materialName!: string;

  @ApiProperty({ type: String, nullable: true, example: '#D9D9D9' })
  materialColorHex!: string | null;

  @ApiProperty()
  ringSizeCode!: string;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description:
      'GLB of the ring as it was ordered. The link ends after ten minutes.',
  })
  model!: CatalogFileDto | null;

  @ApiProperty({ type: Number, nullable: true })
  glbScale!: number | null;

  @ApiProperty({ type: [ScannedStoneDto] })
  stones!: ScannedStoneDto[];

  @ApiProperty({
    type: ScannedEngravingDto,
    nullable: true,
    description:
      'The sound wave the camera has seen. Other engravings are not told.',
  })
  engraving!: ScannedEngravingDto | null;
}

export class RingScanDto {
  @ApiProperty({ description: 'The frame shows a ring that is shared' })
  matched!: boolean;

  @ApiProperty({ type: String, nullable: true })
  scanToken!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 0.82 })
  confidence!: number | null;

  @ApiProperty({
    type: [Number],
    description:
      'Corners of the engraving in pixels of the frame: x0, y0, x1, y1, x2, y2, x3, y3. Empty: not matched.',
  })
  quad!: number[];

  @ApiProperty({ example: 1280, description: '0: nothing was compared' })
  frameWidth!: number;

  @ApiProperty({ example: 960 })
  frameHeight!: number;

  @ApiProperty({
    type: ScannedRingDto,
    nullable: true,
    description:
      'To draw the ring in 3D before the PIN. Nothing of the memory. Null when it cannot be read right now.',
  })
  ring!: ScannedRingDto | null;
}
