-- MF04 5.3 (BR29, BR30): claim SLA milestones and business holidays.
-- Additive only: two new tables in schema after_sales. claim_events already allows the event types
-- SLA_PAUSED and SLA_RESUMED (0_baseline CHECK, kept by 20261201120000), so that CHECK is not touched.
-- No cross-service FK: user ids are logical references to IAM.
BEGIN;

CREATE TABLE after_sales.claim_sla_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL,
  milestone VARCHAR(20) NOT NULL,
  started_at TIMESTAMPTZ(6) NOT NULL,
  due_at TIMESTAMPTZ(6) NOT NULL,
  met_at TIMESTAMPTZ(6),
  overdue_at TIMESTAMPTZ(6),
  paused_at TIMESTAMPTZ(6),
  paused_total_ms BIGINT NOT NULL DEFAULT 0,
  pause_reason TEXT,
  paused_by_user_id UUID,
  owner_notified_at TIMESTAMPTZ(6),
  managers_notified_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT after_sales_claim_sla_milestones_milestone_ck
    CHECK (milestone IN ('TRIAGE', 'DECISION', 'INSPECTION', 'QUOTE', 'COMPLETION')),
  CONSTRAINT after_sales_claim_sla_milestones_paused_total_ck CHECK (paused_total_ms >= 0),
  CONSTRAINT after_sales_claim_sla_milestones_pause_reason_ck
    CHECK (paused_at IS NULL OR (pause_reason IS NOT NULL AND length(pause_reason) BETWEEN 1 AND 500)),
  CONSTRAINT after_sales_claim_sla_milestones_claim_id_fk
    FOREIGN KEY (claim_id) REFERENCES after_sales.claims (id) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE UNIQUE INDEX after_sales_claim_sla_milestones_claim_milestone_uq
  ON after_sales.claim_sla_milestones (claim_id, milestone);

-- The scan and the Manager queue filter only look at unmet milestones.
CREATE INDEX after_sales_claim_sla_milestones_open_idx
  ON after_sales.claim_sla_milestones (due_at)
  WHERE met_at IS NULL;

CREATE TABLE after_sales.business_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL,
  name VARCHAR(150) NOT NULL,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT after_sales_business_holidays_holiday_date_uq UNIQUE (holiday_date)
);

COMMIT;
