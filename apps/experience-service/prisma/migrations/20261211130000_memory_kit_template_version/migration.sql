-- Memory kit templates, plan B (APPROVED 2026-12-10, docs/plans/active/memory-kit-templates.md MK-01).
-- Additive only.
--
-- * memory_templates.kit_template_id: id of the template in the MEMORA Digital Memory Kit registry
--   (e.g. sweet-ribbon). The app bundles the kit layers/fields and looks the template up by this id.
-- * memory_templates.template_version: current version of the template (>= 1).
-- * memory_cards.template_version: version pinned when the owner chose the template. It stays when
--   the template version goes up, until the owner chooses again. NULL when no template is chosen.
-- * memory_cards.signature_visible: show the processed FP/SW signature on the memory artwork.
--
-- Backfill: templates loaded from the kit on 2026-12-10 (preview key memory-templates/kit-v1-<id>/...)
-- get kit_template_id = <id>; cards that already reference a template pin its current version.
--
-- Rollback (manual, forward recovery):
--   ALTER TABLE memory.memory_cards DROP COLUMN template_version, DROP COLUMN signature_visible;
--   DROP INDEX memory.memory_memory_templates_kit_template_id_uq;
--   ALTER TABLE memory.memory_templates DROP COLUMN kit_template_id, DROP COLUMN template_version;
BEGIN;

ALTER TABLE memory.memory_templates
  ADD COLUMN IF NOT EXISTS kit_template_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS template_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE memory.memory_templates
  ADD CONSTRAINT memory_memory_templates_kit_template_id_ck
    CHECK (kit_template_id IS NULL OR kit_template_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT memory_memory_templates_template_version_ck CHECK (template_version >= 1);
CREATE UNIQUE INDEX IF NOT EXISTS memory_memory_templates_kit_template_id_uq
  ON memory.memory_templates (kit_template_id)
  WHERE kit_template_id IS NOT NULL;
COMMENT ON COLUMN memory.memory_templates.kit_template_id IS 'Template id in the MEMORA Digital Memory Kit registry; NULL for non-kit templates.';
COMMENT ON COLUMN memory.memory_templates.template_version IS 'Current template version (>= 1); can only go up.';

ALTER TABLE memory.memory_cards
  ADD COLUMN IF NOT EXISTS template_version INTEGER,
  ADD COLUMN IF NOT EXISTS signature_visible BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE memory.memory_cards
  ADD CONSTRAINT memory_memory_cards_template_version_ck
    CHECK (template_version IS NULL OR template_version >= 1);
COMMENT ON COLUMN memory.memory_cards.template_version IS 'Template version pinned when the owner chose the template; NULL without template.';
COMMENT ON COLUMN memory.memory_cards.signature_visible IS 'Show the processed FP/SW signature on the memory artwork.';

UPDATE memory.memory_templates
SET kit_template_id = substring(preview_asset_key FROM '^memory-templates/kit-v[0-9]+-([a-z0-9-]+)/')
WHERE kit_template_id IS NULL
  AND preview_asset_key ~ '^memory-templates/kit-v[0-9]+-[a-z0-9-]+/';

UPDATE memory.memory_cards c
SET template_version = t.template_version
FROM memory.memory_templates t
WHERE c.template_id = t.id AND c.template_version IS NULL;

COMMIT;
