-- D-P-15 (decided 2026-11-26): ring templates keep their full engraving template JSON so Commerce can
-- serve GetTemplateEngravingSpec (surfaces, defaults, scale/rotation limits, UV mapping, SW fixed
-- geometry) under the MEMORA engraving coordinate convention v1. Nullable: a template without it
-- (for example a plain band) is described by theta/v limits only. Data is loaded by the seed.
ALTER TABLE catalog.ring_templates ADD COLUMN IF NOT EXISTS engrave_spec_json jsonb;
