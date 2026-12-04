-- MF01-S08 and MF02-S02: NONE ring item versions can proceed without design review.
ALTER TABLE ordering.ring_item_versions
  DROP CONSTRAINT ordering_ring_item_versions_status_ck,
  ADD CONSTRAINT ordering_ring_item_versions_status_ck
    CHECK (status IN (
      'DRAFT',
      'READY_FOR_REVIEW',
      'SUBMITTED',
      'MANAGER_APPROVED',
      'CHANGES_REQUESTED',
      'REVIEW_NOT_REQUIRED',
      'SUPERSEDED',
      'CANCELLED'
    ));
