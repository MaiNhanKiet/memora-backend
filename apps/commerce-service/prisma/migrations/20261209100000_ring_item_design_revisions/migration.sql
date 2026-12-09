-- MF02 design review V1/V2 (2026-12-09): customer design revisions, Start Review, customer Confirm.
-- Additive only: new allowed statuses, three new columns on ordering.ring_item_versions.
BEGIN;

ALTER TABLE ordering.ring_item_versions
  DROP CONSTRAINT ordering_ring_item_versions_status_ck,
  ADD CONSTRAINT ordering_ring_item_versions_status_ck
    CHECK (status IN (
      'DRAFT',
      'READY_FOR_REVIEW',
      'SUBMITTED',
      'IN_REVIEW',
      'MANAGER_APPROVED',
      'CHANGES_REQUESTED',
      'REVIEW_NOT_REQUIRED',
      'WITHDRAWN',
      'DISCARDED',
      'SUPERSEDED',
      'CANCELLED'
    ));

-- revision_kind: nullable first, backfill, then NOT NULL DEFAULT 'INITIAL'.
ALTER TABLE ordering.ring_item_versions
  ADD COLUMN revision_kind VARCHAR(20),
  ADD COLUMN submitted_at TIMESTAMPTZ(6),
  ADD COLUMN customer_confirmed_at TIMESTAMPTZ(6);

UPDATE ordering.ring_item_versions
SET revision_kind = CASE WHEN version_no = 1 THEN 'INITIAL' ELSE 'MANAGER_REQUESTED' END;

ALTER TABLE ordering.ring_item_versions
  ALTER COLUMN revision_kind SET DEFAULT 'INITIAL',
  ALTER COLUMN revision_kind SET NOT NULL,
  ADD CONSTRAINT ordering_ring_item_versions_revision_kind_ck
    CHECK (revision_kind IN ('INITIAL', 'CUSTOMER_EDIT', 'MANAGER_REQUESTED'));

-- Orders already past the design phase were confirmed implicitly under the old flow: keep them
-- valid for the new Final Quote gate (customer_confirmed_at required for FINGERPRINT/SOUNDWAVE).
UPDATE ordering.ring_item_versions AS v
SET customer_confirmed_at = now()
FROM ordering.ring_items AS i
JOIN ordering.orders AS o ON o.id = i.order_id
WHERE i.current_version_id = v.id
  AND v.status = 'MANAGER_APPROVED'
  AND o.status NOT IN ('DESIGN_IN_PROGRESS', 'CANCELLED');

COMMIT;
