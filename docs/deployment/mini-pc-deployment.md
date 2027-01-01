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
that contains a new folder under `apps/<service>/prisma/migrations-v3*/`. The histories of the database
before V3 (`apps/commerce-service/prisma/legacy/`, `apps/*/prisma/migrations/`) are frozen and are never
applied again:

1. Connect to the Mini PC network (Tailscale) and use a local `.env` whose
   `COMMERCE_DATABASE_URL` and `EXPERIENCE_DATABASE_URL` point at the
   server `memora` database with a role that may run DDL on that schema.
2. Check out the release commit, then check what is pending (read-only):

   ```bash
   npm run prisma:commerce:migrate:status
   npm run prisma:experience:migrate:status
   npm run prisma:experience:memory:migrate:status
   ```

3. Take a backup first (`sudo /opt/memora/bin/memora-deploy backup` on the Mini PC).
4. Apply what is pending. The services depend on each other, so the order is fixed: IAM, Experience,
   Commerce, and then the memories, which belong to the rings of Commerce:

   ```bash
   npm run prisma:iam:migrate:deploy
   npm run prisma:experience:migrate:deploy
   npm run prisma:commerce:migrate:deploy
   npm run prisma:experience:memory:migrate:deploy
   ```

5. Run the status commands again: each must print `Database schema is up to date!`.
6. Deploy the release. Migrations must stay backward compatible with the running images, because
   a failed health check rolls back images only, never migrations.

### Release gate (since 2026-12-11)

With `--enable-domain-services`, `memora-deploy deploy` checks this **before any container
change**:

- **Shipped:** the migration names in the pinned `memora-iam-migrate` image, which also carries
  `apps/experience-service/prisma/migrations-v3`, `apps/commerce-service/prisma/migrations-v3` and
  `apps/experience-service/prisma/migrations-v3-memory`.
- **Applied:** the finished, not rolled-back rows of `platform._prisma_migrations`,
  `catalog._prisma_migrations` and `memory._prisma_migrations` in `memora`.

If a shipped migration is not applied, the deploy stops with `pending business migrations` and
lists them. Production keeps running the previous images. Apply them (steps above), then re-run
the deploy job.

A migrate image built before this change has no manifest, so its deploy stops with
`migrate image has no <service> migrations`. After changing the helper, reinstall it on the Mini
PC (`sudo bash deploy/host/install-deploy-helper.sh` from a fresh `deploy/` copy).

Never run `prisma migrate dev` or `prisma migrate reset` against the server database.

## Moving the server to V3 (once)

**Done on 2027-01-01** (`main` `0f1d7a2e`). The steps stay here as a record. The V3 database is named `memora`, like the one
it replaces. The dumps of the old system are in `/opt/memora/backups/postgres-before-v3` and `redis-before-v3`, its helper
in `helper-before-v3`. `memora-operations-service` and its images are removed.

Done on 2026-12-31: the old containers stopped, a backup copied off the server, the old data removed, `memora` made
again with the four V3 migration sets, the IAM seed and the rights of the services.

1. Move the dumps of the old system out of `/opt/memora/backups/postgres`: the names are the same, and the backup
   deletes `memora-*.dump` after 7 days.
2. Reinstall the helper from a `deploy/` copy of the V3 release (`sudo bash deploy/host/install-deploy-helper.sh`).
   From here the helper only deploys V3 releases.
3. Check the rights with `deploy/postgres/proposals/service-roles-review.sql`. After a migration that adds a schema,
   run `service-roles.sql` again.
4. Add what is new in `deploy/secrets/*.env.example` to the settings files. The database name does not change.
5. Look that nothing waits in Redis DB 2, then deploy.

**Going back.** The helper refuses a release from before V3 (no `database=` line in
`/opt/memora/state/current-release`), also after a failed deploy: its database is gone. If the first V3 deploy fails,
correct it and deploy again. Going back to the old system means restoring its backup by hand.

## First data of an empty V3 system (once)

After the deploy, with the services running. The data is in an Excel workbook that is not in the repository.

1. Create the first Admin: `node scripts/data/create-first-admin.mjs --email=... --name="..."`, with
   `IAM_DATABASE_URL` and `FIRST_ADMIN_PASSWORD` in the environment. It refuses when an Admin exists.
2. Check the workbook, nothing is written: `node scripts/data/load-workbook.mjs <file.xlsx>`.
3. Load it from the computer that has the 3D files, with `LOAD_ADMIN_EMAIL` and `LOAD_ADMIN_PASSWORD` in the
   environment: `... <file.xlsx> --apply --api=https://<host>/api/v1 --allow-host=<host>`. It takes about 10 minutes,
   because the Gateway accepts 120 calls a minute on one route.

Only rows with the status "Đã chốt" are loaded, always through the public API. A second run adds what is missing;
values that differ from the workbook are listed and left alone. Passwords of new staff are written to
`MEMORA_Mat_Khau_Nhan_Vien.txt` beside the workbook: hand them over, then delete that file.
For a demo, `LOAD_STAFF_PASSWORD` gives all new staff, never an Admin, the same password instead.

## What it does

1. Preflight (Docker, disk, helper ownership).
2. Backup Postgres (`pg_dump -Fc`, database `memora`) + Redis RDB to `/opt/memora/backups`.
3. GHCR login from host `ghcr.env`.
4. Pull pinned digests (never `latest`).
5. `docker compose … up -d --pull never` on **backend project only**.
6. Wait for container **health**, then Gateway `/health/ready` and IAM `/health/ready`.
7. Record `/opt/memora/state/current-release`.

On application health failure the helper starts the **images** of the last recorded release again. It does **not** reverse migrations.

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
