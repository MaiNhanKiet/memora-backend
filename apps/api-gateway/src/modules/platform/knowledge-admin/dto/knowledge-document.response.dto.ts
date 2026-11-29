import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  KNOWLEDGE_DOCUMENT_STATUSES,
  KNOWLEDGE_INGESTION_STATUSES,
} from '@app/contracts';

export class InitiateKnowledgeUploadResponseDto {
  @ApiProperty({
    description:
      'Signed upload token. Send it back unchanged to create the document; it expires and is bound to the uploader.',
  })
  uploadId!: string;

  @ApiProperty({
    description:
      'Presigned PUT URL (300 s). A credential: do not log or cache it.',
  })
  uploadUrl!: string;

  @ApiProperty({
    description: 'Headers the PUT must send exactly',
    example: { 'Content-Type': 'application/pdf' },
  })
  headers!: Record<string, string>;

  @ApiProperty({ description: 'When uploadUrl expires (ISO 8601)' })
  expiresAt!: string;

  @ApiProperty({
    example:
      'knowledge/documents/3f2b8c6e-0000-4000-8000-000000000000/source.pdf',
  })
  objectKey!: string;
}

export class KnowledgeDocumentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  documentKey!: string;

  @ApiProperty({ description: 'Version of the documentKey, starting at 1' })
  versionNo!: number;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true, type: String })
  documentType!: string | null;

  @ApiProperty({ enum: KNOWLEDGE_DOCUMENT_STATUSES })
  status!: string;

  @ApiProperty({ enum: KNOWLEDGE_INGESTION_STATUSES })
  ingestionStatus!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Error code of the last failed indexing or removal, never document text',
  })
  lastIngestionError!: string | null;

  @ApiProperty({ format: 'uuid', description: 'IAM user id of the uploader' })
  uploadedBy!: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  reviewedBy!: string | null;

  @ApiProperty({ nullable: true, type: String })
  activatedAt!: string | null;

  @ApiProperty({ nullable: true, type: String })
  deactivatedAt!: string | null;

  @ApiProperty({ nullable: true, type: String })
  indexedAt!: string | null;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'The ACTIVE version this one replaces when it is activated',
  })
  supersedesDocumentId!: string | null;

  @ApiPropertyOptional({
    description:
      'Presigned GET of the source file (300 s). Returned by create and get only; a credential, do not log or cache it.',
  })
  sourceUrl?: string;
}
