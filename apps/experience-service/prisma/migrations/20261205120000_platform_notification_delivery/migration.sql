-- Backlog 3.11 phase 1: email delivery bookkeeping on platform.notifications.
-- Additive only. The baseline CHECK constraints already allow channel 'EMAIL' and the
-- statuses PENDING/SENT/READ/FAILED, so no constraint changes are needed.
-- Re-runnable: IF NOT EXISTS on every statement.

ALTER TABLE platform.notifications
  ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(160),
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS platform_notifications_dedupe_key_uq
  ON platform.notifications (dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS platform_notifications_pending_sweep_idx
  ON platform.notifications (status, scheduled_at)
  WHERE status = 'PENDING';
