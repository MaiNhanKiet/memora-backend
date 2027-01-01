import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MEMORY_LIMITS, MEMORY_PIN_PATTERN } from '@app/contracts';

/** Null is not "not sent". */
export const IfSent = () => ValidateIf((_, value) => value !== undefined);

const REVISION_LENGTH = 64;
/** A text is counted by Experience, against its slot; this only stops what can never fit. */
const TEXT_LENGTH = MEMORY_LIMITS.TEXT_LENGTH * 4;

export class MemoryCardParamDto {
  @ApiProperty({ format: 'uuid', description: 'From `GET /memory/cards`' })
  @IsUUID()
  cardId!: string;
}

class MemoryChangeBodyDto {
  @ApiProperty({
    description:
      '`revision` of the last read. 409 when the content or the template was changed since.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(REVISION_LENGTH)
  expectedRevision!: string;
}

export class MemorySlotBodyDto {
  @ApiProperty({ example: 'title', description: 'Of a slot of the template' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  key!: string;

  @ApiPropertyOptional({
    example: 'Ngày ta gặp nhau',
    description: 'For a TEXT. Plain text; empty: the slot is empty.',
  })
  @IfSent()
  @IsString()
  @MaxLength(TEXT_LENGTH)
  text?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'For an IMAGE or an AUDIO: a private file of `POST /assets/uploads` this account uploaded',
  })
  @IfSent()
  @IsUUID()
  assetId?: string;
}

export class SaveMemoryContentBodyDto extends MemoryChangeBodyDto {
  @ApiProperty({
    type: [MemorySlotBodyDto],
    maxItems: MEMORY_LIMITS.SLOTS,
    description: 'The whole content. A slot that is not here is empty then.',
  })
  @IsArray()
  @ArrayMaxSize(MEMORY_LIMITS.SLOTS)
  @ValidateNested({ each: true })
  @Type(() => MemorySlotBodyDto)
  slots!: MemorySlotBodyDto[];
}

export class ChooseMemoryTemplateBodyDto extends MemoryChangeBodyDto {
  @ApiProperty({ format: 'uuid', description: 'From `GET /memory/templates`' })
  @IsUUID()
  templateId!: string;
}

export class MemorySignatureBodyDto {
  @ApiProperty()
  @IsBoolean()
  visible!: boolean;
}

export class MemoryPinBodyDto {
  @ApiProperty({ example: '2468', description: '4 to 6 digits' })
  @IsString()
  @Matches(MEMORY_PIN_PATTERN)
  pin!: string;
}
