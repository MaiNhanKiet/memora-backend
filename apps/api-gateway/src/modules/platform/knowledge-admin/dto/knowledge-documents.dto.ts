import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  Equals,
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
  KNOWLEDGE_DOCUMENT_STATUSES,
  KNOWLEDGE_FAILURE_REASONS,
  KNOWLEDGE_SEARCH_MAX_LENGTH,
  KNOWLEDGE_TITLE_MAX_LENGTH,
  type KnowledgeDocumentStatus,
  type KnowledgeFailureReason,
} from '@app/contracts';

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class AddKnowledgeDocumentBodyDto {
  @ApiProperty({
    maxLength: KNOWLEDGE_TITLE_MAX_LENGTH,
    example: 'Chính sách bảo hành',
    description: 'Customers see it under an answer',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(KNOWLEDGE_TITLE_MAX_LENGTH)
  title!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'A DOCUMENT of `POST /assets/uploads` the caller uploaded: PDF, MD or TXT',
  })
  @IsUUID()
  assetId!: string;

  @ApiProperty({
    enum: [true],
    description: 'The caller confirms that no customer can be recognised in it',
  })
  @Equals(true)
  containsNoPersonalData!: boolean;
}

export class KnowledgeDocumentParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  documentId!: string;
}

export class ListKnowledgeDocumentsQueryDto {
  @ApiPropertyOptional({ enum: KNOWLEDGE_DOCUMENT_STATUSES })
  @IsOptional()
  @IsIn(KNOWLEDGE_DOCUMENT_STATUSES)
  status?: KnowledgeDocumentStatus;

  @ApiPropertyOptional({
    maxLength: KNOWLEDGE_SEARCH_MAX_LENGTH,
    description: 'Part of the title',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(KNOWLEDGE_SEARCH_MAX_LENGTH)
  search?: string;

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

export class KnowledgeFileDto {
  @ApiProperty({ format: 'uuid' })
  assetId!: string;

  @ApiProperty({ example: 'bao-hanh.pdf' })
  fileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  mimeType!: string;

  @ApiProperty()
  sizeBytes!: number;
}

export class KnowledgeFileLinkDto extends KnowledgeFileDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Works for ten minutes; do not keep it. Null: the file service does not answer',
  })
  url!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  expiresAt!: string | null;
}

export class KnowledgeDocumentDto {
  @ApiProperty({ format: 'uuid' })
  documentId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({
    enum: KNOWLEDGE_DOCUMENT_STATUSES,
    description:
      'PROCESSING goes on to ACTIVE or FAILED by itself. The chat answers only from ACTIVE.',
  })
  status!: KnowledgeDocumentStatus;

  @ApiProperty({
    enum: KNOWLEDGE_FAILURE_REASONS,
    nullable: true,
    description: 'Only when FAILED',
  })
  failureReason!: KnowledgeFailureReason | null;

  @ApiProperty({ type: KnowledgeFileDto })
  file!: KnowledgeFileDto;

  @ApiProperty({ format: 'uuid' })
  uploadedByUserId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Trần Văn B',
    description: 'Null: the account service does not answer',
  })
  uploadedByName!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class KnowledgeDocumentDetailDto extends KnowledgeDocumentDto {
  @ApiProperty({ type: KnowledgeFileLinkDto })
  declare file: KnowledgeFileLinkDto;
}
