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
import { ListCatalogGemstonesQueryDto } from '../../browse/dto/catalog-browse.request.dto';
import { CatalogGrpcClient } from '../../clients/catalog-grpc.client';
import { emptyWhenNull } from '../../rings-admin/mappers/admin-rings-http.mapper';
import type {
  AdminCatalogGemstoneDto,
  AdminCatalogGemstoneTypeDto,
  AdminCatalogMaterialDto,
} from '../../shared/dto/admin-catalog.response.dto';
import {
  toAdminGemstoneDto,
  toAdminGemstoneTypeDto,
  toAdminMaterialDto,
} from '../../shared/mappers/admin-catalog-http.mapper';
import {
  ApiCreateGemstoneDocs,
  ApiCreateGemstoneTypeDocs,
  ApiCreateMaterialDocs,
  ApiListAdminGemstonesDocs,
  ApiListAdminMaterialsDocs,
  ApiListGemstoneTypesDocs,
  ApiUpdateGemstoneDocs,
  ApiUpdateGemstoneTypeDocs,
  ApiUpdateMaterialDocs,
} from '../docs/admin-materials.swagger';
import {
  CreateCatalogGemstoneBodyDto,
  CreateCatalogGemstoneTypeBodyDto,
  CreateCatalogMaterialBodyDto,
  GemstoneTypeCodeParamDto,
  UpdateCatalogGemstoneBodyDto,
  UpdateCatalogGemstoneTypeBodyDto,
  UpdateCatalogMaterialBodyDto,
} from '../dto/admin-materials.request.dto';

/** Materials, gemstones and gemstone types. */
@RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
@ApiTags('commerce-admin-catalog')
@Controller('admin/catalog')
export class AdminMaterialsController {
  constructor(private readonly catalog: CatalogGrpcClient) {}

  @Get('materials')
  @Header('Cache-Control', 'private, no-store')
  @ApiListAdminMaterialsDocs()
  async listMaterials(): Promise<AdminCatalogMaterialDto[]> {
    const { data = [] } = await this.catalog.admin.listMaterials({});
    return data.map(toAdminMaterialDto);
  }

  @Post('materials')
  @ApiCreateMaterialDocs()
  async createMaterial(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateCatalogMaterialBodyDto,
  ): Promise<AdminCatalogMaterialDto> {
    const material = await this.catalog.admin.createMaterial({
      actor: toVerifiedActor(user),
      code: body.code,
      name: body.name,
      renderColorHex: body.renderColorHex,
      displayInfoJson: body.displayInfo && JSON.stringify(body.displayInfo),
    });
    return toAdminMaterialDto(material);
  }

  @Patch('materials/:materialId')
  @ApiUpdateMaterialDocs()
  async updateMaterial(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('materialId', ParseUUIDPipe) materialId: string,
    @Body() body: UpdateCatalogMaterialBodyDto,
  ): Promise<AdminCatalogMaterialDto> {
    const material = await this.catalog.admin.updateMaterial({
      actor: toVerifiedActor(user),
      materialId,
      expectedUpdatedAt: body.expectedUpdatedAt ?? undefined,
      name: body.name ?? undefined,
      renderColorHex: body.renderColorHex ?? undefined,
      displayInfoJson: body.displayInfo && JSON.stringify(body.displayInfo),
      isActive: body.isActive ?? undefined,
    });
    return toAdminMaterialDto(material);
  }

  @Get('gemstones')
  @Header('Cache-Control', 'private, no-store')
  @ApiListAdminGemstonesDocs()
  async listGemstones(
    @Query() query: ListCatalogGemstonesQueryDto,
  ): Promise<SuccessResponse<AdminCatalogGemstoneDto[]>> {
    const { data = [], pagination } = await this.catalog.admin.listGemstones({
      pagination: toGrpcPagination(query),
      gemstoneType: query.gemstoneType,
      shape: query.shape,
      color: query.color,
      search: query.search,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toAdminGemstoneDto),
      pagination,
    });
  }

  @Post('gemstones')
  @ApiCreateGemstoneDocs()
  async createGemstone(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateCatalogGemstoneBodyDto,
  ): Promise<AdminCatalogGemstoneDto> {
    const gemstone = await this.catalog.admin.createGemstone({
      actor: toVerifiedActor(user),
      sku: body.sku,
      name: body.name,
      gemstoneType: body.gemstoneType,
      origin: body.origin,
      shape: body.shape,
      lengthMm: body.lengthMm,
      widthMm: body.widthMm,
      heightMm: body.heightMm,
      color: body.color,
      glbAssetId: body.glbAssetId ?? undefined,
    });
    return toAdminGemstoneDto(gemstone);
  }

  @Patch('gemstones/:gemstoneId')
  @ApiUpdateGemstoneDocs()
  async updateGemstone(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('gemstoneId', ParseUUIDPipe) gemstoneId: string,
    @Body() body: UpdateCatalogGemstoneBodyDto,
  ): Promise<AdminCatalogGemstoneDto> {
    const gemstone = await this.catalog.admin.updateGemstone({
      actor: toVerifiedActor(user),
      gemstoneId,
      expectedUpdatedAt: body.expectedUpdatedAt ?? undefined,
      name: body.name ?? undefined,
      glbAssetId: emptyWhenNull(body.glbAssetId),
      isActive: body.isActive ?? undefined,
    });
    return toAdminGemstoneDto(gemstone);
  }

  @Get('gemstone-types')
  @Header('Cache-Control', 'private, no-store')
  @ApiListGemstoneTypesDocs()
  async listGemstoneTypes(): Promise<AdminCatalogGemstoneTypeDto[]> {
    const { data = [] } = await this.catalog.admin.listGemstoneTypes({});
    return data.map(toAdminGemstoneTypeDto);
  }

  @Post('gemstone-types')
  @ApiCreateGemstoneTypeDocs()
  async createGemstoneType(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateCatalogGemstoneTypeBodyDto,
  ): Promise<AdminCatalogGemstoneTypeDto> {
    const type = await this.catalog.admin.createGemstoneType({
      actor: toVerifiedActor(user),
      code: body.code,
      name: body.name,
      displayInfoJson: body.displayInfo && JSON.stringify(body.displayInfo),
    });
    return toAdminGemstoneTypeDto(type);
  }

  @Patch('gemstone-types/:code')
  @ApiUpdateGemstoneTypeDocs()
  async updateGemstoneType(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { code }: GemstoneTypeCodeParamDto,
    @Body() body: UpdateCatalogGemstoneTypeBodyDto,
  ): Promise<AdminCatalogGemstoneTypeDto> {
    const type = await this.catalog.admin.updateGemstoneType({
      actor: toVerifiedActor(user),
      code,
      expectedUpdatedAt: body.expectedUpdatedAt ?? undefined,
      name: body.name ?? undefined,
      displayInfoJson: body.displayInfo && JSON.stringify(body.displayInfo),
      isActive: body.isActive ?? undefined,
    });
    return toAdminGemstoneTypeDto(type);
  }
}
