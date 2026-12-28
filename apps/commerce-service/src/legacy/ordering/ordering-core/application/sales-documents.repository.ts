import type { OrderInvoiceDetail, PaymentReceiptDetail } from '@app/contracts';

export const SALES_DOCUMENTS_REPOSITORY = Symbol('SALES_DOCUMENTS_REPOSITORY');
export const SALES_DOCUMENT_RENDERER = Symbol('SALES_DOCUMENT_RENDERER');
export const SALES_DOCUMENT_STORAGE = Symbol('SALES_DOCUMENT_STORAGE');
export const MAX_SALES_PDF_BYTES = 2 * 1024 * 1024;

export type SalesReceiptSnapshot = {
  readonly kind: 'RECEIPT';
  readonly data: Omit<PaymentReceiptDetail, 'issuedAt' | 'pdfBytes'>;
  readonly providerReference?: string;
};

export type SalesInvoiceSnapshot = {
  readonly kind: 'INVOICE';
  readonly data: Omit<OrderInvoiceDetail, 'status' | 'issuedAt' | 'pdfBytes'>;
  readonly finalConfirmationId: string;
  readonly quoteId: string;
  readonly subtotal: number;
  readonly deliveryFee: number;
  readonly adjustment: number;
};

export type SalesDocumentSnapshot = SalesReceiptSnapshot | SalesInvoiceSnapshot;

export interface SalesDocumentJob {
  readonly id: string;
  readonly orderId: string;
  readonly transactionId?: string;
  readonly leaseId: string;
  readonly previousLeaseId?: string;
  readonly attemptCount: number;
}

export interface IssuedSalesDocument<T extends SalesDocumentSnapshot> {
  readonly assetKey: string;
  readonly issuedAt: Date;
  readonly snapshot: T;
}

export interface SalesDocumentsRepository {
  claim(): Promise<SalesDocumentJob | undefined>;
  nextRunAt(): Promise<Date | undefined>;
  prepare(job: SalesDocumentJob): Promise<SalesDocumentSnapshot | undefined>;
  publish(
    job: SalesDocumentJob,
    snapshot: SalesDocumentSnapshot,
    assetKey: string,
    issuedAt: Date,
  ): Promise<boolean>;
  retry(job: SalesDocumentJob, runAt: Date): Promise<void>;
  findReceipt(
    orderId: string,
    transactionId: string,
  ): Promise<IssuedSalesDocument<SalesReceiptSnapshot> | undefined>;
  findInvoice(
    orderId: string,
  ): Promise<IssuedSalesDocument<SalesInvoiceSnapshot> | undefined>;
  isPublishedAsset(job: SalesDocumentJob, assetKey: string): Promise<boolean>;
}

export interface SalesDocumentRenderer {
  render(snapshot: SalesDocumentSnapshot, issuedAt: Date): Promise<Buffer>;
}

export interface SalesDocumentStorage {
  put(assetKey: string, pdf: Buffer): Promise<void>;
  get(assetKey: string): Promise<Buffer>;
  remove(assetKey: string): Promise<void>;
}
