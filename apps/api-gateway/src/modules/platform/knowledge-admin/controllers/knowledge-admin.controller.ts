import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { KnowledgeGrpcClient } from '../../clients/knowledge-grpc.client';
import {
  ApiActivateKnowledgeDocumentDocs,
  ApiCreateKnowledgeDocumentDocs,
  ApiDeactivateKnowledgeDocumentDocs,
  ApiGetKnowledgeDocumentDocs,
  ApiInitiateKnowledgeUploadDocs,
  ApiListKnowledgeDocumentsDocs,
  ApiReindexKnowledgeDocumentDocs,
} from '../docs/knowledge-admin.swagger';
import {
  CreateKnowledgeDocumentRequestDto,
  InitiateKnowledgeUploadRequestDto,
  ListKnowledgeDocumentsQueryDto,
  ReindexKnowledgeDocumentRequestDto,
} from '../dto/knowledge-document.request.dto';
import type {
  InitiateKnowledgeUploadResponseDto,
  KnowledgeDocumentResponseDto,
} from '../dto/knowledge-document.response.dto';
import {
  toInitiateKnowledgeUploadResponse,
  toKnowledgeDocumentResponse,
} from '../mappers/knowledge-document-http.mapper';

/**
 * F-11 knowledge documents for the consultation AI. Gateway RBAC is the coarse check
 * (KNOWLEDGE_MANAGE, Manager); Experience owns the state machine, the upload token and the
 * indexing. The actor is built from the authenticated principal only.
 */
@ApiTags('knowledge-admin')
@Controller('admin/knowledge/documents')
@RequirePermissions(PERMISSIONS.KNOWLEDGE_MANAGE)
export class KnowledgeAdminController {
  constructor(private readonly knowledgeClient: KnowledgeGrpcClient) {}

  // [KNOW-001] POST /api/v1/admin/knowledge/documents/uploads
  @Post('uploads')
  @HttpCode(HttpStatus.CREATED)
  @ApiInitiateKnowledgeUploadDocs()
  async initiateUpload(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: InitiateKnowledgeUploadRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<InitiateKnowledgeUploadResponseDto> {
    // The presigned URL is a short-lived credential: never cache it.
    response.setHeader('Cache-Control', 'no-store');
    const upload = await this.knowledgeClient.initiateKnowledgeUpload({
      actor: toVerifiedActor(principal),
      fileName: body.fileName,
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
    });
    return toInitiateKnowledgeUploadResponse(upload);
  }

  // [KNOW-002] POST /api/v1/admin/knowledge/documents
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateKnowledgeDocumentDocs()
  async create(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: CreateKnowledgeDocumentRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<KnowledgeDocumentResponseDto> {
    // The response carries a presigned GET URL.
    response.setHeader('Cache-Control', 'no-store');
    const document = await this.knowledgeClient.createKnowledgeDocument({
      actor: toVerifiedActor(principal),
      uploadId: body.uploadId,
      documentKey: body.documentKey,
      title: body.title,
      documentType: body.documentType,
      containsNoPersonalData: body.containsNoPersonalData,
    });
    return toKnowledgeDocumentResponse(document);
  }

  // [KNOW-003] GET /api/v1/admin/knowledge/documents
  @Get()
  @ApiListKnowledgeDocumentsDocs()
  async list(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListKnowledgeDocumentsQueryDto,
  ): Promise<SuccessResponse<KnowledgeDocumentResponseDto[]>> {
    const result = await this.knowledgeClient.listKnowledgeDocuments({
      actor: toVerifiedActor(principal),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.documentType === undefined
        ? {}
        : { documentType: query.documentType }),
      ...(query.documentKey === undefined
        ? {}
        : { documentKey: query.documentKey }),
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    });
    const limit = result.limit > 0 ? result.limit : (query.limit ?? 20);
    const total = result.total ?? 0;
    return toPaginatedSuccessResponse({
      // gRPC omits an empty repeated field, so an empty page arrives without `items`.
      data: (result.items ?? []).map(toKnowledgeDocumentResponse),
      pagination: {
        page: result.page > 0 ? result.page : (query.page ?? 1),
        limit,
        total,
        totalPages: total <= 0 ? 0 : Math.ceil(total / limit),
      },
    });
  }

  // [KNOW-004] GET /api/v1/admin/knowledge/documents/:documentId
  @Get(':documentId')
  @ApiGetKnowledgeDocumentDocs()
  async get(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<KnowledgeDocumentResponseDto> {
    // The response carries a presigned GET URL.
    response.setHeader('Cache-Control', 'no-store');
    const document = await this.knowledgeClient.getKnowledgeDocument({
      actor: toVerifiedActor(principal),
      documentId,
    });
    return toKnowledgeDocumentResponse(document);
  }

  // [KNOW-005] POST /api/v1/admin/knowledge/documents/:documentId/activate
  @Post(':documentId/activate')
  @HttpCode(HttpStatus.OK)
  @ApiActivateKnowledgeDocumentDocs()
  async activate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ): Promise<KnowledgeDocumentResponseDto> {
    const document = await this.knowledgeClient.activateKnowledgeDocument({
      actor: toVerifiedActor(principal),
      documentId,
    });
    return toKnowledgeDocumentResponse(document);
  }

  // [KNOW-006] POST /api/v1/admin/knowledge/documents/:documentId/deactivate
  @Post(':documentId/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiDeactivateKnowledgeDocumentDocs()
  async deactivate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ): Promise<KnowledgeDocumentResponseDto> {
    const document = await this.knowledgeClient.deactivateKnowledgeDocument({
      actor: toVerifiedActor(principal),
      documentId,
    });
    return toKnowledgeDocumentResponse(document);
  }

  // [KNOW-007] POST /api/v1/admin/knowledge/documents/:documentId/reindex
  @Post(':documentId/reindex')
  @HttpCode(HttpStatus.OK)
  @ApiReindexKnowledgeDocumentDocs()
  async reindex(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Body() body: ReindexKnowledgeDocumentRequestDto,
  ): Promise<KnowledgeDocumentResponseDto> {
    const document = await this.knowledgeClient.reindexKnowledgeDocument({
      actor: toVerifiedActor(principal),
      documentId,
      force: body.force === true,
    });
    return toKnowledgeDocumentResponse(document);
  }
}
