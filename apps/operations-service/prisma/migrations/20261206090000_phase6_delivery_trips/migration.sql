BEGIN;

ALTER TABLE fulfillment.appointments
  ADD COLUMN payment_deadline_at TIMESTAMPTZ(6),
  ADD COLUMN delivery_snapshot_json JSONB;

CREATE TABLE fulfillment.delivery_trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_date DATE NOT NULL,
  shipper_user_id UUID NOT NULL,
  capacity SMALLINT NOT NULL CHECK (capacity BETWEEN 2 AND 5),
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by_user_id UUID NOT NULL,
  published_at TIMESTAMPTZ(6),
  started_at TIMESTAMPTZ(6),
  closed_at TIMESTAMPTZ(6),
  cancelled_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX fulfillment_delivery_trips_shipper_day_uq
  ON fulfillment.delivery_trips (shipper_user_id, trip_date)
  WHERE status <> 'CANCELLED';
CREATE INDEX fulfillment_delivery_trips_date_idx
  ON fulfillment.delivery_trips (trip_date);

CREATE TABLE fulfillment.delivery_trip_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES fulfillment.delivery_trips(id) ON DELETE RESTRICT,
  delivery_id UUID NOT NULL REFERENCES fulfillment.deliveries(id) ON DELETE RESTRICT,
  stop_sequence SMALLINT NOT NULL CHECK (stop_sequence > 0),
  window_start TIMESTAMPTZ(6),
  window_end TIMESTAMPTZ(6),
  package_code VARCHAR(80) NOT NULL,
  seal_code VARCHAR(80) NOT NULL,
  removed_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CHECK ((window_start IS NULL AND window_end IS NULL) OR
         (window_start IS NOT NULL AND window_end IS NOT NULL AND window_start < window_end))
);

CREATE UNIQUE INDEX fulfillment_delivery_trip_stops_active_delivery_uq
  ON fulfillment.delivery_trip_stops (delivery_id) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX fulfillment_delivery_trip_stops_active_sequence_uq
  ON fulfillment.delivery_trip_stops (trip_id, stop_sequence) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX fulfillment_delivery_trip_stops_active_package_uq
  ON fulfillment.delivery_trip_stops (trip_id, package_code) WHERE removed_at IS NULL;

COMMIT;
