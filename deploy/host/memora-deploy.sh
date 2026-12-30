#!/usr/bin/env bash
set -euo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ "$HERE" == "/opt/memora/bin" ]]; then
  export MEMORA_ROOT=/opt/memora
fi
if [[ -f /opt/memora/lib/lib.sh ]]; then
  # shellcheck disable=SC1091
  source /opt/memora/lib/lib.sh
elif [[ -f "${HERE}/../scripts/lib.sh" ]]; then
  # shellcheck disable=SC1091
  source "${HERE}/../scripts/lib.sh"
else
  echo "FAIL: cannot find lib.sh" >&2
  exit 1
fi

COMMAND="${1:-}"
shift || true

usage() {
  cat <<'EOF'
memora-deploy <command> [options]

Commands:
  preflight
  provision-secrets
  bootstrap-infra
  migrate --release-sha SHA --migrate-digest DIGEST
  seed --release-sha SHA --migrate-digest DIGEST
  pull --gateway-digest D --iam-digest D --migrate-digest D
  deploy-backend --release-sha SHA --gateway-digest D --iam-digest D --migrate-digest D
  health-check
  backup
  rollback          (release before the last recorded one)
  restore-current   (last recorded release again, after a failed deploy)
  bootstrap   (infra + optional migrate/seed + backend)
  deploy      (backup + optional migrate + backend + health)
  deploy --enable-domain-services   (also starts commerce/experience after a read-only PostgreSQL grant check)
EOF
}

parse_opts() {
  RELEASE_SHA=""
  GATEWAY_DIGEST=""
  IAM_DIGEST=""
  MIGRATE_DIGEST=""
  CONFIRM_BOOTSTRAP=""
  CONFIRM_MIGRATE=""
  RUN_MIGRATE=0
  RUN_SEED=0
  FROM_SHA_TAGS=0
  ENABLE_DOMAIN_SERVICES=0
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --release-sha|--gateway-digest|--iam-digest|--migrate-digest|--confirm-bootstrap|--confirm-migrate)
        [[ $# -ge 2 ]] || die "missing value for $1"
        [[ "$2" != -* ]] || die "invalid value for $1"
        case "$1" in
          --release-sha) RELEASE_SHA="$2" ;;
          --gateway-digest) GATEWAY_DIGEST="$2" ;;
          --iam-digest) IAM_DIGEST="$2" ;;
          --migrate-digest) MIGRATE_DIGEST="$2" ;;
          --confirm-bootstrap) CONFIRM_BOOTSTRAP="$2" ;;
          --confirm-migrate) CONFIRM_MIGRATE="$2" ;;
        esac
        shift 2
        ;;
      --from-sha-tags) FROM_SHA_TAGS=1; shift ;;
      --enable-domain-services) ENABLE_DOMAIN_SERVICES=1; shift ;;
      --run-migrate) RUN_MIGRATE=1; shift ;;
      --run-seed) RUN_SEED=1; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown argument $1" ;;
    esac
  done
}

cmd_preflight() {
  command -v docker >/dev/null || die "docker not installed"
  docker info >/dev/null 2>&1 || die "docker daemon not reachable"
  docker compose version >/dev/null || die "docker compose plugin missing"
  [[ "$(uname -m)" == "x86_64" ]] || die "host architecture must be x86_64"
  local avail_kb
  avail_kb="$(df -Pk "${MEMORA_ROOT}" 2>/dev/null | awk 'NR==2 {print $4}')"
  if [[ -n "${avail_kb}" && "${avail_kb}" -lt 2097152 ]]; then
    die "less than 2GiB free on ${MEMORA_ROOT}"
  fi
  [[ -x /opt/memora/bin/memora-deploy ]] || die "helper binary missing; run install-deploy-helper.sh as admin"
  local owner
  owner="$(stat -c '%U:%G %a' /opt/memora/bin/memora-deploy 2>/dev/null || true)"
  log "helper ${owner}"
  log "docker $(docker version --format '{{.Server.Version}}')"
  log "compose $(docker compose version --short)"
  log "preflight ok"
}

cmd_provision_secrets() {
  ensure_dirs
  if [[ ! -f "${MEMORA_SECRETS_DIR}/infra.env" ]]; then
    local pg_pass redis_pass
    pg_pass="$(random_secret)"
    redis_pass="$(random_secret)"
    cat > "${MEMORA_SECRETS_DIR}/infra.env" <<EOF
POSTGRES_USER=memora
POSTGRES_PASSWORD=${pg_pass}
POSTGRES_DB=${MEMORA_DATABASE}
REDIS_PASSWORD=${redis_pass}
GARAGE_RPC_SECRET=$(random_hex 32)
GARAGE_ADMIN_TOKEN=$(random_hex 32)
GARAGE_ACCESS_KEY_ID=GK$(random_hex 12)
GARAGE_SECRET_ACCESS_KEY=$(random_hex 32)
GARAGE_BUCKET=memora-personalization
MQTT_OPERATIONS_PASSWORD=$(random_hex 24)
MQTT_DEVICE_USERS=
EOF
    chmod 600 "${MEMORA_SECRETS_DIR}/infra.env"
    log "wrote infra.env (generated once)"
  else
    log "infra.env exists; not overwritten"
  fi

  load_env_file "${MEMORA_SECRETS_DIR}/infra.env"
  [[ ${#REDIS_PASSWORD} -ge 16 ]] || die "REDIS_PASSWORD must be at least 16 characters"
  if [[ -z "${GARAGE_RPC_SECRET:-}" || -z "${GARAGE_ACCESS_KEY_ID:-}" || -z "${GARAGE_SECRET_ACCESS_KEY:-}" ]]; then
    err "WARN: infra.env has no GARAGE_* values; memora-garage cannot start. See deploy/infra/.env.example."
  fi
  if [[ ${#MQTT_OPERATIONS_PASSWORD} -lt 16 ]]; then
    err "WARN: infra.env has no MQTT_OPERATIONS_PASSWORD (>=16 chars); memora-mosquitto cannot start. See deploy/infra/.env.example."
  fi

  if [[ ! -f "${MEMORA_SECRETS_DIR}/iam.env" ]]; then
    die "create ${MEMORA_SECRETS_DIR}/iam.env from iam.env.example (JWT/peppers/email URL required)"
  fi
  if [[ ! -f "${MEMORA_SECRETS_DIR}/gateway.env" ]]; then
    die "create ${MEMORA_SECRETS_DIR}/gateway.env from gateway.env.example"
  fi
  if [[ ! -f "${MEMORA_SECRETS_DIR}/ghcr.env" ]]; then
    die "create ${MEMORA_SECRETS_DIR}/ghcr.env with read:packages token"
  fi
}

cmd_bootstrap_infra() {
  ensure_dirs
  cmd_provision_secrets
  legacy_volume_collision
  assert_managed_or_absent memora-postgres infra
  assert_managed_or_absent memora-redis infra
  assert_managed_or_absent memora-redis-cache infra
  assert_managed_or_absent memora-cloudflared infra
  assert_managed_or_absent memora-garage infra
  assert_managed_or_absent memora-mosquitto infra
  export MEMORA_SECRETS_DIR
  load_env_file "${MEMORA_SECRETS_DIR}/infra.env"
  compose_infra up -d --no-recreate
  wait_healthy memora-postgres
  wait_healthy memora-redis
  wait_healthy memora-redis-cache
  if [[ -n "${GARAGE_RPC_SECRET:-}" ]]; then
    wait_healthy memora-garage
  fi
  if [[ ${#MQTT_OPERATIONS_PASSWORD} -ge 16 ]]; then
    wait_healthy memora-mosquitto
  fi
  touch "${MEMORA_STATE_DIR}/infra-ready"
  log "infra ready"
}

run_migrate_container() {
  local entrypoint="$1"
  shift
  [[ "$entrypoint" == "npx" ]] || die "migrate entrypoint must be npx"
  load_env_file "${RELEASE_ENV}"
  load_env_file "${MEMORA_SECRETS_DIR}/iam.env"
  [[ "${MIGRATE_IMAGE:-}" == ghcr.io/mainhankiet/memora-iam-migrate@sha256:* ]] || die "MIGRATE_IMAGE is not a pinned GHCR digest"
  docker run --rm \
    --network "${MEMORA_NETWORK}" \
    --env-file "${MEMORA_SECRETS_DIR}/iam.env" \
    -e NODE_ENV=production \
    --entrypoint npx \
    "${MIGRATE_IMAGE}" \
    "$@"
}

cmd_migrate() {
  [[ -f "${MEMORA_STATE_DIR}/infra-ready" ]] || die "infra not bootstrapped"
  run_migrate_container npx prisma migrate deploy --config apps/iam-service/prisma.config.ts
  log "prisma migrate deploy finished"
}

cmd_seed() {
  run_migrate_container npx tsx apps/iam-service/prisma/seed.ts
  log "iam seed finished"
}

cmd_pull() {
  ghcr_login
  load_env_file "${RELEASE_ENV}"
  docker pull "${GATEWAY_IMAGE}" || die "failed to pull gateway image"
  docker pull "${IAM_IMAGE}" || die "failed to pull iam image"
  docker pull "${MIGRATE_IMAGE}" || die "failed to pull migrate image"
  if [[ "${MEMORA_DOMAIN_SERVICES:-0}" == "1" ]]; then
    [[ -n "${COMMERCE_IMAGE:-}" && -n "${EXPERIENCE_IMAGE:-}" ]] || die "domain image refs missing from release.env"
    docker pull "${COMMERCE_IMAGE}" || die "failed to pull commerce image"
    docker pull "${EXPERIENCE_IMAGE}" || die "failed to pull experience image"
  fi
  docker image inspect "${GATEWAY_IMAGE}" >/dev/null || die "gateway image is not present after pull"
  docker image inspect "${IAM_IMAGE}" >/dev/null || die "iam image is not present after pull"
  docker image inspect "${MIGRATE_IMAGE}" >/dev/null || die "migrate image is not present after pull"
  if [[ "${MEMORA_DOMAIN_SERVICES:-0}" == "1" ]]; then
    docker image inspect "${COMMERCE_IMAGE}" >/dev/null || die "commerce image is not present after pull"
    docker image inspect "${EXPERIENCE_IMAGE}" >/dev/null || die "experience image is not present after pull"
    log "pulled gateway/iam/migrate/commerce/experience images"
    return 0
  fi
  log "pulled gateway/iam/migrate images"
}

cmd_deploy_backend() {
  [[ -f "${MEMORA_STATE_DIR}/infra-ready" ]] || die "infra not bootstrapped"
  assert_managed_or_absent memora-api-gateway backend
  assert_managed_or_absent memora-iam-service backend
  if [[ "${MEMORA_DOMAIN_SERVICES:-0}" == "1" ]]; then
    local name
    for name in "${DOMAIN_CONTAINERS[@]}"; do
      assert_managed_or_absent "$name" backend
    done
  fi
  export MEMORA_SECRETS_DIR
  compose_backend up -d --pull never || die "backend compose up failed"
  wait_healthy memora-iam-service 48
  wait_healthy memora-api-gateway 36
  if [[ "${MEMORA_DOMAIN_SERVICES:-0}" == "1" ]]; then
    wait_healthy memora-commerce-service 48
    wait_healthy memora-experience-service 48
  fi
  cmd_health_check
}

cmd_health_check() {
  docker exec memora-iam-service node -e "fetch('http://127.0.0.1:5051/health/ready').then(async(r)=>{const t=await r.text(); if(!r.ok){console.error(t); process.exit(1)} console.log(t)})"
  docker exec memora-api-gateway node -e "fetch('http://127.0.0.1:3000/health/ready').then(async(r)=>{const t=await r.text(); if(!r.ok){console.error(t); process.exit(1)} console.log(t)})"
  if [[ "${MEMORA_DOMAIN_SERVICES:-0}" == "1" ]]; then
    docker exec memora-commerce-service node -e "fetch('http://127.0.0.1:5052/health/ready').then(async(r)=>{const t=await r.text(); if(!r.ok){console.error(t); process.exit(1)} console.log(t)})"
    docker exec memora-experience-service node -e "fetch('http://127.0.0.1:5054/health/ready').then(async(r)=>{const t=await r.text(); if(!r.ok){console.error(t); process.exit(1)} console.log(t)})"
  fi
  log "health checks passed"
}

backup_database() {
  local database="$1"
  local stamp="$2"
  local pg_file="${MEMORA_BACKUP_DIR}/postgres/${database}-${stamp}.dump"
  docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" memora-postgres \
    pg_dump -U "${POSTGRES_USER}" -d "${database}" -Fc -f "/tmp/${database}.dump"
  docker cp "memora-postgres:/tmp/${database}.dump" "${pg_file}"
  docker exec memora-postgres rm -f "/tmp/${database}.dump"
  chmod 600 "${pg_file}"
  docker run --rm -v "${pg_file}:/backup.dump:ro" postgres:17-alpine \
    pg_restore --list /backup.dump >/dev/null
  find "${MEMORA_BACKUP_DIR}/postgres" -name "${database}-*.dump" -mtime "+${BACKUP_RETAIN_DAYS}" -delete
}

cmd_backup() {
  [[ -f "${MEMORA_STATE_DIR}/infra-ready" ]] || die "infra not bootstrapped"
  load_env_file "${MEMORA_SECRETS_DIR}/infra.env"
  local stamp databases database found=0
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  databases="$(docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" memora-postgres \
    psql -X -q -At -U "${POSTGRES_USER}" -d postgres -c 'SELECT datname FROM pg_database')" \
    || die "cannot list the databases of memora-postgres"
  for database in "${MEMORA_DATABASE}" "${OLD_DATABASE}"; do
    grep -qx "${database}" <<<"${databases}" || continue
    backup_database "${database}" "${stamp}"
    found=1
  done
  [[ "$found" == "1" ]] || die "memora-postgres has neither ${MEMORA_DATABASE} nor ${OLD_DATABASE}; nothing was backed up"
  docker exec memora-redis redis-cli -a "${REDIS_PASSWORD}" --no-auth-warning BGSAVE >/dev/null
  sleep 2
  docker cp memora-redis:/data/dump.rdb "${MEMORA_BACKUP_DIR}/redis/memora-${stamp}.rdb"
  chmod 600 "${MEMORA_BACKUP_DIR}/redis/memora-${stamp}.rdb"
  find "${MEMORA_BACKUP_DIR}/redis" -name 'memora-*.rdb' -mtime "+${BACKUP_RETAIN_DAYS}" -delete
  log "backup ${stamp} written"
}

stop_domain_services_if_present() {
  local name
  for name in "${DOMAIN_CONTAINERS[@]}"; do
    if ! container_exists "$name"; then
      continue
    fi
    assert_managed_or_absent "$name" backend
    docker stop "$name" >/dev/null
    docker rm "$name" >/dev/null
    log "stopped ${name}; persistent volumes were not removed"
  done
}

restore_recorded_release() {
  local file="$1"
  local backup status
  # A release recorded before V3 has no database line.
  local database="${OLD_DATABASE}"
  [[ -f "$file" ]] || die "recorded release ${file} is missing"
  # shellcheck disable=SC1090
  source "$file"
  validate_sha "${sha}"
  validate_digest "${gateway}" gateway
  validate_digest "${iam}" iam
  validate_digest "${migrate}" migrate
  if [[ "${domain_services:-0}" == "1" ]]; then
    validate_digest "${commerce}" commerce
    validate_digest "${experience}" experience
  fi
  if ! (MEMORA_DOMAIN_SERVICES="${domain_services:-0}"; assert_secrets_database "$database"); then
    die "release ${sha} was not started: it works on database '${database}'. Put the settings files of that database back in ${MEMORA_SECRETS_DIR}, then run restore-current (last recorded release) or rollback (the one before it). No container was changed by this step."
  fi
  backup="$(mktemp)"
  if [[ -f "${RELEASE_ENV}" ]]; then
    cp -a "${RELEASE_ENV}" "$backup"
  fi
  if [[ "${domain_services:-0}" == "1" ]]; then
    export MEMORA_DOMAIN_SERVICES=1
    write_release_env "${sha}" "${gateway}" "${iam}" "${migrate}" "${commerce}" "${experience}"
  else
    export MEMORA_DOMAIN_SERVICES=0
    write_release_env "${sha}" "${gateway}" "${iam}" "${migrate}"
  fi
  # Pull, recreate, and health must all finish before this release is recorded
  # as restored. A failure reverts release.env and does not claim recovery.
  set +e
  (
    set -e
    cmd_pull
    compose_backend up -d --pull never || die "backend compose up failed"
    wait_healthy memora-iam-service 48
    wait_healthy memora-api-gateway 36
    if [[ "${MEMORA_DOMAIN_SERVICES}" == "1" ]]; then
      wait_healthy memora-commerce-service 48
      wait_healthy memora-experience-service 48
    else
      stop_domain_services_if_present
    fi
    cmd_health_check
  )
  status=$?
  set -e
  if [[ "$status" -ne 0 ]]; then
    if [[ -s "$backup" ]]; then
      cp -a "$backup" "${RELEASE_ENV}"
      chmod 600 "${RELEASE_ENV}"
    fi
    rm -f "$backup"
    die "restore did not finish; release.env was reverted. Containers were not verified and this release was not restored. Persistent volumes and database infrastructure were not changed."
  fi
  rm -f "$backup"
  log "restored sha=${sha} domain_services=${domain_services:-0}"
}

cmd_rollback() {
  [[ -f "${MEMORA_STATE_DIR}/previous-release" ]] || die "no previous release recorded"
  restore_recorded_release "${MEMORA_STATE_DIR}/previous-release"
}

deploy_backend_or_restore() {
  # A failing command inside `if ! ( ... )` does not trip set -e, so pull and
  # health failures would be ignored. Run the attempt as its own subshell.
  set +e
  (
    set -e
    cmd_pull
    if [[ "${CONFIRM_MIGRATE:-}" == "MIGRATE" ]]; then
      cmd_migrate
    fi
    cmd_deploy_backend
  )
  local status=$?
  set -e
  if [[ "$status" -ne 0 ]]; then
    err "deploy failed; restoring last recorded release"
    [[ -f "${MEMORA_STATE_DIR}/current-release" ]] || die "deploy failed and no recorded release to restore"
    restore_recorded_release "${MEMORA_STATE_DIR}/current-release"
    die "deploy failed; restored the last recorded release"
  fi
}

cmd_bootstrap() {
  parse_opts "$@"
  [[ "${CONFIRM_BOOTSTRAP}" == "BOOTSTRAP" ]] || die "bootstrap requires --confirm-bootstrap BOOTSTRAP"
  validate_sha "${RELEASE_SHA}"
  if [[ "${FROM_SHA_TAGS}" -eq 1 ]]; then
    resolve_digests_from_sha_tags
  else
    validate_digest "${GATEWAY_DIGEST}" gateway
    validate_digest "${IAM_DIGEST}" iam
    validate_digest "${MIGRATE_DIGEST}" migrate
  fi
  cmd_preflight
  write_release_env "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}"
  cmd_bootstrap_infra
  cmd_pull
  if [[ "${CONFIRM_MIGRATE}" == "MIGRATE" || "${RUN_MIGRATE}" -eq 1 ]]; then
    cmd_migrate
  else
    log "skip migrate (no --confirm-migrate MIGRATE)"
  fi
  if [[ "${RUN_SEED}" -eq 1 ]]; then
    cmd_seed
  fi
  cmd_deploy_backend
  record_release "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}" bootstrap
  touch "${MEMORA_STATE_DIR}/bootstrap-complete"
  log "bootstrap complete"
}

resolve_digests_from_sha_tags() {
  validate_sha "${RELEASE_SHA}"
  ghcr_login
  GATEWAY_DIGEST="$(image_digest_after_pull "ghcr.io/mainhankiet/memora-api-gateway:${RELEASE_SHA}" gateway)"
  IAM_DIGEST="$(image_digest_after_pull "ghcr.io/mainhankiet/memora-iam-service:${RELEASE_SHA}" iam)"
  MIGRATE_DIGEST="$(image_digest_after_pull "ghcr.io/mainhankiet/memora-iam-migrate:${RELEASE_SHA}" migrate)"
  if [[ "${MEMORA_DOMAIN_SERVICES:-0}" == "1" ]]; then
    COMMERCE_DIGEST="$(image_digest_after_pull "ghcr.io/mainhankiet/memora-commerce-service:${RELEASE_SHA}" commerce)"
    EXPERIENCE_DIGEST="$(image_digest_after_pull "ghcr.io/mainhankiet/memora-experience-service:${RELEASE_SHA}" experience)"
  fi
}

preflight_domain_services() {
  local file
  for file in commerce.env experience.env; do
    [[ -f "${MEMORA_SECRETS_DIR}/${file}" ]] || die "missing ${MEMORA_SECRETS_DIR}/${file}"
  done
  load_env_file "${MEMORA_SECRETS_DIR}/commerce.env"
  load_env_file "${MEMORA_SECRETS_DIR}/experience.env"
  assert_domain_database_url "${COMMERCE_DATABASE_URL}" commerce_app commerce
  assert_domain_database_url "${EXPERIENCE_DATABASE_URL}" experience_app experience
  verify_domain_grants || die "BLOCKER: domain services stay disabled. PostgreSQL roles, schema privileges, and schema presence did not verify. Apply deploy/postgres/proposals/service-roles.sql, set the *_app passwords, and check with service-roles-review.sql."
  log "domain service PostgreSQL roles and grants verified"
}

# Read-only check, run as the bootstrap superuser inside memora-postgres.
# Passes only when every *_app role exists, is not a superuser, can log in, has a
# password, has DML on every table of its own schemas, and every schema exists.
# Outside its own schemas a role has only what V3 needs there: Commerce reads the people
# (never password_hash or google_sub) and the files, and reads and adds audit events.
verify_domain_grants() {
  local problems
  problems="$(docker exec -i -e MEMORA_DATABASE="${MEMORA_DATABASE}" memora-postgres sh -c 'psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$MEMORA_DATABASE"' 2>/dev/null <<'SQL'
BEGIN TRANSACTION READ ONLY;
WITH svc(service, role_name, schemas) AS (VALUES
  ('commerce', 'commerce_app', ARRAY['catalog','pricing','inventory','design','ordering','personalization','production','fulfillment','after_sales']),
  ('experience', 'experience_app', ARRAY['memory','platform'])
),
schema_owner(schema_name, service) AS (
  SELECT 'iam', 'iam' UNION ALL
  SELECT unnest(schemas), service FROM svc
),
outside(role_name, table_name, privilege) AS (VALUES
  ('commerce_app', 'platform.assets', 'SELECT'),
  ('commerce_app', 'platform.audit_events', 'SELECT'),
  ('commerce_app', 'platform.audit_events', 'INSERT')
),
privileges(privilege) AS (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')),
problems AS (
  SELECT 1 FROM svc LEFT JOIN pg_authid a ON a.rolname = svc.role_name
  WHERE a.oid IS NULL OR a.rolsuper OR NOT a.rolcanlogin OR a.rolpassword IS NULL
  UNION ALL
  SELECT 1 FROM schema_owner WHERE schema_name NOT IN (SELECT nspname FROM pg_namespace)
  UNION ALL
  SELECT 1 FROM svc JOIN pg_roles r ON r.rolname = svc.role_name
  CROSS JOIN schema_owner so JOIN pg_namespace n ON n.nspname = so.schema_name
  WHERE has_schema_privilege(svc.role_name, so.schema_name, 'USAGE')
    <> (so.service = svc.service OR (svc.service = 'commerce' AND so.schema_name IN ('iam', 'platform')))
  UNION ALL
  SELECT 1 FROM svc JOIN pg_roles r ON r.rolname = svc.role_name
  JOIN pg_class c ON c.relkind IN ('r', 'p')
  JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = ANY (svc.schemas)
  WHERE NOT (has_table_privilege(svc.role_name, c.oid, 'SELECT')
    AND has_table_privilege(svc.role_name, c.oid, 'INSERT')
    AND has_table_privilege(svc.role_name, c.oid, 'UPDATE')
    AND has_table_privilege(svc.role_name, c.oid, 'DELETE'))
  UNION ALL
  SELECT 1 FROM svc JOIN pg_roles r ON r.rolname = svc.role_name
  JOIN pg_class c ON c.relkind IN ('r', 'p')
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN schema_owner so ON so.schema_name = n.nspname AND so.service <> svc.service
  CROSS JOIN privileges p
  WHERE has_table_privilege(svc.role_name, c.oid, p.privilege) <> EXISTS (
    SELECT 1 FROM outside o WHERE o.role_name = svc.role_name
      AND o.table_name = n.nspname || '.' || c.relname AND o.privilege = p.privilege)
  UNION ALL
  SELECT 1 FROM svc JOIN pg_roles r ON r.rolname = svc.role_name
  JOIN pg_class c ON c.relkind IN ('r', 'p')
  JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'iam'
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  CROSS JOIN LATERAL (SELECT svc.service = 'commerce' AND c.relname = 'users' AS people) x
  WHERE CASE WHEN x.people AND a.attname IN ('id', 'full_name', 'account_type', 'email', 'phone')
    THEN NOT has_column_privilege(svc.role_name, c.oid, a.attnum, 'SELECT')
    ELSE has_column_privilege(svc.role_name, c.oid, a.attnum, 'SELECT')
      AND NOT (x.people AND a.attname NOT IN ('password_hash', 'google_sub')) END
)
SELECT count(*) FROM problems;
ROLLBACK;
SQL
)" || return 1
  [[ "${problems}" == "0" ]] || { err "domain grant check found ${problems:-unknown} problem(s)"; return 1; }
}

# Release gate (2026-12-11): the deploy runs only IAM migrations. Commerce and Experience
# migrations are applied separately, so before any container changes every migration
# shipped in this release must already be applied (finished, not rolled back). The migration
# names come from the pinned migrate image; the applied ones from the _prisma_migrations table
# of each migration set (Experience has two: before and after Commerce). Read-only.
verify_business_migrations() {
  local migrate_image="ghcr.io/mainhankiet/memora-iam-migrate@${MIGRATE_DIGEST}"
  local pending="" entry service path schema shipped applied missing
  for entry in \
    experience:experience-service/prisma/migrations-v3:platform \
    commerce:commerce-service/prisma/migrations-v3:catalog \
    experience-memory:experience-service/prisma/migrations-v3-memory:memory; do
    IFS=: read -r service path schema <<<"${entry}"
    shipped="$(docker run --rm --entrypoint sh "${migrate_image}" -c \
      "ls -1 apps/${path}" 2>/dev/null | grep -v '\.toml$' | sort)" \
      || die "migrate image has no ${service} migrations; rebuild it with the migration manifest"
    [[ -n "${shipped}" ]] || die "migrate image lists no ${service} migrations"
    applied="$(docker exec -i -e MEMORA_DATABASE="${MEMORA_DATABASE}" memora-postgres sh -c 'psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$MEMORA_DATABASE"' 2>/dev/null <<SQL | sort
SELECT migration_name FROM ${schema}._prisma_migrations
WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;
SQL
)" || die "cannot read ${schema}._prisma_migrations"
    missing="$(comm -23 <(printf '%s\n' "${shipped}") <(printf '%s\n' "${applied}"))"
    if [[ -n "${missing}" ]]; then
      pending+="${service}: $(printf '%s' "${missing}" | tr '\n' ' ')"$'\n'
    fi
  done
  if [[ -n "${pending}" ]]; then
    err "pending business migrations (apply them before this release):"
    printf '%s' "${pending}" >&2
    die "deploy stopped before any container change: business migrations are not applied"
  fi
  log "business migrations applied (commerce, experience)"
}

cmd_deploy() {
  parse_opts "$@"
  validate_sha "${RELEASE_SHA}"
  export MEMORA_DOMAIN_SERVICES=0
  if [[ "${ENABLE_DOMAIN_SERVICES}" -eq 1 ]]; then
    preflight_domain_services
    export MEMORA_DOMAIN_SERVICES=1
  fi
  assert_secrets_database "${MEMORA_DATABASE}"
  if [[ "${FROM_SHA_TAGS}" -eq 1 ]]; then
    resolve_digests_from_sha_tags
  else
    validate_digest "${GATEWAY_DIGEST}" gateway
    validate_digest "${IAM_DIGEST}" iam
    validate_digest "${MIGRATE_DIGEST}" migrate
    if [[ "${MEMORA_DOMAIN_SERVICES}" == "1" ]]; then
      validate_digest "${COMMERCE_DIGEST:-}" commerce
      validate_digest "${EXPERIENCE_DIGEST:-}" experience
    fi
  fi
  [[ -f "${MEMORA_STATE_DIR}/bootstrap-complete" ]] || die "bootstrap not complete; run Bootstrap Mini PC once"
  cmd_preflight
  if [[ "${MEMORA_DOMAIN_SERVICES}" == "1" ]]; then
    verify_business_migrations
  fi
  cmd_backup
  if [[ "${MEMORA_DOMAIN_SERVICES}" == "1" ]]; then
    write_release_env "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}" "${COMMERCE_DIGEST}" "${EXPERIENCE_DIGEST}"
  else
    write_release_env "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}"
  fi
  deploy_backend_or_restore
  if [[ "${MEMORA_DOMAIN_SERVICES}" == "1" ]]; then
    record_release "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}" deploy "${COMMERCE_DIGEST}" "${EXPERIENCE_DIGEST}"
  else
    record_release "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}" deploy
  fi
  log "deploy complete"
}

if [[ "${MEMORA_DEPLOY_SOURCE_ONLY:-}" == "1" ]]; then
  return 0
fi

require_root

case "${COMMAND}" in
  preflight) cmd_preflight ;;
  provision-secrets) cmd_provision_secrets ;;
  bootstrap-infra) cmd_bootstrap_infra ;;
  migrate) parse_opts "$@"; validate_digest "${MIGRATE_DIGEST}" migrate; [[ -f "${RELEASE_ENV}" ]] || die "release.env missing"; cmd_migrate ;;
  seed) parse_opts "$@"; cmd_seed ;;
  pull) parse_opts "$@"; validate_digest "${GATEWAY_DIGEST}" gateway; validate_digest "${IAM_DIGEST}" iam; validate_digest "${MIGRATE_DIGEST}" migrate; write_release_env "${RELEASE_SHA:-unspecified}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}"; cmd_pull ;;
  deploy-backend) parse_opts "$@"; validate_sha "${RELEASE_SHA}"; validate_digest "${GATEWAY_DIGEST}" gateway; validate_digest "${IAM_DIGEST}" iam; validate_digest "${MIGRATE_DIGEST}" migrate; write_release_env "${RELEASE_SHA}" "${GATEWAY_DIGEST}" "${IAM_DIGEST}" "${MIGRATE_DIGEST}"; cmd_deploy_backend ;;
  health-check) cmd_health_check ;;
  backup) cmd_backup ;;
  rollback) cmd_rollback ;;
  restore-current) restore_recorded_release "${MEMORA_STATE_DIR}/current-release" ;;
  bootstrap) cmd_bootstrap "$@" ;;
  deploy) cmd_deploy "$@" ;;
  ""|-h|--help) usage ;;
  *) die "unknown command ${COMMAND}" ;;
esac
