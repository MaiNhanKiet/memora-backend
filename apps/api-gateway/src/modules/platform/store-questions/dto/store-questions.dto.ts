import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  STORE_QUESTION_MAX_LENGTH,
  STORE_QUESTION_STATUSES,
  type StoreQuestionStatus,
} from '@app/contracts';

export class ListStoreQuestionsQueryDto {
  @ApiPropertyOptional({ enum: STORE_QUESTION_STATUSES, default: 'WAITING' })
  @IsOptional()
  @IsIn(STORE_QUESTION_STATUSES)
  status: StoreQuestionStatus = 'WAITING';

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1_000_000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class StoreQuestionParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId!: string;
}

export class AnswerStoreQuestionBodyDto {
  @ApiProperty({
    minLength: 1,
    maxLength: STORE_QUESTION_MAX_LENGTH,
    description: 'The customer reads it in the chat. It cannot be changed',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(STORE_QUESTION_MAX_LENGTH)
  answer!: string;
}

export class StoreQuestionCustomerDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null, as the contact, while IAM does not answer',
  })
  name!: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;
}

export class StoreQuestionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  question!: string;

  @ApiProperty({ enum: STORE_QUESTION_STATUSES })
  status!: StoreQuestionStatus;

  @ApiProperty({ format: 'date-time' })
  askedAt!: string;

  @ApiProperty({ type: StoreQuestionCustomerDto })
  customer!: StoreQuestionCustomerDto;

  @ApiProperty({ type: String, nullable: true })
  answer!: string | null;

  @ApiProperty({ type: String, nullable: true })
  answeredByName!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  answeredAt!: string | null;
}

export class StoreQuestionMessageDto {
  @ApiProperty({ enum: ['USER', 'ASSISTANT'] })
  role!: 'USER' | 'ASSISTANT';

  @ApiProperty()
  content!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class StoreQuestionDetailDto extends StoreQuestionDto {
  @ApiProperty({
    type: [StoreQuestionMessageDto],
    description: 'At most 20 messages before the question, oldest first',
  })
  earlierMessages!: StoreQuestionMessageDto[];
}
