import { Inject, Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import {
  REFUND_REASONS,
  type OrderDocumentFile,
  type OrderDocumentList,
} from '@app/contracts';
import {
  AssetFiles,
  codeOf,
} from '../../../shared/experience-grpc/asset-files';
import { sendFile } from '../../../shared/experience-grpc/file-transfer';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { OrderViews } from '../../shared/application/order-views';
import type { StoredOrder } from '../../shared/domain/stored-order';
import {
  documentedPayments,
  documentFileName,
  orderDocument,
} from '../domain/order-document';
import {
  DOCUMENT_PRINTER,
  DOCUMENT_REPOSITORY,
  type DocumentPrinter,
  type DocumentRepository,
  type StoredDocument,
} from './order-documents.ports';

const PDF = 'application/pdf';
const SEND_TIMEOUT_MS = 10_000;
const TRIES = 2;
const PAUSE_MS = 2000;

/**
 * The receipt or the invoice of a payment. It is made when the money comes; one that failed then is made
 * when somebody opens the documents of the order.
 */
@Injectable()
export class OrderDocuments {
  private readonly logger = new Logger(OrderDocuments.name);
  /** By payment: nobody makes the same one twice. */
  private readonly running = new Map<string, Promise<StoredDocument>>();

  constructor(
    @Inject(DOCUMENT_REPOSITORY)
    private readonly documents: DocumentRepository,
    @Inject(DOCUMENT_PRINTER) private readonly printer: DocumentPrinter,
    private readonly orders: OrderViews,
    private readonly files: AssetFiles,
    private readonly settings: PlatformSettings,
  ) {}

  /** For the notice of this payment. Never rejects: the notice goes without it then. */
  async issue(
    orderId: string,
    paymentId: string,
  ): Promise<StoredDocument | undefined> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const order = await this.orders.require(orderId);
        const [stored] = await this.documents.find([paymentId]);
        return stored ?? (await this.make(order, paymentId));
      } catch (error: unknown) {
        this.logger.warn(
          `The document of payment ${paymentId} was not made, try ${attempt} (${codeOf(error)})`,
        );
        if (attempt === TRIES) return undefined;
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
    }
  }

  /** Oldest first, with links of ten minutes. The caller may see this order. */
  async list(order: StoredOrder): Promise<OrderDocumentList> {
    const ids = documentedPayments(order).map(({ id }) => id);
    if (ids.length === 0) return { items: [] };
    try {
      const stored = new Map(
        (await this.documents.find(ids)).map((item) => [item.paymentId, item]),
      );
      const items: StoredDocument[] = [];
      for (const id of ids) {
        items.push(stored.get(id) ?? (await this.make(order, id)));
      }
      return { items: await this.withLinks(items) };
    } catch (error: unknown) {
      this.logger.error(
        `The documents of ${order.orderCode} cannot be shown (${codeOf(error)})`,
      );
      throw new RpcException({
        code: GrpcStatus.UNAVAILABLE,
        message: REFUND_REASONS.DOCUMENTS_UNAVAILABLE,
      });
    }
  }

  private make(order: StoredOrder, paymentId: string): Promise<StoredDocument> {
    let making = this.running.get(paymentId);
    if (!making) {
      making = this.printAndStore(order, paymentId).finally(() =>
        this.running.delete(paymentId),
      );
      this.running.set(paymentId, making);
    }
    return making;
  }

  private async printAndStore(
    order: StoredOrder,
    paymentId: string,
  ): Promise<StoredDocument> {
    const document = orderDocument(order, paymentId);
    if (!document) throw new Error('This payment has no document');
    const store = await this.settings.get('store_contact');
    const pdf = await this.printer.print(document, store);
    const upload = await this.files.createUpload({
      actor: { userId: order.customer.userId },
      assetType: 'DOCUMENT',
      fileName: documentFileName(document),
      mimeType: PDF,
      sizeBytes: pdf.length,
      isPrivate: true,
      isPersonal: true,
    });
    await sendFile(upload, pdf, SEND_TIMEOUT_MS);
    return this.documents.add({
      paymentId,
      type: document.type,
      assetId: upload.assetId,
    });
  }

  private async withLinks(
    items: readonly StoredDocument[],
  ): Promise<OrderDocumentFile[]> {
    const files = await this.files.resolve(
      items.map(({ assetId }) => assetId),
      { verifyStored: false, timeoutMs: SEND_TIMEOUT_MS },
    );
    return Promise.all(
      items.map(async ({ id, paymentId, type, assetId, createdAt }) => {
        // Not the buyer of now: a guest who opened an account later is another user.
        const owner = files.get(assetId)?.uploadedByUserId;
        if (!owner) throw new Error('The file is gone');
        const file = await this.files.getUrl(owner, assetId);
        return {
          documentId: id,
          paymentId,
          documentType: type,
          issuedAt: createdAt.toISOString(),
          fileName: file.fileName,
          sizeBytes: String(file.sizeBytes),
          url: file.url,
          urlExpiresAt: file.expiresAt,
        };
      }),
    );
  }
}
