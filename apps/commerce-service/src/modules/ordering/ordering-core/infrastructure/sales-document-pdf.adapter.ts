import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type {
  SalesDocumentRenderer,
  SalesDocumentSnapshot,
} from '../application/sales-documents.repository';

const fontPath = join(
  __dirname,
  'modules/ordering/ordering-core/assets/fonts/NotoSans-Regular.ttf',
);
const money = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const time = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Ho_Chi_Minh',
});

@Injectable()
export class SalesDocumentPdfAdapter implements SalesDocumentRenderer {
  async render(
    snapshot: SalesDocumentSnapshot,
    issuedAt: Date,
  ): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 52, font: fontPath });
    const chunks: Buffer[] = [];
    const result = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.once('end', () => resolve(Buffer.concat(chunks)));
      doc.once('error', reject);
    });
    try {
      this.writeDocument(doc, snapshot, issuedAt);
      doc.end();
    } catch (error) {
      doc.destroy(
        error instanceof Error ? error : new Error('PDF rendering failed'),
      );
    }
    return await result;
  }

  private writeDocument(
    doc: PDFKit.PDFDocument,
    snapshot: SalesDocumentSnapshot,
    issuedAt: Date,
  ): void {
    const { data } = snapshot;
    const amount = (value: number) => `${money.format(value)} ${data.currency}`;
    doc.fontSize(12).text('MEMORA');
    doc
      .moveDown()
      .fontSize(20)
      .text(
        snapshot.kind === 'RECEIPT'
          ? 'Biên nhận thanh toán'
          : 'Hóa đơn mua hàng',
      );
    doc.moveDown().fontSize(11);
    doc.text(`Đơn hàng: ${data.orderNo}`);
    doc.text(`Ngày phát hành: ${time.format(issuedAt)}`);
    if (data.recipientName) doc.text(`Người nhận: ${data.recipientName}`);
    doc.moveDown();

    if (snapshot.kind === 'RECEIPT') {
      const receipt = snapshot.data;
      doc.text(`Số biên nhận: ${receipt.receiptNo}`);
      doc.text(`Mã giao dịch: ${receipt.transactionId}`);
      doc.text(`Kỳ thanh toán: ${receipt.paymentStage}`);
      doc.text(`Phương thức: ${receipt.paymentMethod}`);
      doc.text(
        `Ngày thanh toán: ${time.format(new Date(receipt.completedAt))}`,
      );
      if (snapshot.providerReference)
        doc.text(`Tham chiếu PayOS: ${snapshot.providerReference}`);
      doc
        .moveDown()
        .fontSize(14)
        .text(`Đã thanh toán: ${amount(receipt.amount)}`);
      return;
    }

    const invoice = snapshot.data;
    doc.text(`Số hóa đơn: ${invoice.invoiceNo}`);
    doc.moveDown().fontSize(13).text('Chi tiết báo giá đã xác nhận');
    doc.fontSize(10);
    for (const item of invoice.items) {
      doc.text(item.description || item.componentType);
      doc.text(
        `${quantity.format(item.quantity)} × ${amount(item.unitAmount)} = ${amount(item.lineAmount)}`,
        { indent: 12 },
      );
    }
    doc.moveDown();
    doc.text(`Tạm tính: ${amount(snapshot.subtotal)}`);
    doc.text(`Phí giao hàng: ${amount(snapshot.deliveryFee)}`);
    doc.text(`Điều chỉnh: ${amount(snapshot.adjustment)}`);
    doc.text(`Tổng giá trị: ${amount(invoice.totalAmount)}`);
    const payableAmount = Math.round(invoice.totalAmount);
    if (payableAmount !== invoice.totalAmount) {
      doc.text(`Tổng phải thu sau khi làm tròn: ${amount(payableAmount)}`);
    }
    doc.text(
      `Đã thanh toán (sau hoàn tiền): ${amount(invoice.totalPaidAmount)}`,
    );
    doc.text(`Còn phải trả: ${amount(invoice.remainingAmount)}`);
    if (invoice.paymentTransactions.length) {
      doc.moveDown().fontSize(13).text('Giao dịch thanh toán');
      doc.fontSize(10);
      for (const payment of invoice.paymentTransactions) {
        doc.text(
          `${payment.paymentStage} · ${time.format(new Date(payment.completedAt))} · ${amount(payment.amount)}`,
        );
        if (payment.receiptNo)
          doc.text(`Biên nhận ${payment.receiptNo}`, { indent: 12 });
      }
    }
  }
}
