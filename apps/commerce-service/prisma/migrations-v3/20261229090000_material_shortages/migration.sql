-- Parts of paid rings that the stock cannot cover, one row per part and shortage
-- (docs/plans/active/ordering-v3.md, 8.1). Only blanks from the stock and gemstones: a blank from a
-- workshop is never written here. The program closes and opens rows whenever it holds stock.
CREATE TABLE ordering.material_shortages (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ring_item_component_id UUID NOT NULL REFERENCES ordering.ring_item_components (id),
  missing_quantity       INTEGER NOT NULL CHECK (missing_quantity > 0),
  expected_at            DATE,
  unavailable            BOOLEAN NOT NULL DEFAULT false,
  manager_note           TEXT CHECK (manager_note <> ''),
  customer_choice        TEXT CHECK (customer_choice IN ('WAIT','SUBSTITUTE','CANCEL')),
  chosen_at              TIMESTAMPTZ,
  closed_at              TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT material_shortages_answer_ck CHECK (NOT unavailable OR expected_at IS NULL),
  CONSTRAINT material_shortages_choice_ck CHECK ((customer_choice IS NULL) = (chosen_at IS NULL)),
  CONSTRAINT material_shortages_wait_ck CHECK (NOT unavailable OR customer_choice IS DISTINCT FROM 'WAIT')
);

CREATE UNIQUE INDEX material_shortages_open_uq ON ordering.material_shortages (ring_item_component_id)
  WHERE closed_at IS NULL;

CREATE INDEX material_shortages_component_idx ON ordering.material_shortages (ring_item_component_id);
