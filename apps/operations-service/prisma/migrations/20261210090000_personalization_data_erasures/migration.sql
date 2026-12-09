-- DATA-01 (WP-C3, decisions approved 09/12/2026): DELETE_PERSONALIZATION_DATA of a data-rights
-- request (Experience platform.privacy_requests). For every production-locked ring of the
-- requester, the raw fingerprint images, raw audio and intermediate files are deleted at once; the
-- locked engraving artwork is kept until the ring's warranty ends and no claim of the ring is open,
-- then the artwork-retention job deletes it.
-- One row per (order, locked ring item), written when the order is erased. artwork_keys lists the
-- kept artwork objects; artwork_deleted_at is set by the retention job (or at once when the ring
-- has no artwork). The row itself is kept as the audit record.
-- New table only: no existing row, constraint or reader changes. No cross-service FK: order_id,
-- ring_item_id, customer_identity_id and request_id are logical references (Commerce, IAM,
-- Experience).
--
-- Rollback (manual, forward recovery): DROP TABLE personalization.personalization_erasures;
-- DELETE_PERSONALIZATION_DATA executions then fail until the table is restored. Objects already
-- deleted cannot be restored.
BEGIN;

CREATE TABLE personalization.personalization_erasures (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL,
  ring_item_id UUID NOT NULL,
  ring_item_version_id UUID NOT NULL,
  customer_identity_id UUID NOT NULL,
  request_id UUID NOT NULL,
  erased_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  artwork_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  artwork_deleted_at TIMESTAMPTZ(6),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ(6),
  last_error TEXT,
  result_json JSONB,
  CONSTRAINT personalization_erasures_pkey PRIMARY KEY (id),
  CONSTRAINT personalization_erasures_artwork_keys_ck
    CHECK (jsonb_typeof(artwork_keys) = 'array'),
  CONSTRAINT personalization_erasures_attempt_count_ck CHECK (attempt_count >= 0)
);

CREATE UNIQUE INDEX personalization_erasures_order_ring_uq
  ON personalization.personalization_erasures (order_id, ring_item_id);

-- The retention job only reads rows whose artwork is still kept.
CREATE INDEX personalization_erasures_artwork_pending_idx
  ON personalization.personalization_erasures (erased_at)
  WHERE artwork_deleted_at IS NULL;

COMMIT;
