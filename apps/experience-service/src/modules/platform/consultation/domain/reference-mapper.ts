export interface PublicReference {
  title: string;
  documentType: string;
}

/**
 * Python `filePath` is `"{documentType}/{title}"`. Split at the first slash only,
 * because a title may contain slashes. Duplicates (same type and title) collapse.
 */
export function mapReferences(
  references: ReadonlyArray<{ filePath: string }>,
): PublicReference[] {
  const seen = new Set<string>();
  const result: PublicReference[] = [];
  for (const { filePath } of references) {
    const trimmed = filePath.trim();
    if (trimmed === '') {
      continue;
    }
    const slash = trimmed.indexOf('/');
    const documentType = slash > 0 ? trimmed.slice(0, slash).trim() : 'general';
    const title = (slash > 0 ? trimmed.slice(slash + 1) : trimmed).trim();
    if (title === '') {
      continue;
    }
    const key = `${documentType}/${title}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push({ title, documentType });
    }
  }
  return result;
}
