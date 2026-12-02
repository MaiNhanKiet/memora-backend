-- capture_device_presence (PERSO-047, online / busy state of fingerprint capture devices).
-- One row per registered device code, upserted from the retained MQTT `status` topic and from
-- every MQTT or USB signal. The display state (ONLINE / OFFLINE / UNKNOWN) is computed at read
-- time and not stored. No payload is stored.
-- New table only: no existing row or reader changes.
--
-- Rollback (manual, forward recovery): DROP TABLE personalization.capture_device_presence;
-- GET /fingerprint/capture-devices then fails; capture sessions, MQTT and USB are not affected.

CREATE TABLE personalization.capture_device_presence (
  device_code VARCHAR(80) NOT NULL,
  mqtt_online BOOLEAN,
  mqtt_status_at TIMESTAMPTZ(6),
  last_seen_at TIMESTAMPTZ(6),
  last_transport VARCHAR(8),
  firmware_version VARCHAR(40),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT capture_device_presence_pkey PRIMARY KEY (device_code),
  CONSTRAINT personalization_capture_device_presence_transport_ck
    CHECK (last_transport IS NULL OR last_transport IN ('MQTT','USB'))
);
