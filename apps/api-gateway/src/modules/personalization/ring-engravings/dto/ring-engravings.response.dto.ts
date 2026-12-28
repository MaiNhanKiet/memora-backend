import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PRICED_ENGRAVING_TYPES,
  RING_ENGRAVING_STATUSES,
  RING_ENGRAVING_STEPS,
  type PricedEngravingType,
  type RingEngravingStatus,
  type RingEngravingStep,
} from '@app/contracts';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';

/** Only the fields of its type are there. */
export class RingEngravingDto {
  @ApiProperty({ format: 'uuid' })
  engravingId!: string;

  @ApiProperty({ enum: PRICED_ENGRAVING_TYPES })
  engravingType!: PricedEngravingType;

  @ApiProperty({ example: 'INNER_PRINT' })
  zoneCode!: string;

  @ApiProperty({ enum: RING_ENGRAVING_STATUSES })
  status!: RingEngravingStatus;

  @ApiProperty({
    enum: RING_ENGRAVING_STEPS,
    nullable: true,
    type: String,
    description:
      'GIVE_FINGERPRINT: come to the store, or choose a print of the account. CHOOSE_PRINT: the print of the design (`sourceId`) is not drawn yet; choose it again or another one. Null: nothing to do.',
  })
  nextStep!: RingEngravingStep | null;

  @ApiPropertyOptional({ example: 'Mãi yêu', description: 'TEXT' })
  text?: string;

  @ApiPropertyOptional({ example: 'Cormorant Garamond', description: 'TEXT' })
  font?: string;

  @ApiPropertyOptional({ example: 2, description: 'TEXT' })
  heightMm?: number;

  @ApiPropertyOptional({
    example: 'HEART',
    description: 'SOUNDWAVE: how it is drawn. FINGERPRINT: the frame.',
  })
  style?: string;

  @ApiPropertyOptional({ example: 1200, description: 'SOUNDWAVE' })
  segmentStartMs?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'SOUNDWAVE, FINGERPRINT',
  })
  sourceId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Vân tay của An',
    description: 'Null: no source yet, or it was deleted',
  })
  sourceName?: string | null;

  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description:
      'The SVG that will be engraved, in millimetres. The link ends after ten minutes.',
  })
  artwork!: CatalogFileDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  confirmedAt!: string | null;
}

export class RingEngravingsDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ type: [RingEngravingDto] })
  engravings!: RingEngravingDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Send it with the confirmation. Null: nothing to confirm, a print is missing, or a drawing cannot be shown now.',
  })
  engravingToken!: string | null;

  @ApiProperty({
    description:
      'All parts and engravings of the ring are there: the store can start to make it',
  })
  readyToAssign!: boolean;
}
