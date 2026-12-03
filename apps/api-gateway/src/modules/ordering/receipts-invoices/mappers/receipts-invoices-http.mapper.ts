import type {
  GetOrderInvoiceRequest,
  GetPaymentReceiptRequest,
  VerifiedActor,
} from '@app/contracts';

export function toGetPaymentReceiptGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  transactionId: string,
  includePdf: boolean,
): GetPaymentReceiptRequest {
  return { actor, orderId, transactionId, includePdf };
}

export function toGetOrderInvoiceGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  includePdf: boolean,
): GetOrderInvoiceRequest {
  return { actor, orderId, includePdf };
}
import { ServiceUnavailableException, StreamableFile } from '@nestjs/common';

export function toSalesDocumentHttpResponse<T extends { pdfBytes?: Buffer }>(
  response: T,
  includePdf: boolean,
  downloadUrl: string,
  filename: string,
): (Omit<T, 'pdfBytes'> & { downloadUrl: string }) | StreamableFile {
  const { pdfBytes, ...details } = response;
  if (!includePdf) return { ...details, downloadUrl };
  if (!Buffer.isBuffer(pdfBytes) || pdfBytes.length === 0) {
    throw new ServiceUnavailableException('PDF is temporarily unavailable');
  }
  return new StreamableFile(pdfBytes, {
    type: 'application/pdf',
    disposition: `attachment; filename="${filename}"`,
    length: pdfBytes.length,
  });
}
