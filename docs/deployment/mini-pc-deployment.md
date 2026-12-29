# Mini PC backend deployment

Daily (or as-needed) **application** update after bootstrap. Does not restart Postgres/Redis, does not recreate `memora-network`, does not apply RBAC.

## Automatic deploy (push / merge to `main`)

After **Quality gates**, **Security**, and **Publish GHCR** all succeed, job **Deploy Mini PC** runs on runner `optiplex-server` (`self-hosted`, `Linux`, `X64`).

It does **not** build source. It calls:

`sudo -n /opt/memora/bin/memora-deploy deploy --release-sha $GITHUB_SHA --from-sha-tags --confirm-migrate MIGRATE`

Pull Request **không** deploy. Bootstrap infra **không** tự chạy.

Runner GitHub đang Idle **chưa** đủ: host phải có helper + secrets + **một lần** Bootstrap (xem `infrastructure-bootstrap.md`). Nếu chưa bootstrap, job CD fail với `bootstrap not complete`.

Sudoers phải khớp **user OS** của process runner (không nhất thiết tên `runner-memora-backend`).

## Manual deploy

Re-run the **CI** workflow job **Deploy Mini PC**, or on the Mini PC:

`sudo -n /opt/memora/bin/memora-deploy deploy --release-sha … --from-sha-tags --confirm-migrate MIGRATE`

Optional omit `--confirm-migrate` if that SHA has no new Prisma migrations.

## Commerce and Experience migrations (manual)

`--confirm-migrate` runs **IAM migrations only** (image `memora-iam-migrate`). The helper has no
migrate step for Commerce or Experience: their migration roles
(`commerce_migrate`, `experience_migrate` in
`deploy/postgres/proposals/service-roles.sql`) are still a proposal and no migrate image exists
for them. Until that is decided, a developer applies them by hand **before** deploying a release
that contains a new folder under `apps/<service>/prisma/migrations/`. The old Commerce and Operations
histories in `apps/commerce-service/prisma/legacy/` are frozen and are never applied again:

1. Connect to the Mini PC network (Tailscale) and use a local `.env` whose
   `COMMERCE_DATABASE_URL` and `EXPERIENCE_DATABASE_URL` point at the
   server `memora` database with a role that may run DDL on that schema.
2. Check out the release commit, then check what is pending (read-only):

   ```bash
   npm run prisma:commerce:migrate:status
   npm run prisma:experience:migrate:status
   ```

3. Take a backup first (`sudo /opt/memora/bin/memora-deploy backup` on the Mini PC).
4. Apply only the services that report pending migrations:

   ```bash
   npm run prisma:commerce:migrate:deploy
   npm run prisma:experience:migrate:deploy
   ```

   On `memora_v3` the services depend on each other, so the order is fixed: IAM, Experience, Commerce, and
   then the memories, which belong to the rings of Commerce:

   ```bash
   npm run prisma:iam:migrate:deploy
   npm run prisma:experience:migrate:deploy
   npm run prisma:commerce:migrate:deploy
   npm run prisma:experience:memory:migrate:deploy
   ```

   The last step has its own status command, `npm run prisma:experience:memory:migrate:status`.

5. Run the status commands again: each must print `Database schema is up to date!`.
6. Deploy the release. Migrations must stay backward compatible with the running images, because
   a failed health check rolls back images only, never migrations.

### Release gate (since 2026-12-11)

With `--enable-domain-services`, `memora-deploy deploy` checks this **before any container
change**:

- **Shipped:** the migration names in the pinned `memora-iam-migrate` image, which now also
  carries `apps/commerce-service/prisma/legacy/migrations-{commerce,operations}` and
  `apps/experience-service/prisma/migrations`.
- **Applied:** the finished, not rolled-back rows of `catalog._prisma_migrations`,
  `after_sales._prisma_migrations` and `memory._prisma_migrations`.

If a shipped migration is not applied, the deploy stops with `pending business migrations` and
lists them. Production keeps running the previous images. Apply them (steps above), then re-run
the deploy job.

A migrate image built before this change has no manifest, so its deploy stops with
`migrate image has no <service> migrations`. After changing the helper, reinstall it on the Mini
PC (`sudo bash deploy/host/install-deploy-helper.sh` from a fresh `deploy/` copy).

Never run `prisma migrate dev` or `prisma migrate reset` against the server database.
Status on 2026-11-29: Commerce 3, Operations 2 and Experience 2 migrations applied, all up to date.

## What it does

1. Preflight (Docker, disk, helper ownership).
2. Backup Postgres (`pg_dump -Fc`) + Redis RDB to `/opt/memora/backups`.
3. GHCR login from host `ghcr.env`.
4. Pull pinned digests (never `latest`).
5. `docker compose … up -d --pull never` on **backend project only**.
6. Wait for container **health**, then Gateway `/health/ready` and IAM `/health/ready`.
7. Record `/opt/memora/state/current-release`.

On application health failure the helper rolls **images** back to `previous-release`. It does **not** reverse migrations.

## Images

| Name | GHCR |
|---|---|
| Gateway | `ghcr.io/mainhankiet/memora-api-gateway@sha256:…` |
| IAM | `ghcr.io/mainhankiet/memora-iam-service@sha256:…` |
| Migrate job | `ghcr.io/mainhankiet/memora-iam-migrate@sha256:…` |

The publish matrix also builds Commerce and Experience. Those containers are not part of this default deploy. Profile `domain-services` stays disabled until a separate approved change removes the helper blocker.

Copy digests from the CI **Publish GHCR** job summary for the chosen SHA.

Gateway HTTP is published as `127.0.0.1:3000` (host curl) and `${TAILSCALE_IPV4:-100.78.222.34}:3000` (Tailscale). Public HTTPS is Cloudflare Tunnel (`memora-cloudflared` in `memora-infra`) to `http://api-gateway:3000` on `memora-network`. Postgres `5432` and Redis `6379` bind the Tailscale IP only — not `0.0.0.0`. IAM gRPC has no host port.

`IAM_GRPC_URL=iam-service:50051`. IAM binds gRPC/health on `0.0.0.0` **inside** the container.

## Security limits (GitHub Free private org)

Branch protection is **not** enforced. Anyone who can change `main` workflows can change what the runner invokes **unless** the job only calls `/opt/memora/bin/memora-deploy` and that binary stays root-owned. `workflow_dispatch` is **not** an approval gate.

Do not run these workflows on pull requests. Do not use `memora-cd` for CI.

## First bootstrap on GitHub

1. Confirm GHCR has the Gateway, IAM, and IAM migrate images tagged with the 40-char git SHA. Bootstrap does not require the three newer service images.
2. Actions → **Bootstrap Mini PC** → Run workflow.
3. Paste `release_sha` only (images resolve from `:<sha>` tags).
4. Type `BOOTSTRAP`, and `MIGRATE` if this is an empty `memora` database.
5. Enable seed/RBAC only for the first empty database.

Live PASS is only after that run is green **and** `/health/ready` succeeds on the Mini PC.
