import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { toListTemplatesGrpcRequest } from '../../browse/mappers/catalog-browse-http.mapper';
import { CatalogGrpcClient } from '../../clients/catalog-grpc.client';
import { ListAdminTemplatesQueryDto } from '../dto/list-admin-templates.query.dto';
import {
  ApplyPendingGlbBodyDto,
  CreateGlbUploadBodyDto,
  RegisterTemplateGlbBodyDto,
  CreateGalleryUploadUrlsBodyDto,
  CreateTemplateBodyDto,
  PublishTemplateBodyDto,
  ReplaceGemstoneLayoutBodyDto,
  ReplaceTemplateGalleryBodyDto,
  UpdateTemplateBodyDto,
} from '../dto';
import {
  ApiApplyPendingGlbDocs,
  ApiCreateGlbUploadDocs,
  ApiGetPendingGlbDocs,
  ApiGetGemstoneLayoutDocs,
  ApiPauseTemplateDocs,
  ApiReplaceGemstoneLayoutDocs,
  ApiResumeTemplateDocs,
  ApiRegisterGlbDocs,
  ApiArchiveTemplateDocs,
  ApiGetAdminTemplateDocs,
  ApiListAdminTemplatesDocs,
  ApiPublishTemplateDocs,
  ApiCreateTemplateDocs,
  ApiCreateGalleryUploadUrlsDocs,
  ApiReplaceTemplateGalleryDocs,
  ApiUpdateTemplateDocs,
} from '../docs/admin-template.swagger';
import {
  toApplyPendingGlbGrpcRequest,
  toGlbUploadUrlGrpcRequest,
  toRegisterGlbGrpcRequest,
  toArchiveTemplateGrpcRequest,
  toCreateTemplateGrpcRequest,
  toGalleryUploadUrlsGrpcRequest,
  toReplaceGalleryGrpcRequest,
  toPublishTemplateGrpcRequest,
  toUpdateTemplateGrpcRequest,
} from '../mappers/admin-template-http.mapper';

@ApiTags('commerce-admin-catalog')
@Controller('admin/catalog/templates')
export class AdminTemplateController {
  constructor(private readonly catalogClient: CatalogGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiListAdminTemplatesDocs()
  async listTemplates(
    @Query() query: ListAdminTemplatesQueryDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    const res = await this.catalogClient.listAdminTemplates({
      actor: toVerifiedActor(principal),
      filters: toListTemplatesGrpcRequest(query),
      status: query.status,
    });
    return toPaginatedSuccessResponse({
      data: res.data ?? [],
      pagination: res.pagination,
    });
  }

  @Get(':templateId')
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiGetAdminTemplateDocs()
  getTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.getAdminTemplateById({
      templateId,
      actor: toVerifiedActor(principal),
    });
  }

  // ---------------------------------------------------------------------------
  // [CATAL-005] POST /api/v1/admin/catalog/templates
  // ---------------------------------------------------------------------------
  @Post('')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiCreateTemplateDocs()
  async createTemplate(
    @Body() body: CreateTemplateBodyDto,
    @CurrentUser() principal?: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.createTemplate(
      toCreateTemplateGrpcRequest(body, principal?.userId),
    );
  }

  // ---------------------------------------------------------------------------
  // [CATAL-006] PATCH /api/v1/admin/catalog/templates/:templateId
  // ---------------------------------------------------------------------------
  @Patch(':templateId')
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiUpdateTemplateDocs()
  async updateTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: UpdateTemplateBodyDto,
  ) {
    return this.catalogClient.updateTemplate(
      toUpdateTemplateGrpcRequest(templateId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [CATAL-007] POST /api/v1/admin/catalog/templates/:templateId/publish
  // ---------------------------------------------------------------------------
  @Post(':templateId/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiPublishTemplateDocs()
  async publishTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body?: PublishTemplateBodyDto,
  ) {
    return this.catalogClient.publishTemplate(
      toPublishTemplateGrpcRequest(templateId, body?.expectedUpdatedAt),
    );
  }

  // ---------------------------------------------------------------------------
  // [G08.4a] POST /api/v1/admin/catalog/templates/:templateId/gallery/upload-urls
  // ---------------------------------------------------------------------------
  @Post(':templateId/gallery/upload-urls')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiCreateGalleryUploadUrlsDocs()
  async createGalleryUploadUrls(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: CreateGalleryUploadUrlsBodyDto,
  ) {
    const res = await this.catalogClient.createTemplateGalleryUploadUrls(
      toGalleryUploadUrlsGrpcRequest(templateId, body),
    );
    return res.data ?? [];
  }

  // ---------------------------------------------------------------------------
  // [G08.4a] PUT /api/v1/admin/catalog/templates/:templateId/gallery
  // ---------------------------------------------------------------------------
  @Put(':templateId/gallery')
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiReplaceTemplateGalleryDocs()
  async replaceGallery(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: ReplaceTemplateGalleryBodyDto,
  ) {
    return this.catalogClient.replaceTemplateGallery(
      toReplaceGalleryGrpcRequest(templateId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [CAT-GLB01] POST /api/v1/admin/catalog/templates/:templateId/glb/uploads
  // ---------------------------------------------------------------------------
  @Post(':templateId/glb/uploads')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiCreateGlbUploadDocs()
  createGlbUpload(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: CreateGlbUploadBodyDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.createTemplateGlbUploadUrl(
      toGlbUploadUrlGrpcRequest(toVerifiedActor(principal), templateId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [CAT-GLB01] POST /api/v1/admin/catalog/templates/:templateId/glb
  // ---------------------------------------------------------------------------
  @Post(':templateId/glb')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiRegisterGlbDocs()
  registerGlb(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: RegisterTemplateGlbBodyDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.registerTemplateGlb(
      toRegisterGlbGrpcRequest(toVerifiedActor(principal), templateId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [CAT-GLB01] GET /api/v1/admin/catalog/templates/:templateId/glb/pending
  // ---------------------------------------------------------------------------
  @Get(':templateId/glb/pending')
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiGetPendingGlbDocs()
  getPendingGlb(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.getPendingTemplateGlb({
      actor: toVerifiedActor(principal),
      templateId,
    });
  }

  // ---------------------------------------------------------------------------
  // [CAT-GLB01] POST /api/v1/admin/catalog/templates/:templateId/glb/pending/apply
  // ---------------------------------------------------------------------------
  @Post(':templateId/glb/pending/apply')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiApplyPendingGlbDocs()
  applyPendingGlb(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: ApplyPendingGlbBodyDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.applyPendingTemplateGlb(
      toApplyPendingGlbGrpcRequest(
        toVerifiedActor(principal),
        templateId,
        body,
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // [CAT-LAYOUT] GET /api/v1/admin/catalog/templates/:templateId/gemstone-layout
  // ---------------------------------------------------------------------------
  @Get(':templateId/gemstone-layout')
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiGetGemstoneLayoutDocs()
  getGemstoneLayout(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.getAdminGemstoneLayout({
      actor: toVerifiedActor(principal),
      templateId,
    });
  }

  // ---------------------------------------------------------------------------
  // [CAT-LAYOUT] PUT /api/v1/admin/catalog/templates/:templateId/gemstone-layout
  // ---------------------------------------------------------------------------
  @Put(':templateId/gemstone-layout')
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiReplaceGemstoneLayoutDocs()
  replaceGemstoneLayout(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: ReplaceGemstoneLayoutBodyDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.catalogClient.replaceGemstoneLayout({
      actor: toVerifiedActor(principal),
      templateId,
      expectedRevision: body.expectedRevision,
      groups: body.groups.map((group) => ({
        code: group.code,
        name: group.name,
        isRequired: group.isRequired,
        sequenceNo: group.sequenceNo,
        slots: group.slots.map((slot) => ({
          code: slot.code,
          slotIndex: slot.slotIndex,
          glbNodeName: slot.glbNodeName,
        })),
      })),
    });
  }

  // ---------------------------------------------------------------------------
  // [CAT-PAUSE] POST /api/v1/admin/catalog/templates/:templateId/pause
  // ---------------------------------------------------------------------------
  @Post(':templateId/pause')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiPauseTemplateDocs()
  pauseTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body?: PublishTemplateBodyDto,
  ) {
    return this.catalogClient.pauseTemplate({
      templateId,
      ...(body?.expectedUpdatedAt
        ? { expectedUpdatedAt: body.expectedUpdatedAt }
        : {}),
    });
  }

  // ---------------------------------------------------------------------------
  // [CAT-PAUSE] POST /api/v1/admin/catalog/templates/:templateId/resume
  // ---------------------------------------------------------------------------
  @Post(':templateId/resume')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiResumeTemplateDocs()
  resumeTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body?: PublishTemplateBodyDto,
  ) {
    return this.catalogClient.resumeTemplate({
      templateId,
      ...(body?.expectedUpdatedAt
        ? { expectedUpdatedAt: body.expectedUpdatedAt }
        : {}),
    });
  }

  // ---------------------------------------------------------------------------
  // [CATAL-008] POST /api/v1/admin/catalog/templates/:templateId/archive
  // ---------------------------------------------------------------------------
  @Post(':templateId/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.CATALOG_TEMPLATE_MANAGE)
  @ApiArchiveTemplateDocs()
  async archiveTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.catalogClient.archiveTemplate(
      toArchiveTemplateGrpcRequest(templateId),
    );
  }
}
