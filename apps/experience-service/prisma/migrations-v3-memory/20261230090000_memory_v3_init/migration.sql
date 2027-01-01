-- MEMORA V3 Memory: memory_templates, memories. Runs after the IAM, Experience and Commerce migrations
-- (foreign keys to platform.assets and ordering.ring_items), so it has a folder and a history of its own.
-- The tables equal MEMORA_V3_SCHEMA.sql. A database built from that file marks this migration as applied:
--   prisma migrate resolve --applied 20261230090000_memory_v3_init --config apps/experience-service/prisma.memory.config.ts

DO $$
BEGIN
  IF to_regclass('memory.memory_cards') IS NOT NULL THEN
    RAISE EXCEPTION 'Memory V3 migration stopped: memory.memory_cards exists, so this is the old MEMORA database (%). Point EXPERIENCE_DATABASE_URL at the V3 database.', current_database();
  END IF;
  IF to_regclass('platform.assets') IS NULL OR to_regclass('ordering.ring_items') IS NULL THEN
    RAISE EXCEPTION 'Memory V3 migration stopped: platform.assets or ordering.ring_items is missing in %. Run the Experience and Commerce migrations first.', current_database();
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS memory;

CREATE TABLE IF NOT EXISTS memory.memory_templates (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL CHECK (name <> ''),
  preview_asset_id UUID REFERENCES platform.assets (id),
  config           JSONB NOT NULL CHECK (coalesce(jsonb_typeof(config->'slots'), '') = 'array'),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memory.memories (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_item_id       UUID NOT NULL UNIQUE REFERENCES ordering.ring_items (id),
  memory_template_id UUID REFERENCES memory.memory_templates (id),
  content            JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(content) = 'object'),
  status             TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','DISABLED')),
  pin_hash           TEXT,
  activated_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT memories_status_ck CHECK (
    (status <> 'DRAFT' OR (activated_at IS NULL AND pin_hash IS NULL))
    AND (status <> 'ACTIVE' OR activated_at IS NOT NULL)),
  CONSTRAINT memories_content_ck CHECK (content = '{}'::JSONB OR memory_template_id IS NOT NULL)
);
