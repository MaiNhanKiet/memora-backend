import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Regression guard (10/12/2026): `$queryRaw\`SELECT pg_advisory_xact_lock(...)\`` returns a
 * `void` column that the Prisma pg adapter cannot deserialize, so the transaction fails. Use
 * `$executeRaw` or `$queryRaw\`SELECT 1 FROM pg_advisory_xact_lock(...)\`` instead.
 */
const ROOT = join(__dirname, '../../../..');
const SCAN = ['apps', 'libs'];
const BROKEN =
  /\$queryRaw(?:Unsafe)?\s*`\s*SELECT\s+pg_advisory_(?:xact_)?lock\(/;

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'generated' || name === 'dist') {
      continue;
    }
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) out.push(path);
  }
  return out;
}

describe('advisory lock queries', () => {
  it('never read the void result of pg_advisory_xact_lock through $queryRaw', () => {
    const offenders = SCAN.flatMap((dir) => sources(join(ROOT, dir))).filter(
      (file) => BROKEN.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
