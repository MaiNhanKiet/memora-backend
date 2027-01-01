import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { BLANK_LIMITS, SHAPE_FIELDS, type ShapeField } from '@app/contracts';

// Types and sizes only. That there is something to say is checked by Commerce.

export class ShapeAnswerBodyDto {
  @ApiProperty({ enum: SHAPE_FIELDS, example: 'placement' })
  @IsIn(SHAPE_FIELDS)
  field!: ShapeField;

  @ApiProperty({
    maxLength: BLANK_LIMITS.ANSWER_LENGTH,
    example: 'WRAP',
    description: '`value` of the option',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(BLANK_LIMITS.ANSWER_LENGTH)
  value!: string;

  @ApiPropertyOptional({
    maxLength: BLANK_LIMITS.ANSWER_LENGTH,
    example: 'Ôm quanh thân nhẫn',
    description: '`label` of the option, shown in the talk',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(BLANK_LIMITS.ANSWER_LENGTH)
  label?: string;
}

export class SendShapeMessageBodyDto {
  @ApiPropertyOptional({
    maxLength: BLANK_LIMITS.MESSAGE_LENGTH,
    example: 'Mình muốn nhẫn hình con cá koi',
  })
  @IsOptional()
  @IsString()
  @MaxLength(BLANK_LIMITS.MESSAGE_LENGTH)
  message?: string;

  @ApiPropertyOptional({
    type: [ShapeAnswerBodyDto],
    maxItems: BLANK_LIMITS.ANSWERS,
    description: 'Options picked from `questions`',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(BLANK_LIMITS.ANSWERS)
  @ValidateNested({ each: true })
  @Type(() => ShapeAnswerBodyDto)
  answers?: ShapeAnswerBodyDto[];
}

export class StartBlankGenerationBodyDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'A picture to start from: an IMAGE (jpg or png) this customer sent with `POST /assets/uploads`',
  })
  @IsOptional()
  @IsUUID()
  referenceAssetId?: string;
}
