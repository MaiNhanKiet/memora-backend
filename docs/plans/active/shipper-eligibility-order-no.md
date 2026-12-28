# Shipper eligibility and order number (D-GAP-01, D-GAP-02)

- Branch: `feat/fulfillment-shipper-eligibility`
- Domain: `fulfillment` (Operations) + `ordering` (Commerce, one read RPC)
- Source: `MEMORA_Deliverer_BE_Gap_Request.md` (Mobile shipper app), items D-GAP-01 and D-GAP-02
- Status: IMPLEMENTED — Kiệt asked on 2026-12-11 "làm D-GAP-01 và D-GAP-02 rồi release"; the design choices below were made by BE.

## D-GAP-01 — eligibility hints

A hint for the app to enable or disable buttons. Every write still checks under its lock.

`ShipperEligibility = { state: 'ALLOWED' | 'BLOCKED', reasons: string[] }`

| Where | Field | When present |
| --- | --- | --- |
| `GET /fulfillment/deliveries/assigned` `trips[].stops[]` | `pickupEligibility` | trip PUBLISHED, else null |
| `GET /fulfillment/deliveries/assigned` `trips[]` | `startTripEligibility` | trip PUBLISHED, else null |
| `GET /fulfillment/deliveries/{id}` `delivery` | `pickupEligibility` | the delivery's trip PUBLISHED, else null |

Pickup (STAFF_RECEIVE) reasons: `NOT_RELEASED` (delivery ASSIGNED), `DELIVERY_NOT_READY` (other status than READY_FOR_PICKUP), `ALREADY_RECEIVED`, `DISPATCH_EXCEPTION_OPEN` (unprocessed DISPATCH_EXCEPTION of this delivery on this trip), `HANDOVER_RECOVERY_OPEN` (unprocessed HANDOVER_DAMAGE_EXCEPTION of the order).

Start trip (START_TRIP) reasons: `NOT_TRIP_DATE` (Vietnam date), `EMPTY_MANIFEST`, `PACKAGES_NOT_RECEIVED`, `DISPATCH_EXCEPTION_OPEN`, `HANDOVER_RECOVERY_OPEN`.

Computed in `delivery/application/shipper-eligibility.ts` from facts read in the same snapshot as the dashboard (`readOpenBlockers` in `shipper-delivery-queries.ts`).

## D-GAP-02 — order number

- Commerce: internal RPC `OrderingService.GetOrderNumbers({orderIds}) → {items[{orderId, orderNo}]}`; at most 200 ids, UUIDs only.
- Operations: `OrderMilestones.getOrderNumbers` (batches of 200). One call per dashboard or history read; the detail read reuses `GetPickupOrderContext.orderNumber` already fetched.
- HTTP: `orderNo` (null when Commerce cannot answer) on `deliveries[].summary`, `trips[].stops[]`, the detail `delivery`, and history `stops[]`. A Commerce failure never fails the read.
- The order number is not personal data, so history and closed trips keep it.

## Compatibility

Proto fields are additive (`DeliverySummary.order_no=18`, `DeliveryTripSummary.start_trip_eligibility=17`, `DeliveryTripStopSummary.pickup_eligibility=20/order_no=21`, `OwnDeliveryStop.pickup_eligibility=13/order_no=14`, `OwnDeliveryHistoryStop.order_no=12`). No migration.

## Not done

D-GAP-04, D-GAP-06 (awaiting decisions); D-GAP-07, D-GAP-08 need BA.
