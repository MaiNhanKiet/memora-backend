import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  MAX_SALES_PDF_BYTES,
  SALES_DOCUMENT_RENDERER,
  SALES_DOCUMENT_STORAGE,
  SALES_DOCUMENTS_REPOSITORY,
  type SalesDocumentJob,
  type SalesDocumentRenderer,
  type SalesDocumentStorage,
  type SalesDocumentsRepository,
} from './sales-documents.repository';

@Injectable()
export class SalesDocumentsUseCases {
  private readonly logger = new Logger(SalesDocumentsUseCases.name);

  constructor(
    @Inject(SALES_DOCUMENTS_REPOSITORY)
    private readonly repository: SalesDocumentsRepository,
    @Inject(SALES_DOCUMENT_RENDERER)
    private readonly renderer: SalesDocumentRenderer,
    @Inject(SALES_DOCUMENT_STORAGE)
    private readonly storage: SalesDocumentStorage,
  ) {}

  async processNext(): Promise<boolean> {
    const job = await this.repository.claim();
    if (!job) return false;

    const assetKey = `sales-documents/${job.id}/${job.leaseId}.pdf`;
    if (job.previousLeaseId) {
      await this.removeCandidate(
        job,
        `sales-documents/${job.id}/${job.previousLeaseId}.pdf`,
      );
    }
    let uploadStarted = false;
    try {
      const snapshot = await this.repository.prepare(job);
      if (!snapshot) return true;

      const issuedAt = new Date();
      const pdf = await this.renderer.render(snapshot, issuedAt);
      if (pdf.length > MAX_SALES_PDF_BYTES) {
        throw new Error('Sales document exceeds the PDF size limit');
      }

      uploadStarted = true;
      await this.storage.put(assetKey, pdf);
      if (!(await this.repository.publish(job, snapshot, assetKey, issuedAt))) {
        await this.removeCandidate(job, assetKey);
      }
    } catch (error) {
      this.logger.warn({
        event: 'sales_document_issue_failed',
        documentJobId: job.id,
        attempt: job.attemptCount,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
      if (uploadStarted) await this.removeCandidate(job, assetKey);
      const delay = 1000 * 2 ** Math.min(job.attemptCount, 10);
      await this.repository.retry(job, new Date(Date.now() + delay));
    }
    return true;
  }

  async download(assetKey: string): Promise<Buffer> {
    try {
      return await this.storage.get(assetKey);
    } catch (error) {
      this.logger.warn({
        event: 'sales_document_download_failed',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new ServiceUnavailableException('PDF is temporarily unavailable');
    }
  }

  private async removeCandidate(
    job: SalesDocumentJob,
    key: string,
  ): Promise<void> {
    try {
      if (!(await this.repository.isPublishedAsset(job, key))) {
        await this.storage.remove(key);
      }
    } catch (error) {
      this.logger.warn({
        event: 'sales_document_candidate_cleanup_failed',
        documentJobId: job.id,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }
}
