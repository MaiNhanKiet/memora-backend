-- MEMORA V3 Commerce: catalog, pricing, design, ordering, inventory, personalization, production,
-- fulfillment, after_sales. Runs on a V3 database after the IAM and Experience migrations (foreign keys
-- to iam.users and platform.assets). The tables equal MEMORA_V3_SCHEMA.sql; a database built from that
-- file marks this migration as applied instead:
--   prisma migrate resolve --applied 20261228170000_commerce_v3_init --config apps/commerce-service/prisma.migrate.config.ts

DO $$
BEGIN
  IF to_regclass('catalog.template_variants') IS NOT NULL THEN
    RAISE EXCEPTION 'Commerce V3 migration stopped: catalog.template_variants exists, so this is the old MEMORA database (%). Point COMMERCE_DATABASE_URL at the V3 database.', current_database();
  END IF;
  IF to_regclass('iam.users') IS NULL OR to_regclass('platform.assets') IS NULL THEN
    RAISE EXCEPTION 'Commerce V3 migration stopped: iam.users or platform.assets is missing in %. Run the IAM and Experience migrations first.', current_database();
  END IF;
END
$$;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE SCHEMA IF NOT EXISTS catalog;

CREATE SCHEMA IF NOT EXISTS pricing;

CREATE SCHEMA IF NOT EXISTS design;

CREATE SCHEMA IF NOT EXISTS ordering;

CREATE SCHEMA IF NOT EXISTS inventory;

CREATE SCHEMA IF NOT EXISTS personalization;

CREATE SCHEMA IF NOT EXISTS production;

CREATE SCHEMA IF NOT EXISTS fulfillment;

CREATE SCHEMA IF NOT EXISTS after_sales;

-- ===================== 3. CATALOG (6 bảng) =====================

CREATE TABLE catalog.materials (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code             TEXT NOT NULL UNIQUE CHECK (code <> ''),
  name             TEXT NOT NULL CHECK (name <> ''),
  render_color_hex TEXT NOT NULL CHECK (render_color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  display_info     JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(display_info) = 'object'),
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE catalog.ring_sizes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE CHECK (code <> ''),
  inner_diameter_mm NUMERIC(10,3) NOT NULL CHECK (inner_diameter_mm > 0),
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE catalog.ring_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE CHECK (code <> ''),
  name              TEXT NOT NULL CHECK (name <> ''),
  description       TEXT,
  gallery_asset_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  glb_asset_id      UUID NOT NULL REFERENCES platform.assets (id),
  geometry_schema   JSONB NOT NULL CHECK (jsonb_typeof(geometry_schema) = 'object'),
  stone_rules       JSONB NOT NULL CHECK (jsonb_typeof(stone_rules) = 'object'),
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE catalog.ring_variants (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id           UUID NOT NULL REFERENCES catalog.ring_templates (id),
  material_id           UUID NOT NULL REFERENCES catalog.materials (id),
  ring_size_id          UUID NOT NULL REFERENCES catalog.ring_sizes (id),
  sku                   TEXT NOT NULL UNIQUE CHECK (sku <> ''),
  standard_weight_g     NUMERIC(10,3) NOT NULL CHECK (standard_weight_g > 0),
  glb_asset_override_id UUID REFERENCES platform.assets (id),
  geometry_spec         JSONB NOT NULL CHECK (jsonb_typeof(geometry_spec) = 'object'),
  stone_rules_override  JSONB CHECK (jsonb_typeof(stone_rules_override) = 'object'),
  is_active             BOOLEAN NOT NULL DEFAULT true,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ring_variants_lookup_idx ON catalog.ring_variants (template_id, material_id, ring_size_id, is_active);

CREATE TABLE catalog.gemstone_types (
  code         TEXT PRIMARY KEY CHECK (code <> ''),
  name         TEXT NOT NULL CHECK (name <> ''),
  display_info JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(display_info) = 'object'),
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE catalog.gemstones (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku           TEXT NOT NULL UNIQUE CHECK (sku <> ''),
  name          TEXT NOT NULL CHECK (name <> ''),
  gemstone_type TEXT NOT NULL REFERENCES catalog.gemstone_types (code),
  origin        TEXT NOT NULL CHECK (origin IN ('NATURAL','LAB_GROWN','SYNTHETIC')),
  shape         TEXT NOT NULL,
  length_mm     NUMERIC(10,3) NOT NULL CHECK (length_mm > 0),
  width_mm      NUMERIC(10,3) NOT NULL CHECK (width_mm > 0),
  height_mm     NUMERIC(10,3) NOT NULL CHECK (height_mm > 0),
  color         TEXT NOT NULL,
  glb_asset_id  UUID REFERENCES platform.assets (id),
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX gemstones_lookup_idx ON catalog.gemstones (gemstone_type, shape, is_active);

-- ===================== 4. PRICING (2 bảng) =====================

CREATE TABLE pricing.price_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_type       TEXT NOT NULL,
  material_id      UUID UNIQUE REFERENCES catalog.materials (id),
  ring_template_id UUID UNIQUE REFERENCES catalog.ring_templates (id),
  ring_variant_id  UUID UNIQUE REFERENCES catalog.ring_variants (id),
  gemstone_id      UUID UNIQUE REFERENCES catalog.gemstones (id),
  engraving_type   TEXT UNIQUE CHECK (engraving_type IN ('TEXT','SOUNDWAVE','FINGERPRINT')),
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT price_items_target_ck CHECK (
    num_nonnulls(material_id, ring_template_id, ring_variant_id, gemstone_id, engraving_type) = 1
    AND CASE price_type
      WHEN 'MATERIAL_PER_GRAM'  THEN material_id IS NOT NULL
      WHEN 'TEMPLATE_LABOR_FEE' THEN ring_template_id IS NOT NULL
      WHEN 'VARIANT_LABOR_FEE'  THEN ring_variant_id IS NOT NULL
      WHEN 'GEMSTONE_UNIT'      THEN gemstone_id IS NOT NULL
      WHEN 'ENGRAVING_FEE'      THEN engraving_type IS NOT NULL
      ELSE false
    END)
);

CREATE TABLE pricing.price_versions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  price_item_id      UUID NOT NULL REFERENCES pricing.price_items (id),
  amount_vnd         BIGINT NOT NULL CHECK (amount_vnd >= 0),
  effective_from     TIMESTAMPTZ NOT NULL,
  effective_to       TIMESTAMPTZ,
  created_by_user_id UUID NOT NULL REFERENCES iam.users (id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT price_versions_range_ck CHECK (effective_to > effective_from),
  CONSTRAINT price_versions_no_overlap EXCLUDE USING gist
    (price_item_id WITH =, tstzrange(effective_from, effective_to) WITH &&)
);

-- ===================== 5. DESIGN (3 bảng) =====================

CREATE TABLE design.ring_designs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id     UUID NOT NULL REFERENCES iam.users (id),
  name            TEXT CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  design_type     TEXT NOT NULL CHECK (design_type IN ('PRESET','CUSTOM')),
  ring_variant_id UUID REFERENCES catalog.ring_variants (id),
  design_config   JSONB NOT NULL CHECK (jsonb_typeof(design_config) = 'object'),
  glb_asset_id    UUID REFERENCES platform.assets (id),
  quantity        INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  status          TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_CART','ORDERED')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ring_designs_preset_ck CHECK (
    design_type = 'CUSTOM' OR (ring_variant_id IS NOT NULL AND glb_asset_id IS NULL))
);

CREATE INDEX ring_designs_customer_idx ON design.ring_designs (customer_id, status);

CREATE TABLE design.quote_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_design_id      UUID NOT NULL REFERENCES design.ring_designs (id),
  design_snapshot     JSONB NOT NULL CHECK (jsonb_typeof(design_snapshot) = 'object'),
  customer_note       TEXT,
  status              TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','NEEDS_CHANGES','REJECTED','CANCELLED')),
  approved_variant_id UUID REFERENCES catalog.ring_variants (id),
  technical_spec      JSONB,
  review_note         TEXT,
  reviewed_by_user_id UUID REFERENCES iam.users (id),
  reviewed_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT quote_requests_reviewer_ck CHECK ((reviewed_at IS NULL) = (reviewed_by_user_id IS NULL)),
  CONSTRAINT quote_requests_reviewed_ck CHECK (
    CASE WHEN status = 'PENDING' THEN reviewed_at IS NULL
         WHEN status = 'CANCELLED' THEN true
         ELSE reviewed_at IS NOT NULL END),
  CONSTRAINT quote_requests_result_ck CHECK (
    (status <> 'APPROVED' OR technical_spec IS NOT NULL)
    AND (status NOT IN ('NEEDS_CHANGES','REJECTED') OR review_note IS NOT NULL)
    AND (approved_variant_id IS NULL OR status IN ('APPROVED','CANCELLED')))
);

CREATE UNIQUE INDEX quote_requests_one_pending_uq ON design.quote_requests (ring_design_id) WHERE status = 'PENDING';

CREATE INDEX quote_requests_design_idx ON design.quote_requests (ring_design_id);

CREATE INDEX quote_requests_status_idx ON design.quote_requests (status, created_at);

CREATE TABLE design.quotes (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_code               TEXT NOT NULL UNIQUE,
  quote_request_id         UUID NOT NULL REFERENCES design.quote_requests (id),
  price_vnd                BIGINT NOT NULL CHECK (price_vnd > 0),
  price_snapshot           JSONB NOT NULL,
  workshop_quote           JSONB,
  manager_note             TEXT,
  status                   TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT','ACCEPTED','REJECTED','EXPIRED','CANCELLED')),
  expected_completion_date DATE NOT NULL,
  valid_until              TIMESTAMPTZ NOT NULL,
  reason                   TEXT,
  created_by_user_id       UUID NOT NULL REFERENCES iam.users (id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at             TIMESTAMPTZ,
  CONSTRAINT quotes_valid_until_ck CHECK (valid_until > created_at),
  CONSTRAINT quotes_responded_ck CHECK (
    (status <> 'SENT' OR responded_at IS NULL) AND (status NOT IN ('ACCEPTED','REJECTED') OR responded_at IS NOT NULL)),
  CONSTRAINT quotes_cancel_ck CHECK (status <> 'CANCELLED' OR reason IS NOT NULL),
  CONSTRAINT quotes_total_ck CHECK (coalesce((price_snapshot->>'total_vnd')::BIGINT, -1) = price_vnd)
);

CREATE UNIQUE INDEX quotes_one_open_uq ON design.quotes (quote_request_id) WHERE status IN ('SENT','ACCEPTED');

CREATE INDEX quotes_request_idx ON design.quotes (quote_request_id);

-- ===================== 6. ORDERING (4 bảng) =====================

CREATE TABLE ordering.orders (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code         TEXT NOT NULL UNIQUE,
  customer_id        UUID NOT NULL REFERENCES iam.users (id),
  status             TEXT NOT NULL CHECK (status IN ('PENDING_DEPOSIT','PROCESSING','READY_FOR_FULFILLMENT','DELIVERY_FAILED','REFUND_PENDING','COMPLETED','CANCELLED')),
  fulfillment_method TEXT NOT NULL CHECK (fulfillment_method IN ('DELIVERY','STORE_PICKUP')),
  recipient_name     TEXT NOT NULL CHECK (recipient_name <> ''),
  recipient_phone    TEXT NOT NULL CHECK (recipient_phone <> ''),
  delivery_address   JSONB,
  delivery_fee_vnd   BIGINT NOT NULL DEFAULT 0 CHECK (delivery_fee_vnd >= 0),
  extra_fee_vnd      BIGINT NOT NULL DEFAULT 0 CHECK (extra_fee_vnd >= 0),
  cancel_reason      TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at       TIMESTAMPTZ,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT orders_address_ck CHECK ((fulfillment_method = 'DELIVERY') = (delivery_address IS NOT NULL)),
  CONSTRAINT orders_pickup_fee_ck CHECK (fulfillment_method = 'DELIVERY' OR delivery_fee_vnd = 0),
  CONSTRAINT orders_completed_ck CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
  CONSTRAINT orders_cancel_ck CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL)
);

CREATE INDEX orders_customer_idx ON ordering.orders (customer_id, created_at);

CREATE INDEX orders_status_idx ON ordering.orders (status);

CREATE TABLE ordering.ring_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            UUID NOT NULL REFERENCES ordering.orders (id),
  item_no             INTEGER NOT NULL CHECK (item_no > 0),
  quote_id            UUID REFERENCES design.quotes (id),
  design_snapshot     JSONB NOT NULL CHECK (jsonb_typeof(design_snapshot) = 'object'),
  price_vnd           BIGINT NOT NULL CHECK (price_vnd >= 0),
  price_snapshot      JSONB NOT NULL,
  status              TEXT NOT NULL DEFAULT 'PREPARING' CHECK (status IN ('PREPARING','ASSIGNED','IN_PRODUCTION','PENDING_QC','QC_PASSED')),
  serial_no           TEXT UNIQUE CHECK (serial_no <> ''),
  warranty_expires_at TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, item_no),
  CONSTRAINT ring_items_serial_ck CHECK (status <> 'QC_PASSED' OR serial_no IS NOT NULL),
  CONSTRAINT ring_items_total_ck CHECK (coalesce((price_snapshot->>'total_vnd')::BIGINT, -1) = price_vnd)
);

CREATE INDEX ring_items_quote_idx ON ordering.ring_items (quote_id);

CREATE TABLE ordering.ring_item_components (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_item_id    UUID NOT NULL REFERENCES ordering.ring_items (id),
  component_type  TEXT NOT NULL,
  ring_variant_id UUID REFERENCES catalog.ring_variants (id),
  gemstone_id     UUID REFERENCES catalog.gemstones (id),
  position_code   TEXT,
  quantity        INTEGER NOT NULL CHECK (quantity > 0),
  CONSTRAINT ring_item_components_type_ck CHECK (
    CASE component_type
      WHEN 'PRESET_BLANK' THEN ring_variant_id IS NOT NULL AND gemstone_id IS NULL AND position_code IS NULL AND quantity = 1
      WHEN 'CUSTOM_BLANK' THEN ring_variant_id IS NULL AND gemstone_id IS NULL AND position_code IS NULL AND quantity = 1
      WHEN 'GEMSTONE'     THEN ring_variant_id IS NULL AND gemstone_id IS NOT NULL AND position_code IS NOT NULL
      ELSE false
    END)
);

CREATE INDEX ring_item_components_ring_idx ON ordering.ring_item_components (ring_item_id);

CREATE UNIQUE INDEX ring_item_components_one_blank_uq ON ordering.ring_item_components (ring_item_id)
  WHERE component_type IN ('PRESET_BLANK','CUSTOM_BLANK');

CREATE TABLE ordering.payments (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           UUID NOT NULL REFERENCES ordering.orders (id),
  payment_type       TEXT NOT NULL CHECK (payment_type IN ('DEPOSIT','BALANCE','REFUND','SERVICE_FEE')),
  amount_vnd         BIGINT NOT NULL CHECK (amount_vnd > 0),
  status             TEXT NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED','EXPIRED')),
  request_code       BIGINT UNIQUE,
  transaction_code   TEXT,  -- không UNIQUE: mã ngân hàng PayOS trả về có thể chỉ 4 chữ số
  expires_at         TIMESTAMPTZ,
  paid_at            TIMESTAMPTZ,
  reason             TEXT,
  created_by_user_id UUID REFERENCES iam.users (id),
  source_payment_id  UUID,
  payout_snapshot    JSONB CHECK (jsonb_typeof(payout_snapshot) = 'object'),
  payout_id          TEXT UNIQUE,
  failure_reason     TEXT,
  evidence_asset_id  UUID REFERENCES platform.assets (id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT payments_id_order_uq UNIQUE (id, order_id),
  CONSTRAINT payments_source_fk FOREIGN KEY (source_payment_id, order_id) REFERENCES ordering.payments (id, order_id),
  CONSTRAINT payments_paid_ck CHECK ((status = 'SUCCEEDED') = (paid_at IS NOT NULL)),
  CONSTRAINT payments_refund_ck CHECK (payment_type <> 'REFUND' OR (reason IS NOT NULL AND created_by_user_id IS NOT NULL)),
  CONSTRAINT payments_refund_source_ck CHECK ((payment_type = 'REFUND') = (source_payment_id IS NOT NULL)),
  CONSTRAINT payments_refund_only_ck CHECK (payment_type = 'REFUND' OR num_nonnulls(payout_snapshot, payout_id, evidence_asset_id) = 0),
  CONSTRAINT payments_payout_sent_ck CHECK (payout_id IS NULL OR payout_snapshot IS NOT NULL),
  CONSTRAINT payments_refund_channel_ck CHECK (num_nonnulls(payout_snapshot, evidence_asset_id) <= 1),
  CONSTRAINT payments_refund_proof_ck CHECK (
    payment_type <> 'REFUND' OR status <> 'SUCCEEDED' OR num_nonnulls(payout_id, evidence_asset_id) = 1),
  CONSTRAINT payments_failure_ck CHECK (failure_reason IS NULL OR status = 'FAILED')
);

CREATE UNIQUE INDEX payments_one_deposit_uq ON ordering.payments (order_id)
  WHERE payment_type = 'DEPOSIT' AND status IN ('PENDING','SUCCEEDED');

CREATE UNIQUE INDEX payments_one_open_refund_uq ON ordering.payments (order_id)
  WHERE payment_type = 'REFUND' AND status = 'PENDING';

CREATE INDEX payments_order_idx ON ordering.payments (order_id, created_at);

-- ===================== 7. INVENTORY (4 bảng) =====================

CREATE TABLE inventory.stock_lots (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_code          TEXT NOT NULL UNIQUE CHECK (lot_code <> ''),
  ring_variant_id   UUID REFERENCES catalog.ring_variants (id),
  gemstone_id       UUID REFERENCES catalog.gemstones (id),
  quantity_on_hand  INTEGER NOT NULL CHECK (quantity_on_hand >= 0),
  quantity_reserved INTEGER NOT NULL DEFAULT 0,
  unit_cost_vnd     BIGINT CHECK (unit_cost_vnd >= 0),
  supplier_name     TEXT,
  status            TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED')),
  received_at       TIMESTAMPTZ NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT stock_lots_target_ck CHECK (num_nonnulls(ring_variant_id, gemstone_id) = 1),
  CONSTRAINT stock_lots_reserved_ck CHECK (quantity_reserved BETWEEN 0 AND quantity_on_hand)
);

CREATE INDEX stock_lots_variant_idx ON inventory.stock_lots (ring_variant_id, received_at);

CREATE INDEX stock_lots_gemstone_idx ON inventory.stock_lots (gemstone_id, received_at);

CREATE TABLE inventory.stock_allocations (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_item_component_id UUID NOT NULL REFERENCES ordering.ring_item_components (id),
  stock_lot_id           UUID NOT NULL REFERENCES inventory.stock_lots (id),
  quantity               INTEGER NOT NULL CHECK (quantity > 0),
  status                 TEXT NOT NULL CHECK (status IN ('RESERVED','ISSUED','RELEASED','SCRAPPED')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX stock_allocations_reserved_uq ON inventory.stock_allocations (ring_item_component_id, stock_lot_id) WHERE status = 'RESERVED';

CREATE INDEX stock_allocations_component_idx ON inventory.stock_allocations (ring_item_component_id);

CREATE INDEX stock_allocations_lot_idx ON inventory.stock_allocations (stock_lot_id);

CREATE TABLE inventory.stock_movements (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stock_lot_id         UUID NOT NULL REFERENCES inventory.stock_lots (id),
  allocation_id        UUID REFERENCES inventory.stock_allocations (id),
  movement_type        TEXT NOT NULL,
  quantity_change      INTEGER NOT NULL,
  reason               TEXT,
  performed_by_user_id UUID NOT NULL REFERENCES iam.users (id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT stock_movements_sign_ck CHECK (
    CASE movement_type
      WHEN 'RECEIVE' THEN quantity_change > 0
      WHEN 'ISSUE'   THEN quantity_change < 0
      WHEN 'RETURN'  THEN quantity_change > 0
      WHEN 'ADJUST'  THEN quantity_change <> 0
      ELSE false
    END),
  CONSTRAINT stock_movements_allocation_ck CHECK ((movement_type IN ('ISSUE','RETURN')) = (allocation_id IS NOT NULL)),
  CONSTRAINT stock_movements_reason_ck CHECK (movement_type <> 'ADJUST' OR reason IS NOT NULL)
);

CREATE INDEX stock_movements_lot_idx ON inventory.stock_movements (stock_lot_id, created_at);

CREATE INDEX stock_movements_allocation_idx ON inventory.stock_movements (allocation_id);

CREATE TABLE inventory.custom_blank_orders (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_item_component_id UUID NOT NULL REFERENCES ordering.ring_item_components (id),
  supplier_name          TEXT NOT NULL CHECK (supplier_name <> ''),
  unit_cost_vnd          BIGINT NOT NULL CHECK (unit_cost_vnd >= 0),
  cad_reference          TEXT,
  status                 TEXT NOT NULL CHECK (status IN ('ORDERED','QC_PASSED','QC_FAILED','ISSUED','SCRAPPED','CANCELLED')),
  expected_at            DATE,
  qc_at                  TIMESTAMPTZ,
  qc_by_user_id          UUID REFERENCES iam.users (id),
  reason                 TEXT,
  ordered_by_user_id     UUID NOT NULL REFERENCES iam.users (id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT custom_blank_orders_qc_pair_ck CHECK ((qc_at IS NULL) = (qc_by_user_id IS NULL)),
  CONSTRAINT custom_blank_orders_qc_ck CHECK (
    (status NOT IN ('QC_PASSED','QC_FAILED','ISSUED','SCRAPPED') OR qc_at IS NOT NULL)
    AND (status <> 'ORDERED' OR qc_at IS NULL)),
  CONSTRAINT custom_blank_orders_reason_ck CHECK (status NOT IN ('QC_FAILED','SCRAPPED','CANCELLED') OR reason IS NOT NULL)
);

CREATE UNIQUE INDEX custom_blank_orders_one_open_uq ON inventory.custom_blank_orders (ring_item_component_id)
  WHERE status IN ('ORDERED','QC_PASSED','ISSUED');

CREATE INDEX custom_blank_orders_component_idx ON inventory.custom_blank_orders (ring_item_component_id);

-- ===================== 8. PERSONALIZATION (2 bảng) =====================

CREATE TABLE personalization.engraving_sources (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id         UUID NOT NULL REFERENCES iam.users (id),
  source_type         TEXT NOT NULL CHECK (source_type IN ('FINGERPRINT','SOUNDWAVE')),
  name                TEXT NOT NULL CHECK (name <> ''),
  raw_asset_id        UUID REFERENCES platform.assets (id),
  processed_asset_id  UUID REFERENCES platform.assets (id),
  consent_version     TEXT NOT NULL,
  consented_at        TIMESTAMPTZ NOT NULL,
  captured_by_user_id UUID REFERENCES iam.users (id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ,
  CONSTRAINT engraving_sources_consent_ck CHECK (consented_at <= created_at),
  CONSTRAINT engraving_sources_capturer_ck CHECK ((source_type = 'FINGERPRINT') = (captured_by_user_id IS NOT NULL)),
  CONSTRAINT engraving_sources_deleted_ck CHECK (
    CASE WHEN deleted_at IS NULL THEN raw_asset_id IS NOT NULL
         ELSE raw_asset_id IS NULL AND processed_asset_id IS NULL END)
);

CREATE INDEX engraving_sources_customer_idx ON personalization.engraving_sources (customer_id, source_type);

CREATE TABLE personalization.ring_engravings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_item_id        UUID NOT NULL REFERENCES ordering.ring_items (id),
  engraving_type      TEXT NOT NULL CHECK (engraving_type IN ('TEXT','SOUNDWAVE','FINGERPRINT')),
  zone_code           TEXT NOT NULL,
  engraving_source_id UUID REFERENCES personalization.engraving_sources (id),
  text_content        TEXT,
  engraving_config    JSONB,
  artwork_asset_id    UUID REFERENCES platform.assets (id),
  status              TEXT NOT NULL DEFAULT 'WAITING_CONTENT' CHECK (status IN ('WAITING_CONTENT','WAITING_CONFIRM','CONFIRMED')),
  confirmed_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ring_item_id, zone_code),
  CONSTRAINT ring_engravings_type_ck CHECK (
    CASE WHEN engraving_type = 'TEXT' THEN engraving_source_id IS NULL ELSE text_content IS NULL END),
  CONSTRAINT ring_engravings_content_ck CHECK (
    status = 'WAITING_CONTENT'
    OR (num_nonnulls(engraving_source_id, text_content) = 1 AND engraving_config IS NOT NULL AND artwork_asset_id IS NOT NULL)),
  CONSTRAINT ring_engravings_confirmed_ck CHECK ((status = 'CONFIRMED') = (confirmed_at IS NOT NULL))
);

CREATE INDEX ring_engravings_source_idx ON personalization.ring_engravings (engraving_source_id);

-- ===================== 9. PRODUCTION (2 bảng) =====================

CREATE TABLE production.work_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_code     TEXT NOT NULL UNIQUE,
  ring_item_id        UUID NOT NULL REFERENCES ordering.ring_items (id),
  work_type           TEXT NOT NULL CHECK (work_type IN ('PRODUCTION','REWORK','WARRANTY')),
  jeweler_user_id     UUID NOT NULL REFERENCES iam.users (id),
  assigned_by_user_id UUID REFERENCES iam.users (id),
  status              TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED','IN_PROGRESS','PENDING_QC','COMPLETED','CANCELLED')),
  instructions        TEXT,
  issue_note          TEXT,
  due_date            DATE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at          TIMESTAMPTZ,
  completed_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT work_orders_assigned_ck CHECK (assigned_by_user_id IS NOT NULL OR work_type = 'WARRANTY'),
  CONSTRAINT work_orders_started_ck CHECK (
    (status <> 'ASSIGNED' OR started_at IS NULL)
    AND (status NOT IN ('IN_PROGRESS','PENDING_QC','COMPLETED') OR started_at IS NOT NULL)),
  CONSTRAINT work_orders_completed_ck CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
  CONSTRAINT work_orders_issue_ck CHECK (issue_note IS NULL OR status IN ('ASSIGNED','IN_PROGRESS'))
);

CREATE UNIQUE INDEX work_orders_one_open_uq ON production.work_orders (ring_item_id)
  WHERE status IN ('ASSIGNED','IN_PROGRESS','PENDING_QC');

CREATE INDEX work_orders_ring_idx ON production.work_orders (ring_item_id, created_at);

CREATE INDEX work_orders_jeweler_idx ON production.work_orders (jeweler_user_id, status);

CREATE INDEX work_orders_due_idx ON production.work_orders (status, due_date);

CREATE TABLE production.qc_checks (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id      UUID NOT NULL REFERENCES production.work_orders (id),
  result             TEXT NOT NULL CHECK (result IN ('PASSED','FAILED')),
  checklist          JSONB NOT NULL CHECK (jsonb_typeof(checklist) = 'object'),
  note               TEXT,
  checked_by_user_id UUID NOT NULL REFERENCES iam.users (id),
  checked_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qc_checks_note_ck CHECK (result = 'PASSED' OR note IS NOT NULL)
);

CREATE UNIQUE INDEX qc_checks_one_passed_uq ON production.qc_checks (work_order_id) WHERE result = 'PASSED';

CREATE INDEX qc_checks_work_order_idx ON production.qc_checks (work_order_id, checked_at);

-- ===================== 10. FULFILLMENT (4 bảng) =====================

CREATE TABLE fulfillment.delivery_trips (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_code         TEXT NOT NULL UNIQUE,
  trip_date         DATE NOT NULL,
  shift             TEXT NOT NULL CHECK (shift IN ('MORNING','AFTERNOON')),
  shipper_user_id   UUID NOT NULL REFERENCES iam.users (id),
  status            TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','IN_PROGRESS','CLOSED','CANCELLED')),
  started_at        TIMESTAMPTZ,
  closed_at         TIMESTAMPTZ,
  closed_by_user_id UUID REFERENCES iam.users (id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT delivery_trips_started_ck CHECK ((status IN ('IN_PROGRESS','CLOSED')) = (started_at IS NOT NULL)),
  CONSTRAINT delivery_trips_closed_ck CHECK (
    (status = 'CLOSED') = (closed_at IS NOT NULL) AND (closed_at IS NULL) = (closed_by_user_id IS NULL))
);

CREATE UNIQUE INDEX delivery_trips_one_running_uq ON fulfillment.delivery_trips (shipper_user_id) WHERE status = 'IN_PROGRESS';

CREATE UNIQUE INDEX delivery_trips_one_per_shift_uq ON fulfillment.delivery_trips (shipper_user_id, trip_date, shift) WHERE status <> 'CANCELLED';

CREATE INDEX delivery_trips_date_idx ON fulfillment.delivery_trips (trip_date, shift);

CREATE INDEX delivery_trips_shipper_idx ON fulfillment.delivery_trips (shipper_user_id, trip_date);

CREATE TABLE fulfillment.deliveries (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id             UUID NOT NULL REFERENCES ordering.orders (id),
  delivery_date        DATE NOT NULL,
  shift                TEXT NOT NULL CHECK (shift IN ('MORNING','AFTERNOON','ALL_DAY')),
  status               TEXT NOT NULL CHECK (status IN ('PROPOSED','HOLD','BOOKED','OUT_FOR_DELIVERY','DELIVERED','FAILED','REJECTED','CANCELLED')),
  hold_expires_at      TIMESTAMPTZ,
  trip_id              UUID REFERENCES fulfillment.delivery_trips (id),
  stop_no              INTEGER CHECK (stop_no > 0),
  estimated_arrival_at TIMESTAMPTZ,
  failure_reason       TEXT,
  fault_party          TEXT CHECK (fault_party IN ('CUSTOMER','MEMORA')),
  evidence_asset_id    UUID REFERENCES platform.assets (id),
  delivered_at         TIMESTAMPTZ,
  returned_at          TIMESTAMPTZ,
  returned_to_user_id  UUID REFERENCES iam.users (id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trip_id, stop_no),
  CONSTRAINT deliveries_hold_ck CHECK (status <> 'HOLD' OR hold_expires_at IS NOT NULL),
  CONSTRAINT deliveries_trip_ck CHECK (
    (trip_id IS NULL) = (stop_no IS NULL)
    AND (status NOT IN ('OUT_FOR_DELIVERY','DELIVERED','FAILED','REJECTED') OR trip_id IS NOT NULL)
    AND (status <> 'CANCELLED' OR trip_id IS NULL)),
  CONSTRAINT deliveries_delivered_ck CHECK ((status = 'DELIVERED') = (delivered_at IS NOT NULL)),
  CONSTRAINT deliveries_failure_ck CHECK (
    (status NOT IN ('FAILED','REJECTED') OR failure_reason IS NOT NULL)
    AND (fault_party IS NULL OR status IN ('FAILED','REJECTED'))),
  CONSTRAINT deliveries_returned_ck CHECK (
    (returned_at IS NULL) = (returned_to_user_id IS NULL)
    AND (returned_at IS NULL OR status IN ('FAILED','REJECTED')))
);

CREATE UNIQUE INDEX deliveries_one_booked_uq ON fulfillment.deliveries (order_id) WHERE status IN ('BOOKED','OUT_FOR_DELIVERY');

CREATE UNIQUE INDEX deliveries_one_hold_uq ON fulfillment.deliveries (order_id) WHERE status IN ('PROPOSED','HOLD');

CREATE INDEX deliveries_order_idx ON fulfillment.deliveries (order_id, created_at);

CREATE INDEX deliveries_date_idx ON fulfillment.deliveries (delivery_date, status);

CREATE TABLE fulfillment.delivery_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           UUID NOT NULL REFERENCES ordering.orders (id),
  request_type       TEXT NOT NULL CHECK (request_type IN ('SAME_DAY','SUPPORT')),
  customer_note      TEXT,
  status             TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROPOSED','CONFIRMED','REJECTED','CANCELLED')),
  delivery_id        UUID REFERENCES fulfillment.deliveries (id),
  proposed_fee_vnd   BIGINT CHECK (proposed_fee_vnd >= 0),
  reply_note         TEXT,
  replied_by_user_id UUID REFERENCES iam.users (id),
  replied_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT delivery_requests_support_ck CHECK (
    (request_type <> 'SUPPORT' OR customer_note IS NOT NULL)
    AND (request_type = 'SUPPORT' OR (status <> 'PROPOSED' AND proposed_fee_vnd IS NULL))),
  CONSTRAINT delivery_requests_delivery_ck CHECK (status NOT IN ('PROPOSED','CONFIRMED') OR delivery_id IS NOT NULL),
  CONSTRAINT delivery_requests_replied_ck CHECK (
    (status <> 'PENDING' OR replied_at IS NULL)
    AND (status NOT IN ('PROPOSED','CONFIRMED','REJECTED') OR replied_at IS NOT NULL)
    AND (replied_by_user_id IS NULL OR replied_at IS NOT NULL)),
  CONSTRAINT delivery_requests_rejected_ck CHECK (status <> 'REJECTED' OR reply_note IS NOT NULL)
);

CREATE UNIQUE INDEX delivery_requests_one_open_uq ON fulfillment.delivery_requests (order_id) WHERE status IN ('PENDING','PROPOSED');

CREATE INDEX delivery_requests_order_idx ON fulfillment.delivery_requests (order_id, created_at);

CREATE INDEX delivery_requests_status_idx ON fulfillment.delivery_requests (status, created_at);

CREATE TABLE fulfillment.shipper_schedules (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipper_user_id    UUID NOT NULL REFERENCES iam.users (id),
  weekday            INTEGER CHECK (weekday BETWEEN 1 AND 7),
  work_date          DATE,
  shift              TEXT NOT NULL CHECK (shift IN ('MORNING','AFTERNOON','ALL_DAY','OFF')),
  effective_from     DATE,
  reason             TEXT,
  created_by_user_id UUID NOT NULL REFERENCES iam.users (id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shipper_user_id, weekday, effective_from),
  UNIQUE (shipper_user_id, work_date),
  CONSTRAINT shipper_schedules_kind_ck CHECK (
    num_nonnulls(weekday, work_date) = 1
    AND (weekday IS NULL) = (effective_from IS NULL)
    AND (work_date IS NULL OR reason IS NOT NULL))
);

-- ===================== 11. AFTER-SALES (3 bảng) =====================

CREATE TABLE after_sales.services (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL CHECK (name <> ''),
  service_type  TEXT NOT NULL CHECK (service_type IN ('WARRANTY','FREE_MAINTENANCE','PAID_MAINTENANCE')),
  price_vnd     BIGINT CHECK (price_vnd >= 0),
  duration_days INTEGER NOT NULL DEFAULT 1 CHECK (duration_days >= 0),
  price_note    TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT services_price_ck CHECK (
    (price_vnd IS NOT NULL OR NOT is_active)
    AND (service_type = 'PAID_MAINTENANCE' OR coalesce(price_vnd, -1) = 0)
    AND (service_type <> 'PAID_MAINTENANCE' OR coalesce(price_vnd, 1) > 0))
);

CREATE TABLE after_sales.claims (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_code          TEXT NOT NULL UNIQUE,
  ring_item_id        UUID NOT NULL REFERENCES ordering.ring_items (id),
  serial_no           TEXT NOT NULL CHECK (serial_no <> ''),
  requester_user_id   UUID NOT NULL REFERENCES iam.users (id),
  requester_relation  TEXT,
  requested_type      TEXT NOT NULL CHECK (requested_type IN ('WARRANTY','MAINTENANCE','EXCHANGE','RETURN')),
  description         TEXT NOT NULL CHECK (description <> ''),
  evidence_asset_ids  UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  status              TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','NEEDS_INFO','WAITING_PRODUCT','UNDER_REVIEW','WAITING_CONFIRMATION','IN_PROCESS','REFUND_PENDING','READY_FOR_HANDOVER','CLOSED','REJECTED','CANCELLED')),
  received_at         TIMESTAMPTZ,
  received_by_user_id UUID REFERENCES iam.users (id),
  received_condition  TEXT,
  resolution          TEXT CHECK (resolution IN ('REPAIR','EXCHANGE','REFUND','RETURN_AS_IS')),
  resolution_note     TEXT,
  amount_vnd          BIGINT NOT NULL DEFAULT 0 CHECK (amount_vnd >= 0),
  new_serial_no       TEXT UNIQUE CHECK (new_serial_no <> serial_no),
  accepted_at         TIMESTAMPTZ,
  work_order_id       UUID REFERENCES production.work_orders (id),
  payment_id          UUID REFERENCES ordering.payments (id),
  due_at              TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT claims_received_ck CHECK (
    num_nonnulls(received_at, received_by_user_id, received_condition) IN (0, 3)
    AND (status NOT IN ('UNDER_REVIEW','IN_PROCESS','REFUND_PENDING','READY_FOR_HANDOVER','CLOSED') OR received_at IS NOT NULL)
    AND (status NOT IN ('SUBMITTED','WAITING_PRODUCT','REJECTED','CANCELLED') OR received_at IS NULL)),
  CONSTRAINT claims_new_serial_ck CHECK (
    (new_serial_no IS NULL OR coalesce(resolution, '') = 'EXCHANGE')
    AND (coalesce(resolution, '') <> 'EXCHANGE' OR status NOT IN ('READY_FOR_HANDOVER','CLOSED') OR new_serial_no IS NOT NULL)),
  CONSTRAINT claims_due_ck CHECK (due_at IS NULL OR closed_at IS NULL),
  CONSTRAINT claims_resolution_ck CHECK (
    status NOT IN ('WAITING_CONFIRMATION','IN_PROCESS','REFUND_PENDING','READY_FOR_HANDOVER','CLOSED')
    OR (resolution IS NOT NULL AND resolution_note IS NOT NULL)),
  CONSTRAINT claims_accepted_ck CHECK (
    status NOT IN ('IN_PROCESS','REFUND_PENDING','READY_FOR_HANDOVER','CLOSED') OR accepted_at IS NOT NULL),
  CONSTRAINT claims_in_process_ck CHECK (
    status <> 'IN_PROCESS' OR (coalesce(resolution, '') IN ('REPAIR','EXCHANGE') AND work_order_id IS NOT NULL)),
  CONSTRAINT claims_refund_pending_ck CHECK (status <> 'REFUND_PENDING' OR coalesce(resolution, '') = 'REFUND'),
  CONSTRAINT claims_amount_ck CHECK (amount_vnd = 0 OR coalesce(resolution, '') IN ('REPAIR','REFUND')),
  CONSTRAINT claims_rejected_ck CHECK (status <> 'REJECTED' OR resolution_note IS NOT NULL),
  CONSTRAINT claims_payment_ck CHECK (status <> 'CLOSED' OR amount_vnd = 0 OR payment_id IS NOT NULL),
  CONSTRAINT claims_closed_ck CHECK ((status IN ('CLOSED','REJECTED','CANCELLED')) = (closed_at IS NOT NULL))
);

CREATE UNIQUE INDEX claims_one_open_uq ON after_sales.claims (ring_item_id) WHERE status NOT IN ('CLOSED','REJECTED','CANCELLED');

CREATE INDEX claims_ring_idx ON after_sales.claims (ring_item_id, created_at);

CREATE INDEX claims_status_idx ON after_sales.claims (status, created_at);

CREATE INDEX claims_requester_idx ON after_sales.claims (requester_user_id, created_at);

CREATE INDEX claims_serial_idx ON after_sales.claims (serial_no);

CREATE INDEX claims_due_idx ON after_sales.claims (due_at) WHERE due_at IS NOT NULL;

CREATE TABLE after_sales.claim_services (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id         UUID NOT NULL REFERENCES after_sales.claims (id),
  service_id       UUID NOT NULL REFERENCES after_sales.services (id),
  coverage_type    TEXT NOT NULL CHECK (coverage_type IN ('WARRANTY','FREE_MAINTENANCE','PAID_MAINTENANCE','SERVICE_WARRANTY')),
  quantity         INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_vnd   BIGINT NOT NULL DEFAULT 0 CHECK (unit_price_vnd >= 0),
  material_fee_vnd BIGINT NOT NULL DEFAULT 0 CHECK (material_fee_vnd >= 0),
  note             TEXT,
  CONSTRAINT claim_services_price_ck CHECK (
    (coverage_type = 'PAID_MAINTENANCE') = (unit_price_vnd + material_fee_vnd > 0))
);

CREATE INDEX claim_services_claim_idx ON after_sales.claim_services (claim_id);
