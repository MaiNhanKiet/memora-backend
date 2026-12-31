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
that contains a new folder under `apps/<service>/prisma/migrations-v3*/`. The histories of the old database
`memora` (`apps/commerce-service/prisma/legacy/`, `apps/*/prisma/migrations/`) are frozen and are never
applied again:

1. Connect to the Mini PC network (Tailscale) and use a local `.env` whose
   `COMMERCE_DATABASE_URL` and `EXPERIENCE_DATABASE_URL` point at the
   server `memora_v3` database with a role that may run DDL on that schema.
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
  `catalog._prisma_migrations` and `memory._prisma_migrations` in `memora_v3`.

If a shipped migration is not applied, the deploy stops with `pending business migrations` and
lists them. Production keeps running the previous images. Apply them (steps above), then re-run
the deploy job.

A migrate image built before this change has no manifest, so its deploy stops with
`migrate image has no <service> migrations`. After changing the helper, reinstall it on the Mini
PC (`sudo bash deploy/host/install-deploy-helper.sh` from a fresh `deploy/` copy).

Never run `prisma migrate dev` or `prisma migrate reset` against the server database.

## Moving the server to V3 (once)

V3 uses a new database, `memora_v3`, beside the old `memora`. **Not done yet.** Nothing here runs by itself,
and a push to `main` before it is finished stops at the checks of the helper, with the old release still running.
The old database is not changed.

1. Reinstall the helper from a `deploy/` copy of the V3 release (`sudo bash deploy/host/install-deploy-helper.sh`).
   From here the helper only deploys V3 releases.
2. Back up: `sudo /opt/memora/bin/memora-deploy backup`. It takes `memora_v3` and, as long as it exists, `memora`.
3. Create the database as `memora`: `CREATE DATABASE memora_v3;`
4. Apply the four migration steps above, in that order, as `memora`, then seed the roles and permissions of IAM
   (`npm run prisma:iam:seed`).
5. Run `deploy/postgres/proposals/service-roles.sql` in `memora_v3`. The roles keep their passwords: they belong
   to the server, their rights to one database. Check with `service-roles-review.sql`.
6. Keep a copy of the settings files, then change the database name to `memora_v3` in `iam.env`, `commerce.env` and
   `experience.env`, and add what is new in `deploy/secrets/*.env.example`.
7. The two systems must not share the queues: stop the old containers before the first V3 deploy, and look that
   nothing waits in Redis DB 2.
8. Deploy.

**Going back.** A release remembers its database (`database=` in `/opt/memora/state/current-release`; no line means
`memora`). The helper does not start a release on the settings of the other database, also not by itself after a
failed deploy. To go back over this change, put the kept settings files back, then run
`memora-deploy restore-current` (the first V3 deploy failed) or `memora-deploy rollback` (it had succeeded). What was
written in `memora_v3` stays there and is not copied to `memora`.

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

## What it does

1. Preflight (Docker, disk, helper ownership).
2. Backup Postgres (`pg_dump -Fc`, `memora_v3` and the old `memora` while it exists) + Redis RDB to `/opt/memora/backups`.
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
4. Type `BOOTSTRAP`, and `MIGRATE` if this is an empty `memora_v3` database.
5. Enable seed/RBAC only for the first empty database.

Live PASS is only after that run is green **and** `/health/ready` succeeds on the Mini PC.
