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
import { AI_ACTION_CODES, AI_LANGUAGES } from '@app/contracts';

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
  @ApiProperty({ example: 'policy-warranty' })
  title!: string;

  @ApiProperty({ example: 'policy' })
  documentType!: string;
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

  @ApiProperty({ type: [AiReferenceDto] })
  references!: AiReferenceDto[];

  @ApiProperty({
    type: [() => ProductCandidateDto],
    description:
      'recommend_ring only: ACTIVE templates matching the need profile, cheapest first (max 4). Empty for other intents or when the catalog is unavailable.',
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
      'Estimated lowest price of a matching configuration (BR09). Not a quote; the final price comes from configuration and quote.',
  })
  priceFromVnd!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Template variant of that lowest price (prefill the configure screen).',
  })
  priceFromVariantId!: string;

  @ApiProperty({ example: 'White Gold 14K' })
  priceFromMaterial!: string;

  @ApiProperty({ type: [String], example: ['White Gold 14K', 'Platinum 950'] })
  materials!: string[];

  @ApiProperty({ type: [String], example: ['NONE', 'FINGERPRINT'] })
  personalizationPackages!: string[];

  @ApiProperty({
    enum: ['READY', 'MADE_TO_ORDER', ''],
    example: 'READY',
    description:
      'Stock snapshot at answer time: READY (blank and stone in stock), MADE_TO_ORDER (stock to replenish, longer lead time), empty when unknown. Nothing is held until an order reserves it.',
  })
  availability!: string;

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
  @ApiProperty({ example: 'Sterling Silver 925' })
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

  @ApiProperty({ type: [AiReferenceDto] })
  references!: AiReferenceDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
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

  @ApiProperty({ nullable: true, type: String })
  title!: string | null;

  @ApiProperty({ example: 'ACTIVE' })
  status!: string;

  @ApiProperty({ format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  lastMessageAt!: string | null;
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
