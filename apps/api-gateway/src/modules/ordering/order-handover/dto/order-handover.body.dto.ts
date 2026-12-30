import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ORDER_LIMITS } from '@app/contracts';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class HandOverOrderBodyDto {
  @ApiProperty({
    example: 'Lan Anh',
    maxLength: ORDER_LIMITS.NAME_LENGTH,
    description: 'Who received the rings',
  })
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.NAME_LENGTH)
  recipientName!: string;

  @ApiProperty({
    enum: [true],
    description: 'The staff checked who this person is',
  })
  @Equals(true)
  recipientChecked!: true;

  @ApiProperty({
    enum: [true],
    description: 'The staff and the customer looked at every ring',
  })
  @Equals(true)
  ringsChecked!: true;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: ORDER_LIMITS.NOTE_LENGTH,
    description: 'Only the staff read it',
  })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(ORDER_LIMITS.NOTE_LENGTH)
  note?: string | null;
}

export class RefuseOrderRingsBodyDto {
  @ApiProperty({
    maxLength: ORDER_LIMITS.REASON_LENGTH,
    example: 'Mặt đá bị xước',
    description: 'What is wrong. The Jeweler who works on the ring reads it.',
  })
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_LIMITS.REASON_LENGTH)
  reason!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    isArray: true,
    description:
      'The rings to work on. Needed when the order has more than one.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ORDER_LIMITS.RINGS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ringItemIds?: string[];
}
