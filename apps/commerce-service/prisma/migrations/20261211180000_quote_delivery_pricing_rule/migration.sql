-- Pricing rules (Kiệt, 2026-12-11): the DELIVERY_FEE rule frozen with a quote's delivery_amount.
-- Additive and nullable: existing quotes keep NULL (no rule was read for them).
ALTER TABLE "ordering"."quotes" ADD COLUMN "delivery_pricing_rule_id" UUID;

ALTER TABLE "ordering"."quotes"
  ADD CONSTRAINT "ordering_quotes_delivery_pricing_rule_id_fk"
  FOREIGN KEY ("delivery_pricing_rule_id") REFERENCES "pricing"."pricing_rules"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
