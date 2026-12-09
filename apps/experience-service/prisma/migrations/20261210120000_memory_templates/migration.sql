-- Memory templates (APPROVED 2026-12-09, docs/plans/active/memory-templates.md T1, T2, T6, T9):
-- an Admin-managed catalog of Digital Memory templates and a card-level template reference.
-- A template is a live reference: editing it changes every card that uses it. A template used
-- by a card is never deleted, only set INACTIVE (the FK below is ON DELETE RESTRICT).
-- Additive only: existing cards get template_id NULL (the app shows its default look) and no
-- existing row changes. No seed: Admins create templates in the portal.
--
-- Rollback (manual, forward recovery, only before any client depends on templates):
--   ALTER TABLE memory.memory_cards DROP CONSTRAINT memory_memory_cards_template_id_fk;
--   DROP INDEX memory.memory_memory_cards_template_id_idx;
--   ALTER TABLE memory.memory_cards DROP COLUMN template_id;
--   DROP TABLE memory.memory_templates;
BEGIN;

CREATE TABLE memory.memory_templates (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    sort_order INTEGER NOT NULL DEFAULT 0,
    theme_json JSONB NOT NULL,
    sample_sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    preview_asset_key TEXT,
    background_asset_key TEXT,
    created_by_user_id UUID NOT NULL,
    updated_by_user_id UUID NOT NULL,
    created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT memory_templates_pkey PRIMARY KEY (id),
    CONSTRAINT memory_memory_templates_status_ck CHECK (status IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT memory_memory_templates_sort_order_ck CHECK (sort_order >= 0),
    CONSTRAINT memory_memory_templates_code_ck CHECK (code ~ '^[A-Z0-9_]{2,50}$'),
    CONSTRAINT memory_memory_templates_theme_json_ck CHECK (jsonb_typeof(theme_json) = 'object'),
    CONSTRAINT memory_memory_templates_sample_sections_json_ck CHECK (jsonb_typeof(sample_sections_json) = 'array')
);

-- The code is immutable after creation and unique across ACTIVE and INACTIVE templates.
CREATE UNIQUE INDEX memory_memory_templates_code_uq ON memory.memory_templates (code);

COMMENT ON TABLE memory.memory_templates IS 'Admin-managed Digital Memory templates (theme, sample sections, preview and background images).';
COMMENT ON COLUMN memory.memory_templates.theme_json IS 'Theme: primaryColor, backgroundColor, textColor (#RRGGBB), fontFamily, frameStyle. Validated by experience-service.';
COMMENT ON COLUMN memory.memory_templates.sample_sections_json IS 'Up to 50 sample sections the app pre-fills into an empty card. The backend never creates contents from them.';
COMMENT ON COLUMN memory.memory_templates.preview_asset_key IS 'Object key under memory-templates/ of the preview image.';
COMMENT ON COLUMN memory.memory_templates.background_asset_key IS 'Object key under memory-templates/ of the background image.';

ALTER TABLE memory.memory_cards ADD COLUMN template_id UUID;

ALTER TABLE memory.memory_cards
  ADD CONSTRAINT memory_memory_cards_template_id_fk
  FOREIGN KEY (template_id) REFERENCES memory.memory_templates (id)
  ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE INDEX memory_memory_cards_template_id_idx ON memory.memory_cards (template_id);

COMMENT ON COLUMN memory.memory_cards.template_id IS 'Template chosen by the owner; NULL means the default look. Changing it never touches memory_contents.';

COMMIT;
