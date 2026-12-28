-- The eight fixed ring sizes of the store (decided 2026-12-26): inner circumference minus 40, in mm.
-- Reference data, not demo data: no API adds or edits a size.
INSERT INTO catalog.ring_sizes (code, inner_diameter_mm) VALUES
  ('8', 15.3), ('10', 15.9), ('12', 16.5), ('13', 16.9),
  ('14', 17.2), ('16', 17.8), ('17', 18.1), ('20', 19.1)
ON CONFLICT (code) DO NOTHING;
