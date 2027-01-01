BEGIN;
CREATE TABLE fulfillment.appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('PICKUP', 'DELIVERY')),
    scheduled_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'SUPERSEDED', 'CANCELLED', 'COMPLETED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by_user_id UUID,
    created_by_customer_identity_id UUID
);
CREATE UNIQUE INDEX fulfillment_appointments_one_scheduled
  ON fulfillment.appointments (order_id) WHERE status = 'SCHEDULED';
CREATE INDEX fulfillment_appointments_order_idx ON fulfillment.appointments (order_id, created_at);

CREATE TABLE fulfillment.fulfillment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL,
    appointment_id UUID REFERENCES fulfillment.appointments(id) ON DELETE RESTRICT,
    delivery_id UUID REFERENCES fulfillment.deliveries(id) ON DELETE RESTRICT,
    event_type VARCHAR(60) NOT NULL,
    dedupe_key VARCHAR(160) NOT NULL UNIQUE,
    payload_json JSONB NOT NULL DEFAULT '{}',
    due_at TIMESTAMPTZ,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(appointment_id, delivery_id) <= 1)
);
CREATE INDEX fulfillment_events_due_idx ON fulfillment.fulfillment_events (due_at) WHERE processed_at IS NULL AND due_at IS NOT NULL;
CREATE INDEX fulfillment_events_order_idx ON fulfillment.fulfillment_events (order_id, event_type);
ALTER TABLE fulfillment.handover_sessions
    ADD COLUMN appointment_id UUID REFERENCES fulfillment.appointments(id) ON DELETE RESTRICT;
CREATE INDEX fulfillment_handover_sessions_appointment_idx ON fulfillment.handover_sessions (appointment_id);
COMMIT;
