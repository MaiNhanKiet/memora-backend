import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { create, type Font } from 'fontkit';

/** The fonts of the Studio, by the name a design is saved with. All of them have Vietnamese. */
const FILES: ReadonlyMap<string, string> = new Map([
  ['Cormorant Garamond', 'CormorantGaramond_500Medium.ttf'],
  ['Plus Jakarta Sans', 'PlusJakartaSans_500Medium.ttf'],
  ['Great Vibes', 'GreatVibes_400Regular.ttf'],
]);

/** The one the Studio shows when a text has no font. */
export const DEFAULT_ENGRAVING_FONT = 'Cormorant Garamond';

/** Next to this file, or below the bundle of webpack, where nest-cli.json copies them. */
const FOLDER = [
  join(__dirname, 'fonts'),
  join(__dirname, 'modules/shared/engraving-text/fonts'),
].find(existsSync);

const loaded = new Map<string, Font>();

/** Undefined for a font we do not have. */
export function engravingFont(
  name: string = DEFAULT_ENGRAVING_FONT,
): Font | undefined {
  const file = FILES.get(name);
  if (file === undefined) return undefined;
  let font = loaded.get(name);
  if (!font) {
    font = create(readFileSync(join(FOLDER ?? __dirname, file)));
    loaded.set(name, font);
  }
  return font;
}

/** The form in which a letter with its marks is one glyph. */
export function normalizeText(text: string): string {
  return text.normalize('NFC');
}

const INVISIBLE = /\p{C}/u;

/** The letters this font cannot draw, each once. */
export function missingLetters(text: string, font: Font): string[] {
  const letters = new Set(normalizeText(text));
  return [...letters].filter(
    (letter) =>
      INVISIBLE.test(letter) ||
      !font.hasGlyphForCodePoint(letter.codePointAt(0) ?? 0),
  );
}
