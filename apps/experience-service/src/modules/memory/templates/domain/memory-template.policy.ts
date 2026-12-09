import {
  MEMORY_CONTENT_TYPES,
  MEMORY_TEMPLATE_FRAME_STYLES,
  MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS,
  MEMORY_TEMPLATE_STATUSES,
  isMemoryLayoutJson,
  type MemoryContentType,
  type MemoryTemplateFrameStyle,
  type MemoryTemplateStatus,
} from '@app/contracts';

/** Stable error codes of the template rules (returned as the exception message). */
export const MEMORY_TEMPLATE_ERRORS = {
  invalid: 'MEMORY_TEMPLATE_INVALID',
  layoutInvalid: 'MEMORY_LAYOUT_INVALID',
} as const;

/**
 * A template field breaks a rule. The message is the stable public error code; `field` names the
 * offending input for logs and tests.
 */
export class MemoryTemplateRuleError extends Error {
  constructor(
    readonly code: string,
    readonly field: string,
  ) {
    super(code);
    this.name = 'MemoryTemplateRuleError';
  }
}

export interface MemoryTemplateThemeValue {
  readonly primaryColor: string;
  readonly backgroundColor: string;
  readonly textColor: string;
  readonly fontFamily?: string;
  readonly frameStyle: MemoryTemplateFrameStyle;
}

export interface MemoryTemplateSampleSectionValue {
  readonly contentType: MemoryContentType;
  readonly title?: string;
  readonly placeholderText?: string;
  readonly layoutJson?: string;
}

const CODE_PATTERN = /^[A-Z0-9_]{2,50}$/;
const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const THEME_KEYS = new Set([
  'primaryColor',
  'backgroundColor',
  'textColor',
  'fontFamily',
  'frameStyle',
]);
const SECTION_KEYS = new Set([
  'contentType',
  'title',
  'placeholderText',
  'layoutJson',
]);
const NAME_MAX = 100;
const DESCRIPTION_MAX = 500;
const FONT_FAMILY_MAX = 64;
const SECTION_TITLE_MAX = 200;
const SECTION_PLACEHOLDER_MAX = 2000;
/** memory-templates/{random}/{file} (MT-06). */
const TEMPLATE_ASSET_KEY_PATTERN =
  /^memory-templates\/[A-Za-z0-9-]{8,64}\/[A-Za-z0-9._-]{1,200}$/;

function invalid(field: string): MemoryTemplateRuleError {
  return new MemoryTemplateRuleError(MEMORY_TEMPLATE_ERRORS.invalid, field);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Keys whose value is defined; gRPC objects may carry undefined optional fields. */
function definedKeys(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter((key) => value[key] !== undefined);
}

function optionalText(
  value: unknown,
  field: string,
  max: number,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || value.length > max) throw invalid(field);
  return value;
}

export function parseTemplateCode(value: unknown): string {
  if (typeof value !== 'string' || !CODE_PATTERN.test(value)) {
    throw invalid('code');
  }
  return value;
}

export function parseTemplateName(value: unknown): string {
  if (typeof value !== 'string') throw invalid('name');
  const name = value.trim();
  if (name.length === 0 || name.length > NAME_MAX) throw invalid('name');
  return name;
}

/** An empty or blank description means none. */
export function parseTemplateDescription(value: unknown): string | undefined {
  const text = optionalText(value, 'description', DESCRIPTION_MAX);
  const trimmed = text?.trim();
  return trimmed ? trimmed : undefined;
}

export function parseTemplateSortOrder(value: unknown): number {
  const sortOrder = value ?? 0;
  if (
    typeof sortOrder !== 'number' ||
    !Number.isInteger(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > 2_147_483_647
  ) {
    throw invalid('sortOrder');
  }
  return sortOrder;
}

export function parseTemplateStatus(value: unknown): MemoryTemplateStatus {
  if (
    typeof value !== 'string' ||
    !(MEMORY_TEMPLATE_STATUSES as readonly string[]).includes(value)
  ) {
    throw invalid('status');
  }
  return value as MemoryTemplateStatus;
}

/** Validates a theme. Unknown fields, a bad color, font or frame style are rejected. */
export function parseTemplateTheme(value: unknown): MemoryTemplateThemeValue {
  if (!isRecord(value)) throw invalid('theme');
  for (const key of definedKeys(value)) {
    if (!THEME_KEYS.has(key)) throw invalid(`theme.${key}`);
  }
  const color = (key: 'primaryColor' | 'backgroundColor' | 'textColor') => {
    const raw = value[key];
    if (typeof raw !== 'string' || !COLOR_PATTERN.test(raw)) {
      throw invalid(`theme.${key}`);
    }
    return raw;
  };
  const fontFamily = optionalText(
    value.fontFamily,
    'theme.fontFamily',
    FONT_FAMILY_MAX,
  );
  if (fontFamily !== undefined && fontFamily.trim().length === 0) {
    throw invalid('theme.fontFamily');
  }
  const frameStyle = value.frameStyle ?? 'NONE';
  if (
    typeof frameStyle !== 'string' ||
    !(MEMORY_TEMPLATE_FRAME_STYLES as readonly string[]).includes(frameStyle)
  ) {
    throw invalid('theme.frameStyle');
  }
  return {
    primaryColor: color('primaryColor'),
    backgroundColor: color('backgroundColor'),
    textColor: color('textColor'),
    ...(fontFamily !== undefined ? { fontFamily: fontFamily.trim() } : {}),
    frameStyle: frameStyle as MemoryTemplateFrameStyle,
  };
}

/** Validates 0 to 50 sample sections. A section never carries an asset key. */
export function parseTemplateSampleSections(
  value: unknown,
): MemoryTemplateSampleSectionValue[] {
  const sections = value ?? [];
  if (!Array.isArray(sections)) throw invalid('sampleSections');
  if (sections.length > MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS) {
    throw invalid('sampleSections');
  }
  return sections.map((section: unknown, index) => {
    const field = `sampleSections[${index}]`;
    if (!isRecord(section)) throw invalid(field);
    for (const key of definedKeys(section)) {
      if (!SECTION_KEYS.has(key)) throw invalid(`${field}.${key}`);
    }
    const contentType = section.contentType;
    if (
      typeof contentType !== 'string' ||
      !(MEMORY_CONTENT_TYPES as readonly string[]).includes(contentType)
    ) {
      throw invalid(`${field}.contentType`);
    }
    const title = optionalText(
      section.title,
      `${field}.title`,
      SECTION_TITLE_MAX,
    );
    const placeholderText = optionalText(
      section.placeholderText,
      `${field}.placeholderText`,
      SECTION_PLACEHOLDER_MAX,
    );
    const layoutJson = section.layoutJson;
    if (layoutJson !== undefined && layoutJson !== null) {
      if (typeof layoutJson !== 'string' || !isMemoryLayoutJson(layoutJson)) {
        throw new MemoryTemplateRuleError(
          MEMORY_TEMPLATE_ERRORS.layoutInvalid,
          `${field}.layoutJson`,
        );
      }
    }
    return {
      contentType: contentType as MemoryContentType,
      ...(title !== undefined ? { title } : {}),
      ...(placeholderText !== undefined ? { placeholderText } : {}),
      ...(typeof layoutJson === 'string' ? { layoutJson } : {}),
    };
  });
}

export function isMemoryTemplateAssetKey(key: string): boolean {
  return (
    TEMPLATE_ASSET_KEY_PATTERN.test(key) &&
    !key.split('/').some((part) => part === '.' || part === '..')
  );
}

/** An empty string or absent value means no image. */
export function parseTemplateAssetKey(
  value: unknown,
  field: 'previewAssetKey' | 'backgroundAssetKey',
): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !isMemoryTemplateAssetKey(value)) {
    throw invalid(field);
  }
  return value;
}
