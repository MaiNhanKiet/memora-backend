import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  RegisterTemplateGlbResponse,
  TemplateGlbMappingInput,
  TemplateGlbUpload,
  TemplateGlbUploadUrl,
  TemplateResponse,
} from '@app/contracts';
import {
  CATALOG_CDN_BASE_URL,
  DEFAULT_CATALOG_CDN_BASE_URL,
  resolveGlbUrl,
  toTemplateResponse,
} from './catalog.mapper';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
  type PendingGlbRecord,
  type RingTemplateRecord,
} from './catalog.repository';
import {
  GLB_CONTENT_TYPE,
  GLB_MAX_BYTES,
  GLB_PREFIX_BYTES,
  glbNodeNames,
  parseGlbJson,
  pendingGlbReplaceConflict,
  readEngraveSpec,
  readGlbHeader,
  requiresEngraveSurface,
  suggestSlotMapping,
  validateSlotMapping,
  type GlbIssue,
  type GlbNode,
  type GlbSlot,
  type SlotNodePair,
} from './template-glb';
import {
  TEMPLATE_GALLERY_STORAGE,
  type GalleryObjectInfo,
  type TemplateGalleryStorage,
} from './template-gallery-storage';

export const GLB_UPLOAD_EXPIRES_SECONDS = 900;
const UUID_PATTERN =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function glbKeyPrefix(templateId: string): string {
  return `templates/${templateId}/models/`;
}

function glbKeyPattern(templateId: string): RegExp {
  return new RegExp(
    `^templates/${templateId}/models/${UUID_PATTERN}\\.glb$`,
    'i',
  );
}

async function requireWritableTemplate(
  repository: CatalogRepository,
  templateId: string,
): Promise<RingTemplateRecord> {
  const template = await repository.findTemplateById(templateId);
  if (!template) {
    throw new NotFoundException(`Template with ID '${templateId}' not found`);
  }
  if (template.status === 'ARCHIVED') {
    throw new BadRequestException('Cannot update an ARCHIVED template');
  }
  return template;
}

function requireStorage(
  storage: TemplateGalleryStorage,
): TemplateGalleryStorage {
  if (!storage.isConfigured) {
    throw new ServiceUnavailableException('CATALOG_STORAGE_UNAVAILABLE');
  }
  return storage;
}

function toMappingPairs(
  mapping: readonly TemplateGlbMappingInput[] | undefined,
): SlotNodePair[] {
  return (mapping ?? []).map((pair) => ({
    slotId: pair.slotId ?? '',
    nodeName: (pair.nodeName ?? '').trim(),
  }));
}

export function toTemplateGlbUpload(
  pending: PendingGlbRecord,
  cdnBaseUrl: string,
): TemplateGlbUpload {
  return {
    revision: pending.revision,
    assetKey: pending.assetKey,
    glbUrl: resolveGlbUrl(pending.assetKey, cdnBaseUrl),
    sizeBytes: pending.sizeBytes,
    isValid: pending.isValid,
    errors: pending.errors.map((e) => ({ ...e })),
    nodeNames: [...new Set(pending.nodeNames)],
    suggestedMapping: pending.suggestedMapping.map((m) => ({
      slotId: m.slotId,
      slotCode: m.slotCode,
      gemstoneGroupCode: m.groupCode,
      slotIndex: m.slotIndex,
      nodeName: m.nodeName,
    })),
    engraveSpecJson: pending.engraveSpec
      ? JSON.stringify(pending.engraveSpec)
      : '',
    uploadedByUserId: pending.uploadedByUserId,
    uploadedAt: pending.uploadedAt,
  };
}

@Injectable()
export class CreateTemplateGlbUploadUrlUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(TEMPLATE_GALLERY_STORAGE)
    private readonly storage: TemplateGalleryStorage,
  ) {}

  async execute(input: {
    templateId: string;
    sizeBytes: number;
  }): Promise<TemplateGlbUploadUrl> {
    if (
      !Number.isInteger(input.sizeBytes) ||
      input.sizeBytes < 1 ||
      input.sizeBytes > GLB_MAX_BYTES
    ) {
      throw new BadRequestException(
        `GLB size must be between 1 and ${GLB_MAX_BYTES} bytes`,
      );
    }
    const template = await requireWritableTemplate(
      this.repository,
      input.templateId,
    );
    const storage = requireStorage(this.storage);
    const assetKey = `${glbKeyPrefix(template.id)}${randomUUID()}.glb`;
    const uploadUrl = await storage.presignUpload({
      key: assetKey,
      contentType: GLB_CONTENT_TYPE,
      sizeBytes: input.sizeBytes,
      expiresInSeconds: GLB_UPLOAD_EXPIRES_SECONDS,
    });
    return {
      assetKey,
      uploadUrl,
      expiresInSeconds: GLB_UPLOAD_EXPIRES_SECONDS,
      contentType: GLB_CONTENT_TYPE,
    };
  }
}

/**
 * Reads the uploaded GLB (header + JSON chunk), validates it against the template and stores the
 * result as the pending GLB. A DRAFT template applies a valid GLB at once; an ACTIVE template keeps
 * serving its current GLB until ApplyPendingTemplateGlb.
 */
@Injectable()
export class RegisterTemplateGlbUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Inject(TEMPLATE_GALLERY_STORAGE)
    private readonly storage: TemplateGalleryStorage,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(input: {
    templateId: string;
    assetKey: string;
    mapping?: readonly TemplateGlbMappingInput[];
    uploadedByUserId: string;
    /** Revision of the pending GLB this upload replaces; absent or NONE when none was read. */
    expectedPendingRevision?: string;
  }): Promise<RegisterTemplateGlbResponse> {
    const assetKey = (input.assetKey ?? '').trim();
    if (!glbKeyPattern(input.templateId).test(assetKey)) {
      throw new BadRequestException(
        `GLB_ASSET_KEY_INVALID: keys must be under ${glbKeyPrefix(input.templateId)}`,
      );
    }
    const template = await requireWritableTemplate(
      this.repository,
      input.templateId,
    );
    // Fails fast before reading the file; the repository checks again under the row lock.
    const conflict = pendingGlbReplaceConflict(
      template.pendingGlb?.revision,
      input.expectedPendingRevision,
    );
    if (conflict) throw new ConflictException(conflict);
    const storage = requireStorage(this.storage);
    const head = await storage.headObject(assetKey);
    if (!head) {
      throw new BadRequestException(`GLB_OBJECT_MISSING:${assetKey}`);
    }

    const slots = await this.repository.findTemplateGlbSlots(template.id);
    const pending = await this.inspect(
      storage,
      assetKey,
      head,
      slots,
      template.designSupportedPersonalizationPackages,
      toMappingPairs(input.mapping),
      input.uploadedByUserId,
    );

    if (template.status === 'DRAFT' && pending.isValid) {
      const applied = await this.repository.applyTemplateGlb(template.id, {
        assetKey,
        slotNodes: pending.suggestedMapping.map((m) => ({
          slotId: m.slotId,
          nodeName: m.nodeName,
        })),
        ...(pending.engraveSpec ? { engraveSpec: pending.engraveSpec } : {}),
        replacesPending: { expectedRevision: input.expectedPendingRevision },
      });
      await this.cache.invalidate();
      return {
        applied: true,
        template: toTemplateResponse(applied, this.cdnBaseUrl),
        glb: toTemplateGlbUpload(pending, this.cdnBaseUrl),
      };
    }

    const saved = await this.repository.savePendingGlb(
      template.id,
      pending,
      input.expectedPendingRevision,
    );
    return {
      applied: false,
      template: toTemplateResponse(saved, this.cdnBaseUrl),
      glb: toTemplateGlbUpload(pending, this.cdnBaseUrl),
    };
  }

  private async inspect(
    storage: TemplateGalleryStorage,
    assetKey: string,
    head: GalleryObjectInfo,
    slots: readonly GlbSlot[],
    packages: readonly string[],
    requestedMapping: readonly SlotNodePair[],
    uploadedByUserId: string,
  ): Promise<PendingGlbRecord> {
    const errors: GlbIssue[] = [];
    const sizeBytes = head.sizeBytes ?? 0;
    if (head.contentType !== GLB_CONTENT_TYPE) {
      errors.push({
        code: 'GLB_CONTENT_TYPE_INVALID',
        message: `Content type must be ${GLB_CONTENT_TYPE}`,
        field: 'contentType',
      });
    }

    let nodes: readonly GlbNode[] | undefined;
    if (sizeBytes > GLB_MAX_BYTES) {
      errors.push({
        code: 'GLB_TOO_LARGE',
        message: `GLB is larger than ${GLB_MAX_BYTES} bytes`,
        field: 'sizeBytes',
      });
    } else {
      const prefix =
        sizeBytes > 0
          ? await storage.readRange(
              assetKey,
              0,
              Math.min(sizeBytes, GLB_PREFIX_BYTES) - 1,
            )
          : new Uint8Array();
      const header = readGlbHeader(prefix, sizeBytes);
      if (!header.ok) {
        errors.push(header.issue);
      } else {
        const json = await storage.readRange(
          assetKey,
          GLB_PREFIX_BYTES,
          GLB_PREFIX_BYTES + header.jsonLength - 1,
        );
        const parsed = parseGlbJson(json);
        if (parsed.ok) nodes = parsed.nodes;
        else errors.push(parsed.issue);
      }
    }

    const nodeNames = nodes ? glbNodeNames(nodes) : [];
    const mapping =
      requestedMapping.length > 0
        ? requestedMapping
        : suggestSlotMapping(slots, nodeNames);
    let engraveSpec: Record<string, unknown> | undefined;
    if (nodes) {
      errors.push(...validateSlotMapping(slots, mapping, nodeNames));
      const engrave = readEngraveSpec(nodes, requiresEngraveSurface(packages));
      errors.push(...engrave.issues);
      engraveSpec = engrave.spec;
    }

    const nodeBySlot = new Map(mapping.map((m) => [m.slotId, m.nodeName]));
    return {
      revision: randomUUID(),
      assetKey,
      sizeBytes,
      isValid: errors.length === 0,
      errors,
      nodeNames,
      suggestedMapping: slots.map((slot) => ({
        slotId: slot.id,
        slotCode: slot.code,
        groupCode: slot.groupCode,
        slotIndex: slot.slotIndex,
        nodeName: nodeBySlot.get(slot.id) ?? '',
      })),
      ...(engraveSpec ? { engraveSpec } : {}),
      uploadedByUserId,
      uploadedAt: new Date().toISOString(),
    };
  }
}

@Injectable()
export class GetPendingTemplateGlbUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(templateId: string): Promise<TemplateGlbUpload> {
    const template = await this.repository.findTemplateById(templateId);
    if (!template) {
      throw new NotFoundException(`Template with ID '${templateId}' not found`);
    }
    if (!template.pendingGlb) {
      throw new NotFoundException('GLB_PENDING_NOT_FOUND');
    }
    return toTemplateGlbUpload(template.pendingGlb, this.cdnBaseUrl);
  }
}

/**
 * Applies the pending GLB with the slot/node mapping the Manager confirmed: swaps the GLB key,
 * slot node names and engraving spec in one transaction, bumps mapping_version and drops the
 * cached catalog reads.
 */
@Injectable()
export class ApplyPendingTemplateGlbUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(input: {
    templateId: string;
    expectedRevision?: string;
    mapping: readonly TemplateGlbMappingInput[];
  }): Promise<TemplateResponse> {
    const template = await requireWritableTemplate(
      this.repository,
      input.templateId,
    );
    const pending = template.pendingGlb;
    if (!pending) {
      throw new NotFoundException('GLB_PENDING_NOT_FOUND');
    }
    if (input.expectedRevision && input.expectedRevision !== pending.revision) {
      throw new ConflictException(`GLB_PENDING_CHANGED:${pending.revision}`);
    }
    if (!pending.isValid) {
      throw new ConflictException('GLB_PENDING_INVALID');
    }
    if (
      requiresEngraveSurface(template.designSupportedPersonalizationPackages) &&
      !pending.engraveSpec
    ) {
      throw new ConflictException('GLB_ENGRAVE_SPEC_REQUIRED');
    }

    const slots = await this.repository.findTemplateGlbSlots(template.id);
    const mapping = toMappingPairs(input.mapping);
    const issues = validateSlotMapping(slots, mapping, pending.nodeNames);
    if (issues.length > 0) {
      throw new BadRequestException(
        `GLB_MAPPING_INVALID: ${issues
          .map((i) => `${i.code}:${i.field}`)
          .join(', ')}`,
      );
    }

    const applied = await this.repository.applyTemplateGlb(template.id, {
      assetKey: pending.assetKey,
      slotNodes: mapping,
      pendingRevision: pending.revision,
      ...(pending.engraveSpec ? { engraveSpec: pending.engraveSpec } : {}),
    });
    await this.cache.invalidate();
    return toTemplateResponse(applied, this.cdnBaseUrl);
  }
}
