-- capture_device_messages (PERSO-044..046, USB bridge for the fingerprint capture device).
-- Durable outbox of device-bound messages (start/next/end commands and attempt results), written
-- next to the MQTT publish and pulled by the staff browser with a long-poll. Equivalent of MQTT
-- QoS 1 with clean=false. Rows are deleted after max(2 x session TTL, 24 h).
-- New table only: no existing row or reader changes.
--
-- Rollback (manual, forward recovery): DROP TABLE personalization.capture_device_messages;
-- the USB bridge stops delivering device messages, the MQTT path is not affected.

CREATE TABLE personalization.capture_device_messages (
  seq BIGSERIAL NOT NULL,
  device_code VARCHAR(80) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  payload JSONB NOT NULL,
  session_id UUID,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT capture_device_messages_pkey PRIMARY KEY (seq),
  CONSTRAINT personalization_capture_device_messages_kind_ck
    CHECK (kind IN ('commands','results'))
);

CREATE INDEX personalization_capture_device_messages_device_seq_idx
  ON personalization.capture_device_messages (device_code, seq);

CREATE INDEX personalization_capture_device_messages_created_at_idx
  ON personalization.capture_device_messages (created_at);
