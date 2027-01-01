import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STORE_HOURS } from '@app/contracts';
import { vnd } from '../../../shared/experience-grpc/notice-text';
import type {
  DocumentPrinter,
  StoreOnPaper,
} from '../application/order-documents.ports';
import { moneyInWords } from '../domain/money-in-words';
import type { DocumentRing, OrderDocument } from '../domain/order-document';
import { COLORS, Paper, type FontName } from './paper';
import { qrMatrix } from './qr-code';

/** Next to this file, or below the bundle of webpack, where nest-cli.json copies them. */
const FOLDER =
  [
    join(__dirname, '../assets'),
    join(__dirname, 'modules/ordering/order-documents/assets'),
  ].find(existsSync) ?? __dirname;

const TAGLINE = 'Nhẫn mang dấu ấn riêng của bạn';
const GAP = 14;
const HALF = (Paper.W - GAP) / 2;
const RIGHT = Paper.X + HALF + GAP;
const PAD = 12;
const { X, W } = Paper;
const LABEL = { font: 'bold', size: 8, color: COLORS.SOFT } as const;
const SMALL = { size: 8.5, color: COLORS.SOFT } as const;
const SOFT = { color: COLORS.SOFT } as const;
const BOLD = { font: 'bold' } as const;
const END = { align: 'right' } as const;

const MOMENT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

interface Assets {
  readonly fonts: Readonly<Record<FontName, Buffer>>;
  readonly mark: Buffer;
  readonly wordmark: Buffer;
}

type Row = readonly [label: string, value: string];

/** The layout the shop approved on 2026-12-31. */
@Injectable()
export class PdfDocumentPrinter implements DocumentPrinter {
  private readonly webBaseUrl?: string;
  private assets?: Promise<Assets>;

  constructor(config: ConfigService) {
    this.webBaseUrl = config.get<string>('commerce.webBaseUrl');
  }

  async print(document: OrderDocument, store: StoreOnPaper): Promise<Buffer> {
    this.assets ??= loadAssets();
    const assets = await this.assets.catch((error: unknown) => {
      this.assets = undefined;
      throw error;
    });
    const isInvoice = document.type === 'INVOICE';
    const title = isInvoice ? 'Hóa đơn' : 'Biên nhận';
    const paper = new Paper(assets.fonts, {
      title: `${title} ${document.orderCode}`,
      createdAt: document.payment.paidAt,
    });
    head(paper, title, assets);
    if (isInvoice) invoice(paper, document);
    else receipt(paper, document);
    this.foot(paper, document, store);
    return paper.finish(`${title} ${document.orderCode}`);
  }

  private foot(
    paper: Paper,
    { type, orderId, orderCode }: OrderDocument,
    { address, phone }: StoreOnPaper,
  ): void {
    const matrix = this.webBaseUrl
      ? qrMatrix(`${this.webBaseUrl}/orders/${orderId}`)
      : null;
    paper.room(150);
    let y = paper.y + 6;
    paper.line(y, COLORS.GOLD, 1.5);
    y += 13;
    const top = y;
    y =
      paper.text('Cảm ơn bạn đã chọn MEMORA', X, y, W - 90, {
        font: 'serif',
        size: 14,
      }) + 5;
    const rows = [
      ['pin', address],
      ...(phone ? [['phone', inGroups(phone)] as const] : []),
      ['clock', hours()],
    ] as const;
    for (const [icon, words] of rows) {
      paper.icon(icon, X, y + 0.5, 10, COLORS.GOLD_DARK);
      y = paper.text(words, X + 17, y, W - 110, SMALL) + 4;
    }
    if (matrix) {
      const size = 70;
      drawQr(paper, matrix, X + W - size, top, size);
      const label = { size: 7.5, align: 'center' } as const;
      y = Math.max(
        y,
        paper.text(
          'Quét để mở đơn',
          X + W - size - 5,
          top + size + 4,
          size + 10,
          label,
        ),
      );
    }
    y += 9;
    paper.line(y);
    y += 8;
    const notes = [
      ...(type === 'INVOICE'
        ? [
            `Bảo hành tính từ ngày bạn nhận nhẫn. Khi cần bảo hành hoặc bảo dưỡng, bạn mang theo nhẫn và mã đơn ${orderCode}.`,
          ]
        : []),
      'Chứng từ này để bạn đối chiếu với cửa hàng, không thay cho hóa đơn điện tử của cơ quan thuế.',
    ];
    for (const note of notes) {
      y = paper.text(note, X, y, W, { size: 7.5, color: COLORS.SOFT }) + 2;
    }
    paper.y = y;
  }
}

async function loadAssets(): Promise<Assets> {
  const read = (name: string) => readFile(join(FOLDER, name));
  const [text, bold, serif, mark, wordmark] = await Promise.all([
    read('PlusJakartaSans_400Regular.ttf'),
    read('PlusJakartaSans_600SemiBold.ttf'),
    read('CormorantGaramond_500Medium.ttf'),
    read('memora-mark.png'),
    read('memora-wordmark.png'),
  ]);
  return { fonts: { text, bold, serif }, mark, wordmark };
}

function head(paper: Paper, title: string, { mark, wordmark }: Assets): void {
  const { pdf } = paper;
  const height = 70;
  pdf.rect(Paper.LEFT, paper.y, Paper.WIDTH, height).fill(COLORS.NAVY);
  pdf.rect(Paper.LEFT, paper.y + height, Paper.WIDTH, 3).fill(COLORS.GOLD);
  pdf.image(mark, X, paper.y + 15, { width: 68 });
  pdf.image(wordmark, X + 82, paper.y + 20, { width: 120 });
  paper.text(TAGLINE, X + 82, paper.y + 42, 200, {
    size: 8,
    color: COLORS.CREAM,
  });
  paper.text(title, X + W - 200, paper.y + 18, 200, {
    font: 'serif',
    size: 26,
    color: COLORS.CREAM,
    align: 'right',
  });
  paper.y += height + 3;
}

/** The sand band under the head: the last fact stands at the right end. */
function facts(
  paper: Paper,
  rows: readonly Row[],
  state: { readonly words: string; readonly good: boolean },
): void {
  const height = 46;
  const color = state.good ? COLORS.GREEN : COLORS.BROWN;
  paper.pdf.rect(Paper.LEFT, paper.y, Paper.WIDTH, height).fill(COLORS.SAND);
  const y = paper.y + 11;
  const stateWidth =
    paper.pdf.font('bold').fontSize(9.5).widthOfString(state.words) + 15;
  const step = (W - stateWidth) / rows.length;
  rows.forEach(([label, value], index) => {
    paper.text(label, X + index * step, y, step - 6, LABEL);
    paper.text(value, X + index * step, y + 12, step - 6, BOLD);
  });
  const x = X + W - stateWidth;
  paper.text('Trạng thái', x, y, stateWidth, LABEL);
  paper.icon(state.good ? 'check' : 'clock', x, y + 13, 11, color);
  paper.text(state.words, x + 15, y + 12, stateWidth, { ...BOLD, color });
  paper.y += height + 16;
}

function receipt(paper: Paper, document: OrderDocument): void {
  const { payment, orderCode } = document;
  facts(
    paper,
    [
      ['Đơn hàng', orderCode],
      ['Trả lúc', moment(payment.paidAt)],
      ['Cách trả', 'Chuyển khoản qua PayOS'],
    ],
    { words: 'Đã nhận tiền', good: true },
  );
  let { y } = paper;
  y = paper.text('Số tiền đã nhận', X, y, W, LABEL);
  y = paper.text(vnd(payment.amountVnd), X, y, W, { font: 'bold', size: 25 });
  y = paper.text(
    `Bằng chữ: ${moneyInWords(payment.amountVnd)}.`,
    X,
    y,
    W,
    SOFT,
  );
  y += 13;
  paper.line(y);
  paper.y = y + 13;
  people(paper, [
    ['Nội dung', [`${payment.label} của đơn ${orderCode}`]],
    ...(document.buyerName
      ? [['Người trả', [document.buyerName]] as const]
      : []),
    ['Người nhận nhẫn', receiver(document)],
    ['Cách nhận', delivery(document)],
  ]);

  const ringHeights = document.rings.map(
    ({ name, facts: words }) =>
      paper.heightOf(name, HALF - 100) +
      paper.heightOf(words, HALF - 100, SMALL) +
      13,
  );
  const ringsHeight = 34 + ringHeights.reduce((sum, height) => sum + height, 0);
  const money = moneyRows(document);
  const moneyHeight = 73 + money.length * 17;
  // Very many rings do not fit in a box beside the money: they go below it, page by page.
  const isLong = ringsHeight > 420;
  paper.room(isLong ? moneyHeight : Math.max(ringsHeight, moneyHeight));
  const top = paper.y;
  if (!isLong) {
    paper.box(X, top, HALF, ringsHeight);
    paper.text('Nhẫn trong đơn', X + PAD, top + 11, HALF, BOLD);
    let at = top + 28;
    document.rings.forEach((ring, index) => {
      if (index > 0) {
        paper.pdf
          .moveTo(X + PAD, at)
          .lineTo(X + HALF - PAD, at)
          .lineWidth(0.75)
          .strokeColor(COLORS.LINE)
          .stroke();
      }
      ringLine(paper, ring, X + PAD, at + 5, HALF - 2 * PAD);
      at += ringHeights[index];
    });
  }
  moneyBox(paper, document, money, isLong ? X : RIGHT, isLong ? W : HALF);
  paper.y =
    top + (isLong ? moneyHeight : Math.max(ringsHeight, moneyHeight)) + 14;
  if (isLong) {
    document.rings.forEach((ring, index) => {
      paper.room(ringHeights[index]);
      ringLine(paper, ring, X, paper.y, W);
      paper.y += ringHeights[index];
    });
  }
  const next =
    'Khi nhẫn làm xong và qua kiểm tra, cửa hàng báo bạn trả phần còn lại rồi nhận nhẫn.';
  // After the first payment the rings may be ready already.
  if (document.payments.length === 1) {
    paper.room(20);
    paper.y = paper.text(next, X, paper.y, W) + 6;
  }
}

function ringLine(
  paper: Paper,
  { name, facts: words, priceVnd }: DocumentRing,
  x: number,
  y: number,
  width: number,
): void {
  const end = paper.text(name, x, y, width - 76);
  paper.text(words, x, end, width - 76, SMALL);
  paper.text(vnd(priceVnd), x + width - 74, y, 74, END);
}

function moneyRows({ totalVnd, paidVnd, payment }: OrderDocument): Row[] {
  const before = paidVnd - payment.amountVnd;
  return [
    ['Tổng đơn', vnd(totalVnd)],
    ...(before > 0n ? [['Đã trả trước đó', vnd(before)] as const] : []),
    ['Trả lần này', vnd(payment.amountVnd)],
  ];
}

function moneyBox(
  paper: Paper,
  { totalVnd, paidVnd, remainingVnd }: OrderDocument,
  rows: readonly Row[],
  x: number,
  width: number,
): void {
  const inner = width - 2 * PAD;
  const percent =
    totalVnd > 0n ? Math.min(100, Number((paidVnd * 100n) / totalVnd)) : 100;
  let y = paper.y;
  paper.box(x, y, width, 73 + rows.length * 17);
  y += 11;
  paper.text('Tiền của đơn', x + PAD, y, inner, BOLD);
  paper.text(`Đã trả ${percent}%`, x + PAD, y, inner, {
    ...BOLD,
    ...END,
    size: 8.5,
    color: COLORS.GREEN,
  });
  y += 19;
  paper.pdf.roundedRect(x + PAD, y, inner, 5, 2.5).fill(COLORS.LINE);
  if (percent > 0) {
    paper.pdf
      .roundedRect(x + PAD, y, Math.max(5, (inner * percent) / 100), 5, 2.5)
      .fill(COLORS.GREEN);
  }
  y += 13;
  for (const [label, value] of rows) {
    paper.text(label, x + PAD, y, inner, SOFT);
    paper.text(value, x + PAD, y, inner, END);
    y += 17;
  }
  paper.pdf
    .moveTo(x + PAD, y)
    .lineTo(x + width - PAD, y)
    .lineWidth(0.75)
    .strokeColor(COLORS.LINE)
    .stroke();
  y += 8;
  paper.text('Còn phải trả', x + PAD, y, inner, BOLD);
  paper.text(vnd(remainingVnd), x + PAD, y, inner, { ...BOLD, ...END });
}

function invoice(paper: Paper, document: OrderDocument): void {
  facts(
    paper,
    [
      ['Đơn hàng', document.orderCode],
      ['Ngày đặt', moment(document.orderedAt)],
      ['Ngày xuất', moment(document.payment.paidAt)],
    ],
    { words: 'Đã thanh toán đủ', good: true },
  );
  people(paper, [
    ...(document.buyerName
      ? [['Người mua', [document.buyerName]] as const]
      : []),
    ['Người nhận', receiver(document)],
    ['Cách nhận', delivery(document)],
  ]);
  tableHead(paper);
  for (const ring of document.rings) tableRing(paper, ring);
  paper.y += 14;
  sums(paper, document);
}

/** Right edges of the number columns; the name takes what is left. */
const COLUMNS = { amount: X + W - 10, price: X + W - 110, count: X + W - 205 };
const NAME_WIDTH = COLUMNS.count - 60 - (X + 10);

function tableHead(paper: Paper): void {
  paper.pdf.roundedRect(X, paper.y, W, 26, 4).fill(COLORS.NAVY);
  const y = paper.y + 8;
  const style = { font: 'bold', size: 8, color: COLORS.CREAM } as const;
  paper.text('Sản phẩm', X + 10, y, NAME_WIDTH, style);
  numbers(paper, y, ['Số lượng', 'Đơn giá', 'Thành tiền'], style);
  paper.y += 36;
}

function numbers(
  paper: Paper,
  y: number,
  [count, price, amount]: readonly [string, string, string],
  style: Parameters<Paper['text']>[4],
  amountStyle = style,
): void {
  paper.text(count, COLUMNS.count - 58, y, 58, { ...style, ...END });
  paper.text(price, COLUMNS.price - 90, y, 90, { ...style, ...END });
  paper.text(amount, COLUMNS.amount - 95, y, 95, { ...amountStyle, ...END });
}

function tableRing(paper: Paper, ring: DocumentRing): void {
  const name = `${ring.itemNo}. ${ring.name}`;
  const under = [
    ring.facts,
    ...(ring.serialNo ? [`Số sê-ri: ${ring.serialNo}`] : []),
  ].join('\n');
  const lineHeights = ring.priceLines.map(({ label }) =>
    Math.max(15, paper.heightOf(label, NAME_WIDTH - 15, SMALL) + 4),
  );
  const height =
    paper.heightOf(name, NAME_WIDTH, BOLD) +
    paper.heightOf(under, NAME_WIDTH, SMALL) +
    lineHeights.reduce((sum, line) => sum + line, 0) +
    20;
  const pageBefore = paper.pdf.bufferedPageRange().count;
  paper.room(height);
  if (paper.pdf.bufferedPageRange().count > pageBefore) tableHead(paper);

  let { y } = paper;
  const price = vnd(ring.priceVnd);
  paper.text(name, X + 10, y, NAME_WIDTH, BOLD);
  numbers(paper, y, ['1', price, price], {}, BOLD);
  y += paper.heightOf(name, NAME_WIDTH, BOLD) + 1;
  y = paper.text(under, X + 10, y, NAME_WIDTH, SMALL) + 5;
  ring.priceLines.forEach((line, index) => {
    const amount = `${line.quantity.toLocaleString('vi-VN')}${line.unit === 'GRAM' ? ' g' : ''}`;
    paper.text(line.label, X + 25, y, NAME_WIDTH - 15, SMALL);
    numbers(
      paper,
      y,
      [amount, vnd(BigInt(line.unitPriceVnd)), vnd(BigInt(line.subtotalVnd))],
      SMALL,
    );
    y += lineHeights[index];
  });
  y += 3;
  paper.line(y);
  paper.y = y + 9;
}

function sums(paper: Paper, document: OrderDocument): void {
  const { payments, ringsVnd, deliveryFeeVnd, extraFeeVnd } = document;
  const { totalVnd, paidVnd, remainingVnd } = document;
  const rows: Row[] = [
    ['Tiền nhẫn', vnd(ringsVnd)],
    ['Phí giao hàng', deliveryFeeVnd > 0n ? vnd(deliveryFeeVnd) : 'Miễn phí'],
    ...(extraFeeVnd > 0n ? [['Phí khác', vnd(extraFeeVnd)] as const] : []),
  ];
  const words = `Tổng cộng bằng chữ: ${moneyInWords(totalVnd)}.`;
  const paidHeight = 30 + payments.length * 29;
  const wordsHeight = paper.heightOf(words, HALF, SOFT) + 10;
  const sumsHeight = 11 + rows.length * 17 + 46 + 36;
  paper.room(Math.max(paidHeight + wordsHeight, sumsHeight));
  const top = paper.y;
  const inner = HALF - 2 * PAD;

  paper.box(X, top, HALF, paidHeight);
  let y = paper.text('Các lần thanh toán', X + PAD, top + 11, inner, BOLD) + 6;
  for (const { label, amountVnd, paidAt } of payments) {
    paper.text(vnd(amountVnd), X + PAD, y, inner, END);
    const end = paper.text(label, X + PAD, y, inner);
    paper.text(moment(paidAt), X + PAD, end, inner, SMALL);
    y += 29;
  }
  const wordsEnd = paper.text(
    words,
    X + 2,
    top + paidHeight + 10,
    HALF - 4,
    SOFT,
  );

  const x = RIGHT + PAD;
  paper.box(RIGHT, top, HALF, sumsHeight);
  y = top + 11;
  for (const [label, value] of rows) {
    paper.text(label, x, y, inner, SOFT);
    paper.text(value, x, y, inner, END);
    y += 17;
  }
  paper.pdf
    .moveTo(x, y)
    .lineTo(x + inner, y)
    .lineWidth(0.75)
    .strokeColor(COLORS.LINE)
    .stroke();
  y += 7;
  paper.text('Tổng cộng', x, y, inner, BOLD);
  paper.text(vnd(totalVnd), x, y, inner, { ...BOLD, ...END });
  y += 17;
  paper.text('Đã trả', x, y, inner, SOFT);
  paper.text(vnd(paidVnd), x, y, inner, END);
  const band = top + sumsHeight - 34;
  paper.pdf
    .save()
    .roundedRect(RIGHT, top, HALF, sumsHeight, 5)
    .clip()
    .rect(RIGHT, band, HALF, 34)
    .fill(COLORS.NAVY)
    .restore();
  paper.text(
    remainingVnd < 0n ? 'Cần hoàn lại' : 'Còn phải trả',
    x,
    band + 11,
    inner,
    { ...BOLD, color: COLORS.CREAM },
  );
  paper.text(
    vnd(remainingVnd < 0n ? -remainingVnd : remainingVnd),
    x,
    band + 8,
    inner,
    { ...BOLD, ...END, size: 14, color: COLORS.GOLD_SOFT },
  );
  paper.y = Math.max(wordsEnd, top + sumsHeight) + 12;
}

/** Blocks of a label and its lines, two in a row; three when there are three. */
function people(
  paper: Paper,
  blocks: readonly (readonly [label: string, lines: readonly string[]])[],
): void {
  const columns = blocks.length === 3 ? 3 : 2;
  const width = (W - (columns - 1) * GAP) / columns;
  for (let start = 0; start < blocks.length; start += columns) {
    const ends = blocks
      .slice(start, start + columns)
      .map(([label, [first, ...more]], index) => {
        const x = X + index * (width + GAP);
        let y = paper.text(label, x, paper.y, width, LABEL) + 2;
        y = paper.text(first, x, y, width);
        for (const line of more) y = paper.text(line, x, y, width, SMALL);
        return y;
      });
    paper.y = Math.max(...ends) + 10;
  }
  paper.y += 4;
}

function receiver({ recipientName, recipientPhone }: OrderDocument): string[] {
  return [recipientName, ...(recipientPhone ? [inGroups(recipientPhone)] : [])];
}

function delivery({ isDelivered, address }: OrderDocument): string[] {
  if (!isDelivered) return ['Nhận tại cửa hàng'];
  return ['Giao tận nhà', ...(address ? [address] : [])];
}

function drawQr(
  paper: Paper,
  matrix: readonly (readonly boolean[])[],
  x: number,
  y: number,
  size: number,
): void {
  const unit = size / matrix.length;
  matrix.forEach((row, down) => {
    row.forEach((dark, across) => {
      if (dark) paper.pdf.rect(x + across * unit, y + down * unit, unit, unit);
    });
  });
  paper.pdf.fill(COLORS.NAVY);
}

/** `31/12/2026, 15:47` in Vietnam. */
function moment(date: Date): string {
  const part = new Map(
    MOMENT.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  const at = (name: Intl.DateTimeFormatPartTypes) => part.get(name) ?? '';
  return `${at('day')}/${at('month')}/${at('year')}, ${at('hour')}:${at('minute')}`;
}

function inGroups(phone: string): string {
  return phone
    .replace(/^\+84/, '0')
    .replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');
}

function hours(): string {
  const { WEEKDAYS, OPENS_AT, CLOSES_AT } = STORE_HOURS;
  const name = (day: number) => (day === 7 ? 'chủ nhật' : `thứ ${day + 1}`);
  const first = name(WEEKDAYS[0]);
  const days = `${first[0].toUpperCase()}${first.slice(1)} đến ${name(WEEKDAYS[WEEKDAYS.length - 1])}`;
  return `${days}, ${OPENS_AT} đến ${CLOSES_AT}`;
}
