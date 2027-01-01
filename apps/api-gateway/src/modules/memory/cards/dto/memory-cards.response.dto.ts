import { ApiProperty } from '@nestjs/swagger';
import {
  MEMORY_SLOT_TYPES,
  MEMORY_STATUSES,
  RING_SIGNATURE_TYPES,
  type MemorySlotType,
  type MemoryStatus,
  type RingSignatureType,
} from '@app/contracts';
import { CatalogFileDto } from '../../../catalog/shared/dto/catalog.response.dto';

export class MemoryRingDto {
  @ApiProperty({ format: 'uuid' })
  ringItemId!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty()
  orderCode!: string;

  @ApiProperty({ example: 1, description: 'Of the ring in its order' })
  itemNo!: number;

  @ApiProperty()
  templateName!: string;

  @ApiProperty()
  materialName!: string;

  @ApiProperty()
  ringSizeCode!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null: not made yet',
  })
  serialNo!: string | null;
}

export class MemoryTemplateLookDto {
  @ApiProperty({ format: 'uuid' })
  templateId!: string;

  @ApiProperty({ example: 'CLASSIC' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, example: '#5A3A2E' })
  textColor!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '#FFF8F0' })
  backgroundColor!: string | null;

  @ApiProperty({ type: CatalogFileDto, nullable: true })
  preview!: CatalogFileDto | null;
}

export class MemoryCardDto {
  @ApiProperty({ format: 'uuid' })
  cardId!: string;

  @ApiProperty({
    enum: MEMORY_STATUSES,
    description:
      'DRAFT: the rings are not handed over yet. ACTIVE: it can be shared. DISABLED: the order was cancelled or the ring was paid back; its owner can only read it and delete what is in it.',
  })
  status!: MemoryStatus;

  @ApiProperty({ type: MemoryRingDto })
  ring!: MemoryRingDto;

  @ApiProperty({
    type: MemoryTemplateLookDto,
    nullable: true,
    description: 'Null: none chosen yet, so there is no content',
  })
  template!: MemoryTemplateLookDto | null;

  @ApiProperty({
    description: 'It has a PIN: whoever has the link and the PIN can open it',
  })
  shared!: boolean;

  @ApiProperty()
  canEdit!: boolean;

  @ApiProperty({ description: 'A PIN can be set' })
  canShare!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  activatedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class MemorySlotDto {
  @ApiProperty({ example: 'title' })
  key!: string;

  @ApiProperty({ enum: MEMORY_SLOT_TYPES })
  type!: MemorySlotType;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Of a TEXT, when the template says so',
  })
  maxLength!: number | null;
}

export class MemoryFileDto {
  @ApiProperty({ format: 'uuid' })
  assetId!: string;

  @ApiProperty({ example: 'image/jpeg' })
  mimeType!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Ten minutes. Null: files cannot be read right now.',
  })
  url!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: string | null;
}

export class MemorySlotContentDto extends MemorySlotDto {
  @ApiProperty({ type: String, nullable: true })
  text!: string | null;

  @ApiProperty({ type: MemoryFileDto, nullable: true })
  file!: MemoryFileDto | null;
}

export class MemorySignatureDto {
  @ApiProperty({ enum: RING_SIGNATURE_TYPES })
  type!: RingSignatureType;

  @ApiProperty({ description: 'On the page. Only the owner can change it.' })
  visible!: boolean;

  @ApiProperty({
    type: MemoryFileDto,
    nullable: true,
    description:
      'SVG of the engraving. Null: it is not visible, or it cannot be read right now.',
  })
  file!: MemoryFileDto | null;
}

export class SharedMemoryDto {
  @ApiProperty({ format: 'uuid' })
  cardId!: string;

  @ApiProperty({ type: MemoryTemplateLookDto, nullable: true })
  template!: MemoryTemplateLookDto | null;

  @ApiProperty({
    type: [MemorySlotContentDto],
    description: 'In the order of the template. Without text and file: empty.',
  })
  slots!: MemorySlotContentDto[];

  @ApiProperty({
    type: MemorySignatureDto,
    nullable: true,
    description:
      'The sound wave or the fingerprint of the ring. Null for the owner: the ring has none, or it is not drawn yet. Null for a guest: also when the owner does not show it.',
  })
  signature!: MemorySignatureDto | null;
}

export class MemoryContentDto extends SharedMemoryDto {
  @ApiProperty({ enum: MEMORY_STATUSES })
  status!: MemoryStatus;

  @ApiProperty({ description: 'Send it back with the next change' })
  revision!: string;

  @ApiProperty({
    description:
      'The template was changed after it was chosen. The memory stays as it is; choosing the same template again takes the new one.',
  })
  newerTemplate!: boolean;
}
