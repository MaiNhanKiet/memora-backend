import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  parseVerifiedActor,
  requireCustomerActor,
  requireCustomerIdentity,
} from '@app/common';
import {
  MEMORY_CONTENT_INPUT_STATUSES,
  MEMORY_CONTENT_MAX_ITEMS,
  MEMORY_MEDIA_ALLOWED_MIME_TYPES,
  isMemoryLayoutJson,
  memoryMediaKindOf,
} from '@app/contracts';
import type {
  InitiateMediaUploadRequest,
  InitiateMediaUploadResponse,
  ListCardContentsRequest,
  ListCardContentsResponse,
  UnlockCardContentsRequest,
  UpdateCardContentsRequest,
  UpdateCardContentsResponse,
} from '@app/contracts';
import {
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRepository,
} from '../../cards/application/memory-card.repository';
import { MemoryPinUnlock } from '../../shared/pin-unlock/application/memory-pin-unlock.service';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';
import {
  MEMORY_TEMPLATE_REPOSITORY,
  type MemoryTemplateRepository,
} from '../../templates/application/memory-template.repository';
import {
  layoutFieldId,
  templateFieldMaxLengths,
  textFieldLength,
} from '../../templates/domain/memory-template.policy';
import { isMemoryAssetKey } from './memory-asset-key.policy';
import {
  MEMORY_CONTENT_ELIGIBILITY,
  type MemoryContentEligibility,
} from './memory-content-eligibility.port';
import {
  mapContentsWithPresignedUrls,
  toMemoryContentItem,
} from './memory-content.mapper';
import {
  MEMORY_CONTENT_REPOSITORY,
  type MemoryContentRepository,
} from './memory-content.repository';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from './memory-storage.port';

const ALLOWED_CONTENT_TYPES = new Set(['TEXT', 'IMAGE', 'AUDIO', 'VIDEO']);
const MEDIA_CONTENT_TYPES = new Set(['IMAGE', 'AUDIO', 'VIDEO']);
const MAX_UPLOAD_FILE_SIZE = 100 * 1024 * 1024; // 100MB

/** Stable error codes of the content rules (T8, T10), returned as the exception message. */
export const MEMORY_CONTENT_ERROR_CODES = {
  limitExceeded: 'MEMORY_CONTENT_LIMIT_EXCEEDED',
  layoutInvalid: 'MEMORY_LAYOUT_INVALID',
  mediaTypeNotAllowed: 'MEMORY_MEDIA_TYPE_NOT_ALLOWED',
  mediaTypeMismatch: 'MEMORY_MEDIA_TYPE_MISMATCH',
  fieldTooLong: 'MEMORY_FIELD_TOO_LONG',
} as const;

/** Key of an asset already stored on the card for the same content type. */
function storedAssetKey(contentType: string, assetKey: string): string {
  return `${contentType}:${assetKey}`;
}

@Injectable()
export class ListCardContentsUseCase {
  constructor(
    @Inject(MEMORY_CONTENT_REPOSITORY)
    private readonly contentRepository: MemoryContentRepository,
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storagePort: MemoryStoragePort,
    private readonly unlock: MemoryPinUnlock,
    private readonly templateReader: MemoryCardTemplateReader,
  ) {}

  async execute(
    request: ListCardContentsRequest,
  ): Promise<ListCardContentsResponse> {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    const card = await this.loadOwnedCard(
      request.cardId,
      actor.customerIdentityId,
    );
    await this.unlock.require(
      card,
      { ...actor, kind: 'OWNER' },
      request.unlockToken,
    );

    const snapshot = await this.contentRepository.readOwnerContents(
      card.id,
      actor.customerIdentityId,
      card.pinHash,
    );
    if (!snapshot)
      throw new ConflictException(
        'Memory card changed while reading its contents',
      );
    const [items, template] = await Promise.all([
      mapContentsWithPresignedUrls(snapshot.items, this.storagePort),
      this.templateReader.forCard(card),
    ]);

    return {
      cardId: card.id,
      items,
      revision: snapshot.revision,
      template,
    };
  }

  async unlockContents(request: UnlockCardContentsRequest) {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    const card = await this.loadOwnedCard(
      request.cardId,
      actor.customerIdentityId,
    );
    return this.unlock.issue(card, { ...actor, kind: 'OWNER' }, request.pin);
  }

  private async loadOwnedCard(cardId: string, customerIdentityId: string) {
    const card = await this.cardRepository.findById(cardId);
    if (!card) throw new NotFoundException('Memory card not found');
    if (card.ownerCustomerIdentityId !== customerIdentityId) {
      throw new ForbiddenException('Access denied to this memory card');
    }
    return card;
  }
}

@Injectable()
export class UpdateCardContentsUseCase {
  constructor(
    @Inject(MEMORY_CONTENT_REPOSITORY)
    private readonly contentRepository: MemoryContentRepository,
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storagePort: MemoryStoragePort,
    @Inject(MEMORY_CONTENT_ELIGIBILITY)
    private readonly eligibility: MemoryContentEligibility,
    @Inject(MEMORY_TEMPLATE_REPOSITORY)
    private readonly templateRepository: MemoryTemplateRepository,
  ) {}

  async execute(
    request: UpdateCardContentsRequest,
  ): Promise<UpdateCardContentsResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await this.cardRepository.findById(request.cardId);
    if (!card) {
      throw new NotFoundException('Memory card not found');
    }
    if (card.ownerCustomerIdentityId !== customerIdentityId) {
      throw new ForbiddenException(
        'Only the card owner can edit memory contents',
      );
    }
    if (!/^\d{1,20}$/.test(request.expectedRevision)) {
      throw new BadRequestException(
        'Memory content expected revision is required',
      );
    }
    const requestItems = request.items ?? [];
    if (requestItems.length > MEMORY_CONTENT_MAX_ITEMS) {
      throw new BadRequestException(MEMORY_CONTENT_ERROR_CODES.limitExceeded);
    }
    if (!(await this.eligibility.check(card.ringItemId, request.actor))) {
      throw new ConflictException(
        'Memory content requires an eligible ring and confirmed P1',
      );
    }

    // T10: only an asset that is new or changed for its content type is MIME-checked, so the
    // media saved before the check keeps working.
    const storedAssets = requestItems.some((item) => item.assetKey)
      ? new Set(
          (await this.contentRepository.listContentsByCardId(card.id))
            .filter((content) => content.assetKey)
            .map((content) =>
              storedAssetKey(content.contentType, content.assetKey!),
            ),
        )
      : new Set<string>();

    for (const item of requestItems) {
      if (!ALLOWED_CONTENT_TYPES.has(item.contentType)) {
        throw new BadRequestException(
          `Invalid content type: ${item.contentType}`,
        );
      }
      if (item.contentType === 'TEXT') {
        if (!item.textContent || item.textContent.trim().length === 0) {
          throw new BadRequestException(
            'Text content cannot be empty for TEXT item',
          );
        }
      } else if (!item.assetKey || item.assetKey.trim().length === 0) {
        throw new BadRequestException(
          `Asset key is required for ${item.contentType} item`,
        );
      }
      if (item.assetKey) {
        if (!isMemoryAssetKey(item.assetKey, card.id)) {
          throw new BadRequestException(
            'Media asset does not belong to this card',
          );
        }
        await this.requireUploadedAsset(
          item.contentType,
          item.assetKey,
          storedAssets,
        );
      }
      if (
        item.layoutJson !== undefined &&
        item.layoutJson !== '' &&
        !isMemoryLayoutJson(item.layoutJson)
      ) {
        throw new BadRequestException(MEMORY_CONTENT_ERROR_CODES.layoutInvalid);
      }
      if (
        item.status !== undefined &&
        !(MEMORY_CONTENT_INPUT_STATUSES as readonly string[]).includes(
          item.status,
        )
      ) {
        throw new BadRequestException(
          'Content status must be ACTIVE or HIDDEN',
        );
      }
      if (item.sortOrder < 0) {
        throw new BadRequestException('Sort order must be non-negative');
      }
    }
    await this.requireFieldLengths(card.templateId, requestItems);

    const saved = await this.contentRepository.replaceContents(
      card.id,
      customerIdentityId,
      request.expectedRevision,
      requestItems.map((i) => ({
        id: i.id,
        contentType: i.contentType,
        title: i.title,
        textContent: i.textContent,
        assetKey: i.assetKey,
        sortOrder: i.sortOrder,
        layoutJson: i.layoutJson,
        status: i.status,
      })),
    );
    if (!saved)
      throw new ConflictException(
        'Memory contents changed. Reload and try again',
      );

    return {
      success: true,
      items: saved.items.map((content) => toMemoryContentItem(content)),
      revision: saved.revision,
    };
  }

  /**
   * MK-05 (D3): a TEXT item bound to a field of the card's template (`layoutJson.field`) may not
   * exceed that field's maxLength. Fields the template does not have are kept unchecked.
   */
  private async requireFieldLengths(
    templateId: string | undefined,
    items: UpdateCardContentsRequest['items'],
  ): Promise<void> {
    if (!templateId) return;
    const textItems = (items ?? []).filter(
      (item) => item.contentType === 'TEXT' && layoutFieldId(item.layoutJson),
    );
    if (textItems.length === 0) return;
    const template = await this.templateRepository.findById(templateId);
    if (!template) return;
    const limits = templateFieldMaxLengths(template.sampleSections);
    for (const item of textItems) {
      const field = layoutFieldId(item.layoutJson)!;
      const max = limits.get(field);
      if (max !== undefined && textFieldLength(item.textContent ?? '') > max) {
        throw new BadRequestException(
          `${MEMORY_CONTENT_ERROR_CODES.fieldTooLong}:${field}`,
        );
      }
    }
  }

  private async requireUploadedAsset(
    contentType: string,
    assetKey: string,
    storedAssets: ReadonlySet<string>,
  ): Promise<void> {
    if (
      !MEDIA_CONTENT_TYPES.has(contentType) ||
      storedAssets.has(storedAssetKey(contentType, assetKey))
    ) {
      if (!(await this.storagePort.checkObjectExists(assetKey))) {
        throw new BadRequestException('Media asset has not been uploaded');
      }
      return;
    }
    const head = await this.storagePort.headObject(assetKey);
    if (!head) {
      throw new BadRequestException('Media asset has not been uploaded');
    }
    if (memoryMediaKindOf(head.contentType) !== contentType) {
      throw new BadRequestException(
        MEMORY_CONTENT_ERROR_CODES.mediaTypeMismatch,
      );
    }
  }
}

@Injectable()
export class InitiateMediaUploadUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storagePort: MemoryStoragePort,
    @Inject(MEMORY_CONTENT_ELIGIBILITY)
    private readonly eligibility: MemoryContentEligibility,
  ) {}

  async execute(
    request: InitiateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse> {
    const actor = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(actor);

    const card = await this.cardRepository.findById(request.cardId);
    if (!card) {
      throw new NotFoundException('Memory card not found');
    }
    if (card.ownerCustomerIdentityId !== customerIdentityId) {
      throw new ForbiddenException(
        'Only the card owner can upload media assets',
      );
    }
    if (!(await this.eligibility.check(card.ringItemId, request.actor))) {
      throw new ConflictException(
        'Memory content requires an eligible ring and confirmed P1',
      );
    }

    if (
      !MEMORY_MEDIA_ALLOWED_MIME_TYPES.includes(
        (request.contentType ?? '').trim().toLowerCase(),
      )
    ) {
      throw new BadRequestException(
        MEMORY_CONTENT_ERROR_CODES.mediaTypeNotAllowed,
      );
    }
    if (request.fileSize <= 0 || request.fileSize > MAX_UPLOAD_FILE_SIZE) {
      throw new BadRequestException(
        'File size must be between 1 byte and 100MB',
      );
    }

    const cleanFileName = request.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const randomHex = randomBytes(4).toString('hex');
    const key = `memories/${card.id}/${Date.now()}-${randomHex}/${cleanFileName}`;

    const { uploadUrl, expiresAt } = await this.storagePort.presignUploadUrl(
      key,
      request.contentType,
      900,
    );

    return {
      uploadUrl,
      assetKey: key,
      expiresAt: expiresAt.toISOString(),
    };
  }
}
