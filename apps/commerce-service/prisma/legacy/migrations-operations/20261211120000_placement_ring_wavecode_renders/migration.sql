-- Number of ring wavecode renders (PERSO-016 "Try") of one ring item version; limit 20 (decision 10/12/2026).
ALTER TABLE personalization.personalization_placements
  ADD COLUMN ring_wavecode_renders INTEGER NOT NULL DEFAULT 0;
