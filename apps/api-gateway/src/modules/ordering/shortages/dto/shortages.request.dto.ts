import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MAX_PRICE_VND,
  SHORTAGE_CHOICES,
  SHORTAGE_NOTE_LENGTH,
  STOCK_LOT_KINDS,
  type ShortageChoice,
  type StockLotKind,
} from '@app/contracts';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export class ListShortagesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 20, example: 20 })
  override limit: number = 20;

  @ApiPropertyOptional({ enum: STOCK_LOT_KINDS })
  @IsOptional()
  @IsIn(STOCK_LOT_KINDS)
  kind?: StockLotKind;
}

export class AnswerShortageBodyDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-01-15',
    description:
      'When the part comes: today or later, in Vietnam. Send this or `unavailable: true`.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expectedAt?: string | null;

  @ApiPropertyOptional({ description: 'It cannot be bought any more' })
  @IsOptional()
  @IsBoolean()
  unavailable?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Đá đang trên đường về, bên mình ưu tiên đơn của bạn trước nhé',
    maxLength: SHORTAGE_NOTE_LENGTH,
    description:
      'The customer reads it: never write the supplier or a cost. Absent: the earlier note goes.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SHORTAGE_NOTE_LENGTH)
  note?: string | null;
}

export class ChooseForShortageBodyDto {
  @ApiProperty({
    enum: SHORTAGE_CHOICES,
    description:
      'WAIT: for the part. SUBSTITUTE: another stone. CANCEL: the whole order, all that was paid goes back.',
  })
  @IsIn(SHORTAGE_CHOICES)
  choice!: ShortageChoice;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Of the substitutes. Exactly with SUBSTITUTE.',
  })
  @IsOptional()
  @IsUUID()
  gemstoneId?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 1150001,
    description:
      '`ringPriceVnd` of that substitute, as the customer saw it. Exactly with SUBSTITUTE.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_VND)
  expectedPriceVnd?: number | null;
}
