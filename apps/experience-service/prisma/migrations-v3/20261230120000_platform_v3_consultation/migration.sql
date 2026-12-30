-- MEMORA V3 Platform: chat_messages, knowledge_documents. The tables equal the platform part of
-- MEMORA_V3_SCHEMA.sql; a database built from that file marks this migration as applied instead:
--   prisma migrate resolve --applied 20261230120000_platform_v3_consultation --config apps/experience-service/prisma.config.ts

DO $$
BEGIN
  IF to_regclass('platform.ai_conversations') IS NOT NULL THEN
    RAISE EXCEPTION 'Consultation V3 migration stopped: platform.ai_conversations exists, so this is the old MEMORA database (%). Point EXPERIENCE_DATABASE_URL at the V3 database.', current_database();
  END IF;
  IF to_regclass('iam.users') IS NULL OR to_regclass('platform.assets') IS NULL THEN
    RAISE EXCEPTION 'Consultation V3 migration stopped: iam.users or platform.assets is missing in %. Run the IAM migration and the earlier Experience migrations first.', current_database();
  END IF;
END
$$;

-- A conversation is the rows with one conversation_id. user_id is NULL for a guest who has not
-- proved a phone or email.
CREATE TABLE IF NOT EXISTS platform.chat_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
  user_id         UUID REFERENCES iam.users (id),
  role            TEXT NOT NULL CHECK (role IN ('USER','ASSISTANT')),
  content         TEXT NOT NULL CHECK (content <> ''),
  metadata        JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_conversation_idx ON platform.chat_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS chat_messages_user_idx ON platform.chat_messages (user_id, created_at);

-- lightrag_doc_id is set as long as the index has the document, also when it is INACTIVE.
CREATE TABLE IF NOT EXISTS platform.knowledge_documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title               TEXT NOT NULL,
  asset_id            UUID NOT NULL REFERENCES platform.assets (id),
  status              TEXT NOT NULL DEFAULT 'PROCESSING' CHECK (status IN ('PROCESSING','ACTIVE','FAILED','INACTIVE')),
  lightrag_doc_id     TEXT UNIQUE,
  uploaded_by_user_id UUID NOT NULL REFERENCES iam.users (id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_active_ck CHECK (status <> 'ACTIVE' OR lightrag_doc_id IS NOT NULL)
);
