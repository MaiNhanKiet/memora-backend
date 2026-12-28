-- G05.2b: intermediate status APPROVING for design change requests.
-- A manager approval is stored as APPROVING (created_version_id still NULL) before Commerce is
-- called, then moved to APPLIED with created_version_id. The existing CHECK
-- personalization_change_requests_d343788c_ck already allows a NULL created_version_id for every
-- status other than APPLIED, so only the status list and the "one open request per ring item"
-- index change. Forward-only and backward compatible: old code never writes APPROVING.
BEGIN;

ALTER TABLE personalization.change_requests
  DROP CONSTRAINT personalization_change_requests_79b405af_ck;
ALTER TABLE personalization.change_requests
  ADD CONSTRAINT personalization_change_requests_79b405af_ck
  CHECK (status IN ('SUBMITTED','APPROVING','APPLIED','REJECTED'));

-- An APPROVING request still occupies the ring item, so no second SUBMITTED request may be added.
DROP INDEX personalization.personalization_change_requests_ring_item_id_78559ac_uq;
CREATE UNIQUE INDEX personalization_change_requests_ring_item_id_78559ac_uq
  ON personalization.change_requests (ring_item_id)
  WHERE status IN ('SUBMITTED','APPROVING');

COMMIT;
