import { defineConfig, env } from 'prisma/config';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({
  path: resolve(__dirname, '../../.env'),
  override: false,
  quiet: true,
});

// Used by `prisma validate` and `prisma generate`. Migrations: prisma.migrate.config.ts.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('COMMERCE_DATABASE_URL'),
  },
});
