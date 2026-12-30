import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS, type KnowledgeDocument } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { KnowledgeGrpcClient } from '../../clients/knowledge-grpc.client';
import {
  ApiActivateKnowledgeDocumentDocs,
  ApiAddKnowledgeDocumentDocs,
  ApiDeactivateKnowledgeDocumentDocs,
  ApiGetKnowledgeDocumentDocs,
  ApiListKnowledgeDocumentsDocs,
  ApiReindexKnowledgeDocumentDocs,
} from '../docs/knowledge-admin.swagger';
import {
  AddKnowledgeDocumentBodyDto,
  KnowledgeDocumentParamDto,
  ListKnowledgeDocumentsQueryDto,
  type KnowledgeDocumentDetailDto,
  type KnowledgeDocumentDto,
} from '../dto/knowledge-documents.dto';
import {
  toKnowledgeDocumentDetailDto,
  toKnowledgeDocumentDto,
} from '../mappers/knowledge-documents-http.mapper';
import { UploaderNames } from '../uploader-names';

/** The documents the advice chat answers from. */
@ApiTags('knowledge-admin')
@Controller('admin/knowledge/documents')
@RequirePermissions(PERMISSIONS.KNOWLEDGE_MANAGE)
export class KnowledgeAdminController {
  constructor(
    private readonly knowledge: KnowledgeGrpcClient,
    private readonly uploaders: UploaderNames,
  ) {}

  @Post()
  @ApiAddKnowledgeDocumentDocs()
  async add(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: AddKnowledgeDocumentBodyDto,
  ): Promise<KnowledgeDocumentDto> {
    return this.answer(
      await this.knowledge.add({
        actor: toVerifiedActor(user),
        title: body.title,
        assetId: body.assetId,
        containsNoPersonalData: body.containsNoPersonalData,
      }),
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListKnowledgeDocumentsDocs()
  async list(
    @Query() { status, search, page, limit }: ListKnowledgeDocumentsQueryDto,
  ): Promise<SuccessResponse<KnowledgeDocumentDto[]>> {
    const { items = [], total = 0 } = await this.knowledge.list({
      status,
      search,
      page,
      limit,
    });
    const names = await this.uploaders.of(...items);
    return toPaginatedSuccessResponse({
      data: items.map((item) => toKnowledgeDocumentDto(item, names)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  @Get(':documentId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetKnowledgeDocumentDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { documentId }: KnowledgeDocumentParamDto,
  ): Promise<KnowledgeDocumentDetailDto> {
    const document = await this.knowledge.get({
      actor: toVerifiedActor(user),
      documentId,
    });
    return toKnowledgeDocumentDetailDto(
      document,
      await this.uploaders.of(document),
    );
  }

  @Post(':documentId/activate')
  @HttpCode(HttpStatus.OK)
  @ApiActivateKnowledgeDocumentDocs()
  async activate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { documentId }: KnowledgeDocumentParamDto,
  ): Promise<KnowledgeDocumentDto> {
    return this.answer(
      await this.knowledge.activate({
        actor: toVerifiedActor(user),
        documentId,
      }),
    );
  }

  @Post(':documentId/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiDeactivateKnowledgeDocumentDocs()
  async deactivate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { documentId }: KnowledgeDocumentParamDto,
  ): Promise<KnowledgeDocumentDto> {
    return this.answer(
      await this.knowledge.deactivate({
        actor: toVerifiedActor(user),
        documentId,
      }),
    );
  }

  @Post(':documentId/reindex')
  @HttpCode(HttpStatus.OK)
  @ApiReindexKnowledgeDocumentDocs()
  async reindex(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { documentId }: KnowledgeDocumentParamDto,
  ): Promise<KnowledgeDocumentDto> {
    return this.answer(
      await this.knowledge.reindex({
        actor: toVerifiedActor(user),
        documentId,
      }),
    );
  }

  private async answer(
    document: KnowledgeDocument,
  ): Promise<KnowledgeDocumentDto> {
    return toKnowledgeDocumentDto(document, await this.uploaders.of(document));
  }
}
