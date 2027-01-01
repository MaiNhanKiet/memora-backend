import { Inject, Injectable, Logger } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  requireUserActor,
  type ErrorReason,
} from '@app/common';
import {
  ASSET_REASONS,
  KNOWLEDGE_MIME_TYPES,
  KNOWLEDGE_REASONS,
  KNOWLEDGE_TITLE_MAX_LENGTH,
  type AddKnowledgeDocumentRequest,
  type KnowledgeDocument,
  type KnowledgeDocumentRequest,
  type ListKnowledgeDocumentsRequest,
  type ListKnowledgeDocumentsResponse,
} from '@app/contracts';
import {
  ASSET_REPOSITORY,
  type AssetRepository,
} from '../../assets/application/asset.repository';
import {
  ASSET_STORAGE,
  type AssetStorage,
  type StoredRange,
} from '../../assets/application/asset-storage.port';
import { checkKnowledgeContent } from './knowledge-content';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
  type StatusChange,
  type StoredDocument,
} from './knowledge-document.repository';
import {
  contentExists,
  invalidDocument,
  knowledgeOutage,
  knowledgeRefusal,
} from './knowledge-errors';
import { KNOWLEDGE_QUEUE, type KnowledgeQueue } from './knowledge-queue.port';

const LINK_SECONDS = 10 * 60;

/** The documents the chat answers from. The Gateway checked `knowledge.manage`. */
@Injectable()
export class KnowledgeDocumentsUseCases {
  private readonly logger = new Logger(KnowledgeDocumentsUseCases.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    @Inject(KNOWLEDGE_QUEUE) private readonly queue: KnowledgeQueue,
    @Inject(ASSET_REPOSITORY) private readonly assets: AssetRepository,
    @Inject(ASSET_STORAGE) private readonly storage: AssetStorage,
  ) {}

  /** Whoever adds a document answers for it: there is no second approval. */
  async add(request: AddKnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    this.assertQueue();
    const title = request.title.trim().replace(/\s+/g, ' ');
    const assetId = request.assetId.toLowerCase();
    const problems = titleProblems(title);
    if (request.containsNoPersonalData !== true) {
      problems.push({
        field: 'containsNoPersonalData',
        code: 'NOT_CONFIRMED',
        message:
          'Hãy xác nhận tài liệu không chứa thông tin cá nhân của khách.',
      });
    }
    if (problems.length > 0) throw invalidDocument(problems);
    await this.checkFile(assetId, userId);
    const created = await this.documents.create({
      title,
      assetId,
      actorUserId: userId,
    });
    if (created === 'FILE_USED') {
      throw knowledgeRefusal(KNOWLEDGE_REASONS.FILE_USED);
    }
    if (created === 'FILE_GONE') throw fileNotFound();
    await this.wake(created.id);
    return toAnswer(created);
  }

  async list({
    status,
    search,
    page,
    limit,
  }: ListKnowledgeDocumentsRequest): Promise<ListKnowledgeDocumentsResponse> {
    const { items, total } = await this.documents.list(
      { status, search: search?.trim() || undefined },
      page,
      limit,
    );
    return { items: await this.withReasons(items), total };
  }

  async get({
    documentId,
  }: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    const document = isUUID(documentId)
      ? await this.documents.find(documentId)
      : undefined;
    if (!document) throw knowledgeRefusal(KNOWLEDGE_REASONS.NOT_FOUND);
    const [answer] = await this.withReasons([document]);
    const link = await this.sign(document);
    return {
      ...answer,
      file: {
        ...answer.file,
        url: link?.url,
        expiresAt: link?.expiresAt.toISOString(),
      },
    };
  }

  async activate(
    request: KnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    this.assertQueue();
    return this.change(request, {
      action: 'KNOWLEDGE_DOCUMENT_ACTIVATED',
      from: ['INACTIVE'],
      to: 'PROCESSING',
    });
  }

  /** The chat stops using it at once. The index is cleaned up afterwards, whatever is away now. */
  deactivate(request: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    return this.change(request, {
      action: 'KNOWLEDGE_DOCUMENT_DEACTIVATED',
      from: ['ACTIVE'],
      to: 'INACTIVE',
    });
  }

  async reindex(request: KnowledgeDocumentRequest): Promise<KnowledgeDocument> {
    this.assertQueue();
    return this.change(request, {
      action: 'KNOWLEDGE_DOCUMENT_REINDEXED',
      from: ['FAILED', 'ACTIVE'],
      to: 'PROCESSING',
    });
  }

  private async change(
    request: KnowledgeDocumentRequest,
    change: StatusChange,
  ): Promise<KnowledgeDocument> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { documentId } = request;
    const changed = isUUID(documentId)
      ? await this.documents.change(documentId, change, userId)
      : 'NOT_FOUND';
    if (changed === 'NOT_FOUND') {
      throw knowledgeRefusal(KNOWLEDGE_REASONS.NOT_FOUND);
    }
    if (changed === 'WRONG_STATUS') {
      throw knowledgeRefusal(KNOWLEDGE_REASONS.WRONG_STATUS);
    }
    await this.wake(changed.id);
    return toAnswer(changed);
  }

  /** After the commit. Never rejects: `KnowledgeSweep` finds what was not queued. */
  private async wake(documentId: string): Promise<void> {
    if (!this.queue.available) return;
    try {
      await this.queue.add(documentId);
    } catch (error: unknown) {
      this.logger.warn(
        `Document ${documentId} waits for the sweep (${error instanceof Error ? error.name : 'unknown'})`,
      );
    }
  }

  private assertQueue(): void {
    if (this.queue.available) return;
    throw knowledgeOutage(KNOWLEDGE_REASONS.QUEUE_UNAVAILABLE);
  }

  private async checkFile(assetId: string, userId: string): Promise<void> {
    const asset = isUUID(assetId) ? await this.assets.find(assetId) : undefined;
    // The same answer for a file of somebody else, so an id tells nothing.
    if (asset?.uploadedByUserId !== userId) throw fileNotFound();
    if (
      asset.assetType !== 'DOCUMENT' ||
      !KNOWLEDGE_MIME_TYPES.includes(asset.mimeType)
    ) {
      throw fileProblem('FILE_TYPE_WRONG', 'Tài liệu là tệp PDF, MD hoặc TXT.');
    }
    if (await this.documents.isFileUsed(assetId)) {
      throw knowledgeRefusal(KNOWLEDGE_REASONS.FILE_USED);
    }
    const stored = await this.read(asset.storageKey, asset.sizeBytes);
    if (stored === undefined) {
      throw fileProblem('FILE_NOT_UPLOADED', 'Tệp chưa tải lên xong.');
    }
    const content = checkKnowledgeContent(asset.mimeType, stored.bytes);
    if (content === 'EMPTY') {
      throw fileProblem('FILE_EMPTY', 'Tệp không có nội dung.');
    }
    if (content === 'INVALID') {
      throw fileProblem(
        'FILE_UNREADABLE',
        'Không đọc được tệp này. Tệp MD và TXT phải lưu bằng UTF-8.',
      );
    }
    await this.checkIsNew(stored.bytes);
  }

  /** The index refuses a second copy, but only later and without a reason. */
  private async checkIsNew(bytes: Uint8Array): Promise<void> {
    for (const { title, file } of await this.documents.inUseOfSize(
      bytes.length,
    )) {
      const other = await this.read(file.storageKey, file.sizeBytes);
      if (other && Buffer.compare(other.bytes, bytes) === 0) {
        throw contentExists(title);
      }
    }
  }

  private async read(
    storageKey: string,
    sizeBytes: number,
  ): Promise<StoredRange | undefined> {
    try {
      return await this.storage.readRange(storageKey, 0, sizeBytes - 1);
    } catch {
      throw knowledgeOutage(ASSET_REASONS.STORAGE_UNAVAILABLE);
    }
  }

  /** The document is shown without its file rather than not at all. */
  private async sign({ id, file }: StoredDocument) {
    if (!this.storage.available) return undefined;
    try {
      return await this.storage.presignRead(
        file.storageKey,
        file,
        LINK_SECONDS,
      );
    } catch {
      this.logger.warn(`Document ${id} is shown without its file`);
      return undefined;
    }
  }

  private async withReasons(
    documents: readonly StoredDocument[],
  ): Promise<KnowledgeDocument[]> {
    const failed = documents.filter(({ status }) => status === 'FAILED');
    const reasons = await this.documents.failureReasons(
      failed.map(({ id }) => id),
    );
    return documents.map((document) => ({
      ...toAnswer(document),
      failureReason: reasons.get(document.id),
    }));
  }
}

function titleProblems(title: string): ErrorReason[] {
  if (title === '') {
    return [
      {
        field: 'title',
        code: 'TITLE_REQUIRED',
        message: 'Hãy nhập tên tài liệu.',
      },
    ];
  }
  if (title.length > KNOWLEDGE_TITLE_MAX_LENGTH) {
    return [
      {
        field: 'title',
        code: 'TITLE_TOO_LONG',
        message: `Tên tài liệu tối đa ${KNOWLEDGE_TITLE_MAX_LENGTH} ký tự.`,
      },
    ];
  }
  return [];
}

function fileProblem(code: string, message: string) {
  return invalidDocument([{ field: 'assetId', code, message }]);
}

function fileNotFound() {
  return fileProblem('FILE_NOT_FOUND', 'Không tìm thấy tệp này.');
}

function toAnswer({ file, ...document }: StoredDocument): KnowledgeDocument {
  return {
    documentId: document.id,
    title: document.title,
    status: document.status,
    file: {
      assetId: file.assetId,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: String(file.sizeBytes),
    },
    uploadedByUserId: document.uploadedByUserId,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
