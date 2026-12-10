import { Logger } from '@nestjs/common';
import type {
  MemoryCardTemplate,
  MemoryTemplateItem,
  MemoryTemplateOption,
  MemoryTemplateSampleSection,
  MemoryTemplateTheme,
} from '@app/contracts';
import type { MemoryStoragePort } from '../../contents/application/memory-storage.port';
import type {
  MemoryTemplateRecord,
  MemoryTemplateWithUsageRecord,
} from './memory-template.repository';

const logger = new Logger('MemoryTemplateMapper');
const SIGNED_TEMPLATE_LINK_SECONDS = 15 * 60;

function toTheme(template: MemoryTemplateRecord): MemoryTemplateTheme {
  return { ...template.theme };
}

function toSampleSections(
  template: MemoryTemplateRecord,
): MemoryTemplateSampleSection[] {
  return template.sampleSections.map((section) => ({ ...section }));
}

/** Signs a template image for reading; a failure leaves the link out instead of failing the call. */
export async function signTemplateAsset(
  storage: MemoryStoragePort,
  key: string | undefined,
): Promise<string | undefined> {
  if (!key) return undefined;
  try {
    return await storage.presignGetUrl(key, SIGNED_TEMPLATE_LINK_SECONDS);
  } catch (err: unknown) {
    logger.warn(`Failed to presign memory template asset key=${key}`, err);
    return undefined;
  }
}

export async function toMemoryTemplateItem(
  template: MemoryTemplateRecord,
  usageCount: number,
  storage: MemoryStoragePort,
): Promise<MemoryTemplateItem> {
  const [previewUrl, backgroundUrl] = await Promise.all([
    signTemplateAsset(storage, template.previewAssetKey),
    signTemplateAsset(storage, template.backgroundAssetKey),
  ]);
  return {
    id: template.id,
    code: template.code,
    name: template.name,
    description: template.description,
    status: template.status,
    sortOrder: template.sortOrder,
    theme: toTheme(template),
    sampleSections: toSampleSections(template),
    previewAssetKey: template.previewAssetKey,
    backgroundAssetKey: template.backgroundAssetKey,
    previewUrl,
    backgroundUrl,
    kitTemplateId: template.kitTemplateId,
    templateVersion: template.templateVersion,
    usageCount,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  };
}

export function toMemoryTemplateItemWithUsage(
  template: MemoryTemplateWithUsageRecord,
  storage: MemoryStoragePort,
): Promise<MemoryTemplateItem> {
  return toMemoryTemplateItem(template, template.usageCount, storage);
}

export async function toMemoryTemplateOption(
  template: MemoryTemplateRecord,
  storage: MemoryStoragePort,
): Promise<MemoryTemplateOption> {
  const [previewUrl, backgroundUrl] = await Promise.all([
    signTemplateAsset(storage, template.previewAssetKey),
    signTemplateAsset(storage, template.backgroundAssetKey),
  ]);
  return {
    id: template.id,
    code: template.code,
    name: template.name,
    description: template.description,
    theme: toTheme(template),
    sampleSections: toSampleSections(template),
    previewUrl,
    backgroundUrl,
    kitTemplateId: template.kitTemplateId,
    templateVersion: template.templateVersion,
  };
}

/**
 * Template of a card. templateVersion is the version the card pinned (MK-03); without one (cards
 * from before the pin existed) it falls back to the template's current version.
 */
export async function toMemoryCardTemplate(
  template: MemoryTemplateRecord,
  storage: MemoryStoragePort,
  look: {
    readonly templateVersion?: number;
    readonly signatureVisible: boolean;
  },
): Promise<MemoryCardTemplate> {
  return {
    id: template.id,
    code: template.code,
    name: template.name,
    theme: toTheme(template),
    backgroundUrl: await signTemplateAsset(
      storage,
      template.backgroundAssetKey,
    ),
    kitTemplateId: template.kitTemplateId,
    templateVersion: look.templateVersion ?? template.templateVersion,
    signatureVisible: look.signatureVisible,
  };
}
