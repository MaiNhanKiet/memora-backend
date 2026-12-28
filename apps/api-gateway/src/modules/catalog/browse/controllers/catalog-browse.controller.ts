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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, SuccessResponse } from '@app/common';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { CatalogGrpcClient } from '../../clients/catalog-grpc.client';
import type {
  CatalogGemstoneDto,
  CatalogMaterialDto,
  CatalogRingSizeDto,
  CatalogTemplateDetailDto,
  CatalogTemplateDto,
  CatalogVariantDto,
} from '../../shared/dto/catalog.response.dto';
import {
  toGemstoneDto,
  toIssueDto,
  toMaterialDto,
  toRingSizeDto,
  toTemplateDetailDto,
  toTemplateDto,
  toVariantDto,
} from '../../shared/mappers/catalog-http.mapper';
import {
  ApiGetTemplateDocs,
  ApiListGemstonesDocs,
  ApiListMaterialsDocs,
  ApiListRingSizesDocs,
  ApiListTemplatesDocs,
  ApiListVariantsDocs,
  ApiValidateConfigurationDocs,
} from '../docs/catalog-browse.swagger';
import {
  ListCatalogGemstonesQueryDto,
  ListCatalogTemplatesQueryDto,
  ListCatalogVariantsQueryDto,
  ValidateConfigurationBodyDto,
} from '../dto/catalog-browse.request.dto';
import type { ConfigurationCheckDto } from '../dto/configuration-check.response.dto';

@Public()
@ApiTags('commerce-catalog')
@Controller('catalog')
export class CatalogBrowseController {
  constructor(private readonly catalog: CatalogGrpcClient) {}

  @Get('templates')
  @ApiListTemplatesDocs()
  async listTemplates(
    @Query() query: ListCatalogTemplatesQueryDto,
  ): Promise<SuccessResponse<CatalogTemplateDto[]>> {
    const { data = [], pagination } = await this.catalog.browse.listTemplates({
      pagination: toGrpcPagination(query),
      search: query.search,
      materialId: query.materialId,
      ringSizeId: query.ringSizeId,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toTemplateDto),
      pagination,
    });
  }

  @Get('templates/:templateId')
  @ApiGetTemplateDocs()
  async getTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ): Promise<CatalogTemplateDetailDto> {
    return toTemplateDetailDto(
      await this.catalog.browse.getTemplate({ templateId }),
    );
  }

  @Get('templates/:templateId/variants')
  @ApiListVariantsDocs()
  async listVariants(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Query() query: ListCatalogVariantsQueryDto,
  ): Promise<SuccessResponse<CatalogVariantDto[]>> {
    const { data = [], pagination } =
      await this.catalog.browse.listTemplateVariants({
        pagination: toGrpcPagination(query),
        templateId,
        materialId: query.materialId,
        ringSizeId: query.ringSizeId,
        usage: query.usage,
      });
    return toPaginatedSuccessResponse({
      data: data.map(toVariantDto),
      pagination,
    });
  }

  @Get('materials')
  @ApiListMaterialsDocs()
  async listMaterials(): Promise<CatalogMaterialDto[]> {
    const { data = [] } = await this.catalog.browse.listMaterials({});
    return data.map(toMaterialDto);
  }

  @Get('ring-sizes')
  @ApiListRingSizesDocs()
  async listRingSizes(): Promise<CatalogRingSizeDto[]> {
    const { data = [] } = await this.catalog.browse.listRingSizes({});
    return data.map(toRingSizeDto);
  }

  @Get('gemstones')
  @ApiListGemstonesDocs()
  async listGemstones(
    @Query() query: ListCatalogGemstonesQueryDto,
  ): Promise<SuccessResponse<CatalogGemstoneDto[]>> {
    const { data = [], pagination } = await this.catalog.browse.listGemstones({
      pagination: toGrpcPagination(query),
      gemstoneType: query.gemstoneType,
      shape: query.shape,
      color: query.color,
      search: query.search,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toGemstoneDto),
      pagination,
    });
  }

  @Post('configurations/validate')
  @HttpCode(HttpStatus.OK)
  @ApiValidateConfigurationDocs()
  async validateConfiguration(
    @Body() body: ValidateConfigurationBodyDto,
  ): Promise<ConfigurationCheckDto> {
    const { errors = [] } = await this.catalog.browse.checkConfiguration({
      ringVariantId: body.ringVariantId,
      stones: body.stones,
      engravings: body.engravings,
    });
    return { isValid: errors.length === 0, errors: errors.map(toIssueDto) };
  }
}
