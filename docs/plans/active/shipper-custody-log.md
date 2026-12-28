# Shipper custody log and ring name (D-GAP-04, D-GAP-06)

- Branch: `feat/fulfillment-shipper-custody-log`
- Domain: `fulfillment` (Operations)
- Source: `MEMORA_Deliverer_BE_Gap_Request.md`, items D-GAP-04 and D-GAP-06
- Status: IMPLEMENTED. Kiệt approved G4-1..G4-4 and G6-1..G6-3 in chat on 2026-12-11 and asked to release.

## Decisions

| ID | Decision |
| --- | --- |
| G4-1 | `custody.releasedAt` comes from the real `STORE_RELEASE` event of this delivery on its current trip. It is never derived from `publishedAt`. |
| G4-2 | Codes are kept separate: `custody.expected` (trip manifest), `custody.received` (the shipper's STAFF_RECEIVE scan) and `custody.reported` (the shipper's latest dispatch exception). The legacy `packageCode`/`sealCode`/`condition` fields stay. |
| G4-3 | `custody.events[]` holds `STORE_RELEASE`, `STAFF_RECEIVE`, `DISPATCH_EXCEPTION` and `STORE_RETURN_RECEIVE` of this attempt on its current trip, whoever recorded them. Each entry has `type`, `at`, `issueCode` and `condition`. A dispatch exception also has `status` (OPEN/RESOLVED) and `resolvedAt`. The list never includes the raw payload, recovery internals, earlier attempts or other trips. |
| G4-4 | For `MISSING_PACKAGE`, `reported.packageCode` and `reported.sealCode` are absent. The receive guard is unchanged. |
| G6-1 | `rings[].templateName` comes from the Commerce production context. It is absent when Commerce fails. |
| G6-2 | No SKU, accessories, delivery note or gift flag, because the system has no official source for them. Mobile hides those sections. |
| G6-3 | There is one package per stop. |

## Rules

- A dispatch exception is OPEN while its `processed_at` is null. This is the same rule `requireDispatchUnblocked` uses.
- `custody` now appears as soon as the package was released, even before the scan.
- The legacy code fields stay empty until the shipper observed the package. Use `scannedAt` or `received` to tell whether it was received.
- Only the detail read changes: `GET /fulfillment/deliveries/{id}`.

## Compatibility

All proto changes are additive:

- `OwnDeliveryCustody` fields 7–11.
- New messages `OwnDeliveryPackageCodes`, `OwnDeliveryCustodyReceipt`, `OwnDeliveryCustodyReport` and `OwnDeliveryCustodyEvent`.
- `OwnDeliveryRing.template_name = 5`.

No migration is needed.

## Config

The production `operations.env` now has the Store name, address and phone. A backup of the previous file is in `server-secrets/old/2026-12-11-before-store-contact/`.
