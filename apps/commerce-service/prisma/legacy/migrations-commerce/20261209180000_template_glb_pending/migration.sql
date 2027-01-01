-- CAT-GLB01: GLB upload in the Portal (WP-C4).
-- pending_glb: the last uploaded GLB waiting for a Manager to apply it (asset key, validation result,
--   suggested slot/node mapping, engraving spec read from the GLB, uploader). NULL when nothing is pending.
-- mapping_version: bumped each time a GLB is applied; replaces the constant '1.0' served to clients.
-- Additive: nullable column and NOT NULL with a constant default, so existing rows read as version 1
-- with nothing pending and old code ignores both columns.
BEGIN;

ALTER TABLE catalog.ring_templates
  ADD COLUMN pending_glb JSONB NULL,
  ADD COLUMN mapping_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE catalog.ring_templates
  ADD CONSTRAINT catalog_ring_templates_pending_glb_object_chk
  CHECK (pending_glb IS NULL OR jsonb_typeof(pending_glb) = 'object');

ALTER TABLE catalog.ring_templates
  ADD CONSTRAINT catalog_ring_templates_mapping_version_chk
  CHECK (mapping_version >= 1);

COMMIT;
