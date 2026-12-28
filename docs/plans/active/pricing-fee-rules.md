# Pricing rules: DELIVERY / CANCELLATION / REDELIVERY fees and the rule lifecycle

- Branch: `feat/pricing-rule-lifecycle`
- Domains: `pricing`, `ordering`, `design` (Commerce), `fulfillment` (Operations), Gateway
- Sources: `Downloads/message/2026-12-11_FE-to-BE_pricing-rules.md`, `…_pricing-rules-decisions.md`, `…_BE-to-FE_pricing-rules-scopes.md`
- Status: IMPLEMENTED on the branch. Kiệt's decisions were relayed by the portal session on 2026-12-11. **The seed and the release wait for Kiệt's direct approval in the BE session.**

## Decisions (Kiệt, 2026-12-11)

- The 3 fee types are read from the `ACTIVE` rule of their scope.
  - A fee of 0 is valid.
  - A missing rule → `409 PRICING_RULE_MISSING:<ruleType>:<scope>`.
  - The amount and the `pricing_rule_id` are frozen where they are applied.
- This **reopens and replaces** the decisions of 2026-12-07 (free delivery), 2026-12-04 (cancellation by actual cost only) and `REDELIVERY_FEE_VND`.
- **Scopes:**
  - Delivery: `STORE_AREA`.
  - Cancellation: `BEFORE_PRODUCTION_LOCK`, `IN_PRODUCTION`, `READY_FOR_HANDOVER`.
  - Redelivery: `CUSTOMER_AT_FAULT`, `NO_CUSTOMER_FAULT`, `MEMORA_FAULT`.
- **`config`:** exactly `{ base_fee }` (whole VND, ≥ 0).
- **Q3 (when the delivery fee is paid):** in the last payment, never in P1.
- **Cancellation:**
  - The rule gives the suggested fee; the Manager still enters `approvedCost`, capped at what was paid.
  - `memoraFault: true` means `approvedCost` must be 0 and no rule is needed.
- **Redelivery:** Operations calls Commerce `GetActiveFee`.
- **Rule lifecycle:** PR-07 (delete a draft), PR-08 (archive), PR-10 and PR-11 are approved. Managers keep self-approving (`PRICING_MANAGE`).

## Changes

### Commerce `pricing`

| Item | Change |
| --- | --- |
| New RPCs | `DeletePricingRule` (DRAFT only, 409 `PRICING_RULE_NOT_DRAFT`), `ArchivePricingRule` (ACTIVE → ARCHIVED, `effective_to = now`, 409 `ACTIVE_RULE_CHANGED`), internal `GetActiveFee`. |
| Create rule | Checks the scope against the approved list and `config = {base_fee}` for the 3 fee types (400). `version_no` already auto-increments per type and code (PR-09). |
| List rules | Rejects an unknown `status` (400). Returns `templateCode`, `templateName`, `materialName` and `standardSize` for resize rules (one query). |
| Shared helper | `shared/pricing/infrastructure/active-fee-rules.ts` reads the active fee rule inside the caller's transaction. |

### Commerce `ordering` / `design`

- **Checkout:** the `DELIVERY_FEE` line comes from the rule. `finalTotal` assumes home delivery.
- **Final Quote:**
  - **create, update, preview and the automatic quote of All-NONE orders:** delivery = the rule fee when `fulfillment_mode = DELIVERY`, 0 for pickup. A different `deliveryAmount` → 400 `DELIVERY_FEE_NOT_FROM_RULE`. `400 DELIVERY_IS_FREE` is removed.
  - **Where the fee is stored:** it stays in `quotes.delivery_amount`, with **no new quote line**. The rule id goes in the new column `quotes.delivery_pricing_rule_id` (migration `20261211180000_quote_delivery_pricing_rule`, additive and nullable).
- **Payments:** P1 = 30% of `total − delivery`; P2 (FP/SW) = `ceil((total − delivery) × 0.7) + delivery`; P3 (All-NONE) is the remainder, as before.
- **Delivery handover:** no longer requires `delivery_amount = 0`.
- **Cancellation:**
  - The stage is computed from pre-lock and the order status.
  - `decide` reads the rule (unless `memoraFault`) and stores the stage, `suggestedFee`, `suggestedFeePricingRuleId` and `memoraFault` in `decision_snapshot` (no migration). It checks the stage again under the lock (409 `CANCELLATION_STAGE_CHANGED`).
  - The staff read returns `cancellationStage`, `suggestedFee`, `suggestedFeeStatus` (AVAILABLE / RULE_MISSING / NOT_APPLICABLE) and `memoraFault`.

### Operations `fulfillment`

- New port `REDELIVERY_FEES` + adapter `CommerceRedeliveryFeesClient` (`pricing.proto` added to the Commerce connection).
- `prepareRedelivery` reads the rule of the reason before the transaction and freezes the amount. `REDELIVERY_PREPARED` stores `redeliveryReason`, `pricingRuleId` and `amountDue`.
- `REDELIVERY_FEE_VND` is no longer read.

### Gateway

- `DELETE /admin/pricing/rules/{id}` (204).
- `POST /admin/pricing/rules/{id}/archive` `{expectedActiveRuleId}`.
- Enums for the scope fields and the config check in the create DTO; `status` enum on the list DTO.
- Cancellation decide: `memoraFault`. Cancellation read: the new fields.

## Seed and release order

1. Backup: `backups/memora-20261211-pre-pricing-fee-rules.dump` (taken).
2. Dry-run of `server-scripts/pricing-fee-rules/01_fee_rules.sql`: 7 ACTIVE rules, rolled back (done).
3. **Real seed** (needs Kiệt's approval), then release the code (CI applies the migration).
4. Old test rule `REDELIVERY_FEE CUSTOMER_ABSENT` (1 ACTIVE): Kiệt asked the portal to archive it with PR-08 after the release. The seed does not touch it.

## Not done / notes

- Checkout has no fulfillment mode: a pickup order sends `expectedTotal = finalTotal − deliveryAmount` (no difference while the fee is 0).
- Switching DELIVERY → PICKUP (B1) does not refund a delivery fee already paid. This does not matter while the fee is 0, but needs a decision if the fee becomes non-zero.
- The `REDELIVERY_FEE_VND` setting is left in the database and no longer read. Remove it in a later round.
