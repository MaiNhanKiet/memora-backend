# After-sales V3: services, claims, repair, exchange, refund and memory on `memora_v3`

- Branches, each from local `dev`: `feat/after-sales-v3-claims` (8a), then one for each of 8b, 8c, 8d
- Domains: `after_sales` (new V3 domain in the Commerce service); a part in `iam` (email of a guest) and the notice texts of Experience; 8b and 8c also `production`, `inventory`, `ordering`; 8d `memory`
- Sources: `MEMORA_V3_AFTER_SALES_FINAL.md` (rules AFT-01 to AFT-18), `MEMORA_V3_IAM_FINAL.md` section 6, `MEMORA_V3_MEMORY_FINAL.md`, MF04, `docs/V3_API_AUDIT.md` sections 4.15 and 4.16
- Status: APPROVED 2026-12-29 with the seven decisions below.

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it. 8a changes no table.

| Part | In |
|---|---|
| 8a | Price list of the services, claims from the request to the agreement of the customer, guests by email code, free quick service at the counter |
| 8b | Work order made by the system, parts, quality check, fee through PayOS, pickup code, handing back, reminders, closing |
| 8c | Making the same ring again (new serial number), refund of a returned ring |
| 8d | Digital Memory: row at the deposit, active at the handover, content, template, PIN link, AR |

Decisions of the user on top of the V3 documents:

1. A refund is one transfer to one account of the buyer that paid (as step 5). MF04 pays back per payment.
2. The pickup code is shown only on the page of the claim. Never in an email, a notice, a log or an answer to staff. The documents send it by email.
3. The system gives a repair to the Jeweler with the least work. The Manager can change the Jeweler.
4. Prices and days of the services are the real ones since 2026-12-30. The Manager edits them on the page.
5. Memory templates belong to `catalog.manage`. No new permission.
6. An exchange without stock waits and the Manager is told, as after a deposit.
7. A memory holds at most 6 pictures of 5 MB and one sound of 60 seconds.

Where the documents differ, the V3 document wins over MF04. Seen so far:

- 11 states of a claim (V3). MF04 has its own names, a custody record, quotes and attempts: none of them has a table.
- One claim names one wish (`requested_type`). The services are chosen by the staff (V3). MF04 lets the customer choose services.
- Only the buyer with an account asks online. A guest, and a person who was given the ring, comes to the store (AFT-01).

## 1. Words

- Requester: `claims.requester_user_id`, the person who asks. Owner: the buyer of the order. They can be two people.
- The day that counts for 7 days, 12 months and 30 days is the day the claim was first sent (`created_at`), day of Vietnam, the last day included. Evidence that comes later changes nothing.
- Working day: Monday to Saturday without `store_holidays`. A due time is 21:00 of the last day.
- Store staff: `claim.intake`. Manager: `claim.manage` (has `claim.intake` too).

`due_at` says until when the store must act. It is NULL while the customer has to act:

| State | `due_at` |
|---|---|
| SUBMITTED | `claim_sla_days.decision` working days from now, set again when the customer answers or says no |
| UNDER_REVIEW | `claim_sla_days.inspection` working days from now, set again in the same way; NULL once the customer agreed and the plan is confirmed |
| NEEDS_INFO, WAITING_PRODUCT, WAITING_CONFIRMATION, READY_FOR_HANDOVER and every closed state | NULL |
| IN_PROCESS | 8b |

## 2. Locks

Order, then its payments (`lockOrder`), then the claim (`SELECT … FOR UPDATE`), then the work order, then stock. 8a only needs the claim. Nothing is asked from IAM, Experience, PayOS or Redis while a lock is held.

One open claim for a ring is guarded by `claims_one_open_uq`: the second one gets 409 `CLAIM_ALREADY_OPEN`.

## 3. Part 8a

### 3.1. Routes

"Claimant" is a signed-in account or a guest who proved their email, and only for claims whose requester they are. Somebody else's claim is 404.

| # | API | Who | Notes |
|---|---|---|---|
| V1 | `GET /after-sales/services` | Claimant | Active services: code, name, type, price, days, price note |
| V2 | `GET /admin/after-sales/services` | `claim.intake` | Also those switched off |
| V3 | `POST /admin/after-sales/services` | `claim.manage` | Code, name, type, price, days, price note |
| V4 | `PATCH /admin/after-sales/services/:serviceId` | `claim.manage` | Name, price, days, price note, active. Code and type never change |
| E1 | `POST /guest/email/code` | public | `{ email }`. Sends a code |
| E2 | `POST /guest/email/verify` | public | `{ challengeId, code }`. Gives a guest access that opens the orders and the claims of that email |
| C1 | `GET /claims/rings` | Account | Rings of my completed orders: serial, name, picture, warranty, open claim |
| C2 | `POST /claims` | Account | `{ ringItemId, requestedType, description, evidenceAssetIds? }` |
| C3 | `GET /claims` | Claimant | `open`, `page`, `limit`, newest first. `ownerDecides`: the buyer has to answer, not the reader |
| C4 | `GET /claims/:claimId` | Claimant | State, what to do, proposal with services and prices, pictures, timeline |
| C5 | `POST /claims/:claimId/evidence` | Claimant | `{ text?, evidenceAssetIds? }`, only NEEDS_INFO |
| C6 | `POST /claims/:claimId/consent` | Claimant | `{ accepted, expectedAmountVnd, reason? }`, only WAITING_CONFIRMATION |
| C7 | `POST /claims/:claimId/cancel` | Claimant | `{ reason? }`, only while the store does not have the ring |
| A1 | `GET /admin/after-sales/rings` | `claim.intake` | `serialNo`. Ring, order code, owner's name, what is still covered, open claim, earlier claims |
| A2 | `POST /admin/claims/requester-codes` | `claim.intake` | `{ email }`. Sends a code to the person at the counter |
| A3 | `POST /admin/claims` | `claim.intake` | Claim for the person at the counter, with or without the ring |
| A4 | `GET /admin/claims` | `claim.intake` | `status`, `search` (claim code, serial, name, phone, email), `waiting` (`OVERDUE`, `MANAGER`, `STORE`), `page`, `limit` |
| A5 | `GET /admin/claims/stage-counts` | `claim.intake` | Per state, overdue, waiting for the Manager |
| A6 | `GET /admin/claims/:claimId` | `claim.intake` | Everything, with what is covered and the prices a proposal needs |
| A7 | `GET /admin/claims/:claimId/timeline` | `claim.intake` | From the audit log |
| A8 | `POST /admin/claims/:claimId/triage` | `claim.intake` | `{ action: ASK_INFO \| ASK_RING \| REJECT, note }` |
| A9 | `POST /admin/claims/:claimId/intake` | `claim.intake` | `{ serialChecked: true, receivedCondition, evidenceAssetIds? }`: the store has the ring |
| A10 | `POST /admin/claims/:claimId/proposal` | `claim.intake` | `{ resolution: REPAIR \| RETURN_AS_IS, note, services?, customerAgreed? }`. With `claim.manage` also EXCHANGE with `days` and `storeFault?`, and REFUND with `amountVnd` or `storeFault`, `sourcePaymentId?`, `notRepairable?` (8c). In READY_FOR_HANDOVER only with `storeFault`. `customerAgreed: true`: the customer stands at the counter and says yes at once |
| A11 | `POST /admin/claims/:claimId/consent` | `claim.intake` | What the customer said in the store: `{ accepted, expectedAmountVnd, note }` |
| A12 | `POST /admin/claims/:claimId/confirm-plan` | `claim.intake` | The ring was looked at and the plan agreed before stays right |
| A13 | `POST /admin/claims/:claimId/escalate` | `claim.intake` | `{ reason }`: from now on only a Manager decides |
| A14 | `POST /admin/claims/:claimId/handover` | `claim.intake` | `{ ringChecked: true, note? }`: a free quick service is given back at the counter |

Gone from the Gateway in 8a, because no V3 service answers them: every route of the old claims, claim SLA, holidays and maintenance plans (A339 to A369), the quotes and payments of a claim in `ordering/claims` and the quality check in `production/claim-qc`. 8b and 8c bring back what they need in their new shape.

### 3.2. Guests (E1, E2, A2, A3)

- A guest is known by a verified email, for orders and claims alike (changed 2026-12-30, instead of a phone for orders). IAM owns it. Codes: 6 digits, stored as a hash in Redis, used once, 5 tries, the same waiting time and hourly limit per address as the registration code. The purpose is part of the hash: the code of a guest does not work at the counter and the other way round. The code of the counter also belongs to the staff member who asked for it.
- E1 always gives the same answer. E2 tells the person who proved the address: `GUEST_VERIFIED` with an access, `ACCOUNT_EXISTS` (sign in instead, no token). A new address becomes a guest with nothing to see yet. The access opens the orders and the claims of this person (`iam-v3-auth.md` section 3.3).
- A3 `requester: { challengeId, code, fullName, phone? }`. Commerce first checks the ring and the text, then IAM uses the code and gives the person, then the claim is written. IAM takes, in this order: the row with this verified email (an account stays an account); else a new guest with name, verified email and the phone as not verified. A guest that is known and has no phone gets the one given now, also not verified.
- `relation` (for example "given the ring by the buyer") is required when the requester is not the owner; for the owner it is ignored.
- Registering with an address that a guest verified upgrades that guest and keeps the id. When the registration also carries the access of another guest, that row is upgraded and the one with the email is merged into it, in one transaction, because both were proven. Signing up with Google does the same as a plain registration.
- Merging two guests also moves `after_sales.claims.requester_user_id`.

### 3.3. A new claim (C2, A3)

- The order is COMPLETED, the serial is the current one, the ring was not given back for a refund, no claim of it is open. An old serial that was replaced: 409 `SERIAL_REPLACED`, for staff with the current one (AFT-17). An expired warranty does not stop a claim (AFT-03).
- `claim_code`: `BH` and 8 readable characters.
- Pictures: private images the sender uploaded, at most 5 at a time and 10 for a claim. A guest sends text only; the staff can add pictures at the counter.
- A3 with `received: { serialChecked: true, receivedCondition }` starts at UNDER_REVIEW, without it at SUBMITTED.
- Notices: `CLAIM_RECEIVED` to the requester, `CLAIM_SUBMITTED` to the store staff (not for A3).

### 3.4. States

| From | Step | To |
|---|---|---|
| SUBMITTED, UNDER_REVIEW | A8 ASK_INFO | NEEDS_INFO |
| NEEDS_INFO | C5 | SUBMITTED, or UNDER_REVIEW when the store has the ring |
| SUBMITTED, NEEDS_INFO | A8 ASK_RING | WAITING_PRODUCT |
| SUBMITTED, NEEDS_INFO, WAITING_PRODUCT, without the ring | A8 REJECT | REJECTED |
| SUBMITTED, NEEDS_INFO, WAITING_PRODUCT, WAITING_CONFIRMATION, without the ring | A9 | UNDER_REVIEW |
| SUBMITTED, NEEDS_INFO, WAITING_PRODUCT, UNDER_REVIEW, WAITING_CONFIRMATION | A10 | WAITING_CONFIRMATION; with `customerAgreed` as "yes, with the ring" |
| WAITING_CONFIRMATION | C6 or A11 yes, without the ring | WAITING_PRODUCT |
| WAITING_CONFIRMATION | C6 or A11 yes, with the ring | READY_FOR_HANDOVER for RETURN_AS_IS or only free services, else UNDER_REVIEW: agreed, waits for its work order (8b) |
| WAITING_CONFIRMATION | C6 or A11 no | SUBMITTED, or UNDER_REVIEW with the ring |
| UNDER_REVIEW, agreed before the ring came | A12 | as "yes, with the ring" |
| READY_FOR_HANDOVER, only free services, no work order | A14 | CLOSED |
| "yes, with the ring" for an EXCHANGE | by itself | UNDER_REVIEW until every part and a Jeweler are there, then IN_PROCESS (8c) |
| "yes, with the ring" for a REFUND | by itself | REFUND_PENDING (8c) |
| UNDER_REVIEW, an agreed EXCHANGE that waits | A10 | as A10 above; the parts that were held are free, unless an EXCHANGE is agreed again at once |
| READY_FOR_HANDOVER, the store lost the ring or broke it | A10 with `storeFault` (5.4) | as A10 above; the number of a ring that was made again is dropped |
| IN_PROCESS, EXCHANGE | R1 | UNDER_REVIEW; only EXCHANGE and REFUND can be proposed from then on |
| REFUND_PENDING | the refund is paid | CLOSED |
| any state without the ring | C7 | CANCELLED |

- RETURN_AS_IS needs the ring in the store. Before that it is a REJECT.
- A plan that was agreed before the ring came keeps `accepted_at` through A9, and starts only after A12 (AFT-04). A10 again (other work, other price) clears it and asks the customer again (AFT-05). So a yes that is given while the store has the ring always answers a proposal made with the ring in hand.
- A proposal that nobody agreed to and that no longer waits for an answer (A9, a no, C7, A8) is removed from the claim: resolution, note, amount and lines. The audit row keeps it, and A6 shows it as `lastProposal`, so the staff can send it again.
- `customerAgreed` needs the ring in the store and sends no `CLAIM_DECISION_READY`.
- After A13 the steps A8, A10, A11, A12 and A14 need `claim.manage`: 403 `CLAIM_NEEDS_MANAGER`. Taking the ring (A9) stays open to the staff.
- Every step locks the claim, checks the state again and writes the audit log in the same transaction. The same step sent twice gives the same answer; another step in a state that moved on is 409 `CLAIM_STATE_CHANGED`.

### 3.5. Proposal and price (A10, C6, A11)

A line: `{ serviceId, coverageType, quantity?, note?, metalGrams?, stones?: [{ componentId, quantity }] }`.

- Coverage (AFT-03, AFT-11): the server says what is possible and refuses the rest with the reason.
  - WARRANTY: a service of type WARRANTY, on or before the last day of the warranty of the ring.
  - FREE_MAINTENANCE: a service of type FREE_MAINTENANCE.
  - PAID_MAINTENANCE: a service of type PAID_MAINTENANCE.
  - SERVICE_WARRANTY: any service with work that a claim of this ring did and that was closed at most `service_warranty_days` (30) days ago.
- Labour is `services.price_vnd`, never typed (AFT-13). Only PAID_MAINTENANCE costs something.
- Material: `metalGrams` (at most 3 decimals) times the price per gram of the metal of the ring, and `stones` (parts of this ring, the same stone again, never more than the ring has at that place) times the price of the stone, both from Pricing at the moment of the proposal. Only for PAID_MAINTENANCE; for the other coverages the parts are kept for 8b and cost nothing. No price: 409 `MATERIAL_PRICE_MISSING`.
- `amount_vnd` is the sum of the lines. Which stones and how many grams has no column: it is in the audit row of the proposal, and 8b reads it there.
- The answer of C4 and A6 shows labour at the price of today until the customer agrees. C6 and A11 send `expectedAmountVnd`; when the price list changed since, the lines get the new price and the answer is 409 `CLAIM_PRICE_CHANGED` with the new amount. After the agreement nothing changes any more (AFT-12).
- Expected day in `CLAIM_DECISION_READY` and C4: the sum of the days of the services, in working days, counted from today or, without the ring, told as a number of days. Only information; the promise is made in 8b.

### 3.6. Overdue

A timer looks for open claims whose `due_at` has passed and tells the Manager once for each due time (`CLAIM_OVERDUE`). It never closes anything.

### 3.7. Notices

`CLAIM_SUBMITTED` gets a choice: new, answered, agreed, refused. `CLAIM_ACTION_NEEDED` (more information, bring the ring), `CLAIM_DECISION_READY` (proposal, rejected), `CLAIM_ESCALATED`, `CLAIM_CLOSED` as they are. A guest only gets those with an email. No email contains a serial number, a phone or a code.

### 3.8. Error codes

The code is `message` of the answer; `details` has what is wrong, in Vietnamese. In the code: `CLAIM_REASONS`, `CLAIM_SERVICE_REFUSALS`, `CARE_SERVICE_REASONS`, `IAM_ERROR`.

| Status | Code | Routes | Meaning |
|---|---|---|---|
| 400 | `CLAIM_DATA_INVALID` | claims | With `details` |
| 400 | `SERVICE_DATA_INVALID` | V3, V4 | With `details` |
| 400 | `EMAIL_CODE_INVALID` | E2, A3 | Wrong, used or expired. After 5 tries the code is gone |
| 403 | `CLAIM_CUSTOMER_ONLY` | C1 to C7 | Staff without a customer profile, or a guest where an account is needed |
| 403 | `CLAIM_NEEDS_MANAGER` | A8, A10, A11, A12, A14 | Handed to a Manager, or A10 with EXCHANGE or REFUND |
| 403 | `CLAIM_OWNER_DECIDES` | C6, A10 | Only the buyer agrees to a REFUND. A10: `customerAgreed` for a claim of somebody else; use A11 |
| 403 | `GUEST_PROFILE_LOCKED` | E2, A3, `POST /auth/register` | The guest, or at the counter also the account, is locked |
| 404 | `CLAIM_NOT_FOUND` | claims | Also a claim of somebody else |
| 404 | `CLAIM_RING_NOT_FOUND` | C2, A1, A3 | Also a ring of somebody else |
| 404 | `SERVICE_NOT_FOUND` | V4 | |
| 404 | `CLAIM_PICKUP_CODE_INVALID` | R6, A14 | Wrong, used, expired, replaced, or of another claim |
| 409 | `CLAIM_ALREADY_OPEN` | C2, A3 | One open claim for a ring |
| 409 | `CLAIM_RING_NOT_DELIVERED`, `CLAIM_RING_REFUNDED` | C2, A3 | No claim for this ring |
| 409 | `SERIAL_REPLACED` | A3 | `details`: `CURRENT_SERIAL_NO` with the new number in `message` |
| 409 | `CLAIM_STATE_CHANGED` | every step | The claim is at another step |
| 409 | `CLAIM_RING_NOT_IN_STORE` | A10 | RETURN_AS_IS or `customerAgreed` without the ring |
| 409 | `CLAIM_RING_WRITTEN_OFF` | A10 | The old ring is gone for an exchange: REPAIR and RETURN_AS_IS are not possible any more |
| 409 | `CLAIM_EXCHANGE_NOT_POSSIBLE` | A10 | EXCHANGE: no warranty covers it, no repair of this claim was stopped, and `storeFault` is not set |
| 409 | `RETURN_NOT_POSSIBLE` | A10 | REFUND: sent too late to return it, without `notRepairable` or after the warranty, and `storeFault` is not set |
| 409 | `ORDER_REFUND_TOO_MUCH` | A10, C6, A11, A12 | A10: `details` has `REFUND_LIMIT_VND` with the most in `message` |
| 409 | `ORDER_REFUND_OPEN` | A10, C6, A11, A12 | The order has another refund that is not finished. Nothing changes |
| 409 | `ORDER_REFUND_SOURCE_INVALID` | A10 | Not a DEPOSIT or BALANCE of this order that came in |
| 409 | `CLAIM_TOO_MANY_PICTURES` | C5, A9 | At most 10 for a claim |
| 409 | `CLAIM_SERVICE_NOT_POSSIBLE` | A10 | `details`, one for each service: `SERVICE_NOT_ACTIVE`, `COVERAGE_OTHER_TYPE`, `WARRANTY_ENDED`, `SERVICE_NOT_DONE_BEFORE`, `SERVICE_WARRANTY_ENDED` |
| 409 | `MATERIAL_PRICE_MISSING` | A10 | `details`: the metal or the stones without a price |
| 409 | `CLAIM_PRICE_CHANGED` | C6, A11 | `details`: `CURRENT_AMOUNT_VND` with the new amount in `message` |
| 409 | `CLAIM_FEE_NOT_OPEN` | R2, R3 | Nothing to pay: the ring is not ready, the work is free, or the fee is paid |
| 409 | `CLAIM_FEE_NOT_PAID` | R4, R5, A14 | The fee comes first |
| 409 | `CLAIM_NO_PICKUP_CODE` | R4, R5 | The ring is not ready to be fetched, or it is a free quick service |
| 409 | `SERVICE_CODE_TAKEN` | V3 | |
| 409 | `GUEST_PROFILE_CHANGED` | A3 | Send a new code |
| 412 | `CLAIM_PARTS_NOT_DECIDED` | R1 | `details`: the parts the Jeweler has that need RETURN or SCRAP |
| 412 | `CLAIM_PICKUP_CODE_REQUIRED` | A14 | This ring is only handed over for a code |
| 412 | `CLAIM_RELATION_REQUIRED` | A3 | Not the buyer. The code is used up |
| 412 | `SERVICE_PRICE_REQUIRED` | V4 | A paid service without a price cannot be switched on |
| 429 | | E1, A2 | Too many codes for this email |
| 429 | `CLAIM_PICKUP_CODE_LOCKED` | R6, A14 | 10 wrong codes of this staff account in 15 minutes |
| 503 | `CLAIM_IDENTITY_UNAVAILABLE` | A3, A8, A10, A11, A12, A14 | IAM does not answer |
| 503 | `CLAIM_PICKUP_CODE_UNAVAILABLE` | R4, R5, R6, A14 | Redis does not answer. Nothing is handed over |
| 503 | `PAYMENT_UNAVAILABLE` | R2, R3 | PayOS does not answer. The same call again makes the missing link |
| 503 | `SETTINGS_UNAVAILABLE`, `ASSET_STORAGE_UNAVAILABLE` | claims | Experience does not answer. Send it again: a step that was saved is not done twice |

## 4. Part 8b

### 4.1. Routes

| # | API | Who | Notes |
|---|---|---|---|
| R1 | `POST /admin/claims/:claimId/stop-repair` | `claim.manage` | `{ reason, issuedParts? }`: the repair cannot be done. Work order CANCELLED, claim back to UNDER_REVIEW for another proposal |
| R2 | `POST /claims/:claimId/payments` | Claimant | The QR of the fee; makes the link when it is missing |
| R3 | `POST /admin/claims/:claimId/payments` | `claim.intake` | The same QR, shown at the counter |
| R4 | `GET /claims/:claimId/pickup-code` | Claimant | The code that is valid now, for the QR on the page |
| R5 | `POST /claims/:claimId/pickup-code` | Claimant | A new code; the old one ends |
| R6 | `POST /admin/claims/pickup-codes/check` | `claim.intake` | `{ code }`: opens the claim and the ring that belong to a scanned code. Changes nothing |
| A14 | `POST /admin/claims/:claimId/handover` | `claim.intake` | Now also `{ code }`, for everything but a free quick service |

W4 to W8 and J1 to J5 of `production-v3.md` work for a repair as they are, with the additions below. No route starts a work order.

### 4.2. The work order

- It is made when the plan is agreed and the ring is here (`readyToStart` of 8a), in one transaction with the parts and the claim: type WARRANTY, no `assigned_by_user_id`, claim IN_PROCESS with `work_order_id` and `due_at`. Right after C6, A10, A11 and A12, and again by a timer for the claims that still wait.
- Jeweler: an active one (IAM, asked before the lock) with the fewest open work orders, then the one whose last work order is the oldest. The Manager changes it with W6. Nobody checks their own work, so the only Manager is taken last.
- Parts: the stones of the proposal (`stones` in its audit row). All of them are held or none. A stone that a paid order waits for is not free. The old stone in the ring becomes SCRAPPED in the same transaction. J3 issues the new ones as today. What a ring missed before its repair (the demo rings have no parts) does not hold up J3 or W8: only the parts of this repair are checked.
- A broken new stone (B6 for a stone, B7): its replacement is held at once or the answer is 409 `ALLOCATION_NO_OTHER_LOT`; a repair is not a paid order that waits for stock. A part that was in the ring before the repair is not taken back into stock.
- No Jeweler, IAM away or no stone: the claim stays UNDER_REVIEW and says what it waits for (`startBlockedBy`: `NO_JEWELER`, `STONE_MISSING`). The Manager is told once for each reason. The timer tries again; stock that comes in is used at the next run.
- `due_date`: the sum of `duration_days` in working days. `due_at` of the claim: 21:00 of that day. When W6 moves it, the claim moves too and the customer gets `CLAIM_ETA_CHANGED`. A later day needs no reason: that rule belongs to the promised day of an order.
- `instructions`: the services with their notes, grams of metal and stones. The Jeweler sees the claim code, the code of the order as for every work order, the pictures the store took and what to do; not the customer and no price. The note of the whole proposal is written for the customer and is not there.
- A repair never changes `ring_items.status`, the order or the serial number.
- W8 PASSED: work order COMPLETED, claim READY_FOR_HANDOVER, `CLAIM_SERVICE_READY`. FAILED: the same work order again.
- R1: ASSIGNED or IN_PROGRESS. Parts that are held go back, `issuedParts` says RETURN or SCRAP for every issued one (412 with the list otherwise). A new proposal needs a new yes of the customer; RETURN_AS_IS is one of them.
- R1 and the old stones: before J3 they were never taken out, so they are the stones of the ring again. After J3 they are gone, and the new ones too with RETURN or SCRAP. The ring then has fewer stones than it should: A6 says how many (`stones[].missing`), the audit row too, and the next proposal can replace them.

### 4.3. The fee

- Only in READY_FOR_HANDOVER with `amount_vnd` above 0 (AFT-06). Type SERVICE_FEE, on the order of the ring, for the whole amount, `claims.payment_id` points to it. One open QR at a time; an expired one is replaced and `payment_id` moves on. Same link, webhook, expiry and check with PayOS as the balance.
- It never counts as money of the order (`remainingOf`, `refundableOf`), and the order stays COMPLETED.
- Money after the QR expired is still recorded and counts as the fee. Money for a fee that is paid already is recorded and the Manager is told; it goes back with a REFUND whose source is that payment, to the account that paid it. Another amount is settled when its QR ends, as for a balance, because the rest may still come. Less than asked pays nothing, and all of it can go back. More than asked pays the fee, and the rest can go back (`refundableVnd` of that payment in the destinations of a refund). The Manager is told once (`REFUND_NEEDS_REVIEW`: `FEE_PAID_TWICE`, `FEE_WRONG_AMOUNT`).
- The claim of a fee is in `payments.reason` (its claim code): `claims.payment_id` only knows the newest QR. The text of the bank transfer is `PHI <claim code>`.
- The notices of a fee and of its refund go to the claimant and name the claim, not the order.
- The person who pays can be somebody else than the buyer: a claimant sees only the payments of their claim, and the buyer does not see the fee of a person who was given the ring in the payments of the order.

### 4.4. The pickup code

- There is one when the claim is READY_FOR_HANDOVER and nothing is left to pay. The page of the claim shows it as a QR and as text, never an email, a notice, a log, the audit log or an answer to the staff.
- Random, kept in Redis, `claim_pickup_qr_days` (7) days; the page makes a new one when it is gone. The scanner finds the claim with it, so it is long enough that nobody guesses one, and wrong ones are limited for each staff account. 14 readable characters (69 bits), shown as `4-5-5`; 10 wrong ones in 15 minutes. Redis knows it by its hash; the code itself is kept only for the page of the claimant.
- Whoever shows a valid code gets the ring (V3 4.2). A14 takes the code again and ends it in the same step as CLOSED, so a second scan hands over nothing. The code ends just before the commit: when that fails, the ring stays here and the page makes a new code. The same request sent again gets the same answer. With the code in the same request the 15 minutes of the documents have nothing to measure: not built.
- Redis away: 503, nothing is handed over.
- RETURN_AS_IS uses the code too. A free quick service (only free services, no work order) does not.

### 4.5. Closing and reminders

- A14: CLOSED, `closed_at`, `CLAIM_CLOSED`. The 30 days of the service start here. The warranty of the ring does not change (AFT-08).
- Not collected or not paid: `PICKUP_REMINDER` after 3, 7 and 14 days, `CLAIM_OVERDUE` to the Manager after 30. Never closed by itself, no fee for keeping it. The days count from the last time the ring became ready.

## 5. Part 8c

Only a Manager proposes these two (AFT-14). Both use A10 with a new `resolution`; no route is added.

### 5.1. The same ring again (EXCHANGE)

- Only when, on the day the claim was sent, the ring was under warranty or a service done on it was under its own; or when a repair of this claim was stopped, so the store has to make good (decided 2026-12-30). Else 409 `CLAIM_EXCHANGE_NOT_POSSIBLE`.
- The store lost or broke the ring, decided 2026-12-30: a Manager sets `storeFault: true`, and the ring is made again for free, also without a warranty. Only with the ring taken in (409 `CLAIM_RING_NOT_IN_STORE`), and `note`, which the customer reads, says what happened. `exchangeNeedsStoreFault` tells the page that this is the only way to an EXCHANGE. The customer can have the money instead: 5.4.
- A10 `{ resolution: EXCHANGE, note, days }`: free for the customer. `days` are working days the Manager types. It is the ring as it was locked, with its confirmed engravings; another ring is a refund and a new order.
- Agreed with the ring in the store: the old ring is written off at once, as a lost parcel is (`fulfillment-v3.md`, 7e): issued parts and an issued workshop blank SCRAPPED, once. The old ring stays at the store and never goes back into the stock (AFT-09).
- The new parts are held with the code that holds them after a deposit, on the same `ring_item_components`. The order is COMPLETED, so the waiting list of the stock and the list of workshop blanks to order must also take rings of agreed exchanges. A claim that waits says what for (`startBlockedBy`: `PART_MISSING`, `WORKSHOP_BLANK_NOT_READY`, `NO_JEWELER`). The Manager is told once (decision 6). The customer has no "swap" or "cancel" as in step 5.
- All parts there: work order WARRANTY, as in 8b. Quality check passed: `new_serial_no` is taken and the claim is READY_FOR_HANDOVER; the ring keeps the old number until A14 writes the new one in the same transaction as CLOSED. A failed check keeps nothing of a number.
- A Manager can propose a REFUND instead while the parts are missing.
- The end of the warranty stays (AFT-18). For 30 days after the handover any service of type WARRANTY can be SERVICE_WARRANTY.

### 5.2. Money back (REFUND)

- A10 `{ resolution: REFUND, note, amountVnd, sourcePaymentId?, notRepairable? }`. Sent at most `direct_return_days` (7) days after the handover, or `notRepairable: true` while the warranty was in force; else 409 `RETURN_NOT_POSSIBLE`.
- At most the price of this ring minus what was refunded for it before, and never more than can still be refunded of the order (AFT-07). 100% is suggested. No delivery fee, no fee of a service.
- The owner has to agree, not the person who was given the ring (AFT-15): C6 by the owner's account, who sees this claim then, or A11 with what the owner said in the store. The requester is told that the owner decides.
- Agreed with the ring in the store: REFUND_PENDING and one REFUND of 5c (`openRefund`), `payment_id` points to it. A Manager sends it with R6 or R8 of `ordering-v3.md`; nothing is sent by itself. FAILED: a new one with R4, and `payment_id` moves on. Another refund of the order is open: 409 and nothing changes.
- Refund paid: CLOSED, `warranty_expires_at` of the ring is now, a memory of the ring DISABLED (8d; after the commit, where the refund repository gives `closedClaim`), `CLAIM_CLOSED`. The order stays COMPLETED, the other rings keep everything. The ring stays at the store; its parts are not returned to the stock.
- A ring that was paid back takes no new claim.

### 5.4. A ring the store lost or broke

Decided 2026-12-30: the customer chooses between the same ring again for free and all of the money, and a Manager approves it.

- For every ring the store has taken in, with or without a warranty, also while it waits for its owner (READY_FOR_HANDOVER). A ring that is ready gets no other plan: without `storeFault` the answer is 409 `CLAIM_STATE_CHANGED`. A ring that is with a Jeweler: R1 stops the work first.
- The staff ask the customer what they want, and the Manager proposes it: EXCHANGE or REFUND with `storeFault: true`. The customer agrees to it, as to every plan, or says no, and the Manager proposes the other one.
- REFUND with `storeFault` has no `amountVnd`: the server counts it. It is 100% of the price of the ring and the fee that was paid for the repair of this claim, without the delivery fee. `refundOffer.storeFaultAmountVnd` shows it before. It is one refund to one account that paid the order, so the fee goes to the buyer too, also when somebody else paid it. A Manager sends it as in 5.2.
- The fee is no money of the order. `fee_vnd` of `ORDER_REFUND_OPENED` says how much of a refund it is, so the amounts of the order and what can go back for its other rings stay right, and R4 does not give it back once more. `fee_vnd` and `payment_id` of `CLAIM_FEE_PAID` say what was paid. There is no new column.
- A fee that was not paid is not asked for any more. Money that still comes in for it goes back with R4, as every fee nobody asked for.
- A ring that was made again and then lost is written off as the first one was, and its number is dropped: the next one gets a new number.
- The customer said no to both and the ring was found: RETURN_AS_IS. A claim takes no second fee: a service with a price is 409 `CLAIM_SERVICE_NOT_POSSIBLE` with `CLAIM_FEE_PAID_BEFORE`.

### 5.3. As built

- One place says which rings are to be made: `modules/shared/claims/exchange-in-work.ts`. The waiting list of the stock, the shortages of the Manager and the workshop blanks to order all use it. An exchange waits since the day it was agreed, not since its order was paid.
- The write-off is recorded once, in the log of the claim (`CLAIM_RING_WRITTEN_OFF`). R1 stops an exchange as well: the Manager decides RETURN or SCRAP for each new part, a workshop blank that was given out is SCRAPPED, one that was not stays for the next exchange. An agreed REFUND cancels it.
- `days` of A10 have no column: they are in the audit row of the proposal, as the stones and grams are. So are `sourcePaymentId` and `notRepairable`.
- The 7 days count from `completed_at` of the order, also after an exchange. The day the claim was sent counts, in Vietnam, and the last day is included.
- FAILED: R3 of `ordering-v3.md` shows the amount that is owed, and R4 with exactly this amount opens it again for the claim. Two rings of one order with the same amount: the one that was agreed first.
- The buyer who is not the requester sees the claim from the proposal of the refund on: ring, amount, answer. Not the description, the answers, the pictures or the fee. The requester sees `ownerDecides` and no amount.
- A6 has `proposals` (what can be proposed), `refundOffer` (the most, the last day, whether `notRepairable` is needed), `refund` and `needsPickupCode` for A14. A4 has `fee` as A6 does. `newSerialNo` is in C4, A6 and R6.
- Reading a claim that is open to proposals needs the setting `direct_return_days`.
- The new number is not found by A1 before A14; the search of A4 finds it.
- What belongs to an exchange says so in the lists of the staff: `claimId` and `claimCode` of a missing part (`GET /admin/inventory/shortages`) and of a workshop blank while the ring is made again, `isExchange` of a work order, also for the Jeweler, and `resolution` in A4. The customer of such a missing part has nothing to choose.

## 6. Part 8d

The memory of a ring belongs to `experience`. `cardId` in the paths is `memories.id`, so that clients change little.

| # | API | Who | Notes |
|---|---|---|---|
| M1 | `GET /memory/cards` | Customer | Memories of my rings: ring, template, state, shared or not |
| M2 | `GET /memory/cards/:cardId` | Customer | One, with the ring and what can be done |
| M3 | `GET /memory/cards/:cardId/contents` | Customer | Content by slot, with short links. The owner needs no PIN |
| M4 | `PUT /memory/cards/:cardId/contents` | Customer | The whole content; keys, types and lengths by the template |
| M5 | `PUT /memory/cards/:cardId/template` | Customer | Another template, or the same one again for its newest version; slots with the same key and type keep their content |
| M6 | `PUT /memory/cards/:cardId/pin` | Customer | Sets or changes the PIN; everybody who is looking has to type the new one |
| M7 | `DELETE /memory/cards/:cardId/pin` | Customer | Stops sharing |
| M12 | `PUT /memory/cards/:cardId/signature` | Customer | `{ visible }`: shows the sound wave or the fingerprint of the ring on the memory, or hides it |
| M13 | `POST /orders/:orderId/items/:ringItemId/memory` | `order.create` | Turns the memory of a ring on after the deposit; owned by Ordering |
| M8 | `GET /memory/templates` | Customer | Active templates |
| M9 | `POST /memory/shared-cards/:cardId/unlock` | public | `{ pin }`: a view session in Redis |
| M10 | `GET /memory/shared-cards/:cardId/contents` | public | With the session of M9 |
| M11 | `POST /memory/ar-scan`, `POST …/:scanToken/unlock`, `GET …/:scanToken` | public | As today, on V3 data, sound wave rings only |
| T1 | `GET`, `POST /admin/memory/templates`, `GET`, `PATCH …/:templateId` | `catalog.manage` | Code, name, preview, slots, colours, order, active. No delete: switched off instead |

Gone: activate, `POST …/pin`, PIN reset and its code, grants and invitations, `memory/access`, `contents/unlock`, `media/initiate` of cards and templates (the common `POST /assets/uploads`), `DELETE` of a template (A372, A373, A375 to A384, A391, A393, A395, A399).

- A row in DRAFT for each ring with `memory_enabled` and a fingerprint or sound wave engraving, once the deposit is paid (MEM-01). ACTIVE when the order is COMPLETED (MEM-03). Commerce tells Experience after its commit; a sweep repeats what was lost, so an order never waits for a memory. Orders that were paid or finished before this part get theirs from the same sweep.
- DISABLED when the order is cancelled, or the ring is paid back (8c). It then opens for nobody but its owner, who can still read it and delete what is in it, all or some (M4 with only what stays, unchanged; decided 2026-12-30). Nothing can be added or changed. Making a ring again changes nothing: content, link and PIN stay.
- Only the signed-in buyer edits and shares (MEM-02). Staff and shippers have no route that shows content (MEM-09).
- PIN: the format of today (`pin-policy.ts`), stored hashed like a password, only for ACTIVE. `memory_pin_max_attempts` (5) wrong ones lock the link for a while, counted in Redis. The PIN and the content are never logged (MEM-05).
- Files: at most 6 pictures of 5 MB and 1 sound of 60 seconds for a memory (decision 7), private, uploaded by the owner. A link lives for minutes and is only given with the content. A file that is replaced is deleted.
- Editing never touches the engraving (MEM-06). A template that is switched off stays with the memories that use it (MEM-07).
- The real templates are the 15 of the Digital Memory Kit of the team. `code` is the id of the kit in capitals (`sweet-ribbon` is `SWEET_RIBBON`), the slots are its fields and photos (`recipientName` is `recipient_name`). Six are ready; the others stay switched off until their edges are checked (13 needs its source file). The layers, masks and fonts stay in the clients. The two open points were decided on 2026-12-30: a memory keeps the template as it was chosen, and its owner may show the engraving. Both are in "8d as built".

### 8d as built

- Two tables, `memory.memory_templates` and `memory.memories`, in a migration folder of their own (`apps/experience-service/prisma/migrations-v3-memory`): they point to `ordering.ring_items`, so they come after the Commerce step. Order: iam, experience, commerce, experience memory (`npm run prisma:experience:memory:migrate:deploy`). A database that has the tables already answers P3005 and needs `migrate resolve --applied` once; the command is in the migration.
- Commerce reads whose memory should be in which state from its own rows and tells Experience ids only: after a deposit, a handover at the store, a delivered parcel, a cancelled order and a closed refund of a claim, and for every ring once a minute (`ring-memories.timer.ts`). A memory only goes DRAFT, ACTIVE, DISABLED, so a message that comes late or twice does no harm. A fingerprint that is given up after the deposit does not take a memory away that is there.
- Whose memory it is, is asked in Commerce each time (`MemoryRingService.ListOwnRings`), so an order that moves from a guest to an account takes its memory along. A guest orders plain rings only, and gets 403 here.
- Turned on after the deposit (M13, 2027-01-01): for a ring with a fingerprint or a sound wave that was ordered without a memory, from the deposit on and also after COMPLETED. 409 `MEMORY_NEEDS_ENGRAVING` without such an engraving; 409 `ORDER_MEMORY_NOT_OPEN` before the deposit, for a cancelled order and for a ring that was paid back. Free, for this ring alone, never turned off, and it can be repeated. The design is locked and can have been ordered more than once, so the ring says it: `memory_enabled` in `ring_items.design_snapshot`, no new column. In the audit log as `ORDER_MEMORY_ENABLED`. The memory is made before the answer, or by the sweep while Experience is away; ACTIVE at once when the order is COMPLETED. Each ring of an order has `memoryState`: ON, AVAILABLE or null.
- M4 and M5 need `expectedRevision` of the last read (409 `MEMORY_CHANGED`). M4 replaces everything; a slot that is not sent is empty.
- M5: what does not fit the new template is dropped, and its files are deleted.
- Template as chosen (2026-12-30): `memories.template_copy` holds the name, slots and colours of the template at the moment it was chosen. A change by the Manager touches no memory. The owner sees `newerTemplate: true` and takes the change by choosing the same template again (M5), with the rule above for what does not fit. The layers are in the clients, so a client keeps the old artwork of a template it changes.
- Engraving on the memory (2026-12-30): `memories.show_signature`, off until the owner turns it on (M12). The type and the picture are read from the ring in Commerce each time and never copied, so erased fingerprint data is gone from the memory too. While Commerce does not answer the memory opens without it. No sound wave or fingerprint: 409 `MEMORY_NO_SIGNATURE`. DISABLED: 409 `MEMORY_DISABLED`. The clients warn before a fingerprint is shown, because everybody who opens the memory sees it. Turning it on or off is in the audit log.
- A file is in one memory only. It is deleted when it leaves, unless a claim or an engraving source points to it; while Commerce does not answer it stays.
- The server checks the type and the size of a sound, not its 60 seconds: the clients do that.
- A text without `max_length` has at most 2000 characters. A template has at most 30 slots, 6 IMAGE and 1 AUDIO, and its preview is a public picture.
- M9: five wrong PINs (`memory_pin_max_attempts`) close the link for 15 minutes, counted for the PIN and not for the caller. Another PIN has its own tries and ends every view session. A session is 15 minutes. No PIN, DRAFT, DISABLED and unknown: the same 404 `MEMORY_NOT_SHARED`. Without Redis: 503 `MEMORY_SHARE_UNAVAILABLE`, and the owner goes on.
- M11: the engraving is stored as SVG and the scanner reads only pictures in the bucket of the worker, so Commerce draws a PNG of each sound wave at its first scan (`personalization/ar/<asset>.png`, needs `OPERATIONS_OBJECT_STORAGE_*`). At most 200 rings are compared, of the memories that were changed last. The public answer has the look of the ring and the sound wave, not the text, the fingerprint, the order or the serial number.
- M11: every sound wave of a ring is compared, whatever its place (2027-01-01; before, only the first place by code), and the ring shown has the wave that was seen. The signature of a memory is the engraving in the place the catalog lists first. Live on the local stack: a Preset ring with three waves, each photo found its own place. Made-up photos, no real metal.
- IAM still has the codes of the PIN reset and of the invitations. Nothing calls them any more.

## 7. Checks

### 8a

- [x] `tsc` for the root and the four apps: PASS
- [x] `eslint` on the changed files, `proto:check`, boundaries (2340 files, 0 findings), guardrails (16 of 16), `docs:api-by-role -- --check`: PASS
- [x] Jest for the whole repository: PASS, except the known `pickup-holiday.spec.ts`. `planDay` with 60 stops was too slow once while three groups ran, and passed alone
- [x] The specs of commerce-service with a database, against a real PostgreSQL 17 and Redis, each with an empty database: 975 of 976 PASS. `delivery-trips-at-once` failed once in "stays sound whatever comes together" while the four apps were built at the same time; 10 later runs passed, 8 of them four at a time. The cause is not known; 8a does not change that code
- [x] Codes and guests by email in iam-service, against a real PostgreSQL 17 and Redis: 12 of 12 PASS
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances: 163 of 163 PASS. Price list, a claim sent three times at once, questions, the ring at the store, proposal with stones and metal, a price that changed, agreed before the ring came, the counter with a code, a quick service handed back twice at once, a guest by email and what the access does not open, handed to the Manager, registering with one and with two proofs, merging into an account, overdue told once, the seven demo claims, the old routes gone
- [x] No code in a log, a notice or the audit log: PASS
- [x] The live checks of 3, 5b, 5c, 6b, 7a, 7b, 7c, 7d and 7e again: 736 of 736 PASS. After 16:00 the delivery ones need a later `delivery_cutoff_time`
- [ ] Real emails (Resend): NOT RUN

### 8b

- [x] `tsc` for the root, `eslint` on the changed files, `proto:check`, boundaries (2378 files, 0 findings), guardrails (16 of 16), `docs:api-by-role -- --check`: PASS
- [x] Jest for the whole repository: 3227 PASS, and the known `pickup-holiday.spec.ts`
- [x] The specs of commerce-service that touch orders, claims, work orders, stock and deliveries, against a real PostgreSQL 17 and Redis, each with an empty database: PASS
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances and the local stand-in of PayOS: 159 of 159 PASS. The consent sent three times at once makes one repair, stones held and written off, a failed check, a moved day, no Jeweler and no stone told once each, the fee online and at the counter, late, twice, too little and too much, its refund, the pickup code scanned twice at once and guessed, a stopped repair before and after the parts were taken, a guest who was given the ring, given back as it is, a free service, the seven demo claims. For this run the timer of the reminders ran every 20 seconds instead of every hour
- [x] No pickup code in a log, a notice or the audit log: PASS
- [x] The live checks of 3, 5b, 5c, 6b, 7a to 7e and 8a again: 900 of 900 PASS
- [ ] Real PayOS: NOT RUN

### 8c

- [x] `tsc` for the root, `eslint` on the changed files, `proto:check`, boundaries, guardrails (16 of 16), `docs:api-by-role -- --check`: PASS
- [x] Jest for the whole repository: 3285 PASS, and the known `pickup-holiday.spec.ts`
- [x] The specs of commerce-service that touch orders, claims, work orders, stock and deliveries, against a real PostgreSQL 17 and Redis, each with an empty database: PASS. Two instances: a ring agreed twice at once, the last stone for an exchange or a sale, a new number for each ring, the code used twice, a refund agreed, confirmed and opened again twice
- [x] `nest build` of the four apps: PASS
- [x] Live on the local stack with two instances and the local stand-in of PayOS: 165 of 165 PASS. An exchange agreed three times at once, its new number before and after the handover, one that waits for a part and starts when goods come in, one with a blank from the workshop, a stone that breaks meanwhile, stopped and agreed again, changed to money back, a refund refused by the bank and opened again twice at once, paid by PayOS and by hand, a ring that was a present, two rings of one order at once, the seventh and the eighth day, after the warranty, the seven demo claims
- [x] The live checks of 3, 5b, 5c, 6b, 7a to 7e, 8a and 8b again: 1058 of 1058 PASS
- [ ] Real PayOS: NOT RUN

### 8d

- [x] `tsc` for the root, `eslint` on the changed files, `proto:check`, boundaries (2362 files, 0 findings), guardrails (16 of 16), `docs:api-by-role -- --check`: PASS
- [x] Jest for the whole repository: 3201 PASS, and the known `pickup-holiday.spec.ts`
- [x] The new specs of the memories and the specs of commerce-service that touch orders, claims, work orders and deliveries, against a real PostgreSQL 17 and Redis, each with an empty database: PASS. Two instances: two changes of one memory, one file for two memories, wrong PINs counted together, one memory for a ring however the webhook and the sweep come, one end
- [x] The four migration steps on an empty database, twice, and with the tables already there: PASS
- [x] `nest build` of the four apps. Started together with dummy settings: every memory call refuses a caller without the internal secret, and the two services reach each other: PASS
- [x] Live on the local stack with two instances, the real worker and the local stand-ins of PayOS and of the file storage: 140 of 140 PASS. A memory only after the deposit, the same content saved twice at once, files of somebody else, never sent, of another type and too big, another template and the files it drops, a ring collected at the store and one delivered to the door, the link and the PIN on another device, five wrong ones, a new PIN and none, two rings told apart by the camera from drawn pictures, a cancelled order, a ring paid back, memories that were lost and are repaired within a minute, the demo memories, the old routes gone
- [x] No PIN, content or key in a log or the audit log: PASS
- [x] The live checks of 3, 5b, 5c, 6b, 7a to 7e and 8a to 8c again: 1223 of 1223 PASS
- [ ] The scanner with a real camera and a real ring, and the real file storage: NOT RUN
