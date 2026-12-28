-- G08.4a: template gallery. One JSONB array on catalog.ring_templates, no new table.
-- Element shape: {id, asset_key, sort_order, is_primary}; asset keys only, never presigned URLs.
-- Additive: NOT NULL with a constant default, so existing rows read as an empty gallery and old code ignores the column.
BEGIN;

ALTER TABLE catalog.ring_templates
  ADD COLUMN gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE catalog.ring_templates
  ADD CONSTRAINT catalog_ring_templates_gallery_images_array_chk
  CHECK (jsonb_typeof(gallery_images) = 'array');

COMMIT;
