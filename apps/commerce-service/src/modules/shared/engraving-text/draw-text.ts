import type { Font } from 'fontkit';
import { normalizeText } from './engraving-fonts';

/** Of a text without a height, as in the Personalization document. */
export const DEFAULT_TEXT_HEIGHT_MM = 2;

const LETTERS = {
  moveTo: 'M',
  lineTo: 'L',
  quadraticCurveTo: 'Q',
  bezierCurveTo: 'C',
  closePath: 'Z',
} as const;

/**
 * The text as outlines in millimetres, `heightMm` from the lowest to the highest point of the ink.
 * No `<text>`: the machine and every screen then show the same letters without having the font.
 */
export function drawText(text: string, font: Font, heightMm: number): string {
  const { glyphs, positions } = font.layout(normalizeText(text));
  const commands: { letter: string; points: number[] }[] = [];
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  let penX = 0;
  let penY = 0;
  glyphs.forEach(({ path }, index) => {
    const { xAdvance, yAdvance, xOffset, yOffset } = positions[index];
    const x = penX + xOffset;
    const y = penY + yOffset;
    // Fonts count upwards, SVG downwards.
    for (const { command, args } of path.commands) {
      const points = args.map((value, at) =>
        at % 2 === 0 ? value + x : -(value + y),
      );
      commands.push({ letter: LETTERS[command], points });
    }
    // Of a space it is empty: Infinity, which changes nothing here.
    left = Math.min(left, path.bbox.minX + x);
    right = Math.max(right, path.bbox.maxX + x);
    top = Math.min(top, -(path.bbox.maxY + y));
    bottom = Math.max(bottom, -(path.bbox.minY + y));
    penX += xAdvance;
    penY += yAdvance;
  });
  const scale = heightMm / (bottom - top);
  const mm = (value: number) => String(Number((value * scale).toFixed(4)));
  const data = commands
    .map(
      ({ letter, points }) =>
        letter +
        points
          .map((value, at) => mm(value - (at % 2 === 0 ? left : top)))
          .join(' '),
    )
    .join('');
  const [width, height] = [mm(right - left), mm(heightMm / scale)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><path d="${data}"/></svg>`;
}
