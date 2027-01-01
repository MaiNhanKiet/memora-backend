import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { CatalogGrpcClient } from '../../clients/catalog-grpc.client';
import type {
  AdminCatalogTemplateDetailDto,
  AdminCatalogTemplateDto,
  AdminCatalogVariantDto,
} from '../../shared/dto/admin-catalog.response.dto';
import {
  toAdminTemplateDetailDto,
  toAdminTemplateDto,
  toAdminVariantDto,
} from '../../shared/mappers/admin-catalog-http.mapper';
import {
  ApiCreateTemplateDocs,
  ApiCreateVariantsDocs,
  ApiGetAdminTemplateDocs,
  ApiListAdminTemplatesDocs,
  ApiUpdateTemplateDocs,
  ApiUpdateVariantDocs,
} from '../docs/admin-rings.swagger';
import {
  CreateCatalogTemplateBodyDto,
  CreateCatalogVariantsBodyDto,
  ListAdminCatalogTemplatesQueryDto,
  UpdateCatalogTemplateBodyDto,
  UpdateCatalogVariantBodyDto,
} from '../dto/admin-rings.request.dto';
import {
  toCreateTemplateRequest,
  toCreateVariantsRequest,
  toUpdateTemplateRequest,
  toUpdateVariantRequest,
} from '../mappers/admin-rings-http.mapper';

@RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
@ApiTags('commerce-admin-catalog')
@Controller('admin/catalog')
export class AdminRingsController {
  constructor(private readonly catalog: CatalogGrpcClient) {}

  @Get('templates')
  @Header('Cache-Control', 'private, no-store')
  @ApiListAdminTemplatesDocs()
  async listTemplates(
    @Query() query: ListAdminCatalogTemplatesQueryDto,
  ): Promise<SuccessResponse<AdminCatalogTemplateDto[]>> {
    const { data = [], pagination } = await this.catalog.admin.listTemplates({
      pagination: toGrpcPagination(query),
      search: query.search,
      isActive: query.isActive,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toAdminTemplateDto),
      pagination,
    });
  }

  @Post('templates')
  @ApiCreateTemplateDocs()
  async createTemplate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateCatalogTemplateBodyDto,
  ): Promise<AdminCatalogTemplateDetailDto> {
    const request = toCreateTemplateRequest(toVerifiedActor(user), body);
    return toAdminTemplateDetailDto(
      await this.catalog.admin.createTemplate(request),
    );
  }

  @Get('templates/:templateId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetAdminTemplateDocs()
  async getTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ): Promise<AdminCatalogTemplateDetailDto> {
    return toAdminTemplateDetailDto(
      await this.catalog.admin.getTemplate({ templateId }),
    );
  }

  @Patch('templates/:templateId')
  @ApiUpdateTemplateDocs()
  async updateTemplate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: UpdateCatalogTemplateBodyDto,
  ): Promise<AdminCatalogTemplateDetailDto> {
    const request = toUpdateTemplateRequest(
      toVerifiedActor(user),
      templateId,
      body,
    );
    return toAdminTemplateDetailDto(
      await this.catalog.admin.updateTemplate(request),
    );
  }

  @Post('variants')
  @ApiCreateVariantsDocs()
  async createVariants(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateCatalogVariantsBodyDto,
  ): Promise<AdminCatalogVariantDto[]> {
    const { data = [] } = await this.catalog.admin.createVariants(
      toCreateVariantsRequest(toVerifiedActor(user), body),
    );
    return data.map(toAdminVariantDto);
  }

  @Patch('variants/:variantId')
  @ApiUpdateVariantDocs()
  async updateVariant(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() body: UpdateCatalogVariantBodyDto,
  ): Promise<AdminCatalogVariantDto> {
    const request = toUpdateVariantRequest(
      toVerifiedActor(user),
      variantId,
      body,
    );
    return toAdminVariantDto(await this.catalog.admin.updateVariant(request));
  }
}
