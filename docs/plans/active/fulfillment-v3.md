# Fulfillment V3: delivery days, the balance, trips, handover and requests on `memora_v3`

- Branches, each from local `dev`: `refactor/fulfillment-v3-booking` and `refactor/ordering-v3-balance` (7a), `refactor/fulfillment-v3-trips` (7b), `refactor/fulfillment-v3-delivery` (7c), `feat/fulfillment-v3-requests` (7d), `feat/fulfillment-v3-lost-parcel` (7e)
- Domains: `fulfillment` (new V3 domain), `ordering`; small parts in `production` (Commerce service, contracts, Gateway) and the notice texts of Experience
- Sources: `MEMORA_V3_FULFILLMENT_FINAL.md`, `MEMORA_V3_ORDERING_FINAL.md` sections 4 to 5.2, MF03, `docs/V3_API_AUDIT.md` section 4.14
- Status: APPROVED 2026-12-29 with points A to D. The tables `deliveries`, `delivery_trips`, `shipper_schedules` and `delivery_requests` are in the V3 schema already; one column is new, approved the same day: `delivery_requests.delivery_address` (section 6).

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it.

Decisions of the user on top of the V3 documents:

- A. Balance money that arrives after the hold ended is still recorded, the order counts as paid in full, and the customer picks a day again.
- B. Whether a day has room is calculated from the driving time (OSRM) and 15 minutes per stop, as MF03 says: the setting `delivery_stop_minutes`. It was 10 until 2026-12-30.
- C. The delivery code is only shown on the order page of the customer. Never in a notice, an email, a log or an answer to staff.
- D. PayOS is tested with the local stand-in only. The screens of the shipper are made in the local test page, not in the mobile app.

Where the documents differ, the V3 document wins over MF03. Seen so far:

- After the balance is paid the way to receive and the address are locked; only the day can change (V3). MF03 allows more.
- Two failures by the customer: the customer collects at the store, `fulfillment_method`, address and fee stay as they are (V3). MF03 changes the method.
- Collecting at the store has no session (V3). Since 2026-12-30 the order page shows a pickup code and its QR, see 3.6; without it the person is checked as before.
- There is no table for parcels, sessions, batches or incidents. A return is one step: by the store staff while the parcel is intact (R5), else by the Manager (R2).

## 1. Words

- Hold: a `deliveries` row in HOLD. It keeps its place until it is BOOKED or CANCELLED, not until `hold_expires_at`, so nobody else takes the place while PayOS is still being asked.
- Paid in full: what is left (`remainingOf`) is 0 or less.
- Cutoff of a delivery day: `delivery_cutoff_time` (16:00) of the day before.
- Bookable days: before the cutoff time from tomorrow, afterwards from the day after tomorrow, `delivery_booking_days` (30) days counted with the first one, without `store_holidays`.
- Failure by the customer: a FAILED or REJECTED row with `fault_party` CUSTOMER.

Shifts (section 4.1 of the Fulfillment document):

| | Parcels | Leaves | Back by | Minutes on the road |
|---|---|---|---|---|
| MORNING | 08:00 | 08:10 | 11:30 | 200 |
| AFTERNOON | 13:00 | 13:10 | 17:30 | 260 |

A route fits when driving store, stops, store plus `delivery_stop_minutes` for each stop is not more than the minutes on the road. A shipper has at most one route per shift. ALL_DAY of a customer means one of the two.

## 2. Locks

Order, then its payments (`lockOrder`), then `lockDeliveryPlan` (one advisory lock for everything that uses or changes the room of a day: a new hold, a schedule, a plan, a trip). Nothing is asked from OSRM, IAM, PayOS or Experience while a lock is held: read, ask, lock, read again, and start over when it changed (3 times, then 409).

## 3. Part 7a: the day, the balance, collecting at the store

| # | API | Who | Notes |
|---|---|---|---|
| L1 | `GET /delivery-areas/wards`, `GET /delivery-addresses/suggestions`, `GET /delivery-addresses/places/:refId`, `GET /delivery-addresses/reverse` | as today | VietMap, moved to V3 without change |
| K1 | `GET /admin/fulfillment/shipper-schedules` | `delivery.manage` | `from`, `days` (at most 35). Each active shipper: weekly rows in force and to come, and what each day really is |
| K2 | `PUT /admin/fulfillment/shippers/:shipperUserId/weekly-schedule` | `delivery.manage` | `{ effectiveFrom, days: [{ weekday, shift }] }`, 7 days, from tomorrow on |
| K3 | `PUT /admin/fulfillment/shippers/:shipperUserId/special-days/:date` | `delivery.manage` | `{ shift, reason }` |
| K4 | `DELETE /admin/fulfillment/shippers/:shipperUserId/special-days/:date` | `delivery.manage` | Back to the weekly schedule |
| D1 | `GET /orders/:orderId/delivery-slots` | Buyer | Every bookable day with what is free for this address |
| D2 | `PUT /orders/:orderId/delivery-appointment` | Buyer | `{ deliveryDate, shift }`. HOLD, or BOOKED at once when the order is paid in full |
| P1 | `POST /orders/:orderId/payments` | Buyer | As today for the deposit; with READY_FOR_FULFILLMENT the QR of the balance |
| P5 | `POST /admin/orders/:orderId/payments` | `store.handover` | The same balance QR, shown by the staff to a customer in the store |
| O8 | `PUT /orders/:orderId/fulfillment-method` | Buyer | As today, now also ends an open balance QR and a hold |
| S1 | `GET /admin/orders` | `order.read` | `waiting` also takes `PICKUP` and `DELIVERY_DATE` |
| S7 | `POST /admin/orders/:orderId/handover` | `store.handover` | `{ recipientName, recipientChecked: true, ringsChecked: true, note? }` |
| S9 | `POST /admin/orders/:orderId/handover/refuse` | `order.manage` | `{ reason, ringItemIds? }`: the customer looks at the rings in the store and does not take them. The rings wait for a Jeweler again, order PROCESSING, free of charge (added 2026-12-30, `consultation-v3.md` part 9b) |

`OrderDetail` gets `deliveries` (newest first, without CANCELLED), and `customerActions` gets `CHOOSE_DELIVERY_DATE`, `PAY_BALANCE`, `COLLECT_AT_STORE`.

Gone from the Gateway in 7a: the appointment routes A319 to A322, A324 to A326, the handover sessions and QR of the store A327 to A334, pickup exceptions A336 to A338, `unbooked-overdue` A316 and A317. A335 comes back in 7c.

### 3.1. Address (L1, O2, O8)

- Only Ho Chi Minh City (FUL-01). The point is looked up at VietMap (`reverse`) by the server, whatever the client says about the ward. Outside: issue `DELIVERY_OUTSIDE_CITY` in the preview, 412 when placing or changing. The answer is kept in memory per point for a day.
- VietMap away or not configured: 503 `ADDRESS_LOOKUP_UNAVAILABLE`, only for DELIVERY. `VIETMAP_BASE_URL` is optional, default the real address.

### 3.2. Schedules (K1 to K4)

- A special day wins over the weekly row; of the weekly rows the one with the latest `effective_from` that has come (FUL section 3.3). No row at all: the shipper does not work.
- K2 writes 7 new rows. The same `effectiveFrom` again replaces those 7; rows of the past are never changed.
- K3 and K4 from today on. Today and a day whose plan is made (7b) only when the shift has no trip of that shipper.
- Before saving, every day with a HOLD or BOOKED that the change touches is planned again. A day that does not fit any more: 409 `SCHEDULE_BREAKS_BOOKINGS` with the days and order codes, nothing is saved.
- Shippers are the active users with the role DELIVERY_STAFF (IAM). IAM away: 503 `STAFF_UNAVAILABLE`.

### 3.3. Free days (D1) and picking one (D2)

- The order is READY_FOR_FULFILLMENT with DELIVERY. Otherwise 409 `DELIVERY_NOT_OPEN`.
- D1 plans each day with its HOLD and BOOKED rows plus this order, for MORNING, AFTERNOON and ALL_DAY. The order's own hold does not take a place from itself.
- D2, refused with 409: `DELIVERY_DAY_NOT_BOOKABLE` (outside the window or a holiday), `DELIVERY_DAY_FULL`, `DELIVERY_DATE_LOCKED` (its booking is past its cutoff, on a trip or out), `DELIVERY_PARCEL_NOT_BACK` (the last delivery failed and the parcel is not back), `DELIVERY_STORE_ONLY` (failures by the customer reached `delivery_max_customer_failures`). A SUPPORT request that is open, with or without a proposal, ends when a day is picked (7d); a same-day request stays.
- Not paid in full: HOLD until now + `delivery_hold_minutes`, never later than the cutoff of the day. Another day while the hold lives replaces it: the old row is CANCELLED. When a balance QR is open already the new hold ends when the old one would have ended, so that switching does not keep a place for ever.
- Paid in full (balance paid late, a changed day, a new try after a failure): BOOKED at once and the earlier BOOKED row CANCELLED, in one transaction. No new fee. `DELIVERY_DATE_CONFIRMED`.
- The same day and shift again: the same answer, no new row.

### 3.4. Balance (P1, P5, webhook)

- READY_FOR_FULFILLMENT and something left to pay. DELIVERY needs a living hold: 412 `DELIVERY_DATE_REQUIRED`. The QR ends with the hold; for STORE_PICKUP after `deposit_payment_minutes`.
- One open BALANCE per order, always for exactly what is left (ORD-17). P1 and P5 give the same QR.
- Money: in one transaction, order locked, BALANCE SUCCEEDED, HOLD becomes BOOKED. Then only `DELIVERY_DATE_CONFIRMED` with the amount; for STORE_PICKUP `PAYMENT_SUCCEEDED`.
- The hold counts as in time while its row is HOLD and either the cutoff of the day has not come or PayOS says it was paid before `hold_expires_at`. Otherwise (point A): SUCCEEDED, no booking, hold CANCELLED, `PAYMENT_SUCCEEDED` that asks to pick a day, `customerActions` has `CHOOSE_DELIVERY_DATE`.
- Another amount, a repeated notice, a lost link, PayOS away: as for the deposit. When a QR with another amount is closed, the payment takes what really came; the rest is asked for with a new QR, too much goes to the Manager as `REFUND_NEEDS_REVIEW`.
- Money for an order that is over: recorded, REFUND_PENDING, the Manager is told.
- End: a sweep every 30 seconds takes holds past `hold_expires_at` and BALANCE rows past `expires_at`. It asks PayOS first. Unpaid: link cancelled, EXPIRED, hold CANCELLED. Paid: as above. No answer: nothing changes, tried again.

### 3.5. Lock and change (O8)

- Open until a BALANCE succeeded or a delivery is BOOKED or out (ORD-16, FUL-13). Name and phone of the recipient are part of the lock.
- Another method or another point while a QR is open: the link is cancelled at PayOS first. Paid meanwhile: the money is applied and the answer is 409 `ORDER_ALREADY_PAID`. No answer: 503, nothing changed. Then the hold is CANCELLED (FUL-14) and the fee is new. Only name, phone or note: hold and QR stay.

### 3.6. Collecting at the store (S7)

- Paid in full: 412 `ORDER_NOT_PAID` with what is left. READY_FOR_FULFILLMENT, no refund that ends the order.
- STORE_PICKUP; or DELIVERY after a delivery that failed and came back, or after a booked day that the store cancelled, without a new booking (FUL-09, decided 2026-12-30). Otherwise 409 `HANDOVER_IS_DELIVERY`. In both cases the customer chooses: `customerActions` of a paid order has `CHOOSE_DELIVERY_DATE` and `COLLECT_AT_STORE`. The order says `dayCancelledByStore`, and `feeBackAtPickupVnd` when collecting gives the fee back.
- `completeOrder` (shared, also used by 7c): COMPLETED, `completed_at`, `warranty_expires_at` of every ring = that moment + `warranty_months`, audit with who handed over and who received. `ORDER_COMPLETED`. Again: the same answer.
- The delivery fee stays when the last delivery that failed was the fault of the customer (FUL-09). When it was the fault of MEMORA, or the store cancelled the last booked day, decided 2026-12-30: `delivery_fee_vnd` becomes 0 (`ORDER_DELIVERY_FEE_DROPPED`) and a refund of the whole fee is opened in the same transaction. A Manager is told (`REFUND_NEEDS_REVIEW`, cause `DELIVERY_FEE_BACK`) and sends it. While another refund of the order is open none is opened; the fee can be given back by hand after it, because the order costs that much less.
- The pickup code, added 2026-12-30: `GET /orders/:orderId/pickup-code` (the buyer; `POST` makes a new one and ends the old one), `POST /admin/orders/pickup-codes/check { code }` finds the order, and the handover takes an optional `pickupCode`, which is used up. Only for a paid order that can be collected now, else 409 `ORDER_NO_PICKUP_CODE`. It is kept in Redis for `claim_pickup_qr_days`, as the code of a claim. 404 `ORDER_PICKUP_CODE_INVALID`; 429 `ORDER_PICKUP_CODE_LOCKED` after ten wrong ones of one member of the staff in 15 minutes; 503 `ORDER_PICKUP_CODE_UNAVAILABLE`. The audit row has `checked_by`: `PICKUP_CODE` or `STAFF`.

### 3.7. Reminders

- `PICKUP_REMINDER` 3, 7 and 14 days after the rings are ready or came back, while nothing is booked: to collect them, or to pick a day. `ORDER_STALE` to the Manager after 30 days. Never cancelled by itself. Same way as the reminders of 6a.

### 3.8. Cancelling (C1 of `ordering-v3.md`)

- READY_FOR_FULFILLMENT and DELIVERY_FAILED: an open balance QR is closed first (paid meanwhile: 409 `ORDER_ALREADY_PAID`, look again), then HOLD, PROPOSED and BOOKED rows become CANCELLED without their trip. Out for delivery: 409.

## 4. Part 7b: trips

| # | API | Who | Notes |
|---|---|---|---|
| T1 | `GET /admin/fulfillment/delivery-trips` | `delivery.manage` or `store.handover` | `date`, `shift?`, `status?`. Also the bookings of that day without a trip, and why, and how many same-day requests of that day wait |
| T2 | `GET /admin/fulfillment/delivery-trips/:tripId` | `delivery.manage` or `store.handover` | Stops in order with address, point, times; who can take the trip |
| T3 | `POST /admin/fulfillment/delivery-trips/plan` | `delivery.manage` | `{ date }`: plans the DRAFT trips of a day again |
| T4 | `PUT /admin/fulfillment/delivery-trips/:tripId/stops` | `delivery.manage` | `{ deliveryIds }` in order, DRAFT only |
| T5 | `POST /admin/fulfillment/delivery-trips/:tripId/publish` | `delivery.manage` | |
| T6 | `PATCH /admin/fulfillment/delivery-trips/:tripId` | `delivery.manage` | `{ shipperUserId, reason }`, before it started |
| T7 | `POST /admin/fulfillment/delivery-trips/:tripId/cancel` | `delivery.manage` | `{ reason }`, before it started. Its bookings wait for another trip |
| T8 | `GET /admin/fulfillment/deliveries` | `delivery.manage` | `status`, `from`, `to`, `search`, `page`, `limit` |
| T9 | `POST /admin/fulfillment/deliveries/:deliveryId/cancel` | `delivery.manage` | `{ reason }`: the store cannot keep the day (FUL-04) |

- From the cutoff on, a sweep plans the next day once its holds are settled: DRAFT trips with stops and arrival times. Running it again, or twice at once, makes no second trip. A booking that did not fit, and a day without a shipper: the Manager is told once.
- T5: at least one stop, the shipper still works that shift, everything READY_FOR_FULFILLMENT and paid. AFTERNOON not before `delivery_same_day_cutoff_time` of the day and not while same-day requests wait (7d). `DELIVERY_TRIP_ASSIGNED` to the shipper, `DELIVERY_ETA_ANNOUNCED` with a window of 30 minutes to each customer. Nothing is added to a published trip.
- T6: the other shipper works that shift and has no trip in it. Arrival times stay. Old and new shipper are told.
- T9: BOOKED and not out. CANCELLED, off its trip, reason in the audit log, no failure of the customer, nothing to pay again. `DELIVERY_REBOOK`: another day, or collect the rings (3.6).
- Trip code: `TRIP-DDMMYY-S1`, `S` morning and `C` afternoon, counted per day.
- Replaces A305 to A307, A311 to A315, A318.

## 5. Part 7c: delivering

| # | API | Who | Notes |
|---|---|---|---|
| J1 | `GET /fulfillment/delivery-trips` | `delivery.execute` | Own trips from PUBLISHED on; `scope` now or history |
| J2 | `GET /fulfillment/delivery-trips/:tripId` | `delivery.execute` | Stops with recipient, phone, address, rings, times. No price |
| J3 | `POST /fulfillment/delivery-trips/:tripId/start` | `delivery.execute` | `{ orderIds }`: every parcel received |
| J4 | `POST /fulfillment/deliveries/:deliveryId/parcel-issue` | `delivery.execute` | `{ note }`, before the start |
| J5 | `POST /fulfillment/deliveries/:deliveryId/arriving` | `delivery.execute` | `DELIVERY_ETA_NEAR`, once |
| J6 | `POST /fulfillment/deliveries/:deliveryId/complete` | `delivery.execute` | `{ code }` |
| J7 | `POST /fulfillment/deliveries/:deliveryId/failed` | `delivery.execute` | `{ result, reason, note?, evidenceAssetId? }` |
| H1 | `GET /orders/:orderId/handover` | Buyer | The code, only while it is out for delivery |
| R1 | `POST /admin/fulfillment/deliveries/:deliveryId/new-code` | `delivery.manage` | After 5 wrong tries; the Manager does not see it |
| R2 | `POST /admin/fulfillment/deliveries/:deliveryId/return` | `delivery.manage` | `{ condition: INTACT, DAMAGED or LOST, faultParty?, note? }`; `note` is needed for LOST |
| R3 | `POST /admin/fulfillment/delivery-trips/:tripId/close` | `delivery.manage` | FUL-11 |
| R5 | `POST /admin/fulfillment/deliveries/:deliveryId/return-intact` | `store.handover` | `{ note? }`. Added 2027-01-01 |
| R4 | `POST /admin/orders/:orderId/delivery-failure/resolve` | `order.manage` | `{ action: REDELIVER or REWORK, faultParty, note, ringItemIds? }`: the rings to make again, needed when the order has several. A lost parcel: REWORK only, always all rings |

- J3: today, the shipper's own PUBLISHED trip, no other trip IN_PROGRESS, all parcels named. Trip IN_PROGRESS, deliveries OUT_FOR_DELIVERY, one 6-digit code per delivery in Redis (FUL-07). `DELIVERY_DEPARTED`. Again: the same answer, no new code. A code Redis has lost is made again when the customer looks.
- J6: the right code only. DELIVERED and the order COMPLETED in one transaction (FUL-08), `completeOrder`. Wrong: counted in Redis, 5 times then locked. No connection: nothing counted, nothing changed. Again after success: the same answer.
- J7: the reason decides the fault: CUSTOMER, MEMORA, or nobody yet, which the Manager says in R2. The code is gone. FAILED keeps the order READY_FOR_FULFILLMENT; REJECTED makes it DELIVERY_FAILED (FUL-10). `DELIVERY_FAILED` to the customer, `DELIVERY_EXCEPTION` to the Manager.
- R2: a FAILED row without a fault needs one. INTACT: the customer can pick a day again, `DELIVERY_REBOOK`, or is asked to the store after the last allowed failure. DAMAGED: the order becomes DELIVERY_FAILED and the Manager decides.
- R2 `LOST` (7e): a FAILED or REJECTED parcel that is not settled yet. The fault is always MEMORA, `CUSTOMER` is 400. The order becomes DELIVERY_FAILED; of an order that is over only the parcel is settled. `returned_at` is filled, so R3 and the next trip are free; that it is lost is in the audit log (`DELIVERY_RETURNED`, `condition: LOST`), there is no column for it. Everything that shows a delivery then has `lostAt`, and `returnedAt` stays empty. The timeline says `PARCEL_LOST`. The same words again: the same answer; other words: 409 `DELIVERY_ALREADY_BACK`. A parcel that the recipient refused can get lost on the way back too; the fault is MEMORA from then on.
- R5 (approved 2027-01-01): the store staff check the seal, take the parcel from the shipper and write it down, with the effect of R2 INTACT. Who took it is in `returned_to_user_id` and the audit log. A parcel that is damaged, opened or lost goes to the Manager and R2. 409 `DELIVERY_RETURN_NEEDS_MANAGER`: nobody has said whose fault it is (`NO_CODE`, `WRONG_ADDRESS`, `NOT_AS_ORDERED`, `WRONG_SIZE`, `OTHER`; it decides about the delivery fee and the number of tries), or the shipper reported damage or loss (`PARCEL_PROBLEM`, `DAMAGED`). The staff publish, change and close nothing. Handing out is not written down by them: the shipper confirms every parcel in J3.
- R3: every stop DELIVERED or back at the store. Not closed at 12:00 or 18:00: `DELIVERY_TRIP_LATE` once.
- R4: DELIVERY_FAILED and the parcel is back. REDELIVER: READY_FOR_FULFILLMENT; after the last allowed failure only the store. REWORK: a work order of type REWORK can be given out, order PROCESSING. Cancelling is C1.
- R4 of a lost parcel (7e): REDELIVER, or a fault of the customer, is 409 `ORDER_PARCEL_LOST`. REWORK makes all rings again, whatever `ringItemIds` says: every ISSUED part and workshop blank becomes SCRAPPED, new ones are held in the same transaction, or a shortage opens as after a deposit. `serial_no` is empty until the new ring passes its check; engravings and what was paid stay. The customer is told in the app (`ORDER_IN_PRODUCTION`, `cause: PARCEL_LOST`), without an email. The order has no open booking or request and takes none until every new ring has passed.
- C1 of a lost parcel (7e): every part has to be SCRAP. RETURN is 412 `CANCEL_NEEDS_PARTS_DECISION` with `PART_LOST`.
- J2 and T2 per stop (7e): `parcelIssueAt`, `arrivingToldAt`. T2 also `isCodeLocked` while the parcel is out: the Manager makes a new code (R1). It is absent when Redis cannot be asked; the code itself is never shown.
- A parcel that is found after its rings were made again has no place in the system: the old rings are written off.

## 6. Part 7d: requests

| # | API | Who | Notes |
|---|---|---|---|
| Q1 | `POST /orders/:orderId/delivery-requests` | Buyer | `{ requestType, customerNote?, deliveryAddress? }`. The note is needed for SUPPORT. The same type again: the open one |
| Q2 | `POST /orders/:orderId/delivery-requests/:requestId/cancel` | Buyer | PENDING, or PROPOSED and not accepted |
| Q3 | `POST /orders/:orderId/delivery-requests/:requestId/respond` | Buyer | `{ accept }` to a proposal |
| Q4 | `GET /admin/fulfillment/delivery-requests` | `delivery.manage` | `requestType`, `status`, `page`, `limit` |
| Q5 | `POST /admin/fulfillment/delivery-requests/:requestId/propose` | `delivery.manage` | `{ deliveryDate, shift, feeVnd?, note? }`, SUPPORT |
| Q6 | `POST /admin/fulfillment/delivery-requests/:requestId/reject` | `delivery.manage` | `{ replyNote }` |
| Q7 | `GET /admin/fulfillment/same-day-requests/plan` | `delivery.manage` | Which of today's requests fit together: as many as possible, then the least driving, then the earlier ones. Exact up to 10 requests, above that one after the other |
| Q8 | `POST /admin/fulfillment/same-day-requests/decide` | `delivery.manage` | `{ approve: [requestId], replyNote? }`, all of today at once. The note is needed when somebody is declined |

- An order has one open request (UNIQUE), PENDING or PROPOSED. It takes no place and changes no booking. Another type while one is open: 409 `DELIVERY_REQUEST_OPEN`.
- Same day (FUL-15): asked before `delivery_same_day_cutoff_time` on a day that is no holiday, BOOKED from tomorrow on and not on a PUBLISHED trip, paid, same address, and somebody without a PUBLISHED trip works this afternoon. The order view has `sameDayUntil` for it; whether somebody works is only said by Q1. The old booking stays until Q8. Q8 works from the cutoff until one hour after it (11:00). Approved: BOOKED for this afternoon, old row CANCELLED, on a DRAFT trip, in one transaction, all or nothing. Who is booked for this afternoon keeps the place. Not decided at 11:00: rejected by the sweep, the old day stays. T5 of an afternoon waits until nothing is PENDING.
- Support (FUL-16): the proposal is a PROPOSED row, which is not in `deliveries` of the order view but in `deliveryRequest`. Accepted: HOLD, or BOOKED when nothing is left to pay. The request stays PROPOSED while its row is HOLD, then CONFIRMED, or REJECTED when the hold ends without money. Not answered at the cutoff of its day: rejected by the sweep. No room any more when the customer accepts: 409, the request is REJECTED and an earlier booking stays. Never outside the city, never without a road. When there and back takes longer than the shift, Q5 says 409 `DELIVERY_WAY_TOO_LONG`: no day has room for it. Not after the last allowed failure (FUL-17).
- O8 (another way or address), C1, S7, T9, J3 and D2 end an open request in their own transaction. D2 and paying a hold for another day end only a SUPPORT request.
- An order takes no address beyond the last band of `delivery_fee_bands` (30 km). A SUPPORT request can name one inside the city: it is kept in `delivery_requests.delivery_address` (JSONB, NULL is the address of the order), and Q5 then needs `feeVnd`. Address and fee go to the order when the customer accepts, in the same transaction as the hold; an open QR of the balance is ended at PayOS before that. They stay on the order when the hold ends without money. Inside the bands: 409 `DELIVERY_ADDRESS_IN_AREA`. Only while the balance is not paid (FUL-13).

## 7. Checks

### 7a

- [x] `tsc` for commerce-service, api-gateway, experience-service and the root: PASS
- [x] `eslint` on the changed files, `proto:check`, boundaries (2116 files, 0 findings), guardrails: PASS
- [x] Jest for commerce-service, libs, api-gateway and experience-service: PASS, except `legacy/fulfillment/.../pickup-holiday.spec.ts`, which failed before this step
- [x] Booking, schedules, balance and handover against a real PostgreSQL 17, with two calls at once: PASS
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances of commerce-service and stand-ins for PayOS, VietMap and OSRM: address, schedules, booking, room of a day, late money, change of the way, cancelling, failed deliveries: PASS
- [x] Live checks of ordering (5b, 5c) and production (6b) again: 253 of 253 PASS
- [ ] Real PayOS, VietMap and OSRM: NOT RUN
- [ ] The hourly reminders on a running service: NOT RUN, only in tests

### 7b

- [x] `tsc` for commerce-service, api-gateway, experience-service and the root: PASS
- [x] `eslint` on the changed files, `proto:check`, boundaries (2170 files, 0 findings), guardrails: PASS
- [x] Jest for commerce-service, libs, api-gateway and experience-service: PASS, except the known `pickup-holiday.spec.ts`
- [x] Trips, planning, booking, schedules, balance and work orders against a real PostgreSQL 17, with two calls at once: PASS
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances: planning at the cutoff (once, and not while a hold is open), changing drafts, publishing, another shipper, late bookings, cancelling a trip, a delivery and an order, calls at the same moment: PASS
- [x] Live checks of 7a, ordering (5b, 5c) and production (6b) again: 356 of 356 PASS
- [ ] Real OSRM: NOT RUN
- [x] The Manager is told when a draft is still not published shortly before it leaves: built in 7c

### 7c

- [x] `tsc` for commerce-service, api-gateway, experience-service and the root: PASS
- [x] `eslint` on the changed files, `proto:check`, boundaries (2231 files, 0 findings), guardrails: PASS
- [x] Jest for commerce-service, libs, api-gateway, experience-service and iam-service: PASS, except the known `pickup-holiday.spec.ts`
- [x] Delivering, codes, returns, making again, trips, planning, booking, schedules, ordering and production against a real PostgreSQL 17 and Redis 7, with two calls at once: PASS
- [x] commerce-service and the Gateway started once with stand-in settings: every method answers, the new routes ask for a login: PASS
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances: start, wrong and locked codes, ten guesses at once, a new code, delivered, not delivered, back in the store, made again, delivered again, closing, a late trip; no code in a log, a notice or the audit log: 105 of 105 PASS
- [x] Live checks of 7a, 7b, ordering (5b, 5c) and production (6b) again: 423 of 423 PASS
- [ ] Real OSRM and VietMap: NOT RUN
- [x] A lost parcel: R2 with `LOST`, built in 7e. The trip can be closed, and the rings are made again (R4) or the order is cancelled (C1)

### 7d

- [x] `tsc` for commerce-service, api-gateway, experience-service and the root: PASS
- [x] `eslint` and `prettier` on the changed files, `proto:check`, boundaries (2283 files, 0 findings), guardrails (16 of 16): PASS
- [x] Jest for commerce-service, libs, api-gateway and experience-service: PASS, except the known `pickup-holiday.spec.ts`
- [x] All delivery, order and production specs against a real PostgreSQL 17, each with an empty database: 841 of 841 PASS
- [x] Two instances at the same moment, 13 cases of ten rounds each: the same request twice, two kinds, Q8 twice, two different decisions, Q8 with T5, with a new booking, with an order that ends, with the sweep, the last place for two customers, Q3 twice and with its opposite, with the store, with D2 and O8, with a QR that is paid: 130 of 130 PASS
- [x] 60 random afternoons: Q7 is never worse than trying every set, and nobody who is booked loses the place: PASS
- [x] Ten requests that do not all fit: 3 s with 30 stops, 12 s with 75 stops and 5 shippers
- [x] commerce-service and the Gateway started once with stand-in settings: every method answers, the new routes ask for a login: PASS
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances and stand-ins for PayOS, OSRM and VietMap: 85 of 85 PASS. Before 10:00, the decision, one request too many, delivered the same day, nobody decides until 11:00, a proposal declined, accepted, paid and not paid, an address beyond the fees, a QR that is open, paid in the same moment or while PayOS is down
- [x] The live checks of 5b, 5c, 6b, 7a, 7b and 7c again: 528 of 528 PASS
- [x] No address, phone number or code in the logs: PASS
- [ ] Real OSRM, VietMap and PayOS: NOT RUN

### 7e

- [x] `tsc` for commerce-service, api-gateway, experience-service and the root: PASS
- [x] `eslint` on the changed files, `proto:check`, boundaries (2288 files, 0 findings), guardrails (16 of 16): PASS
- [x] Jest for commerce-service, libs, api-gateway and experience-service: PASS, except the known `pickup-holiday.spec.ts`
- [x] The delivery, shortage, cancel and production specs that touch it, against a real PostgreSQL 17 and Redis, each with an empty database: 904 of 904 PASS
- [x] Two instances at the same moment, 5 cases of ten rounds each: R2 `LOST` twice while the trip is closed, R4 twice, R4 and C1, two orders for the last stone, a broken blank written off and ordered twice: 50 of 50 PASS
- [x] From the lost parcel to COMPLETED with new parts, for no money, also with sold-out parts and with a blank of the workshop: PASS
- [x] No booking and no request while the new rings are not ready: PASS
- [x] commerce-service and the Gateway started once with stand-in settings: every method answers, the routes ask for a login: PASS
- [x] `nest build` of commerce-service, api-gateway and experience-service: PASS
- [x] Live on the local stack with two instances and stand-ins for PayOS, OSRM and VietMap: 89 of 89 PASS. A blank that breaks, five parcels lost (one of them refused by the recipient), the trip closed and the next one started, rings made again up to COMPLETED with a new serial number, a sold-out stone and a white one instead, C1 with everything back, R4 and C1 at once, a ring with a workshop blank; the books of the stock agree after each part
- [x] The live checks of 5b, 5c, 6b, 7a, 7b, 7c and 7d again: 613 of 613 PASS
- [ ] T2 while Redis is stopped, on the local stack: NOT RUN (covered by a spec)
- [ ] Real OSRM, VietMap and PayOS: NOT RUN

To set up before the first use: `OPERATIONS_VIETMAP_API_KEY` on the server, and a weekly schedule for every shipper. Without a schedule no day can be chosen.
