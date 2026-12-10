-- FE review 10/12 item 02: POST /cart/claim-guest records the claim on the guest cart it moved.
-- claimed_at, claimed_by_user_id, claimed_into_cart_id: written once, in the claim transaction, on the
--   guest cart whose drafts were moved to the account cart. NULL on every other cart.
-- claimed_drafts_json: the claim result ({"drafts": [...], "issues": [...]}) returned again when the same
--   user repeats the claim. A claimed guest cart accepts no more draft writes (409 CART_ALREADY_CLAIMED).
-- Additive: nullable columns, so existing rows read as never claimed and old code ignores them.
BEGIN;

ALTER TABLE design.carts
  ADD COLUMN claimed_at TIMESTAMPTZ(6) NULL,
  ADD COLUMN claimed_by_user_id UUID NULL,
  ADD COLUMN claimed_into_cart_id UUID NULL,
  ADD COLUMN claimed_drafts_json JSONB NULL;

-- The four markers are set together, and only on a guest cart.
ALTER TABLE design.carts
  ADD CONSTRAINT design_carts_claim_markers_chk
  CHECK (
    (claimed_at IS NULL AND claimed_by_user_id IS NULL AND claimed_into_cart_id IS NULL
      AND claimed_drafts_json IS NULL)
    OR (claimed_at IS NOT NULL AND claimed_by_user_id IS NOT NULL AND claimed_into_cart_id IS NOT NULL
      AND guest_session_id IS NOT NULL AND jsonb_typeof(claimed_drafts_json) = 'object')
  );

-- Repeat claims look up the claimed cart of a guest session.
CREATE INDEX design_carts_guest_session_claimed_idx ON design.carts (guest_session_id)
  WHERE claimed_at IS NOT NULL;

COMMIT;
