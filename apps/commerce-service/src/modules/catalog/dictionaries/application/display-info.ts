import {
  isJsonObject,
  number,
  object,
  record,
  text,
  type JsonIssue,
} from '../../../shared/ring-configuration';
import { parseJson } from '../../shared/application/catalog-input';

const sentence = text(/\S/, 500);
/** Relative, from 1 to 5. */
const score = number({ min: 1, max: 5, decimals: 0 });

/** Section 4.6 of the Catalog document. A key that is absent is not shown. */
const materialInfo = object(
  {},
  {
    summary: sentence,
    durability: score,
    weight_feel: sentence,
    skin_tone_hint: sentence,
    care_note: sentence,
  },
);
const gemstoneTypeInfo = object(
  {},
  {
    summary: sentence,
    hardness_mohs: text(/\S/, 20),
    sparkle: score,
    // By `gemstones.color`: one type has several colors.
    skin_tone_hints: record(/^[A-Z0-9][A-Z0-9_-]{0,49}$/, sentence),
    care_note: sentence,
  },
);

export function readDisplayInfo(
  owner: 'MATERIAL' | 'GEMSTONE_TYPE',
  json: string,
  issues: JsonIssue[],
): Record<string, unknown> {
  const value = parseJson(json, 'displayInfo', issues);
  if (value === undefined) return {};
  const check = owner === 'MATERIAL' ? materialInfo : gemstoneTypeInfo;
  check(value, 'displayInfo', issues);
  return isJsonObject(value) ? value : {};
}
