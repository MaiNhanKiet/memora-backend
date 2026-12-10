import type {
  ApplyPendingTemplateGlbRequest,
  ArchiveTemplateRequest,
  CreateTemplateGlbUploadUrlRequest,
  RegisterTemplateGlbRequest,
  VerifiedActor,
  CreateTemplateGalleryUploadUrlsRequest,
  CreateTemplateRequest,
  PublishTemplateRequest,
  ReplaceTemplateGalleryRequest,
  UpdateTemplateRequest,
} from '@app/contracts';
import type {
  ApplyPendingGlbBodyDto,
  CreateGlbUploadBodyDto,
  GlbSlotMappingInputDto,
  RegisterTemplateGlbBodyDto,
  CreateGalleryUploadUrlsBodyDto,
  CreateTemplateBodyDto,
  ReplaceTemplateGalleryBodyDto,
  UpdateTemplateBodyDto,
} from '../dto';

export function toCreateTemplateGrpcRequest(
  body: CreateTemplateBodyDto,
  createdByUserId?: string,
): CreateTemplateRequest {
  return {
    code: body.code,
    name: body.name,
    description: body.description,
    glbAssetKey: body.glbAssetKey,
    stoneLayout: body.stoneLayout,
    designSupportedPersonalizationPackages:
      body.designSupportedPersonalizationPackages,
    gender: body.gender,
    createdByUserId,
  };
}

export function toUpdateTemplateGrpcRequest(
  templateId: string,
  body: UpdateTemplateBodyDto,
): UpdateTemplateRequest {
  return {
    templateId,
    name: body.name,
    description: body.description,
    stoneLayout: body.stoneLayout,
    designSupportedPersonalizationPackages:
      body.designSupportedPersonalizationPackages,
    gender: body.gender,
    ...(body.expectedUpdatedAt
      ? { expectedUpdatedAt: body.expectedUpdatedAt }
      : {}),
  };
}

export function toPublishTemplateGrpcRequest(
  templateId: string,
  expectedUpdatedAt?: string,
): PublishTemplateRequest {
  return { templateId, ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}) };
}

export function toGalleryUploadUrlsGrpcRequest(
  templateId: string,
  body: CreateGalleryUploadUrlsBodyDto,
): CreateTemplateGalleryUploadUrlsRequest {
  return {
    templateId,
    files: body.files.map((file) => ({
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
    })),
  };
}

export function toReplaceGalleryGrpcRequest(
  templateId: string,
  body: ReplaceTemplateGalleryBodyDto,
): ReplaceTemplateGalleryRequest {
  return {
    templateId,
    expectedRevision: body.expectedRevision,
    images: body.images.map((image) => ({
      id: image.id,
      assetKey: image.assetKey,
      sortOrder: image.sortOrder,
      isPrimary: image.isPrimary,
    })),
  };
}

export function toGlbUploadUrlGrpcRequest(
  actor: VerifiedActor,
  templateId: string,
  body: CreateGlbUploadBodyDto,
): CreateTemplateGlbUploadUrlRequest {
  return { actor, templateId, sizeBytes: body.sizeBytes };
}

function toGlbMapping(mapping: readonly GlbSlotMappingInputDto[] = []) {
  return mapping.map((pair) => ({
    slotId: pair.slotId,
    nodeName: pair.nodeName,
  }));
}

export function toRegisterGlbGrpcRequest(
  actor: VerifiedActor,
  templateId: string,
  body: RegisterTemplateGlbBodyDto,
): RegisterTemplateGlbRequest {
  return {
    actor,
    templateId,
    assetKey: body.assetKey,
    mapping: toGlbMapping(body.mapping),
    ...(body.expectedPendingRevision !== undefined
      ? { expectedPendingRevision: body.expectedPendingRevision }
      : {}),
  };
}

export function toApplyPendingGlbGrpcRequest(
  actor: VerifiedActor,
  templateId: string,
  body: ApplyPendingGlbBodyDto,
): ApplyPendingTemplateGlbRequest {
  return {
    actor,
    templateId,
    ...(body.expectedRevision
      ? { expectedRevision: body.expectedRevision }
      : {}),
    mapping: toGlbMapping(body.mapping),
  };
}

export function toArchiveTemplateGrpcRequest(
  templateId: string,
): ArchiveTemplateRequest {
  return { templateId };
}
