# Deliverer DEL-BE-01..06 and Jeweler J-BE-01/02

- Branch: `feat/fulfillment-shipper-priority`
- Domains: `fulfillment`, `production` (Operations); Gateway DTOs only
- Sources: `Downloads/fix/MEMORA_Deliverer_BE_Priority_Requirements.md`, `Downloads/fix/MEMORA_Jeweler_BE_API_Handoff.md`
- Status: IMPLEMENTED. Kiệt approved the scope and the decisions below in chat on 2026-12-11 and asked to release.

## Approved decisions

| Item | Decision |
| --- | --- |
| Scope | DEL-BE-06, DEL-BE-01, DEL-BE-02, the remaining parts of DEL-BE-03/04, and J-BE-01/02. |
| DEL-BE-01 | When Commerce fails: state `UNKNOWN` with reason `ORDER_STATUS_UNKNOWN`, never ALLOWED. If Operations reasons exist, the state is BLOCKED and also carries `ORDER_STATUS_UNKNOWN`. |
| DEL-BE-06 | When some stops have no point, the route is still drawn, with `complete:false` and `missingStopCount`. |
| J-BE-01 | Facts plus `workState`/`endReason`. Ended Work Orders stay in the assigned list, marked ENDED. |
| J-BE-02 | The jeweler sees QC notes, failed criteria and the disposition. A REWORK Work Order carries the instruction and the source QC. The REMAKE reason is shown; the SCRAP reason is not. |

## Changes

### DEL-BE-06: coordinates and route

- `findDeliveryPoints`: takes the newest non-cancelled booking **of the same attempt**, matched by `redeliveryId` through `bookingBelongsTo`. If that booking has no point, the delivery gets no point; an older booking is never used. If the attempt has no booking, the point comes from its own `address_snapshot_json`.
- Route cache key = `tripId:revision:` plus the ordered points, so moving a pin creates a new route.
- `routeGeometry.complete` and `routeGeometry.missingStopCount` are added.

### DEL-BE-01: `delivery.verifyEligibility` and `delivery.completeEligibility` (detail)

- Present while the trip is PUBLISHED or IN_PROGRESS.
- Computed from:
  - `requireInTransit`: trip IN_PROGRESS, delivery OUT_FOR_DELIVERY, booking SCHEDULED on the delivery date, redelivery fee paid, no open dispatch or handover exception;
  - the QR session: CREATED, VERIFIED or EXPIRED, plus the 15-minute window;
  - the Commerce `requireEligible` check.
- `completeEligibility` does not read the Final QC proof. The write still checks it.

### DEL-BE-02: `trips[].incidents[]`

| Field | Meaning |
| --- | --- |
| `status = OPEN` | No decision yet. |
| `status = RETURN_DECIDED` | A `DELIVERY_OPERATIONAL_RETURN` exists. |
| `status = RETURNED` | The Store received every affected package back on this trip. |
| `status = CLEARED` | A dispatch exception processed without a return. |
| `nextAction` | `WAIT_FOR_OPERATIONS` for an open dispatch exception; `RETURN_TO_STORE` after the decision. An open REPORT_INCIDENT gives no instruction. |
| Other fields | `decidedAt`, `resolvedAt`, `affectedDeliveryIds`, `pendingReturnDeliveryIds`. |

The custody `reported.status` from release `07d9192d` keeps its meaning ("is it still blocking"). Its `resolvedAt` is when the exception was processed.

### DEL-BE-03

- **Detail** has `timeline[] {type, at, actorRole?}` with these milestones: STORE_RELEASE, STAFF_RECEIVE, DISPATCH_EXCEPTION, TRIP_STARTED, QR_VERIFIED (current session), HANDED_OVER, DELIVERY_FAILED, OPERATIONAL_RETURN, STORE_RETURN_RECEIVE, TRIP_CLOSED.
- Each milestone comes from a real record. The timeline covers the current trip only.
- **History** stops add `handedOverAt`, `handoverRecordId` and `failedAt`.

### DEL-BE-04

- `trips[].plannedDepartureAt` = trip date + `ROUTE_DEPARTURE_TIME` (+07:00).
- `returnDeadlineAt` is not added, because there is no business rule for it.

### J-BE-01: assigned list and detail

New fields:
- `pendingIncidentCount`, counting only PENDING incidents;
- `currentStep.blockedByIncident`;
- `completedAt`;
- `qcRound` (with `disposition`);
- `workState`: TO_DO / IN_PROGRESS / BLOCKED / AWAITING_QC / QC_FAILED_AWAITING_DECISION / ENDED;
- `endReason`: QC_PASSED / REWORK_ISSUED / REMAKE_ISSUED / SCRAPPED / CANCELLED.

The list reads incidents and QC results in two batch queries per page.

### J-BE-02

- **Detail:** `qcRound.notes` and `qcRound.failedCriteria`.
- **`correctiveContext`** on a REWORK or REMAKE Work Order:
  - source QC: result, notes, failed criteria;
  - REWORK: the reason, `evidenceNote` and the step to redo;
  - REMAKE: the remake reason.
- **History-detail:** `qcRounds[].notes` and `qcRounds[].failedCriteria`.

## Config

The Store name and address in `operations.env` must be in double quotes, because the deploy script reads the file with bash. `deploy/secrets/operations.env.example` was updated to say so.

## Not done

- DEL-BE-05 (NOT_AVAILABLE for SKU and notes).
- `returnDeadlineAt`.
- J-BE-03..08.
- Evidence photos (J-BE-08).
