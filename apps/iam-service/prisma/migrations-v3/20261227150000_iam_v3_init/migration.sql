-- MEMORA V3 IAM: users, roles, permissions, user_roles, role_permissions.
-- Runs on an empty V3 database only. The tables equal the iam part of MEMORA_V3_SCHEMA.sql;
-- a database built from that file marks this migration as applied instead:
--   prisma migrate resolve --applied 20261227150000_iam_v3_init --config apps/iam-service/prisma.config.ts
-- updated_at is maintained by Prisma, not by a trigger.

DO $$
BEGIN
  IF to_regclass('iam.customer_identities') IS NOT NULL THEN
    RAISE EXCEPTION 'IAM V3 migration stopped: iam.customer_identities exists, so this is the old MEMORA database (%). Point IAM_DATABASE_URL at the V3 database.', current_database();
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS iam;

CREATE TABLE iam.users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name         TEXT NOT NULL CHECK (full_name <> ''),
  account_type      TEXT NOT NULL CHECK (account_type IN ('GUEST','REGISTERED')),
  email             TEXT,
  phone             TEXT,
  password_hash     TEXT,
  google_sub        TEXT UNIQUE,
  email_verified_at TIMESTAMPTZ,
  phone_verified_at TIMESTAMPTZ,
  status            TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','LOCKED')),
  terms_version     TEXT,
  terms_accepted_at TIMESTAMPTZ,
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_auth_ck CHECK (
    CASE account_type
      WHEN 'GUEST' THEN password_hash IS NULL AND google_sub IS NULL AND phone_verified_at IS NOT NULL
      ELSE num_nonnulls(password_hash, google_sub) >= 1
    END),
  CONSTRAINT users_verified_ck CHECK (
    (email_verified_at IS NULL OR email IS NOT NULL) AND (phone_verified_at IS NULL OR phone IS NOT NULL)),
  CONSTRAINT users_terms_ck CHECK ((terms_version IS NULL) = (terms_accepted_at IS NULL))
);
CREATE UNIQUE INDEX users_email_verified_uq ON iam.users (lower(email)) WHERE email_verified_at IS NOT NULL;
CREATE UNIQUE INDEX users_phone_verified_uq ON iam.users (phone) WHERE phone_verified_at IS NOT NULL;

CREATE TABLE iam.roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL CHECK (name <> ''),
  description TEXT
);

CREATE TABLE iam.permissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  description TEXT
);

CREATE TABLE iam.user_roles (
  user_id UUID NOT NULL REFERENCES iam.users (id),
  role_id UUID NOT NULL REFERENCES iam.roles (id),
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX user_roles_role_idx ON iam.user_roles (role_id);

CREATE TABLE iam.role_permissions (
  role_id       UUID NOT NULL REFERENCES iam.roles (id),
  permission_id UUID NOT NULL REFERENCES iam.permissions (id),
  PRIMARY KEY (role_id, permission_id)
);
CREATE INDEX role_permissions_permission_idx ON iam.role_permissions (permission_id);
