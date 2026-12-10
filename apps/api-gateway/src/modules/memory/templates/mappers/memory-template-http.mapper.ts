import type {
  CreateMemoryTemplateRequest,
  MemoryCardTemplate,
  MemoryTemplateSampleSection,
  MemoryTemplateTheme,
  UpdateMemoryTemplateRequest,
  VerifiedActor,
} from '@app/contracts';
import type {
  CreateMemoryTemplateBodyDto,
  MemoryTemplateSampleSectionDto,
  MemoryTemplateThemeDto,
  UpdateMemoryTemplateBodyDto,
} from '../dto/memory-template.dto';

function toTheme(theme: MemoryTemplateThemeDto): MemoryTemplateTheme {
  return {
    primaryColor: theme.primaryColor,
    backgroundColor: theme.backgroundColor,
    textColor: theme.textColor,
    fontFamily: theme.fontFamily,
    frameStyle: theme.frameStyle,
  };
}

function toSections(
  sections: readonly MemoryTemplateSampleSectionDto[] | undefined,
): MemoryTemplateSampleSection[] {
  return (sections ?? []).map((section) => ({
    contentType: section.contentType,
    title: section.title,
    placeholderText: section.placeholderText,
    layoutJson: section.layoutJson,
  }));
}

/** null clears a nullable field: the RPC carries that as an empty string. */
function clearable(value: string | null | undefined): string | undefined {
  return value === null ? '' : value;
}

export function toCreateMemoryTemplateGrpcRequest(
  actor: VerifiedActor,
  body: CreateMemoryTemplateBodyDto,
): CreateMemoryTemplateRequest {
  return {
    actor,
    code: body.code,
    name: body.name,
    description: body.description,
    sortOrder: body.sortOrder,
    theme: toTheme(body.theme),
    sampleSections: toSections(body.sampleSections),
    previewAssetKey: body.previewAssetKey,
    backgroundAssetKey: body.backgroundAssetKey,
    kitTemplateId: body.kitTemplateId,
    templateVersion: body.templateVersion,
  };
}

export function toUpdateMemoryTemplateGrpcRequest(
  actor: VerifiedActor,
  templateId: string,
  body: UpdateMemoryTemplateBodyDto,
): UpdateMemoryTemplateRequest {
  return {
    actor,
    templateId,
    expectedUpdatedAt: body.expectedUpdatedAt,
    name: body.name,
    description: clearable(body.description),
    sortOrder: body.sortOrder,
    theme: body.theme ? toTheme(body.theme) : undefined,
    sampleSections:
      body.sampleSections === undefined
        ? undefined
        : { items: toSections(body.sampleSections) },
    previewAssetKey: clearable(body.previewAssetKey),
    backgroundAssetKey: clearable(body.backgroundAssetKey),
    status: body.status,
    kitTemplateId: clearable(body.kitTemplateId),
    templateVersion: body.templateVersion,
  };
}

/** Read paths answer `template: null` for a card with the default look. */
export function withCardTemplate<T extends { template?: MemoryCardTemplate }>(
  value: T,
): Omit<T, 'template'> & { template: MemoryCardTemplate | null } {
  return { ...value, template: value.template ?? null };
}
