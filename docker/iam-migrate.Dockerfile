# syntax=docker/dockerfile:1
# One-shot Prisma migrate / seed runner. Not an application service.

ARG NODE_IMAGE=node:20.20.2-bookworm-slim
FROM ${NODE_IMAGE}
WORKDIR /app
RUN apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system --gid 1001 memora \
  && useradd --system --uid 1001 --gid memora --home-dir /app --no-create-home memora
COPY package.json package-lock.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.base.json ./
COPY apps/iam-service/prisma.config.ts ./apps/iam-service/prisma.config.ts
COPY apps/iam-service/prisma ./apps/iam-service/prisma
COPY libs/contracts/src/iam/permissions.ts libs/contracts/src/iam/legacy-permissions.ts ./libs/contracts/src/iam/
# Release gate: memora-deploy compares these migration names with each business schema's
# _prisma_migrations before any container change. Not applied from this image.
COPY apps/commerce-service/prisma/legacy/migrations-commerce ./apps/commerce-service/prisma/legacy/migrations-commerce
COPY apps/commerce-service/prisma/legacy/migrations-operations ./apps/commerce-service/prisma/legacy/migrations-operations
COPY apps/experience-service/prisma/migrations ./apps/experience-service/prisma/migrations
ENV IAM_DATABASE_URL=postgresql://prisma_generate:unused@127.0.0.1:5432/prisma_generate?schema=iam
RUN npx prisma generate --config apps/iam-service/prisma.config.ts
USER memora
ENTRYPOINT ["npx", "prisma", "migrate", "deploy", "--config", "apps/iam-service/prisma.config.ts"]
