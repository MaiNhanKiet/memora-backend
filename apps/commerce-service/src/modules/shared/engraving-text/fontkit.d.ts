/** The part of fontkit that `engraving-fonts.ts` and `draw-text.ts` use; the package has no types. */
declare module 'fontkit' {
  export interface PathCommand {
    readonly command:
      'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'closePath';
    /** x and y in turn. */
    readonly args: readonly number[];
  }

  export interface GlyphRun {
    readonly glyphs: readonly {
      readonly path: {
        readonly commands: readonly PathCommand[];
        readonly bbox: {
          readonly minX: number;
          readonly minY: number;
          readonly maxX: number;
          readonly maxY: number;
        };
      };
    }[];
    readonly positions: readonly {
      readonly xAdvance: number;
      readonly yAdvance: number;
      readonly xOffset: number;
      readonly yOffset: number;
    }[];
  }

  export interface Font {
    hasGlyphForCodePoint(codePoint: number): boolean;
    layout(text: string): GlyphRun;
  }

  export function create(file: Buffer): Font;
}
