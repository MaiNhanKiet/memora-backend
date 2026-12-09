-- personalization_placements AR scannability result (docs/plans/active/personalization-ar-scannability.md, A4).
-- Written by Operations after a placement save when OPERATIONS_AR_CHECK_ENABLED is true.
-- ar_verdict: TOT | DAT | YEU | KHONG_QUET_DUOC | PENDING (the worker did not answer in time).
-- ar_artwork_sha256 / ar_checker_version identify what was measured, so a changed artwork or a new
-- checker version marks the result stale. Nullable and additive: existing rows keep NULL (never checked).
--
-- Rollback (manual, forward recovery): ALTER TABLE personalization.personalization_placements
-- DROP COLUMN ar_verdict, DROP COLUMN ar_artwork_sha256, DROP COLUMN ar_checker_version,
-- DROP COLUMN ar_checked_at; the next save simply stops storing the result.

ALTER TABLE personalization.personalization_placements
  ADD COLUMN ar_verdict VARCHAR(20),
  ADD COLUMN ar_artwork_sha256 VARCHAR(64),
  ADD COLUMN ar_checker_version VARCHAR(40),
  ADD COLUMN ar_checked_at TIMESTAMPTZ(6);
