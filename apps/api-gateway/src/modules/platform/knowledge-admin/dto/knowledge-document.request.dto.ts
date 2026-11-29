import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  KNOWLEDGE_CONTENT_TYPES,
  KNOWLEDGE_DOCUMENT_KEY_PATTERN,
  KNOWLEDGE_DOCUMENT_STATUSES,
  KNOWLEDGE_DOCUMENT_TYPES,
  KNOWLEDGE_FILE_NAME_MAX_LENGTH,
  KNOWLEDGE_MAX_SIZE_BYTES,
  KNOWLEDGE_TITLE_MAX_LENGTH,
} from '@app/contracts';

/** Upper bound of the signed upload token; the real one is about 300 characters. */
const UPLOAD_ID_MAX_LENGTH = 2048;

export class InitiateKnowledgeUploadRequestDto {
  @ApiProperty({
    description:
      'Original file name (informational; not part of the object key)',
    maxLength: KNOWLEDGE_FILE_NAME_MAX_LENGTH,
    example: 'ring-care-guide.pdf',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(KNOWLEDGE_FILE_NAME_MAX_LENGTH)
  fileName!: string;

  @ApiProperty({ enum: KNOWLEDGE_CONTENT_TYPES })
  @IsIn(KNOWLEDGE_CONTENT_TYPES)
  contentType!: string;

  @ApiProperty({
    description:
      'Exact byte length of the file the client will PUT (up to 20 MB)',
    minimum: 1,
    maximum: KNOWLEDGE_MAX_SIZE_BYTES,
  })
  @IsInt()
  @Min(1)
  @Max(KNOWLEDGE_MAX_SIZE_BYTES)
  sizeBytes!: number;
}

export class CreateKnowledgeDocumentRequestDto {
  @ApiProperty({
    description:
      'uploadId returned by the upload initiation (signed, short-lived)',
    maxLength: UPLOAD_ID_MAX_LENGTH,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(UPLOAD_ID_MAX_LENGTH)
  uploadId!: string;

  @ApiProperty({
    description:
      'Stable key of the document. An existing key creates its next version.',
    pattern: KNOWLEDGE_DOCUMENT_KEY_PATTERN.source,
    example: 'policy-warranty',
  })
  @IsString()
  @Matches(KNOWLEDGE_DOCUMENT_KEY_PATTERN)
  documentKey!: string;

  @ApiProperty({ maxLength: KNOWLEDGE_TITLE_MAX_LENGTH })
  @IsString()
  @IsNotEmpty()
  @MaxLength(KNOWLEDGE_TITLE_MAX_LENGTH)
  title!: string;

  @ApiProperty({ enum: KNOWLEDGE_DOCUMENT_TYPES })
  @IsIn(KNOWLEDGE_DOCUMENT_TYPES)
  documentType!: string;

  @ApiProperty({
    description:
      'The Manager confirms the document holds no customer personal data (NFR-S-01). Must be true.',
    enum: [true],
  })
  @IsBoolean()
  @Equals(true)
  containsNoPersonalData!: boolean;
}

export class ListKnowledgeDocumentsQueryDto {
  @ApiPropertyOptional({ enum: KNOWLEDGE_DOCUMENT_STATUSES })
  @IsOptional()
  @IsIn(KNOWLEDGE_DOCUMENT_STATUSES)
  status?: string;

  @ApiPropertyOptional({ enum: KNOWLEDGE_DOCUMENT_TYPES })
  @IsOptional()
  @IsIn(KNOWLEDGE_DOCUMENT_TYPES)
  documentType?: string;

  @ApiPropertyOptional({ pattern: KNOWLEDGE_DOCUMENT_KEY_PATTERN.source })
  @IsOptional()
  @IsString()
  @Matches(KNOWLEDGE_DOCUMENT_KEY_PATTERN)
  documentKey?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class ReindexKnowledgeDocumentRequestDto {
  @ApiPropertyOptional({
    description:
      'Re-index an INDEXED document too (for example after an embedding model change). Default false: only FAILED documents are re-queued.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}
