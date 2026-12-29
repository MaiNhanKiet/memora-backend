import { crc32, deflateSync } from 'node:zlib';

/** Of the drawing of a sound wave, in millimetres. */
const VIEW_BOXES = ['viewBox="0 0 8.5 2.0"', 'viewBox="0 0 8.5 2"'];
/** As the worker draws the pictures its scanner was tried with. */
const PX_PER_MM = 250;
const WIDTH = 8.5 * PX_PER_MM;
const HEIGHT = 2 * PX_PER_MM;

/** A line with round ends: all that a sound wave is made of. In pixels. */
interface Stroke {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly radius: number;
}

/**
 * The PNG a scanner compares, dark on white. The worker reads pictures and no drawings, and the engraving
 * is stored as the drawing it gave us. Undefined: it is not one of those.
 */
export function drawSoundWave(svg: string): Buffer | undefined {
  if (!VIEW_BOXES.some((viewBox) => svg.includes(viewBox))) return undefined;
  const strokes = [...barsOf(svg), ...linesOf(svg)];
  if (strokes.length === 0) return undefined;
  if (strokes.some((stroke) => !Object.values(stroke).every(Number.isFinite))) {
    return undefined;
  }
  const pixels = new Uint8Array(WIDTH * HEIGHT).fill(255);
  for (const stroke of strokes) paint(pixels, stroke);
  return toPng(pixels);
}

/** `<rect>` whose short sides are half circles. */
function barsOf(svg: string): Stroke[] {
  return [...svg.matchAll(/<rect ([^>]*)>/g)].map(([, attributes]) => {
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(
      (name) => numberOf(attributes, name) * PX_PER_MM,
    );
    const radius = Math.min(width, height) / 2;
    return {
      x1: x + radius,
      y1: y + radius,
      x2: x + width - radius,
      y2: y + height - radius,
      radius,
    };
  });
}

function linesOf(svg: string): Stroke[] {
  return [...svg.matchAll(/<polyline ([^>]*)>/g)].flatMap(([, attributes]) => {
    const radius = (numberOf(attributes, 'stroke-width') * PX_PER_MM) / 2;
    const points = textOf(attributes, 'points')
      .trim()
      .split(/\s+/)
      .map((point) => point.split(',').map((value) => Number(value)));
    return points.slice(1).map(([x, y], index) => ({
      x1: points[index][0] * PX_PER_MM,
      y1: points[index][1] * PX_PER_MM,
      x2: x * PX_PER_MM,
      y2: y * PX_PER_MM,
      radius,
    }));
  });
}

function textOf(attributes: string, name: string): string {
  return new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1] ?? '';
}

function numberOf(attributes: string, name: string): number {
  return Number.parseFloat(textOf(attributes, name));
}

/** The edge is grey by how much of the pixel is covered. */
function paint(pixels: Uint8Array, stroke: Stroke): void {
  const { x1, y1, x2, y2, radius } = stroke;
  const reach = radius + 1;
  const left = Math.max(0, Math.floor(Math.min(x1, x2) - reach));
  const right = Math.min(WIDTH - 1, Math.ceil(Math.max(x1, x2) + reach));
  const top = Math.max(0, Math.floor(Math.min(y1, y2) - reach));
  const bottom = Math.min(HEIGHT - 1, Math.ceil(Math.max(y1, y2) + reach));
  for (let row = top; row <= bottom; row += 1) {
    for (let column = left; column <= right; column += 1) {
      const covered = radius + 0.5 - distance(column + 0.5, row + 0.5, stroke);
      if (covered <= 0) continue;
      const at = row * WIDTH + column;
      const shade = Math.round(255 * (1 - Math.min(1, covered)));
      pixels[at] = Math.min(pixels[at], shade);
    }
  }
}

function distance(x: number, y: number, { x1, y1, x2, y2 }: Stroke): number {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / length;
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
}

/** 8 bit grey, every row without a filter. */
function toPng(pixels: Uint8Array): Buffer {
  const rows = Buffer.alloc((WIDTH + 1) * HEIGHT);
  for (let row = 0; row < HEIGHT; row += 1) {
    rows.set(
      pixels.subarray(row * WIDTH, (row + 1) * WIDTH),
      row * (WIDTH + 1) + 1,
    );
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}
