-- BA conflict B1 (10/12/2026): keep the original fulfillment mode when Operations switches a returned or
-- declined home delivery to Store pickup (SwitchReturnedDeliveryToPickup).
-- original_fulfillment_mode: the mode before the first switch ('DELIVERY'). Written once, only while NULL.
-- fulfillment_mode_changed_at: when the first switch happened.
-- fulfillment_mode_change_reason: why, DELIVERY_ATTEMPTS_EXHAUSTED (B10 failed-attempt limit) or
--   DELIVERY_DECLINES_EXHAUSTED (04b decline limit).
-- Additive: nullable columns, so existing rows read as never switched and old code ignores them.
BEGIN;

ALTER TABLE ordering.orders
  ADD COLUMN original_fulfillment_mode VARCHAR(20) NULL,
  ADD COLUMN fulfillment_mode_changed_at TIMESTAMPTZ(6) NULL,
  ADD COLUMN fulfillment_mode_change_reason VARCHAR(40) NULL;

ALTER TABLE ordering.orders
  ADD CONSTRAINT ordering_orders_fulfillment_mode_change_reason_chk
  CHECK (
    fulfillment_mode_change_reason IS NULL
    OR fulfillment_mode_change_reason IN ('DELIVERY_ATTEMPTS_EXHAUSTED', 'DELIVERY_DECLINES_EXHAUSTED')
  );

COMMIT;
