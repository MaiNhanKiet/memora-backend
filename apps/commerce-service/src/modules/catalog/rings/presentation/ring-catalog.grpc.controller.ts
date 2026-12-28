import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CATALOG_ADMIN_SERVICE_NAME,
  CATALOG_BROWSE_SERVICE_NAME,
  type CatalogConfigurationRequest,
  type CatalogConfigurationResponse,
  type CatalogTemplate,
  type CatalogTemplateCreateRequest,
  type CatalogTemplateDetail,
  type CatalogTemplateListRequest,
  type CatalogTemplateUpdateRequest,
  type CatalogVariant,
  type CatalogVariantListRequest,
  type CatalogVariantsCreateRequest,
  type CatalogVariantUpdateRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { RingCatalogQueries } from '../application/ring-catalog.queries';
import { TemplateUseCases } from '../application/template.use-cases';
import { VariantUseCases } from '../application/variant.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class RingCatalogGrpcController {
  constructor(
    private readonly queries: RingCatalogQueries,
    private readonly templates: TemplateUseCases,
    private readonly variants: VariantUseCases,
  ) {}

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'ListTemplates')
  listTemplates(
    request: CatalogTemplateListRequest,
  ): Promise<PaginatedGrpcResult<CatalogTemplate>> {
    return this.queries.listTemplates(request, 'PUBLIC');
  }

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'GetTemplate')
  getTemplate(request: { templateId: string }): Promise<CatalogTemplateDetail> {
    return this.queries.getTemplate(request.templateId, 'PUBLIC');
  }

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'ListTemplateVariants')
  listTemplateVariants(
    request: CatalogVariantListRequest,
  ): Promise<PaginatedGrpcResult<CatalogVariant>> {
    return this.queries.listVariants(request);
  }

  @GrpcMethod(CATALOG_BROWSE_SERVICE_NAME, 'CheckConfiguration')
  checkConfiguration(
    request: CatalogConfigurationRequest,
  ): Promise<CatalogConfigurationResponse> {
    return this.queries.checkConfiguration(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'ListTemplates')
  listAllTemplates(
    request: CatalogTemplateListRequest,
  ): Promise<PaginatedGrpcResult<CatalogTemplate>> {
    return this.queries.listTemplates(request, 'ADMIN');
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'GetTemplate')
  getAnyTemplate(request: {
    templateId: string;
  }): Promise<CatalogTemplateDetail> {
    return this.queries.getTemplate(request.templateId, 'ADMIN');
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'CreateTemplate')
  createTemplate(
    request: CatalogTemplateCreateRequest,
  ): Promise<CatalogTemplateDetail> {
    return this.templates.create(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'UpdateTemplate')
  updateTemplate(
    request: CatalogTemplateUpdateRequest,
  ): Promise<CatalogTemplateDetail> {
    return this.templates.update(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'CreateVariants')
  createVariants(
    request: CatalogVariantsCreateRequest,
  ): Promise<{ data: CatalogVariant[] }> {
    return this.variants.create(request);
  }

  @GrpcMethod(CATALOG_ADMIN_SERVICE_NAME, 'UpdateVariant')
  updateVariant(request: CatalogVariantUpdateRequest): Promise<CatalogVariant> {
    return this.variants.update(request);
  }
}
