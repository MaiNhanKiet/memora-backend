import {
  MemoryTemplateRuleError,
  isMemoryTemplateAssetKey,
  parseTemplateCode,
  parseTemplateSampleSections,
  parseTemplateTheme,
} from './memory-template.policy';

const theme = {
  primaryColor: '#B5546A',
  backgroundColor: '#FFF6F7',
  textColor: '#2B2B2B',
};

function ruleError(read: () => unknown): MemoryTemplateRuleError {
  try {
    read();
  } catch (error: unknown) {
    if (error instanceof MemoryTemplateRuleError) return error;
    throw error;
  }
  throw new Error('expected a MemoryTemplateRuleError');
}

describe('memory template policy', () => {
  describe('parseTemplateCode', () => {
    it.each(['ROMANTIC_ROSE', 'AB', 'A1_B2'])('accepts %p', (code) => {
      expect(parseTemplateCode(code)).toBe(code);
    });

    it.each(['a', 'romantic', 'ROSE-1', 'A'.repeat(51), '', 42])(
      'rejects %p',
      (code) => {
        expect(ruleError(() => parseTemplateCode(code)).code).toBe(
          'MEMORY_TEMPLATE_INVALID',
        );
      },
    );
  });

  describe('parseTemplateTheme', () => {
    it('defaults frameStyle to NONE and ignores undefined optional fields', () => {
      expect(parseTemplateTheme({ ...theme, fontFamily: undefined })).toEqual({
        ...theme,
        frameStyle: 'NONE',
      });
    });

    it('keeps a font family and a known frame style', () => {
      expect(
        parseTemplateTheme({
          ...theme,
          fontFamily: ' Playfair Display ',
          frameStyle: 'POLAROID',
        }),
      ).toEqual({
        ...theme,
        fontFamily: 'Playfair Display',
        frameStyle: 'POLAROID',
      });
    });

    it.each([
      [
        'a short color',
        { ...theme, primaryColor: '#FFF' },
        'theme.primaryColor',
      ],
      ['a named color', { ...theme, textColor: 'red' }, 'theme.textColor'],
      [
        'a missing color',
        { primaryColor: '#000000', textColor: '#000000' },
        'theme.backgroundColor',
      ],
      ['an unknown field', { ...theme, music: 'song.mp3' }, 'theme.music'],
      [
        'an unknown frame style',
        { ...theme, frameStyle: 'WAVY' },
        'theme.frameStyle',
      ],
      [
        'a long font family',
        { ...theme, fontFamily: 'x'.repeat(65) },
        'theme.fontFamily',
      ],
      [
        'a blank font family',
        { ...theme, fontFamily: '  ' },
        'theme.fontFamily',
      ],
      ['an array', [theme], 'theme'],
    ])('rejects %s', (_label, value, field) => {
      const error = ruleError(() => parseTemplateTheme(value));
      expect(error.code).toBe('MEMORY_TEMPLATE_INVALID');
      expect(error.field).toBe(field);
    });
  });

  describe('parseTemplateSampleSections', () => {
    const section = { contentType: 'TEXT', title: 'Our story' };

    it('accepts no sections and up to 50 sections', () => {
      expect(parseTemplateSampleSections(undefined)).toEqual([]);
      expect(
        parseTemplateSampleSections(Array.from({ length: 50 }, () => section)),
      ).toHaveLength(50);
    });

    it('rejects more than 50 sections', () => {
      const error = ruleError(() =>
        parseTemplateSampleSections(Array.from({ length: 51 }, () => section)),
      );
      expect(error).toMatchObject({
        code: 'MEMORY_TEMPLATE_INVALID',
        field: 'sampleSections',
      });
    });

    it('keeps a JSON object layout', () => {
      expect(
        parseTemplateSampleSections([
          {
            contentType: 'IMAGE',
            placeholderText: 'Add a photo',
            layoutJson: '{"align":"center"}',
          },
        ]),
      ).toEqual([
        {
          contentType: 'IMAGE',
          placeholderText: 'Add a photo',
          layoutJson: '{"align":"center"}',
        },
      ]);
    });

    it.each([
      '[1]',
      'not json',
      '"text"',
      '',
      JSON.stringify({ a: 'x'.repeat(8200) }),
    ])('rejects the layoutJson %p with MEMORY_LAYOUT_INVALID', (layoutJson) => {
      expect(
        ruleError(() =>
          parseTemplateSampleSections([{ contentType: 'TEXT', layoutJson }]),
        ),
      ).toMatchObject({
        code: 'MEMORY_LAYOUT_INVALID',
        field: 'sampleSections[0].layoutJson',
      });
    });

    it.each([
      [
        'an asset key',
        { contentType: 'IMAGE', assetKey: 'memories/x/y.jpg' },
        'sampleSections[0].assetKey',
      ],
      [
        'an unknown content type',
        { contentType: 'GIF' },
        'sampleSections[0].contentType',
      ],
      [
        'a long title',
        { contentType: 'TEXT', title: 'x'.repeat(201) },
        'sampleSections[0].title',
      ],
      [
        'a long placeholder',
        { contentType: 'TEXT', placeholderText: 'x'.repeat(2001) },
        'sampleSections[0].placeholderText',
      ],
    ])('rejects a section with %s', (_label, value, field) => {
      expect(
        ruleError(() => parseTemplateSampleSections([value])),
      ).toMatchObject({
        code: 'MEMORY_TEMPLATE_INVALID',
        field,
      });
    });
  });

  describe('isMemoryTemplateAssetKey', () => {
    it.each([
      ['memory-templates/0f8e2c3a-1111-4222-8333-444455556666/rose.webp', true],
      ['memory-templates/0f8e2c3a-1111-4222-8333-444455556666/..', false],
      ['memories/0f8e2c3a-1111-4222-8333-444455556666/rose.webp', false],
      ['memory-templates/abc/rose.webp', false],
      ['memory-templates/0f8e2c3a-1111-4222-8333-444455556666/a/b.webp', false],
    ])('%s -> %s', (key, expected) => {
      expect(isMemoryTemplateAssetKey(key)).toBe(expected);
    });
  });
});
