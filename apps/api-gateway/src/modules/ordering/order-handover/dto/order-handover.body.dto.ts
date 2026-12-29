import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsNotEmpty,
  IsOptional,
  IsString,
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
