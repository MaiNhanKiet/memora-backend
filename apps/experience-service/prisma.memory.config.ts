import { defineConfig, env } from 'prisma/config';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({
  path: resolve(__dirname, '../../.env'),
  override: false,
  quiet: true,
});

// The memory tables point to the rings of Commerce, and the Commerce tables point to the assets of
// Experience. So Experience migrates twice: prisma.config.ts before Commerce, this one after it.
// `_prisma_migrations` of this part is in the schema `memory`.
const MIGRATIONS_SCHEMA = 'memory';

function withMigrationsSchema(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('schema', MIGRATIONS_SCHEMA);
  return parsed.toString();
}

export default defineConfig({
  // Not schema.prisma, see the note in migrate-memory.prisma.
  schema: 'prisma/migrate-memory.prisma',
  migrations: {
    path: 'prisma/migrations-v3-memory',
  },
  datasource: {
    url: withMigrationsSchema(env('EXPERIENCE_DATABASE_URL')),
  },
});
