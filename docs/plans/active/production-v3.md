# Production V3: fingerprints, workshop blanks, work orders and quality checks on `memora_v3`

- Branches, each from local `dev`: `feat/personalization-v3-fingerprint` (6a), `refactor/production-v3-work-orders` (6b)
- Domains: `personalization` (6a), `production` and `inventory` (6b); small parts in `ordering` (Commerce service, contracts, Gateway). 6a also adds two calls to the Python worker.
- Sources: `MEMORA_V3_PRODUCTION_FINAL.md`, `MEMORA_V3_PERSONALIZATION_FINAL.md`, `MEMORA_V3_INVENTORY_FINAL.md` sections 3.4 and 4, MF02, `docs/V3_API_AUDIT.md` sections 4.11 to 4.13
- Status: APPROVED 2026-12-29 with points A to D. No table changes.

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it.

Decisions of the user on top of the V3 documents:

- Text and sound wave are locked by the deposit. Only a fingerprint is still open after it: zone, size and frame are locked too, the print is taken in the store or chosen from the prints of the account, and the customer confirms the result once.
- A. The Jeweler presses "received all parts". That starts the work and takes the parts out of the stock (V3; MF02 is changed).
- B. A failed check is redone on the same work order. A reason is required and the stock is not taken again.
- C. An order cancelled while a ring is made: parts not issued go back, for issued parts the Manager says returned or scrapped.
- D. The fingerprint device is simulated in the tests. The messages of the real device do not change.

## 1. Part 6a: fingerprint and confirmation

| # | API | Who | Notes |
|---|---|---|---|
| F1 | `GET /fingerprint/capture-devices` | `fingerprint.capture` | Presence in Redis |
| F2 | `POST /fingerprint/capture-devices/:deviceCode/hello` | `fingerprint.capture` | As today |
| F3 | `POST /fingerprint/capture-devices/:deviceCode/attempts` | `fingerprint.capture` | As today, raw body |
| F4 | `GET /fingerprint/capture-devices/:deviceCode/messages` | `fingerprint.capture` | As today, long poll |
| F5 | `POST /orders/:orderId/fingerprint/capture-sessions` | `fingerprint.capture` | `{ engravings: [{ ringItemId, zoneCode }], deviceCode, consentVersion, consentAccepted: true, requestId }` |
| F6 | `GET /orders/:orderId/fingerprint/capture-sessions` | `fingerprint.capture` | Only the open one |
| F7 | `GET /fingerprint/capture-sessions/:sessionId` | `fingerprint.capture` | |
| F8 | `GET /fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image` | `fingerprint.capture` | Link of 60 s, `no-store`, only while the attempt waits for a decision |
| F9 | `POST …/attempts/:attemptNo/reject`, `POST …/next-attempt`, `POST …/close` | `fingerprint.capture` | As today |
| F10 | `POST …/complete` | `fingerprint.capture` | `{ attemptNo, name }` |
| E1 | `GET /orders/:orderId/items/:ringItemId/engravings` | Buyer, also a verified guest | Status, artwork, what to do (`nextStep`), `engravingToken`, `readyToAssign` |
| E2 | `PUT /orders/:orderId/items/:ringItemId/engravings/:zoneCode/source` | Customer | `{ sourceId }`: a print of the same account |
| E3 | `POST /orders/:orderId/items/:ringItemId/engravings/confirm` | Customer | `{ engravingToken }`, once for the ring |
| E4 | `POST /orders/:orderId/items/:ringItemId/engravings/:zoneCode/retake` | Customer | Before confirming: back to WAITING_CONTENT |
| E5 | `POST /admin/orders/:orderId/items/:ringItemId/engravings/:zoneCode/drop` | `order.manage` | `{ reason, customerAgreed: true }`: no usable print |

- Orders PROCESSING only, engraving FINGERPRINT and not CONFIRMED. A guest has no fingerprint.
- Consent first (PER-02): a session is refused without the consent version in force. Consent and capturer are written on the source.
- Session, attempts, device messages and presence live in Redis with an end time. Images of attempts are private temporary files, deleted when the session ends in any way, and by a sweep when Redis lost the session. Only the accepted print is stored (`engraving_sources`: raw, cleaned, `captured_by_user_id`).
- One open session per device and per order. A session of a lost device can be closed and started again. A repeated `requestId` gives the same session; a repeated device message is recorded once.
- F10: the worker cleans the print, then draws it with the frame and size locked in the design, for each engraving of the session. All engravings become WAITING_CONFIRM together, or nothing is stored. Worker away: 503, the session stays open. Unusable print: 422, take it again.
- E2: ACTIVE print of the same customer; drawn at once; WAITING_CONFIRM.
- E3: all engravings of the ring have content; the token is a hash of what E1 showed, another one is 409. CONFIRMED is final (PER-08). The Manager is told when the ring became ready to assign.
- E4 and F5 on a confirmed engraving: 409.
- E5: the row is deleted, the line of its fee leaves the price of the ring, the balance becomes smaller, audit with the old values. Other engravings stay.
- `DELETE /engraving-sources/:id` stays refused while an open order uses it (5a).
- Notices: `ENGRAVING_REQUIRED` to the customer at the deposit when a print is missing, when the artwork waits for the confirmation, and after 3, 7 and 14 days; `ORDER_STALE` to the Manager after 30 days. Never confirmed or cancelled automatically.
- Never sent to a Jeweler, a workshop or an AI: the raw or cleaned print, only the artwork (PER-09). Never logged: images.

Worker (Python repository, branch from `feat/worker-v3-soundwave`): `POST /v1/fingerprint/clean` and `POST /v1/fingerprint/draw`, bytes in and out without storage, as `soundwave/clean` and `soundwave/draw`. Existing calls do not change.

### 1.1. Details

E2 to E4 need `order.create`. F5 answers 201, the others 200, F2 204, F3 202. State conflicts are 409 with a stable code; 412 is for what the customer has to see or do first (`CONSENT_REQUIRED`, `CONSENT_VERSION_OUTDATED`, `ENGRAVING_SOURCE_NOT_READY`, `RING_ENGRAVING_CONTENT_MISSING`, `ORDER_DROP_NOT_AGREED`).

Sessions (F1 to F10):

- A session lasts `OPERATIONS_CAPTURE_SESSION_TTL_SECONDS` (900 s) and can be read for 24 hours after its end. It has at most 3 attempts and 20 engravings. It is one JSON value in Redis; every step is a compare-and-set of that value, repeated when another instance was first. The keys "this device is busy" and "this order is busy" end with the session.
- `requestId` of F5 belongs to one session as long as it can be read: with other content it is 409 `REQUEST_ID_IN_USE`. The `requestId` of next-attempt counts only inside its session.
- Images of attempts are private FINGERPRINT files of the customer in Experience. The accepted one becomes the raw file of the source, not a copy. Every minute a sweep deletes FINGERPRINT files that are older than 5 minutes, that no source uses and that no living session knows.
- F10: one call at a time works on a session (claim of 120 s, others get 409 `SESSION_BUSY`). The source has the id of the session, so a second press, or a press after a crash, finds what is stored. The same attempt again gives the same answer, another one 409 `ATTEMPT_ALREADY_ACCEPTED`. When a file or the transaction fails, the files of this call are deleted and the session stays open.
- `captured_by_user_id` is the staff member who opened the session, `consented_at` the time it was opened.
- The size for the drawing is `width_mm` of the design, or else the default size of the zone in the blank. It is kept in `engraving_config` when the print is drawn. Without both only the frame is checked.
- 422 `ENGRAVING_PRINT_UNREADABLE`: no finger in the image. 422 `ENGRAVING_PRINT_UNUSABLE`: the print does not fill the frame, or its ridges are too thin at this size.

Confirmation (E1 to E5):

- `nextStep`: `GIVE_FINGERPRINT`, `CHOOSE_PRINT` (a print was chosen in the design but is not drawn: choose it again with E2) or `CONFIRM`.
- `engravingToken` is there only when something is to be confirmed, every engraving has its content and every drawing could be shown. The same confirmation again gives the same answer.
- `readyToAssign`: all parts held, the workshop blank passed and all engravings confirmed (`modules/shared/ring-readiness`). The Manager is told once per ring.
- E5 is in the `ordering` domain, because it changes prices. It answers the order as `GET /admin/orders/:orderId`. A refund of the difference is opened when more than the new total was paid; while another refund of the order is open it is 409 `ORDER_REFUND_OPEN` and nothing changes. Until that refund is sent, `remainingVnd` of the order is below 0. Audit: `ORDER_ENGRAVING_DROPPED`.
- Reminders: every hour each instance looks for orders that wait; only the highest step that is due is sent, with the key `order:{id}:engraving:waiting:{since}:{step}`. Experience stores one notice per key and person. `since` starts again when something happens to an engraving of the order.

## 2. Part 6b: workshop blanks

| # | API | Who | Notes |
|---|---|---|---|
| B1 | `GET /admin/inventory/custom-blank-orders` | `inventory.manage` | `status`, `page`, `limit`; `status=TO_ORDER` lists rings that still need one, with the figures of the approved quote |
| B2 | `POST /admin/inventory/custom-blank-orders` | `inventory.manage` | `{ ringItemComponentId, supplierName, unitCostVnd, cadReference?, expectedAt? }` |
| B3 | `PATCH /admin/inventory/custom-blank-orders/:id` | `inventory.manage` | ORDERED only: supplier, cost, CAD, date |
| B4 | `POST /admin/inventory/custom-blank-orders/:id/qc` | `inventory.manage` | `{ result: PASSED or FAILED, reason? }`; FAILED allows a new order |
| B5 | `POST /admin/inventory/custom-blank-orders/:id/cancel` | `inventory.manage` | `{ reason }`, ORDERED or QC_PASSED. ISSUED while its work order is IN_PROGRESS: it broke and is SCRAPPED (7e) |
| B6 | `POST /admin/inventory/allocations/:allocationId/scrap` | `inventory.manage` | `{ quantity, reason }`, ISSUED only; what is missing is held again, or opens a shortage (5b) |
| B7 | `POST /admin/inventory/allocations/:allocationId/release` | `inventory.manage` | RESERVED: back to free stock and held again from another lot; ISSUED: returned with a movement |

## 3. Part 6b: work orders

| # | API | Who | Notes |
|---|---|---|---|
| W1 | `GET /admin/production/rings` | `production.assign` | Rings of PROCESSING orders without an open work order: ready, or what blocks them (parts, workshop blank, engraving). `isRework` and `reworkNote`: made again after a delivery that failed, and what the Manager wrote (7e) |
| W2 | `GET /admin/production/jewelers` | `production.assign` | Active Jewelers with their open work |
| W3 | `POST /admin/production/work-orders` | `production.assign` | `{ ringItemId, jewelerUserId, dueDate?, instructions? }` |
| W4 | `GET /admin/production/work-orders` | `production.assign` or `production.qc` | `status`, `jewelerUserId`, `overdue`, `search`, `page`, `limit` |
| W5 | `GET /admin/production/work-orders/:id` | same | Ring, parts, artwork, checks, `reworkNote` of a REWORK |
| W6 | `PATCH /admin/production/work-orders/:id` | `production.assign` | Jeweler (before the check), date, instructions. `delayReason` when the date moves later: `PRODUCTION_DELAYED` to the customer |
| W7 | `POST /admin/production/work-orders/:id/issue/resolve` | `production.assign` | Clears `issue_note`, `note?` for the Jeweler |
| W8 | `POST /admin/production/work-orders/:id/qc-checks` | `production.qc` | `{ result, checklist, note? }` |
| W9 | `GET /admin/production/dashboard` | `production.assign` | Counts per state, late, with an issue |
| J1 | `GET /production/work-orders` | `production.execute` | Own work; `status`, `page`, `limit` (assigned and history in one) |
| J2 | `GET /production/work-orders/:id` | `production.execute` | Own work: what to make, parts per place and lot, artwork, checks |
| J3 | `POST /production/work-orders/:id/start` | `production.execute` | Received all parts |
| J4 | `POST /production/work-orders/:id/issue` | `production.execute` | `{ note }` |
| J5 | `POST /production/work-orders/:id/complete` | `production.execute` | Own check done, sent to the Manager |

- W3 (PRO-01): order PROCESSING, all parts held or the workshop blank QC_PASSED, all engravings CONFIRMED, no open work order. 412 with everything that is missing. Ring and work order ASSIGNED in one transaction. `WORK_ORDER_ASSIGNED`.
- Decided 31/12/2026: after a step of the customer the system gives out new rings by itself while the setting `auto_assign_work` is on (default). See 3.2. W3 stays for the rest.
- J3: RESERVED becomes ISSUED with one ISSUE movement per allocation and the workshop blank ISSUED, in the same transaction as IN_PROGRESS and the ring IN_PRODUCTION. Pressed again: same answer, nothing taken twice. Refused while there is an issue or parts are missing. `ORDER_IN_PRODUCTION` to the customer once per order.
- J4: ASSIGNED or IN_PROGRESS. `PRODUCTION_ISSUE_REPORTED`. J5 is refused while an issue is open (PRO-06).
- A part broken while making: the Manager scraps it (B6); the new one is held at once and issued by J3 pressed again for the missing parts (`POST …/start` also issues later parts while IN_PROGRESS).
- W8 (PRO-07, PRO-08, PRO-09): the checker is not the Jeweler. FAILED needs a note, back to IN_PROGRESS, `QC_REWORK_REQUIRED`. PASSED: work order COMPLETED, ring QC_PASSED with its serial (`MR-` and 8 characters, once), and when it is the last ring the order READY_FOR_FULFILLMENT with `ORDER_READY` exactly once.
- Cancelling an order (C1 of `ordering-v3.md`) now also cancels work orders and workshop blanks. `issuedParts: [{ allocationId, action: RETURN or SCRAP }]` is needed for every issued part, 412 `CANCEL_NEEDS_PARTS_DECISION` with the list otherwise. An issued workshop blank is scrapped.
- Work orders of type REWORK (step 7) and WARRANTY (step 8) are not made here, but the code must not assume PRODUCTION only.
- Dropped: laser, routes, steps, skills, packages, QC evidence upload, disposition, production lock (A262, A264, A267, A270 to A274, A276 to A280, A292).

### 3.1. Details

Workshop blanks and parts (B1 to B7):

- B1: figures of the quote in `quoted`: supplier, cost, days, weight, widths and the day the customer was told. The quote has no CAD file, so none is suggested.
- B2: order PROCESSING, a ring with a workshop quote, no open one. It only records what was agreed; nothing is sent to the workshop. The price of the customer does not change.
- B7 takes `{ reason, damagedQuantity? }`. On RESERVED, so that the ring does not get the same broken pieces again:
  - with `damagedQuantity`: those pieces are written off (ADJUST), and any lot can be used, also the same one;
  - without: the ring gets nothing of this lot. No other lot has enough: 409 `ALLOCATION_NO_OTHER_LOT` and nothing changes. A BLOCKED lot is always given up, the ring then waits with a shortage.
- B6 and B7 on ISSUED: only while the work order is IN_PROGRESS (409 `ALLOCATION_RING_NOT_IN_WORK`), or when the order is over and only its parts are left to settle.
- B6 also takes a part of the quantity. It is not repeatable: sent twice, it scraps twice. The answer shows what the ring has then.
- A blank that breaks in the hands of the Jeweler (7e): B5 writes it off, B2 orders another one for the same ring, B4 checks it and the Jeweler presses J3 again. The work order stays open, the price of the customer does not change. B5 when nobody works on the ring: 409 `WORKSHOP_BLANK_RING_NOT_IN_WORK`.

Work orders and checks (W1 to W9, J1 to J5):

- What is missing is one function (`ringBlocks`) for W1, W3 and W9: `PART_MISSING`, `PART_LOT_BLOCKED` (held in a lot that is blocked: B7 first), `WORKSHOP_BLANK_NOT_ORDERED`, `WORKSHOP_BLANK_NOT_READY`, `ENGRAVING_NOT_CONFIRMED`.
- Who is a Jeweler comes from IAM, as for the quotes. IAM away: 503 `STAFF_UNAVAILABLE`.
- The day the customer knows is `quotes.expected_completion_date`, or a later one that was announced. A later `dueDate` needs `delayReason` in W3 and W6: 412 `WORK_ORDER_DELAY_REASON_REQUIRED` with that day. A Preset ring has no such day: the reason is optional, and the customer is told only when one is given.
- W6: another Jeweler in ASSIGNED and IN_PROGRESS. The new one gets `WORK_ORDER_ASSIGNED`, the old one `WORK_ORDER_WITHDRAWN` (new type, also used when an order is cancelled). Date and instructions also during the check.
- J4: a new note takes the place of the old one. J3 and J5 are refused while an issue is open. J5 also needs every part received; it sends `QC_PENDING` to the Managers.
- W8: own work is 403 `WORK_ORDER_OWN_WORK`. `checklist`: `size`, `material`, `surface`, and `stones` or `engraving` when the ring has them; PASSED needs all of them.

Cancelling and shortages:

- `issuedParts` has to be exact: a part that is not issued is refused too. It is also needed for a finished ring.
- A customer cannot cancel after the deposit, except for a shortage (5b), also while the ring is made. That cancel does not wait for the Manager: held parts are free at once, issued ones stay ISSUED until the Manager settles each with B6 or B7.
- Another stone for a shortage (5b) is offered for a ring in work only when nothing of the first one is in it any more.
- `POST /admin/claims/:claimId/qc` stays on the old proto until step 8. It has no service behind it now, as the other claim routes.

### 3.2. New rings without a Manager (31/12/2026)

- When the last thing a new ring waited for came from the customer, the deposit or the confirmed engraving, it goes to a Jeweler at once, after the commit of that step. Rings that had a work order before are left to W3: a Manager looks at the reason first.
- When the last thing was a stone, a blank in stock or a workshop blank that passed its check, the Managers get "ready to give out" (`ORDER_DEPOSITED` with `stage`) and one of them uses W3. The same when no Jeweler is active, when IAM, the settings or the database fail at that moment, and for every ring while the setting `auto_assign_work` is off. Each Manager is told once per ring.
- Nothing looks for such rings on a timer. After a crash between the commit and the assignment the ring is only in W1.
- `ReadyRings` (`modules/shared/ring-readiness`) carries the message from Ordering, Personalization and Inventory to Production, inside one process and one message after the other. The checks of W3 are repeated under the locks of W3, so two instances or a Manager at the same moment make one work order.
- Jeweler: of a Custom ring the one who reviewed the design, while they are active; else the fewest open work orders, then the longest without new work. The only Manager comes last, because nobody checks their own work (`chooseJeweler`, also used by repairs).
- `dueDate`: the day of the quote, or for a Preset ring the day the order page shows. `assigned_by_user_id` is empty, which means the system. Migration `20261231130000_work_order_given_by_system` allows that for new rings. `WORK_ORDER_ASSIGNED` as in W3. A Manager changes Jeweler, date and instructions with W6.
- W1 gives `suggestedJewelerUserId` and `suggestedDueDate` with the same rules, so that the form of W3 is filled and the Manager only confirms. A day that is over is not suggested.

## 4. Checks

Filled in per part.

### Part 6a (2026-12-29)

| Check | Result |
|---|---|
| Typecheck of the root project, the Gateway, Commerce and Experience, lint of the changed files, proto check, boundaries, guardrails (16) | PASS, except two files of earlier parts with a formatting error (`quote-input.spec.ts`, `quote.fixtures.ts`) |
| Unit and integration tests of what was touched and its neighbours (62 suites) | 1,113 passed, 1 skipped |
| Of these: capture and confirmation with real PostgreSQL 17 (V3 migrations) and Redis and a stand-in for Experience and the worker, two Commerce instances: two completes, complete against close, confirm against retake and against a new print, drop against confirm, Redis that loses a session, a worker that stops in the middle, a transaction that fails, a crash after the commit, reminders after a restart and from two instances | PASS, 50 tests, three runs in a row |
| Device messages against the old code: every message, more than 4,000 payloads, the MQTT calls, the presence | PASS, the same |
| The whole way over HTTP: Gateway, gRPC with the real proto, Commerce, PostgreSQL, Redis and the Python worker with potrace | PASS, 5 of 5 |
| Python worker with real potrace, lint and format | PASS, 205 of 205 |
| Older worker calls against the version before this work, 24 images | PASS, byte for byte the same |
| Drawings of a synthetic print, whole and partial, in all four frames, looked at | PASS after a correction, see below |
| Build of the Gateway, Commerce and Experience; start of the built Gateway and of two built Commerce instances | PASS |
| After the merge with parts 5b and 5c: typecheck, lint, proto check, boundaries, guardrails, build of the four services | PASS |
| Whole jest suite after the merge | 2,465 passed, 51 skipped (they need a test database), 1 failed: `pickup-holiday.spec.ts`, known from before |
| The local stack with IAM, Experience, a stand-in for S3 and PayOS, the Python worker in its container, two Commerce instances and two Gateways, accounts of each role: 73 checks, with races, a stopped worker, images that disappear, notices, and a refund after a dropped engraving | PASS, 73 of 73 |
| The same for shortages (59) and refunds (75) of `ordering-v3.md` | PASS |
| Real fingerprint device, MQTT broker, prints of real fingers | NOT RUN |

Known limits:

- The cleaning of the older jobs can lose ridges or keep noise of the sensor. The first drawings of this part showed it, up to half of a print was missing. `clean` now finds the finger by the contrast of the grey image; the older jobs are unchanged and still have the fault. The limits were set with synthetic prints of 500 dpi and need a look with real fingers.
- One MQTT client name for all Commerce instances: with two of them the broker keeps only one connected at a time, and they take turns. A device over USB is not touched by this.
- A program that stops between storing a drawing and the transaction leaves that drawing file behind, as at the order. A print is found by the sweep.
- A source that is deleted at the very moment it is chosen (E2) can leave an order that names a deleted source; its drawing stays.
- When a capture session is open for an engraving that the Manager drops, F10 answers 404 `RING_ENGRAVING_NOT_FOUND`: the session has to be closed.
- A dropped engraving can make a ring ready to assign. The Manager who dropped it sees that in the order; there is no notice.

### Part 6b (2026-12-29)

After the merge with parts 5c and 6a:

| Check | Result |
|---|---|
| Typecheck of the root project, the Gateway, Commerce and Experience, lint of the changed files, proto check, boundaries (2,026 files), guardrails (16), builds of the four services | PASS |
| Whole jest suite | 2,547 passed, 52 skipped, 1 failed: `pickup-holiday.spec.ts`, known from before |
| Real PostgreSQL: `production-work-orders` (27), `production-parts` (25), `ordering-cancel` (18), `ordering-shortage` (29), `ordering-refunds` (39), with races | PASS |
| `production-random` on the same database: people press at random, five at once, and after every step the lots, movements, parts, rings, work orders, orders and shortages have to agree. 6 seeds | PASS. Few cancels came up, no blanks of the workshop |
| Everything together: two Gateways, two Commerce, IAM, Experience, stand-ins for PayOS and the storage. A quoted ring from the blank of the workshop to a ready order; two rings that end at once; a broken stone with and without stock; a damaged part and a blocked lot; cancelling before, during and after the work and by the customer; permissions, notices, and the lots against their movements after every step | PASS, 118 of 118. The live checks of 5b (59) and 5c (75) again: PASS |
| Experience hangs: start, finish and check still go through, each about 1.6 s slower, the notices come later | PASS |
| IAM hangs: nothing is assigned | PASS, but as 504: the Gateway cannot check the login any more. The 503 of Commerce itself is only in the unit tests |
| Jobs that run by the hour, real PayOS and Resend | NOT RUN |

The order shows `expectedCompletionDate` for each ring: the day of the quote, or the later one the customer was told. A Preset ring has no such day: when staff announce one, it is only in the notice.
