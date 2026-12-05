-- personalization_placements.wave_style (backlog 1.3, plan C1): SoundWave style chosen per ring
-- item version. Two rings of a SHARED SoundWave order share one audio source but each ring has
-- its own 3 s segment (segment_start_ms, already present), wave style and artwork.
-- Nullable and additive: existing rows keep NULL (= the source's style at the time) and no
-- backfill is needed. FINGERPRINT placements leave it NULL.
--
-- Rollback (manual, forward recovery): ALTER TABLE personalization.personalization_placements
-- DROP COLUMN wave_style; placements then fall back to the source style on the next save.

ALTER TABLE personalization.personalization_placements
  ADD COLUMN wave_style VARCHAR(20);
