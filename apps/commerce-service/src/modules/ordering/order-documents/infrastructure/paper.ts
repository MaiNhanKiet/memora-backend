import PDFDocument from 'pdfkit';

export const COLORS = {
  NAVY: '#1a3340',
  CREAM: '#faf8f5',
  GOLD: '#c9ad7a',
  GOLD_SOFT: '#dcc9a0',
  GOLD_DARK: '#8a6d3b',
  SAND: '#f2ece3',
  PANEL: '#faf7f2',
  LINE: '#ded4c5',
  SOFT: '#475c66',
  GREEN: '#2e6249',
  BROWN: '#795521',
} as const;

export type FontName = 'text' | 'bold' | 'serif';

export interface TextStyle {
  readonly font?: FontName;
  readonly size?: number;
  readonly color?: string;
  readonly align?: 'left' | 'right' | 'center';
}

/** Line icons of 24 by 24 (Lucide, ISC licence). */
const ICONS = {
  check: 'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M9 12l2 2l4-4',
  clock: 'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M12 6v6l4 2',
  pin: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0 M15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  phone:
    'M22 16.92v3a2 2 0 0 1-2.18 2a19.79 19.79 0 0 1-8.63-3.07a19.5 19.5 0 0 1-6-6a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72a12.84 12.84 0 0 0 .7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45a12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
} as const;

const PAGE = { WIDTH: 595.28, HEIGHT: 841.89, MARGIN: 40 } as const;

/** A4 with a place to write next, in points. */
export class Paper {
  /** The coloured bands go from here... */
  static readonly LEFT = PAGE.MARGIN;
  static readonly WIDTH = PAGE.WIDTH - 2 * PAGE.MARGIN;
  /** ...and the text stands a little inside. */
  static readonly X = PAGE.MARGIN + 24;
  static readonly W = Paper.WIDTH - 48;
  static readonly BOTTOM = PAGE.HEIGHT - PAGE.MARGIN;

  readonly pdf: PDFKit.PDFDocument;
  y: number = PAGE.MARGIN;
  private readonly bytes: Promise<Buffer>;

  constructor(
    fonts: Readonly<Record<FontName, Buffer>>,
    info: { readonly title: string; readonly createdAt: Date },
  ) {
    this.pdf = new PDFDocument({
      size: 'A4',
      margin: 0,
      bufferPages: true,
      lang: 'vi-VN',
      displayTitle: true,
      info: {
        Title: info.title,
        Author: 'MEMORA',
        CreationDate: info.createdAt,
      },
    });
    for (const [name, font] of Object.entries(fonts)) {
      this.pdf.registerFont(name, font);
    }
    this.bytes = new Promise((resolve, reject) => {
      const parts: Buffer[] = [];
      this.pdf.on('data', (part: Buffer) => parts.push(part));
      this.pdf.on('end', () => resolve(Buffer.concat(parts)));
      this.pdf.on('error', reject);
    });
  }

  /** A new page when this many points do not fit any more. */
  room(height: number): void {
    if (this.y + height <= Paper.BOTTOM) return;
    this.pdf.addPage();
    this.y = PAGE.MARGIN;
  }

  /** Returns where the text ends. */
  text(
    value: string,
    x: number,
    y: number,
    width: number,
    { font = 'text', size = 9.5, color = COLORS.NAVY, align }: TextStyle = {},
  ): number {
    this.pdf
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(value.normalize('NFC'), x, y, { width, align });
    return this.pdf.y;
  }

  heightOf(
    value: string,
    width: number,
    { font = 'text', size = 9.5 }: TextStyle = {},
  ): number {
    return this.pdf
      .font(font)
      .fontSize(size)
      .heightOfString(value.normalize('NFC'), { width });
  }

  line(y: number, color: string = COLORS.LINE, width = 0.75): void {
    this.pdf
      .moveTo(Paper.X, y)
      .lineTo(Paper.X + Paper.W, y)
      .lineWidth(width)
      .strokeColor(color)
      .stroke();
  }

  box(x: number, y: number, width: number, height: number): void {
    this.pdf
      .roundedRect(x, y, width, height, 5)
      .lineWidth(0.75)
      .fillAndStroke(COLORS.PANEL, COLORS.LINE);
  }

  icon(
    name: keyof typeof ICONS,
    x: number,
    y: number,
    size: number,
    color: string,
  ): void {
    this.pdf
      .save()
      .translate(x, y)
      .scale(size / 24)
      .path(ICONS[name])
      .lineWidth(2)
      .lineCap('round')
      .lineJoin('round')
      .strokeColor(color)
      .stroke()
      .restore();
  }

  /** Page numbers, but only when there is more than one page. */
  finish(footer: string): Promise<Buffer> {
    const { count } = this.pdf.bufferedPageRange();
    for (let page = 0; count > 1 && page < count; page += 1) {
      this.pdf.switchToPage(page);
      const words = `${footer} · Trang ${page + 1}/${count}`;
      this.text(words, Paper.X, Paper.BOTTOM + 12, Paper.W, {
        size: 7.5,
        color: COLORS.SOFT,
        align: 'right',
      });
    }
    this.pdf.end();
    return this.bytes;
  }
}
