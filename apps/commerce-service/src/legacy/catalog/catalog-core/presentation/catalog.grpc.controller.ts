import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  ArchiveTemplateRequest,
  CatalogServiceHandler,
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
  SearchTemplatesForAdviceRequest,
  SearchTemplatesForAdviceResponse,
  GetTemplateEngravingSpecRequest,
  TemplateEngravingSpecResponse,
  ApplyPendingTemplateGlbRequest,
  CreateTemplateGlbUploadUrlRequest,
  GetPendingTemplateGlbRequest,
  RegisterTemplateGlbRequest,
  RegisterTemplateGlbResponse,
  TemplateGlbUpload,
  TemplateGlbUploadUrl,
  AdminGemstoneLayoutResponse,
  GetAdminGemstoneLayoutRequest,
  TemplateLifecycleRequest,
  ReplaceGemstoneLayoutRequest,
} from '@app/contracts';
import {
  GetAdminGemstoneLayoutUseCase,
  ReplaceGemstoneLayoutUseCase,
} from '../application/gemstone-layout.use-cases';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import {
  CreateGemstoneOptionUseCase,
  ListGemstoneOptionsUseCase,
  ListGemstoneSlotsUseCase,
  UpdateCompatibilitiesUseCase,
} from '../application/gemstone.use-cases';
import {
  CreateMaterialUseCase,
  ListMaterialsUseCase,
  UpdateMaterialUseCase,
} from '../application/material.use-cases';
import {
  GetResizePoliciesUseCase,
  UpdateResizePoliciesUseCase,
} from '../application/resize-policy.use-cases';
import {
  GetTemplate3DAssetsUseCase,
  GetTemplateByIdUseCase,
  GetTemplateConfigurationOptionsUseCase,
  ListTemplatesUseCase,
} from '../application/template-query.use-cases';
import {
  ArchiveTemplateUseCase,
  CreateTemplateUseCase,
  PauseTemplateUseCase,
  PublishTemplateUseCase,
  ResumeTemplateUseCase,
  UpdateTemplateUseCase,
} from '../application/template.use-cases';
import {
  CreateTemplateGalleryUploadUrlsUseCase,
  ReplaceTemplateGalleryUseCase,
} from '../application/template-gallery.use-cases';
import {
  ApplyPendingTemplateGlbUseCase,
  CreateTemplateGlbUploadUrlUseCase,
  GetPendingTemplateGlbUseCase,
  RegisterTemplateGlbUseCase,
} from '../application/template-glb.use-cases';
import { ValidateConfigurationUseCase } from '../application/validate-configuration.use-case';
import {
  GetCollectionByCodeUseCase,
  ListCollectionsUseCase,
} from '../application/collection.use-cases';
import {
  CreateVariantUseCase,
  ListTemplateVariantsUseCase,
  UpdateVariantUseCase,
} from '../application/variant.use-cases';
import {
  GetTemplateEngravingSpecUseCase,
  SearchTemplatesForAdviceUseCase,
} from '../application/consultation-advice.use-cases';

/** Thin gRPC adapter. Business rules and validation live in the use cases. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class CatalogGrpcController implements CatalogServiceHandler {
  constructor(
    private readonly listTemplatesUseCase: ListTemplatesUseCase,
    private readonly getTemplateByIdUseCase: GetTemplateByIdUseCase,
    private readonly getTemplateConfigurationOptionsUseCase: GetTemplateConfigurationOptionsUseCase,
    private readonly getTemplate3DAssetsUseCase: GetTemplate3DAssetsUseCase,
    private readonly createTemplateUseCase: CreateTemplateUseCase,
    private readonly updateTemplateUseCase: UpdateTemplateUseCase,
    private readonly publishTemplateUseCase: PublishTemplateUseCase,
    private readonly archiveTemplateUseCase: ArchiveTemplateUseCase,
    private readonly createTemplateGalleryUploadUrlsUseCase: CreateTemplateGalleryUploadUrlsUseCase,
    private readonly replaceTemplateGalleryUseCase: ReplaceTemplateGalleryUseCase,
    private readonly createTemplateGlbUploadUrlUseCase: CreateTemplateGlbUploadUrlUseCase,
    private readonly registerTemplateGlbUseCase: RegisterTemplateGlbUseCase,
    private readonly getPendingTemplateGlbUseCase: GetPendingTemplateGlbUseCase,
    private readonly applyPendingTemplateGlbUseCase: ApplyPendingTemplateGlbUseCase,
    private readonly getAdminGemstoneLayoutUseCase: GetAdminGemstoneLayoutUseCase,
    private readonly pauseTemplateUseCase: PauseTemplateUseCase,
    private readonly resumeTemplateUseCase: ResumeTemplateUseCase,
    private readonly replaceGemstoneLayoutUseCase: ReplaceGemstoneLayoutUseCase,
    private readonly listMaterialsUseCase: ListMaterialsUseCase,
    private readonly createMaterialUseCase: CreateMaterialUseCase,
    private readonly updateMaterialUseCase: UpdateMaterialUseCase,
    private readonly listTemplateVariantsUseCase: ListTemplateVariantsUseCase,
    private readonly listCollectionsUseCase: ListCollectionsUseCase,
    private readonly getCollectionByCodeUseCase: GetCollectionByCodeUseCase,
    private readonly createVariantUseCase: CreateVariantUseCase,
    private readonly updateVariantUseCase: UpdateVariantUseCase,
    private readonly listGemstoneOptionsUseCase: ListGemstoneOptionsUseCase,
    private readonly listGemstoneSlotsUseCase: ListGemstoneSlotsUseCase,
    private readonly createGemstoneOptionUseCase: CreateGemstoneOptionUseCase,
    private readonly updateCompatibilitiesUseCase: UpdateCompatibilitiesUseCase,
    private readonly getResizePoliciesUseCase: GetResizePoliciesUseCase,
    private readonly updateResizePoliciesUseCase: UpdateResizePoliciesUseCase,
    private readonly validateConfigurationUseCase: ValidateConfigurationUseCase,
    private readonly searchTemplatesForAdviceUseCase: SearchTemplatesForAdviceUseCase,
    private readonly getTemplateEngravingSpecUseCase: GetTemplateEngravingSpecUseCase,
  ) {}

  @GrpcMethod('CatalogService', 'ListTemplates')
  listTemplates(request: ListTemplatesRequest): Promise<ListTemplatesResponse> {
    return this.listTemplatesUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'GetTemplateById')
  getTemplateById(request: GetTemplateByIdRequest): Promise<TemplateResponse> {
    return this.getTemplateByIdUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ListAdminTemplates')
  listAdminTemplates(
    request: ListAdminTemplatesRequest,
  ): Promise<ListTemplatesResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.listTemplatesUseCase.executeAdmin(
      request.filters ?? {},
      request.status,
    );
  }

  @GrpcMethod('CatalogService', 'GetAdminTemplateById')
  getAdminTemplateById(
    request: GetAdminTemplateByIdRequest,
  ): Promise<TemplateResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.getTemplateByIdUseCase.executeAdmin(request.templateId);
  }

  @GrpcMethod('CatalogService', 'GetTemplateConfigurationOptions')
  getTemplateConfigurationOptions(
    request: GetTemplateConfigurationOptionsRequest,
  ): Promise<TemplateConfigurationOptionsResponse> {
    return this.getTemplateConfigurationOptionsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'GetTemplate3DAssets')
  getTemplate3DAssets(
    request: GetTemplate3DAssetsRequest,
  ): Promise<Template3DAssetsResponse> {
    return this.getTemplate3DAssetsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ListMaterials')
  listMaterials(request: ListMaterialsRequest): Promise<ListMaterialsResponse> {
    return this.listMaterialsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ListTemplateVariants')
  listTemplateVariants(
    request: ListTemplateVariantsRequest,
  ): Promise<ListTemplateVariantsResponse> {
    return this.listTemplateVariantsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ListCollections')
  listCollections(
    request: ListCollectionsRequest,
  ): Promise<ListCollectionsResponse> {
    return this.listCollectionsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'GetCollectionByCode')
  getCollectionByCode(
    request: GetCollectionByCodeRequest,
  ): Promise<CollectionDetailResponse> {
    return this.getCollectionByCodeUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ListGemstoneOptions')
  listGemstoneOptions(
    request: ListGemstoneOptionsRequest,
  ): Promise<ListGemstoneOptionsResponse> {
    return this.listGemstoneOptionsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ListGemstoneSlots')
  listGemstoneSlots(
    request: ListGemstoneSlotsRequest,
  ): Promise<ListGemstoneSlotsResponse> {
    return this.listGemstoneSlotsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ValidateConfiguration')
  validateConfiguration(
    request: ValidateConfigurationRequest,
  ): Promise<ValidateConfigurationResponse> {
    return this.validateConfigurationUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'SearchTemplatesForAdvice')
  searchTemplatesForAdvice(
    request: SearchTemplatesForAdviceRequest,
  ): Promise<SearchTemplatesForAdviceResponse> {
    return this.searchTemplatesForAdviceUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'GetTemplateEngravingSpec')
  getTemplateEngravingSpec(
    request: GetTemplateEngravingSpecRequest,
  ): Promise<TemplateEngravingSpecResponse> {
    return this.getTemplateEngravingSpecUseCase.execute(request);
  }

  // ---------------------------------------------------------------------------
  // Admin APIs
  // ---------------------------------------------------------------------------

  @GrpcMethod('CatalogService', 'CreateTemplate')
  createTemplate(request: CreateTemplateRequest): Promise<TemplateResponse> {
    return this.createTemplateUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'UpdateTemplate')
  updateTemplate(request: UpdateTemplateRequest): Promise<TemplateResponse> {
    return this.updateTemplateUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'PublishTemplate')
  publishTemplate(request: PublishTemplateRequest): Promise<TemplateResponse> {
    return this.publishTemplateUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'CreateTemplateGalleryUploadUrls')
  createTemplateGalleryUploadUrls(
    request: CreateTemplateGalleryUploadUrlsRequest,
  ): Promise<CreateTemplateGalleryUploadUrlsResponse> {
    return this.createTemplateGalleryUploadUrlsUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ReplaceTemplateGallery')
  replaceTemplateGallery(
    request: ReplaceTemplateGalleryRequest,
  ): Promise<TemplateResponse> {
    return this.replaceTemplateGalleryUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'CreateTemplateGlbUploadUrl')
  createTemplateGlbUploadUrl(
    request: CreateTemplateGlbUploadUrlRequest,
  ): Promise<TemplateGlbUploadUrl> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.createTemplateGlbUploadUrlUseCase.execute({
      templateId: request.templateId,
      sizeBytes: request.sizeBytes,
    });
  }

  @GrpcMethod('CatalogService', 'RegisterTemplateGlb')
  registerTemplateGlb(
    request: RegisterTemplateGlbRequest,
  ): Promise<RegisterTemplateGlbResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.registerTemplateGlbUseCase.execute({
      templateId: request.templateId,
      assetKey: request.assetKey,
      mapping: request.mapping ?? [],
      uploadedByUserId: actor.userId,
      ...(request.expectedPendingRevision !== undefined
        ? { expectedPendingRevision: request.expectedPendingRevision }
        : {}),
    });
  }

  @GrpcMethod('CatalogService', 'GetPendingTemplateGlb')
  getPendingTemplateGlb(
    request: GetPendingTemplateGlbRequest,
  ): Promise<TemplateGlbUpload> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.getPendingTemplateGlbUseCase.execute(request.templateId);
  }

  @GrpcMethod('CatalogService', 'ApplyPendingTemplateGlb')
  applyPendingTemplateGlb(
    request: ApplyPendingTemplateGlbRequest,
  ): Promise<TemplateResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.applyPendingTemplateGlbUseCase.execute({
      templateId: request.templateId,
      expectedRevision: request.expectedRevision || undefined,
      mapping: request.mapping ?? [],
    });
  }

  @GrpcMethod('CatalogService', 'ArchiveTemplate')
  archiveTemplate(request: ArchiveTemplateRequest): Promise<TemplateResponse> {
    return this.archiveTemplateUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'PauseTemplate')
  pauseTemplate(request: TemplateLifecycleRequest): Promise<TemplateResponse> {
    return this.pauseTemplateUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'ResumeTemplate')
  resumeTemplate(request: TemplateLifecycleRequest): Promise<TemplateResponse> {
    return this.resumeTemplateUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'CreateMaterial')
  createMaterial(request: CreateMaterialRequest): Promise<MaterialResponse> {
    return this.createMaterialUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'UpdateMaterial')
  updateMaterial(request: UpdateMaterialRequest): Promise<MaterialResponse> {
    return this.updateMaterialUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'CreateVariant')
  createVariant(
    request: CreateVariantRequest,
  ): Promise<TemplateVariantResponse> {
    return this.createVariantUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'UpdateVariant')
  updateVariant(
    request: UpdateVariantRequest,
  ): Promise<TemplateVariantResponse> {
    return this.updateVariantUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'CreateGemstoneOption')
  createGemstoneOption(
    request: CreateGemstoneOptionRequest,
  ): Promise<GemstoneOptionResponse> {
    return this.createGemstoneOptionUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'UpdateCompatibilities')
  updateCompatibilities(
    request: UpdateCompatibilitiesRequest,
  ): Promise<UpdateCompatibilitiesResponse> {
    return this.updateCompatibilitiesUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'GetAdminGemstoneLayout')
  getAdminGemstoneLayout(
    request: GetAdminGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.getAdminGemstoneLayoutUseCase.execute(request.templateId);
  }

  @GrpcMethod('CatalogService', 'ReplaceGemstoneLayout')
  replaceGemstoneLayout(
    request: ReplaceGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.replaceGemstoneLayoutUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'GetResizePolicies')
  getResizePolicies(
    request: GetResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse> {
    return this.getResizePoliciesUseCase.execute(request);
  }

  @GrpcMethod('CatalogService', 'UpdateResizePolicies')
  updateResizePolicies(
    request: UpdateResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse> {
    return this.updateResizePoliciesUseCase.execute(request);
  }
}
