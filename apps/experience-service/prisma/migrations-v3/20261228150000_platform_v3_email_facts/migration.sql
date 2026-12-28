-- The two facts (label and value) that a notification email shows large. Same column as
-- MEMORA_V3_SCHEMA.sql of 28/12/2026; safe to run on a database that already has it.
ALTER TABLE platform.notifications ADD COLUMN IF NOT EXISTS email_facts JSONB;
