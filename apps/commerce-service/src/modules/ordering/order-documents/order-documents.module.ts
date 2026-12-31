import { Module } from '@nestjs/common';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { OrderDocuments } from './application/order-documents';
import {
  DOCUMENT_PRINTER,
  DOCUMENT_REPOSITORY,
} from './application/order-documents.ports';
import { PdfDocumentPrinter } from './infrastructure/pdf-document.printer';
import { PrismaDocumentRepository } from './infrastructure/prisma-document.repository';

/** The PDF receipts and invoices of the orders. */
@Module({
  imports: [OrderingSharedModule],
  providers: [
    OrderDocuments,
    { provide: DOCUMENT_REPOSITORY, useClass: PrismaDocumentRepository },
    { provide: DOCUMENT_PRINTER, useClass: PdfDocumentPrinter },
  ],
  exports: [OrderDocuments],
})
export class OrderDocumentsModule {}
