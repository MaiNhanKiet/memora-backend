import { defineConfig } from 'prisma/config';

// Only `prisma validate` and `prisma generate` use this file. There is no datasource URL and no
// migrations path on purpose: the old database `memora` is never migrated or seeded again.
export default defineConfig({
  schema: 'schema.prisma',
});
