import type { Prisma } from '../../../../generated/prisma/client';
import type {
  GeometrySchema,
  GeometrySpec,
  StoneRules,
  StoneRulesOverride,
} from './ring-configuration.types';

// Validated when they were written, so reading only gives them their type. A row that was
// loaded by hand may be `{}`: `zones` is then empty and nothing else is present.

export function readGeometrySchema(value: Prisma.JsonValue): GeometrySchema {
  return value as unknown as GeometrySchema;
}

export function readStoneRules(value: Prisma.JsonValue): StoneRules {
  return value as unknown as StoneRules;
}

export function readStoneRulesOverride(
  value: Prisma.JsonValue,
): StoneRulesOverride | null {
  return value as unknown as StoneRulesOverride | null;
}

export function readGeometrySpec(value: Prisma.JsonValue): GeometrySpec {
  return { zones: {}, ...(value as object) };
}
