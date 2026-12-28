-- MEMORA V3 Platform: assets, notifications, audit_events, settings.
-- Runs on a V3 database after the IAM migration (foreign keys to iam.users). The tables equal
-- the platform part of MEMORA_V3_SCHEMA.sql; a database built from that file marks this
-- migration as applied instead:
--   prisma migrate resolve --applied 20261227190000_platform_v3_init --config apps/experience-service/prisma.config.ts
-- chat_messages and knowledge_documents come with their own step.

DO $$
BEGIN
  IF to_regclass('platform.system_configurations') IS NOT NULL THEN
    RAISE EXCEPTION 'Platform V3 migration stopped: platform.system_configurations exists, so this is the old MEMORA database (%). Point EXPERIENCE_DATABASE_URL at the V3 database.', current_database();
  END IF;
  IF to_regclass('iam.users') IS NULL THEN
    RAISE EXCEPTION 'Platform V3 migration stopped: iam.users is missing in %. Run the IAM migration first.', current_database();
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS platform;

CREATE TABLE platform.assets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_type          TEXT NOT NULL CHECK (asset_type IN ('IMAGE','MODEL_3D','AUDIO','FINGERPRINT','ARTWORK','DOCUMENT')),
  storage_key         TEXT NOT NULL UNIQUE,
  file_name           TEXT NOT NULL,
  mime_type           TEXT NOT NULL,
  size_bytes          BIGINT NOT NULL CHECK (size_bytes > 0),
  is_private          BOOLEAN NOT NULL DEFAULT true,
  uploaded_by_user_id UUID REFERENCES iam.users (id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ,
  CONSTRAINT assets_private_ck CHECK (asset_type NOT IN ('AUDIO','FINGERPRINT') OR is_private)
);

CREATE TABLE platform.notifications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES iam.users (id),
  notification_type TEXT NOT NULL,
  title             TEXT NOT NULL,
  body              TEXT NOT NULL,
  link_url          TEXT,
  event_key         TEXT,
  email_status      TEXT NOT NULL DEFAULT 'NONE' CHECK (email_status IN ('NONE','PENDING','SENT','FAILED')),
  read_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, event_key)
);
CREATE INDEX notifications_user_idx ON platform.notifications (user_id, created_at);
CREATE INDEX notifications_email_pending_idx ON platform.notifications (created_at) WHERE email_status = 'PENDING';

CREATE TABLE platform.audit_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES iam.users (id),
  action        TEXT NOT NULL,
  entity_type   TEXT NOT NULL,
  entity_id     UUID,
  changes       JSONB,
  ip_address    INET,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_entity_idx ON platform.audit_events (entity_type, entity_id, created_at);
CREATE INDEX audit_events_actor_idx ON platform.audit_events (actor_user_id, created_at);

CREATE TABLE platform.settings (
  key                TEXT PRIMARY KEY,
  value              JSONB NOT NULL,
  description        TEXT,
  updated_by_user_id UUID REFERENCES iam.users (id),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
