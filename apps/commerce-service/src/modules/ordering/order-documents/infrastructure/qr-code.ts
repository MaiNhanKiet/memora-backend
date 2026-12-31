/** A small QR encoder: byte mode, error correction M, up to version 20. */

const ECC = [
  10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26,
  26,
];
const BLOCKS = [
  1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
];

/** Modules of a version that hold data and error correction, in bytes. */
function rawBytes(version: number): number {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    bits -= (25 * align - 10) * align - 55;
    if (version >= 7) bits -= 36;
  }
  return Math.floor(bits / 8);
}

/** Multiplication in GF(256) with the polynomial of QR. */
function multiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function reedSolomon(data: number[], degree: number): number[] {
  const divisor = Array<number>(degree).fill(0);
  divisor[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      divisor[j] = multiply(divisor[j], root) ^ (divisor[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  const rest = Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ (rest.shift() ?? 0);
    rest.push(0);
    divisor.forEach(
      (value, i) => (rest[i] = rest[i] ^ multiply(value, factor)),
    );
  }
  return rest;
}

/** Data with its error correction, interleaved block by block. */
function codewords(bytes: Uint8Array, version: number): number[] {
  const ecc = ECC[version - 1];
  const blocks = BLOCKS[version - 1];
  const total = rawBytes(version);
  const capacity = total - ecc * blocks;
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => put(byte, 8));
  put(0, Math.min(4, capacity * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity * 8; pad ^= 0xec ^ 0x11)
    put(pad, 8);
  const data = Array.from({ length: capacity }, (_, i) =>
    bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => (byte << 1) | bit, 0),
  );

  const short = blocks - (total % blocks);
  const length = Math.floor(total / blocks) - ecc;
  const parts: number[][] = [];
  for (let i = 0, from = 0; i < blocks; i += 1) {
    const part = data.slice(from, (from += length + (i < short ? 0 : 1)));
    parts.push(part);
  }
  const checks = parts.map((part) => reedSolomon(part, ecc));
  const out: number[] = [];
  for (let i = 0; i <= length; i += 1)
    for (const part of parts) if (i < part.length) out.push(part[i]);
  for (let i = 0; i < ecc; i += 1)
    for (const check of checks) out.push(check[i]);
  return out;
}

function penalty(dark: boolean[][]): number {
  const size = dark.length;
  let score = 0;
  let count = 0;
  for (const turned of [false, true]) {
    for (let a = 0; a < size; a += 1) {
      let line = '';
      for (let b = 0; b < size; b += 1)
        line += (turned ? dark[b][a] : dark[a][b]) ? '1' : '0';
      for (const run of line.match(/0{5,}|1{5,}/g) ?? [])
        score += run.length - 2;
      score += 40 * (line.match(/(?=00001011101|10111010000)/g)?.length ?? 0);
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const here = dark[y][x];
      if (here) count += 1;
      if (
        x &&
        y &&
        here === dark[y - 1][x] &&
        here === dark[y][x - 1] &&
        here === dark[y - 1][x - 1]
      )
        score += 3;
    }
  }
  return score + Math.floor(Math.abs((count * 20) / (size * size) - 10)) * 10;
}

/** Rows of modules, true is dark. Null: the text does not fit. */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version =
    ECC.findIndex((ecc, i) => {
      const capacity = rawBytes(i + 1) - ecc * BLOCKS[i];
      return bytes.length + (i + 1 < 10 ? 2 : 3) <= capacity;
    }) + 1;
  if (version === 0) return null;

  const size = version * 4 + 17;
  const dark = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );
  const fixed = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );
  const set = (x: number, y: number, on: boolean) => {
    dark[y][x] = on;
    fixed[y][x] = true;
  };
  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size)
          set(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  if (version >= 2) {
    const count = Math.floor(version / 7) + 2;
    const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
    const at = [6];
    for (let pos = size - 7; at.length < count; pos -= step)
      at.splice(1, 0, pos);
    at.forEach((cx, i) =>
      at.forEach((cy, j) => {
        if (
          (i === 0 && j === 0) ||
          (i === 0 && j === count - 1) ||
          (i === count - 1 && j === 0)
        )
          return;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1)
            set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }),
    );
  }
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i += 1)
      rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i += 1) {
      const on = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, on);
      set(b, a, on);
    }
  }
  /** The mask and the level, written twice around the finders. */
  const format = (mask: number) => {
    let rest = mask;
    for (let i = 0; i < 10; i += 1) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);

  const words = codewords(bytes, version);
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (!fixed[y][x] && index < words.length * 8) {
          dark[y][x] = ((words[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
          index += 1;
        }
      }
    }
  }

  const masks: ((x: number, y: number) => number)[] = [
    (x, y) => (x + y) % 2,
    (_, y) => y % 2,
    (x) => x % 3,
    (x, y) => (x + y) % 3,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
    (x, y) => ((x * y) % 2) + ((x * y) % 3),
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
  ];
  const flip = (mask: number) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1)
        if (!fixed[y][x] && masks[mask](x, y) === 0) dark[y][x] = !dark[y][x];
    }
  };
  let best = 0;
  let lowest = Infinity;
  masks.forEach((_, mask) => {
    format(mask);
    flip(mask);
    const score = penalty(dark);
    if (score < lowest) [best, lowest] = [mask, score];
    flip(mask);
  });
  format(best);
  flip(best);
  return dark;
}
