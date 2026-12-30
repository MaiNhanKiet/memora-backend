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
  AI_ACTION_CODES,
  AI_LANGUAGES,
  PRICED_ENGRAVING_TYPES,
  RING_AVAILABILITIES,
  STORE_QUESTION_MAX_LENGTH,
  STORE_QUESTION_STATUSES,
  type RingAvailability,
  type StoreQuestionStatus,
} from '@app/contracts';

function trim({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateAiConversationBodyDto {
  @ApiPropertyOptional({ maxLength: 200, example: 'Tư vấn nhẫn cầu hôn' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  title?: string;
}

export class SendAiMessageBodyDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 2000,
    example: 'Nhẫn bạc bảo hành bao lâu?',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question!: string;

  @ApiPropertyOptional({ enum: AI_LANGUAGES, example: 'vi' })
  @IsOptional()
  @IsIn(AI_LANGUAGES)
  language?: (typeof AI_LANGUAGES)[number];

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Template the customer is viewing (product page "Ask about this ring"). The answer is then about this template.',
  })
  @IsOptional()
  @IsUUID()
  templateId?: string;
}

export class AskStoreBodyDto {
  @ApiProperty({
    minLength: 1,
    maxLength: STORE_QUESTION_MAX_LENGTH,
    example: 'Mình muốn khắc hai mặt nhẫn thì cửa hàng có làm được không?',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(STORE_QUESTION_MAX_LENGTH)
  question!: string;
}

export class CursorPageQueryDto {
  @ApiPropertyOptional({ description: 'Opaque cursor from the previous page' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateAiConversationResponseDto {
  @ApiProperty({ format: 'uuid' })
  conversationId!: string;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;
}

export class AiActionDto {
  @ApiProperty({ enum: ['LINK'] })
  type!: 'LINK';

  @ApiProperty({
    enum: AI_ACTION_CODES,
    description: 'Stable code the front end maps to a route',
  })
  code!: string;

  @ApiProperty()
  label!: string;
}

export class AiReferenceDto {
  @ApiProperty({ format: 'uuid' })
  documentId!: string;

  @ApiProperty({ example: 'Chính sách bảo hành' })
  title!: string;
}

export class SendAiMessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  messageId!: string;

  @ApiProperty()
  answer!: string;

  @ApiProperty({
    description: 'False when the knowledge base had no matching content',
  })
  answered!: boolean;

  @ApiProperty({ example: 'knowledge_question' })
  intent!: string;

  @ApiProperty({ nullable: true, type: String })
  clarifyingQuestion!: string | null;

  @ApiProperty({ type: [AiActionDto] })
  actions!: AiActionDto[];

  @ApiProperty({
    type: [AiReferenceDto],
    description: 'The documents the answer cites. All of them are in use.',
  })
  references!: AiReferenceDto[];

  @ApiProperty({
    type: [() => ProductCandidateDto],
    description:
      'Rings of the catalog that match, cheapest first (max 4), and only those that are in stock, unless the customer named the ring. Empty for other questions or when the catalog does not answer.',
  })
  productCandidates!: ProductCandidateDto[];
}

export class ProductCandidateDto {
  @ApiProperty({ format: 'uuid' })
  templateId!: string;

  @ApiProperty({ example: 'SIGNET_001_FP' })
  code!: string;

  @ApiProperty({ example: 'Signet vân tay' })
  name!: string;

  @ApiProperty({
    example: 4500000,
    description:
      'The "price from" of the catalog page for the asked material and stone, with the engraving fee when an engraving was asked for. Not a quote.',
  })
  priceFromVnd!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Ring variant of that lowest price (prefills the page of the ring).',
  })
  priceFromVariantId!: string;

  @ApiProperty({ example: 'Bạc 925' })
  priceFromMaterial!: string;

  @ApiProperty({ type: [String], example: ['Bạc 925', 'Vàng 18K'] })
  materials!: string[];

  @ApiProperty({
    enum: PRICED_ENGRAVING_TYPES,
    isArray: true,
    description: 'What can be engraved on it',
  })
  personalizationPackages!: string[];

  @ApiProperty({
    enum: RING_AVAILABILITIES,
    description:
      'At the time of the answer; nothing is held. OUT_OF_STOCK only for a ring the customer named.',
  })
  availability!: RingAvailability;

  @ApiProperty({
    type: () => ProductMaterialPriceDto,
    isArray: true,
    description:
      'Matching materials with their own estimated "price from", cheapest first.',
  })
  materialPrices!: ProductMaterialPriceDto[];

  @ApiProperty({ type: [String], example: ['RUBY', 'CUBIC_ZIRCONIA'] })
  gemstoneTypes!: string[];
}

export class ProductMaterialPriceDto {
  @ApiProperty({ example: 'Bạc 925' })
  name!: string;

  @ApiProperty({ example: 'SILVER' })
  family!: string;

  @ApiProperty({ example: 2500000 })
  priceFromVnd!: number;
}

export class AiMessageItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['USER', 'ASSISTANT'] })
  role!: 'USER' | 'ASSISTANT';

  @ApiProperty()
  content!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'ASSISTANT only: follow-up question asked with this answer (not repeated in content)',
  })
  clarifyingQuestion!: string | null;

  @ApiProperty({
    type: [AiReferenceDto],
    description:
      'ASSISTANT only: the documents it cited, also those that are not in use any more',
  })
  references!: AiReferenceDto[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'ASSISTANT only: the templates it suggested',
  })
  ringTemplateIds!: string[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    type: [AiActionDto],
    description:
      'ASSISTANT only: the buttons of the answer. SIGN_IN is left out for an account',
  })
  actions!: AiActionDto[];

  @ApiProperty({
    description:
      'USER only: the turn failed and no answer follows. Offer to send it again',
  })
  isFailed!: boolean;

  @ApiProperty({
    enum: STORE_QUESTION_STATUSES,
    nullable: true,
    description:
      'USER only: a question for the store. The assistant does not answer it',
  })
  storeQuestionStatus!: StoreQuestionStatus | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'ASSISTANT only: the store wrote this, as the answer to that question. Show it as a message of the store',
  })
  answersMessageId!: string | null;
}

export class ListAiMessagesResponseDto {
  @ApiProperty({ type: [AiMessageItemDto], description: 'Oldest first' })
  items!: AiMessageItemDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;
}

export class AiConversationItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    description: 'As given, otherwise the start of the first question',
  })
  title!: string;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ format: 'date-time' })
  lastMessageAt!: string;
}

export class ListAiConversationsResponseDto {
  @ApiProperty({ type: [AiConversationItemDto], description: 'Newest first' })
  items!: AiConversationItemDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;
}

export class ClaimGuestAiConversationsResponseDto {
  @ApiProperty({
    example: 3,
    description:
      'Conversations moved to the account by this call; 0 when nothing was left to move',
  })
  claimedCount!: number;
}
