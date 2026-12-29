-- Where a customer asks for delivery beyond the last band of `delivery_fee_bands`, inside the city
-- (docs/plans/active/fulfillment-v3.md, section 6). An order does not take such an address, so the
-- request keeps it until the customer accepts the day and the fee. NULL: the address of the order.
-- Same content as `ordering.orders.delivery_address`.
ALTER TABLE fulfillment.delivery_requests
  ADD COLUMN delivery_address JSONB,
  ADD CONSTRAINT delivery_requests_address_ck CHECK (request_type = 'SUPPORT' OR delivery_address IS NULL);
