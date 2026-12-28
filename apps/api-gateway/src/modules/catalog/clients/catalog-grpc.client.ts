import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import type {
  ArchiveTemplateRequest,
  CatalogServiceClient,
  CreateGemstoneOptionRequest,
  CreateMaterialRequest,
  CreateTemplateGalleryUploadUrlsRequest,
  CreateTemplateGalleryUploadUrlsResponse,
  CreateTemplateRequest,
  CollectionDetailResponse,
  CreateVariantRequest,
  GetCollectionByCodeRequest,
  ListCollectionsRequest,
  ListCollectionsResponse,
  GemstoneOptionResponse,
  GetAdminTemplateByIdRequest,
  GetResizePoliciesRequest,
  GetTemplate3DAssetsRequest,
  GetTemplateByIdRequest,
  GetTemplateConfigurationOptionsRequest,
  ListGemstoneOptionsRequest,
  ListAdminTemplatesRequest,
  ListGemstoneOptionsResponse,
  ListGemstoneSlotsRequest,
  ListGemstoneSlotsResponse,
  ListMaterialsRequest,
  ListMaterialsResponse,
  ListTemplatesRequest,
  ListTemplatesResponse,
  ListTemplateVariantsRequest,
  ListTemplateVariantsResponse,
  MaterialResponse,
  PublishTemplateRequest,
  ReplaceTemplateGalleryRequest,
  AdminGemstoneLayoutResponse,
  GetAdminGemstoneLayoutRequest,
  TemplateLifecycleRequest,
  ReplaceGemstoneLayoutRequest,
  ApplyPendingTemplateGlbRequest,
  CreateTemplateGlbUploadUrlRequest,
  GetPendingTemplateGlbRequest,
  RegisterTemplateGlbRequest,
  RegisterTemplateGlbResponse,
  TemplateGlbUpload,
  TemplateGlbUploadUrl,
  ResizePoliciesResponse,
  Template3DAssetsResponse,
  TemplateConfigurationOptionsResponse,
  TemplateResponse,
  TemplateVariantResponse,
  UpdateCompatibilitiesRequest,
  UpdateCompatibilitiesResponse,
  UpdateMaterialRequest,
  UpdateResizePoliciesRequest,
  UpdateTemplateRequest,
  UpdateVariantRequest,
  ValidateConfigurationRequest,
  ValidateConfigurationResponse,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const COMMERCE_CATALOG_GRPC_CLIENT = 'COMMERCE_CATALOG_GRPC_CLIENT';

@Injectable()
export class CatalogGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private catalogService!: CatalogServiceClient;

  constructor(
    @Inject(COMMERCE_CATALOG_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.catalogService =
      this.grpcClient.getService<CatalogServiceClient>('CatalogService');
  }

  listTemplates(request: ListTemplatesRequest): Promise<ListTemplatesResponse> {
    return this.unary((metadata) =>
      this.catalogService.listTemplates(request, metadata),
    );
  }

  listAdminTemplates(
    request: ListAdminTemplatesRequest,
  ): Promise<ListTemplatesResponse> {
    return this.unary((metadata) =>
      this.catalogService.listAdminTemplates(request, metadata),
    );
  }

  getAdminTemplateById(
    request: GetAdminTemplateByIdRequest,
  ): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.getAdminTemplateById(request, metadata),
    );
  }

  getTemplateById(request: GetTemplateByIdRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.getTemplateById(request, metadata),
    );
  }

  getTemplateConfigurationOptions(
    request: GetTemplateConfigurationOptionsRequest,
  ): Promise<TemplateConfigurationOptionsResponse> {
    return this.unary((metadata) =>
      this.catalogService.getTemplateConfigurationOptions(request, metadata),
    );
  }

  getTemplate3DAssets(
    request: GetTemplate3DAssetsRequest,
  ): Promise<Template3DAssetsResponse> {
    return this.unary((metadata) =>
      this.catalogService.getTemplate3DAssets(request, metadata),
    );
  }

  listMaterials(request: ListMaterialsRequest): Promise<ListMaterialsResponse> {
    return this.unary((metadata) =>
      this.catalogService.listMaterials(request, metadata),
    );
  }

  listTemplateVariants(
    request: ListTemplateVariantsRequest,
  ): Promise<ListTemplateVariantsResponse> {
    return this.unary((metadata) =>
      this.catalogService.listTemplateVariants(request, metadata),
    );
  }

  listCollections(
    request: ListCollectionsRequest,
  ): Promise<ListCollectionsResponse> {
    return this.unary((metadata) =>
      this.catalogService.listCollections(request, metadata),
    );
  }

  getCollectionByCode(
    request: GetCollectionByCodeRequest,
  ): Promise<CollectionDetailResponse> {
    return this.unary((metadata) =>
      this.catalogService.getCollectionByCode(request, metadata),
    );
  }

  listGemstoneOptions(
    request: ListGemstoneOptionsRequest,
  ): Promise<ListGemstoneOptionsResponse> {
    return this.unary((metadata) =>
      this.catalogService.listGemstoneOptions(request, metadata),
    );
  }

  listGemstoneSlots(
    request: ListGemstoneSlotsRequest,
  ): Promise<ListGemstoneSlotsResponse> {
    return this.unary((metadata) =>
      this.catalogService.listGemstoneSlots(request, metadata),
    );
  }

  validateConfiguration(
    request: ValidateConfigurationRequest,
  ): Promise<ValidateConfigurationResponse> {
    return this.unary((metadata) =>
      this.catalogService.validateConfiguration(request, metadata),
    );
  }

  // Admin APIs
  createTemplate(request: CreateTemplateRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.createTemplate(request, metadata),
    );
  }

  updateTemplate(request: UpdateTemplateRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.updateTemplate(request, metadata),
    );
  }

  publishTemplate(request: PublishTemplateRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.publishTemplate(request, metadata),
    );
  }

  archiveTemplate(request: ArchiveTemplateRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.archiveTemplate(request, metadata),
    );
  }

  pauseTemplate(request: TemplateLifecycleRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.pauseTemplate(request, metadata),
    );
  }

  resumeTemplate(request: TemplateLifecycleRequest): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.resumeTemplate(request, metadata),
    );
  }

  createTemplateGalleryUploadUrls(
    request: CreateTemplateGalleryUploadUrlsRequest,
  ): Promise<CreateTemplateGalleryUploadUrlsResponse> {
    return this.unary((metadata) =>
      this.catalogService.createTemplateGalleryUploadUrls(request, metadata),
    );
  }

  replaceTemplateGallery(
    request: ReplaceTemplateGalleryRequest,
  ): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.replaceTemplateGallery(request, metadata),
    );
  }

  createTemplateGlbUploadUrl(
    request: CreateTemplateGlbUploadUrlRequest,
  ): Promise<TemplateGlbUploadUrl> {
    return this.unary((metadata) =>
      this.catalogService.createTemplateGlbUploadUrl(request, metadata),
    );
  }

  registerTemplateGlb(
    request: RegisterTemplateGlbRequest,
  ): Promise<RegisterTemplateGlbResponse> {
    return this.unary((metadata) =>
      this.catalogService.registerTemplateGlb(request, metadata),
    );
  }

  getPendingTemplateGlb(
    request: GetPendingTemplateGlbRequest,
  ): Promise<TemplateGlbUpload> {
    return this.unary((metadata) =>
      this.catalogService.getPendingTemplateGlb(request, metadata),
    );
  }

  applyPendingTemplateGlb(
    request: ApplyPendingTemplateGlbRequest,
  ): Promise<TemplateResponse> {
    return this.unary((metadata) =>
      this.catalogService.applyPendingTemplateGlb(request, metadata),
    );
  }

  getAdminGemstoneLayout(
    request: GetAdminGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse> {
    return this.unary((metadata) =>
      this.catalogService.getAdminGemstoneLayout(request, metadata),
    );
  }

  replaceGemstoneLayout(
    request: ReplaceGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse> {
    return this.unary((metadata) =>
      this.catalogService.replaceGemstoneLayout(request, metadata),
    );
  }

  createMaterial(request: CreateMaterialRequest): Promise<MaterialResponse> {
    return this.unary((metadata) =>
      this.catalogService.createMaterial(request, metadata),
    );
  }

  updateMaterial(request: UpdateMaterialRequest): Promise<MaterialResponse> {
    return this.unary((metadata) =>
      this.catalogService.updateMaterial(request, metadata),
    );
  }

  createVariant(
    request: CreateVariantRequest,
  ): Promise<TemplateVariantResponse> {
    return this.unary((metadata) =>
      this.catalogService.createVariant(request, metadata),
    );
  }

  updateVariant(
    request: UpdateVariantRequest,
  ): Promise<TemplateVariantResponse> {
    return this.unary((metadata) =>
      this.catalogService.updateVariant(request, metadata),
    );
  }

  createGemstoneOption(
    request: CreateGemstoneOptionRequest,
  ): Promise<GemstoneOptionResponse> {
    return this.unary((metadata) =>
      this.catalogService.createGemstoneOption(request, metadata),
    );
  }

  updateCompatibilities(
    request: UpdateCompatibilitiesRequest,
  ): Promise<UpdateCompatibilitiesResponse> {
    return this.unary((metadata) =>
      this.catalogService.updateCompatibilities(request, metadata),
    );
  }

  getResizePolicies(
    request: GetResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse> {
    return this.unary((metadata) =>
      this.catalogService.getResizePolicies(request, metadata),
    );
  }

  updateResizePolicies(
    request: UpdateResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse> {
    return this.unary((metadata) =>
      this.catalogService.updateResizePolicies(request, metadata),
    );
  }
}
