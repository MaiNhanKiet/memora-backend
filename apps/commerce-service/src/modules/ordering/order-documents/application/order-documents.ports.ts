import type { OrderDocumentType } from '@app/contracts';
import type { OrderDocument } from '../domain/order-document';

export const DOCUMENT_REPOSITORY = Symbol('DOCUMENT_REPOSITORY');
export const DOCUMENT_PRINTER = Symbol('DOCUMENT_PRINTER');

export interface StoredDocument {
  readonly id: string;
  readonly paymentId: string;
  readonly type: OrderDocumentType;
  readonly assetId: string;
  readonly createdAt: Date;
}

export interface DocumentRepository {
  /** Of these payments. */
  find(paymentIds: readonly string[]): Promise<StoredDocument[]>;
  /** The one that is kept: another process may have been first. */
  add(
    document: Pick<StoredDocument, 'paymentId' | 'type' | 'assetId'>,
  ): Promise<StoredDocument>;
}

/** The store as it is printed. */
export interface StoreOnPaper {
  readonly address: string;
  readonly phone: string | null;
}

export interface DocumentPrinter {
  print(document: OrderDocument, store: StoreOnPaper): Promise<Buffer>;
}
