-- MOB-CAT-02: retail collections. Variants carry the collections they are sold in.
-- Additive: NOT NULL with a constant default, so existing rows read as "in no collection" and old code ignores the column.
-- The names and order of the collections live in code (libs/contracts); only the codes are constrained here.
-- No GRANT needed: a new column inherits the table-level privileges already held by commerce_app on catalog.template_variants.
BEGIN;

ALTER TABLE catalog.template_variants
  ADD COLUMN collection_codes text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE catalog.template_variants
  ADD CONSTRAINT catalog_template_variants_collection_codes_chk
  CHECK (collection_codes <@ ARRAY['AURELIA','ROSERAIE','NOCTURNE','LUMIERE']::text[]);

CREATE INDEX catalog_template_variants_collection_codes_gin_idx
  ON catalog.template_variants USING GIN (collection_codes);

COMMIT;
