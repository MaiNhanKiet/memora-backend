-- placement_surface_frame (D-P-15, PERSO-015..019, approved 2026-11-30).
-- A placement is stored in the 2D mm frame of the engraving surface it sits on:
--   PLANE / UNROLLED_ARC: center_u_mm (u) + axial_offset_mm (v); CYLINDER: center_angle_deg + axial_offset_mm (v).
-- axial_offset_mm keeps meaning "v (mm)" for every surface type; width_mm = height_mm = sizeMm for FINGERPRINT.
-- The table is empty or holds only legacy cylindrical rows: legacy rows are marked CYLINDER below.
--
-- Rollback (manual, forward recovery): delete rows whose surface_type <> 'CYLINDER', DROP the two CHECK
-- constraints added below, SET center_angle_deg NOT NULL, then DROP the five added columns.
-- Prisma applies this file as one multi-statement script (implicit transaction).

ALTER TABLE personalization.personalization_placements
  ADD COLUMN surface_id VARCHAR(64),
  ADD COLUMN surface_type VARCHAR(20),
  ADD COLUMN center_u_mm NUMERIC(8,3),
  ADD COLUMN constraints_hash VARCHAR(64),
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE personalization.personalization_placements
  SET surface_type = 'CYLINDER'
  WHERE surface_type IS NULL;

ALTER TABLE personalization.personalization_placements
  ALTER COLUMN center_angle_deg DROP NOT NULL;

ALTER TABLE personalization.personalization_placements
  ADD CONSTRAINT personalization_personalization_placements_surface_type_ck
    CHECK (surface_type IS NULL OR surface_type IN ('PLANE','CYLINDER','UNROLLED_ARC')),
  ADD CONSTRAINT personalization_personalization_placements_cylinder_angle_ck
    CHECK (surface_type IS DISTINCT FROM 'CYLINDER' OR center_angle_deg IS NOT NULL);
