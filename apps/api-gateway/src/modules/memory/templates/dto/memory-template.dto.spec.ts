import { BadRequestException, type ArgumentMetadata } from '@nestjs/common';
import { createHttpValidationPipe } from '@app/common';
import { UpdateCardContentsDto } from '../../contents/dto/memory-content.dto';
import {
  CreateMemoryTemplateBodyDto,
  SetCardTemplateBodyDto,
  UpdateMemoryTemplateBodyDto,
} from './memory-template.dto';

/** Runs the Gateway's global validation pipe; resolves with the field messages on 400. */
async function validationErrors(
  metatype: ArgumentMetadata['metatype'],
  body: unknown,
): Promise<string[]> {
  try {
    await createHttpValidationPipe().transform(body, {
      type: 'body',
      metatype,
    });
    return [];
  } catch (error: unknown) {
    if (!(error instanceof BadRequestException)) throw error;
    const response = error.getResponse() as {
      details: { field: string; messages: string[] }[];
    };
    return response.details.flatMap(({ field, messages }) =>
      messages.map((message) => `${field}: ${message}`),
    );
  }
}

const theme = {
  primaryColor: '#B5546A',
  backgroundColor: '#FFF6F7',
  textColor: '#2B2B2B',
};
const createBody = {
  code: 'ROMANTIC_ROSE',
  name: 'Romantic rose',
  sortOrder: 0,
  theme,
  sampleSections: [{ contentType: 'TEXT', title: 'Our story' }],
};

describe('Memory template DTO validation', () => {
  it('accepts a valid create body', async () => {
    await expect(
      validationErrors(CreateMemoryTemplateBodyDto, createBody),
    ).resolves.toEqual([]);
  });

  it.each([
    ['a lowercase code', { code: 'rose' }, 'code'],
    [
      'a bad color',
      { theme: { ...theme, textColor: '#12345' } },
      'theme.textColor',
    ],
    [
      'an unknown theme field',
      { theme: { ...theme, music: 'a.mp3' } },
      'theme.music',
    ],
    [
      'an unknown frame style',
      { theme: { ...theme, frameStyle: 'WAVY' } },
      'theme.frameStyle',
    ],
    [
      'more than 50 sample sections',
      {
        sampleSections: Array.from({ length: 51 }, () => ({
          contentType: 'TEXT',
        })),
      },
      'sampleSections',
    ],
    [
      'an asset key in a sample section',
      { sampleSections: [{ contentType: 'IMAGE', assetKey: 'x' }] },
      'sampleSections.0.assetKey',
    ],
    ['a negative sort order', { sortOrder: -1 }, 'sortOrder'],
  ])('rejects %s', async (_label, patch, field) => {
    const errors = await validationErrors(CreateMemoryTemplateBodyDto, {
      ...createBody,
      ...patch,
    });
    expect(errors.some((error) => error.startsWith(`${field}:`))).toBe(true);
  });

  it.each(['[1]', '{bad', '', JSON.stringify({ a: 'x'.repeat(8200) })])(
    'rejects the sample section layoutJson %p with MEMORY_LAYOUT_INVALID',
    async (layoutJson) => {
      const errors = await validationErrors(CreateMemoryTemplateBodyDto, {
        ...createBody,
        sampleSections: [{ contentType: 'TEXT', layoutJson }],
      });
      expect(errors).toContain(
        'sampleSections.0.layoutJson: MEMORY_LAYOUT_INVALID',
      );
    },
  );

  it('requires expectedUpdatedAt on PATCH and allows null only on clearable fields', async () => {
    await expect(
      validationErrors(UpdateMemoryTemplateBodyDto, { name: 'x' }),
    ).resolves.toEqual(
      expect.arrayContaining([expect.stringMatching(/^expectedUpdatedAt:/)]),
    );

    const expectedUpdatedAt = '2026-12-09T10:00:00.000Z';
    await expect(
      validationErrors(UpdateMemoryTemplateBodyDto, {
        expectedUpdatedAt,
        description: null,
        previewAssetKey: null,
        backgroundAssetKey: null,
        status: 'INACTIVE',
      }),
    ).resolves.toEqual([]);

    for (const field of ['name', 'sortOrder', 'theme', 'status']) {
      const errors = await validationErrors(UpdateMemoryTemplateBodyDto, {
        expectedUpdatedAt,
        [field]: null,
      });
      expect(errors.some((error) => error.startsWith(`${field}`))).toBe(true);
    }
  });

  it('accepts a UUID or null templateId, and nothing else', async () => {
    await expect(
      validationErrors(SetCardTemplateBodyDto, {
        templateId: '99999999-9999-4999-8999-999999999999',
      }),
    ).resolves.toEqual([]);
    await expect(
      validationErrors(SetCardTemplateBodyDto, { templateId: null }),
    ).resolves.toEqual([]);
    for (const body of [{}, { templateId: 'rose' }]) {
      await expect(
        validationErrors(SetCardTemplateBodyDto, body),
      ).resolves.not.toEqual([]);
    }
  });
});

describe('Memory content layoutJson validation', () => {
  const contents = (layoutJson: string) => ({
    expectedRevision: '1',
    items: [
      { contentType: 'TEXT', textContent: 'hi', sortOrder: 0, layoutJson },
    ],
  });

  it('accepts a JSON object and an empty string', async () => {
    await expect(
      validationErrors(UpdateCardContentsDto, contents('{"theme":"romantic"}')),
    ).resolves.toEqual([]);
    await expect(
      validationErrors(UpdateCardContentsDto, contents('')),
    ).resolves.toEqual([]);
  });

  it.each([
    '[]',
    'null',
    '"x"',
    '{bad',
    JSON.stringify({ a: 'ắ'.repeat(3000) }),
  ])('rejects %p with MEMORY_LAYOUT_INVALID', async (layoutJson) => {
    await expect(
      validationErrors(UpdateCardContentsDto, contents(layoutJson)),
    ).resolves.toContain('items.0.layoutJson: MEMORY_LAYOUT_INVALID');
  });
});
