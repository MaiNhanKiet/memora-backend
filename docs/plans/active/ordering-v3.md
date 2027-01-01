# Ordering V3: orders, deposit, shortage and refunds on `memora_v3`

- Branches, each from local `dev`: `refactor/ordering-v3-deposit` (5a), `refactor/ordering-v3-cancel` (5b), `refactor/ordering-v3-refunds` (5c)
- Domains: `ordering`, with small parts in `inventory`, `personalization`, `design` (Commerce service, contracts, Gateway)
- Sources: `MEMORA_V3_ORDERING_FINAL.md`, `MEMORA_V3_INVENTORY_FINAL.md` section 4, `MEMORA_V3_PERSONALIZATION_FINAL.md` sections 3.2 to 4, MF01 sections 12 to 14, `docs/V3_API_AUDIT.md` section 4.10
- Status: APPROVED 2026-12-28 (overview table, points A to D), 5b and 5c in full 2026-12-29 (sections 8 and 9).

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it. 5a changes no table.

## 1. Scope

| Part | In |
|---|---|
| 5a | Checkout preview with the last look at the engraving, placing an order from the cart, PayOS deposit, expiry, cancelling before the deposit, stock held after the deposit, change of the way to receive, orders for the customer and the staff |
| 5b | Stock that ran out after the deposit (one new small table), cancelling by the Manager after the deposit |
| 5c | Refunds through PayOS or by hand, payment lists and summary for the Manager, receipt and invoice |

Out: capturing or drawing a fingerprint, work orders, workshop blanks (step 6); BALANCE, delivery dates (step 7); Digital Memory of a ring, claims, SERVICE_FEE (step 8).

Decisions of the user on top of the V3 documents:

- Text and sound wave are looked at once more before the deposit and are locked by it. A fingerprint is taken in the store after the deposit. Nothing about the engraving can be changed after the deposit.
- Stock is held only after the deposit. It is checked when the order is placed and again before a QR is made.
- After the deposit a customer cannot cancel; the Manager does. Only a shortage lets the customer cancel.
- Money that arrives after the QR expired or the order was cancelled is recorded, the Manager is told and it is refunded.
- PayOS is tested with a local stand-in only.

## 2. API list (5a)

All paths are under `/api/v1`. "Buyer" is a signed-in customer or a guest with a verified email, permission as today (`order.create` where the routes have it). An order of somebody else is 404.

| # | API | Who | Notes |
|---|---|---|---|
| O1 | `POST /orders/preview` | Buyer | New. Prices, delivery fee, deposit, problems and the engraving exactly as it will be engraved. Writes nothing |
| O2 | `POST /orders` | Buyer | 201. Order, rings, components, engravings and a PENDING deposit, then the QR |
| O3 | `GET /orders` | Buyer | `status`, `page`, `limit`. Newest first |
| O4 | `GET /orders/:orderId` | Buyer | Rings, engravings, amounts, payments, what the customer has to do. For a 3D picture each ring has `materialId`, `materialColorHex`, a Preset its `templateId` (its zones say where stones are), a Custom ring its `glbScale` and the `placements` of stones and engravings |
| O5 | `GET /orders/:orderId/timeline` | Buyer | From timestamps and the audit log |
| O6 | `GET /orders/:orderId/items/:ringItemId` | Buyer | One ring. A GET writes nothing |
| O7 | `POST /orders/:orderId/cancel` | Buyer | Only PENDING_DEPOSIT |
| O8 | `PUT /orders/:orderId/fulfillment-method` | Buyer | New. Way to receive, address and recipient |
| P1 | `POST /orders/:orderId/payments` | Buyer | The open deposit QR; makes the link when it is missing |
| P2 | `GET /orders/:orderId/payments` | Buyer | |
| P3 | `GET /orders/:orderId/payments/:paymentId` | Buyer | |
| P4 | `GET /orders/:orderId/payments/stream` | signed in | SSE as today |
| W1 | `POST /payments/payos/webhook` | PayOS | Public, signature |
| S1 | `GET /admin/orders` | `order.read` | `status`, `search` (order code, recipient, phone), `waiting` (`STOCK`, `FINGERPRINT`), `page`, `limit` |
| S2 | `GET /admin/orders/stage-counts` | `order.read` | 7 states |
| S3 | `GET /admin/orders/action-counts` | `order.read` | waiting for stock, for a fingerprint, ready to assign, refund pending |
| S4 | `GET /admin/orders/:orderId` | `order.read` | Also components with what is held from which lot, the artwork, and `rework` of a ring that is made again (`consultation-v3.md` part 5) |
| S5 | `GET /admin/orders/:orderId/events` | `order.read` | Audit |

Removed from the Gateway in 5a: ring versions and `design-confirmation` (A142 to A146), quotes on an order and final confirmations (A163 to A174), `production-lock/retry`, `payments/cash`, `unclaimed-case*` and `delivery-follow-ups` (steps 7 and 8 decide them again). Routes of 5b, 5c and of claims stay as they are until their part.

## 3. Placing an order (O1, O2)

Input of both: `itemIds` (cart items, 1 to 20) or `buyNow` (section 3.2), exactly one, `fulfillmentMethod` (`DELIVERY`, `STORE_PICKUP`), `deliveryAddress` (`{ address, lat, lng, note? }`, only with DELIVERY). O2 adds `recipientName`, `recipientPhone`, `expectedTotalVnd`, `engravingToken`, `engravingConfirmed`, `storeVisitAccepted`, `returnUrl`, `cancelUrl` (allow-list as today).

- The cart is read and checked by the rules of `GET /cart` (shared code, not a copy): issues, prices, stock of blanks and stones summed over all chosen rings. A Custom ring takes the price of its ACCEPTED quote that is still valid.
- O1 answers issues in `issues`. O2 refuses them: 412 `ORDER_ITEMS_NOT_AVAILABLE` with all of them. A total other than `expectedTotalVnd`: 409 `ORDER_PRICE_CHANGED` with the new total.
- A design with quantity 2 becomes two rings, each with its own components and engravings.
- Emails to a guest go to the address they verified (`iam-v3-auth.md` section 3.3), so an order asks for none.
- `recipientPhone` is optional and can be null in every answer (migration `20261230100000_order_recipient_phone_optional`). Without it the shipper cannot call; the page says so for a delivery.
- Guest: only Preset without an engraving, email verified (ORD-18). Staff cannot order.
- Amounts: section 4 of the Ordering document. Deposit: `deposit_percent` of the rings, rounded up, without the delivery fee.
- Delivery fee: road distance store to address (OSRM, settings as today) through `delivery_fee_bands`. Beyond the last band: `DELIVERY_POINT_TOO_FAR`. No answer of the routing service: 503, only for DELIVERY.
- `order_code`: `MEM` and 8 characters without look-alikes, unique, retried on a clash.
- One transaction: the designs are locked and must still be IN_CART and unchanged; order, rings, components, engravings, deposit PENDING with `request_code` and `expires_at` (`deposit_payment_minutes`); designs become ORDERED. The PayOS link is made after the commit. When PayOS does not answer the order stays, the answer says that there is no link yet, and P1 makes it.
- `design_snapshot`: only what the document allows, so no engraved text and no source id; it does hold the id of the design, to give it back on a cancellation.
- Components: Preset blank, or for a Custom ring the approved stock blank (`PRESET_BLANK`) or `CUSTOM_BLANK`; one GEMSTONE row per position and gemstone.

### 3.1. Engraving

- O1 draws every text and sound wave as the SVG that will be engraved, with `engravingType`, `zoneCode`, the text, and `needsStoreVisit` when a fingerprint has no source. `engravingToken` is a hash of what was shown. O2 without `engravingConfirmed: true` is 412 `ORDER_ENGRAVING_NOT_CONFIRMED`; with another token 409 `ORDER_ENGRAVING_CHANGED`. A fingerprint to be taken without `storeVisitAccepted: true`: 412 `ORDER_STORE_VISIT_NOT_ACCEPTED`.
- A sound wave is drawn by the Python worker (`shared/engraving-sources/sound-waves.ts`), so silent seconds are refused here for a Preset ring too (422 `ENGRAVING_AUDIO_SILENT`).
- Text is drawn by Commerce: outlines (paths, no `<text>`) from the fonts of the Studio, kept in the repository with their licences. A font we do not have, or a letter the font does not have, is an issue of the design (`ENGRAVING_FONT_UNKNOWN`, `ENGRAVING_TEXT_UNSUPPORTED`), so the Studio, the cart and the quote request tell it early.
- `ring_engravings` are written with the order: text and sound wave with content, config and artwork as WAITING_CONFIRM; a fingerprint as WAITING_CONTENT, with its source when one was chosen. The deposit turns WAITING_CONFIRM into CONFIRMED. Drawing a fingerprint and confirming it is step 6.
- Artwork files are private, made before the transaction and deleted when it fails. When an order is cancelled before the deposit its `ring_engravings` are deleted, then the files.
- `DELETE /engraving-sources/:id` is 409 `ENGRAVING_SOURCE_IN_USE` while an order that is not CANCELLED or COMPLETED uses the source.

### 3.2. Buy now

Added 2027-01-01. `buyNow` is one of `{ ringVariantId, stones }`, `{ designId }` (a PRESET design) and `{ quoteId }`. Always one ring, whatever the design says. The cart is neither read nor changed.

- O1 writes nothing, so leaving the checkout leaves nothing behind. Another customer's design or quote: 404. More than one kind, or together with `itemIds`: 400. Problems of the ring have a field that starts with `buyNow`.
- O2 with a shop ring makes its design row ORDERED together with the order. With a quote it accepts the quote in the same transaction; an expired one gives the issue `QUOTE_EXPIRED`.
- `design_snapshot.bought_now` is `RING` or `DESIGN`; absent: the ring was in the cart. When the deposit lapses or the order is cancelled before it, a `RING` row is deleted, a `DESIGN` is a DRAFT again and its quote SENT, or EXPIRED, and only a ring from the cart goes back there.
- A guest may buy a shop ring only, as from the cart.

## 4. Deposit

- W1: signature, then the payment by `request_code`. Paid in full and PENDING: in one transaction, with the order locked, the payment is SUCCEEDED, the order PROCESSING, engravings CONFIRMED, open quote requests and SENT quotes of the ordered designs closed, stock held (section 5), audit. Repeated: nothing changes. Never looked up by the bank reference (it can be 4 digits).
- Another amount: nothing succeeds; audit and `REFUND_NEEDS_REVIEW` to the Manager, with `cause` WRONG_AMOUNT (LATE_MONEY below), which gives the notice its own text.
- The payment is EXPIRED or the order CANCELLED: the payment is SUCCEEDED all the same, the order goes to REFUND_PENDING, nothing is held, `REFUND_NEEDS_REVIEW`. The designs stay in the cart.
- Expiry: a sweep every 30 seconds takes PENDING deposits past `expires_at`, asks PayOS, and only when it says unpaid cancels the link, sets EXPIRED and the order CANCELLED (`Quá hạn cọc`), designs IN_CART again (bought now: section 3.2). Paid: as W1. No answer: tried again, nothing changes. Several instances never take the same one.
- O7: cancels the link first. Paid meanwhile: the deposit is applied and the answer is 409 `ORDER_ALREADY_PAID`. No answer of PayOS: 503.
- P1: stock is checked again before a new link. The same open deposit always gives the same QR. The QR text and checkout address live in Redis until `expires_at`; when they are lost the checkout address is made from the link id PayOS returns.
- Notices after the commit: `PAYMENT_SUCCEEDED` to the customer, `ORDER_DEPOSITED` to the Manager, `ORDER_PAYMENT_EXPIRED` to the customer (not to a guest). A customer who cancels an unpaid order gets none.
- `PAYOS_BASE_URL` is optional, default the real address. Without PayOS settings O2 and P1 answer 503 `PAYMENT_UNAVAILABLE`, before anything is written.
- Never logged: the QR, keys, signatures, account numbers of payers.

## 5. Stock

Section 4.1 of the Inventory document: one shared function, called by the deposit and by receiving or unblocking a lot.

- Per ring: the stock blank and all stones, or nothing. FIFO over ACTIVE lots, across lots. Lots are locked in one fixed order. What is already held is not held again.
- A CUSTOM_BLANK never blocks the stones.
- A lot received, unblocked or adjusted upwards serves the waiting rings of PROCESSING orders, earliest deposit first, in the same transaction.
- A ring that waits for stock is derived (needed minus held), not stored. S1, S3 and S4 show it. Telling the customer and choosing what to do is 5b.

## 6. Change of the way to receive (O8)

Until a BALANCE succeeded; PENDING_DEPOSIT, PROCESSING, READY_FOR_FULFILLMENT. The whole choice is sent: method, address, recipient. The fee is calculated again; STORE_PICKUP clears address and fee. The old values go to the audit log. An open BALANCE is step 7.

## 7. Checks

Filled in per part.

### Part 5a (2026-12-29)

| Check | Result |
|---|---|
| Typecheck of the root project, the Gateway, Commerce and Experience, lint of the changed files, proto check, boundaries, guardrails | PASS |
| Unit and integration tests, whole suite in 4 shards | 2,191 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| Orders on the V3 migrations in an in-process PostgreSQL, with stand-ins for PayOS, OSRM, Redis and Experience: placing, deposit, the same notice twice, another amount, expiry, late money, cancelling, PayOS that is down or late, a renewed link, the last stone, the earliest deposit first, new lots, change of the way to receive, lists, counts, events | PASS, 55 of 55 |
| Signatures compared with the library of PayOS | PASS |
| Routes of the Gateway over HTTP, with the real proto, the stream included | PASS |
| Build of the Gateway and Commerce | PASS |
| The whole stack on this machine with real PostgreSQL 17, Redis and the Python worker, stand-ins for PayOS, OSRM, S3, Resend and Firebase: the flow, engravings, a guest, five orders of one cart at once, six webhooks at once, three cancels at once, payment against cancel, the last blank with two payments at once, a new lot for the ring that waits, late money, another amount, a lost notice, PayOS that is down, a lost answer of PayOS, twelve deposits that end with two Commerce instances | PASS, 102 of 102 |
| A crash between the commit and the notice | NOT RUN |
| Real PayOS, OSRM, Garage and Resend | NOT RUN |

Known limits:

- Money that the expiry sweep finds is not told over the stream; the page has to read the order again when the time is over.
- The sweep needs Redis. While it is down nothing expires, and a webhook is still taken.
- Money of another amount closes nothing by itself: when the time ends the order is cancelled as unpaid, and the Manager has the notice and the audit row. 5c makes it refundable.
- An engraving source that is deleted at the very moment it is ordered can lose its file; the drawing of the order stays.

### Part 5b (2026-12-29)

| Check | Result |
|---|---|
| Typecheck of the root project, the Gateway, Commerce and Experience, lint of the changed files, proto check, boundaries, guardrails | PASS |
| Unit and integration tests, whole suite in 4 shards | 2,273 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| Shortages on the V3 migrations in an in-process PostgreSQL: opening, closing and updating by a deposit, a new lot, a blocked and an unblocked lot, the CHECKs and the UNIQUE, list per part, answers and asking again, wait, cheaper and dearer stone, stones that do not fit, overpaid, cancel, two choices at once, a part that arrives first, reminders once | PASS, 29 of 29 |
| Cancelling by the shop on the same database: three states, less than all with and without the agreement, no refund, balance and an earlier refund, an open refund, twice at once, before the deposit, money that came this moment, PayOS that is down | PASS, 18 of 18 |
| H1 to H4 and C1 over HTTP at the Gateway, with the real proto; the old `cancel-requests` routes are gone | PASS |
| The migration on the local `memora_v3`, and swapping, cancelling, paying and new stock at the same moment on it | PASS, 59 of 59 |
| Build, the whole stack, real PayOS, Redis and Resend | NOT RUN |

How it works where section 8 leaves it open:

- One function, `serveWaitingRings`, holds stock for all waiting rings and then writes what is missing. Every waiting ring keeps a claim on what is there for it, the earliest deposit first, so the numbers of one part add up to what has to be bought. A part that is there but waits for the others of its ring is not a shortage.
- The Manager is told of every new shortage of an order, the customer only of the first one.
- `customerActions` holds `DECIDE_SHORTAGE` when the Manager has answered and the customer has not chosen. The lists of the customer and of the staff carry it too (added with part 6b), so a list can say which order waits for its customer.
- `ORDER_STALE` 10 days after the answer. The days start again with a new answer; the moment of the answer is read from the audit log.
- WAIT can become SUBSTITUTE or CANCEL later. SUBSTITUTE needs `gemstoneId` and `expectedPriceVnd`, the price of the ring with that stone; another price is 409 `ORDER_PRICE_CHANGED`.
- Substitutes for a Custom ring are of the same gemstone type, because a Custom ring has no stone rules.

Known limits:

- One answer belongs to one part of one ring. Two rings of an order that miss the same stone need two answers, and the customer gets a notice for each.
- A day that passes without the part, and a Manager who never answers, trigger no notice.
- A deposit that C1 finds at PayOS is not told over the stream.

### Part 5c (2026-12-29)

| Check | Result |
|---|---|
| Typecheck of the root project, the Gateway, Commerce and Experience, lint of the changed files, proto check, boundaries, guardrails | PASS |
| Unit and integration tests, whole suite in 4 shards | 2,359 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| Refunds on the V3 migrations in an in-process PostgreSQL, with stand-ins for PayOS, VietQR, Redis and Experience: late money, another amount, an overpaid order, the end of a cancelled order, two presses at once, sending and paying by hand at once, a lost answer, a refusal, money the bank gave back, a payout PayOS does not know before and after 7 days, PayOS saying the opposite later, lists, sums, receipt, invoice, no account number in the database, the log or a notice | PASS, 39 of 39 |
| Signatures compared with the library of PayOS | PASS |
| Routes R1 to R12 of the Gateway over HTTP, with the real proto | PASS |
| R1 to R12 over HTTP through the Gateway mappers, the proto and Commerce on the test database | PASS |
| Build of the Gateway and Commerce | PASS |
| Two instances on a real PostgreSQL and Redis with a stand-in for PayOS: ten presses at once make one payout, lost, refused and forgotten payouts, by hand against PayOS, late money and another amount | PASS, 74 of 75; the last one was a wrong count in the script |
| Real PayOS payouts and VietQR | NOT RUN |

Known limits:

- A transfer to a QR code that is already paid or closed with money is not a payment of its own: it is in the audit log and the notice to the Manager only, so R4 cannot give it back.
- A CANCELLED order cannot get another refund.
- An answer of PayOS about another amount than the one that was sent changes nothing; the refund stays PENDING until R9 or an answer that fits.
- `refundsToSend` of R2 counts refunds that are open. An order that is REFUND_PENDING without one (late money, a refund that failed) is in `GET /admin/orders/action-counts`.
- The evidence of R8 can only be opened by the Manager who uploaded it.
- A crash between the commit and the notice loses the notice.

## 8. Part 5b: stock that ran out after the deposit, cancelling after the deposit

Approved 2026-12-29. Branch `refactor/ordering-v3-cancel`.

### 8.1. Table

`ordering.material_shortages`, one row per part of a ring that is short. New migration of the Commerce service, only for `memora_v3`.

| Field | Type | Rule |
|---|---|---|
| id | UUID | PK |
| ring_item_component_id | UUID | FK, never a CUSTOM_BLANK. At most one row with `closed_at` NULL per component (partial UNIQUE) |
| missing_quantity | INTEGER | > 0, updated while open |
| expected_at | DATE | NULL until the Manager enters it; NULL when `unavailable` |
| unavailable | BOOLEAN | DEFAULT false. The Manager says it cannot be bought |
| manager_note | TEXT | For the customer. No supplier, no cost |
| customer_choice | TEXT | NULL / WAIT / SUBSTITUTE / CANCEL |
| chosen_at | TIMESTAMPTZ | With `customer_choice`, both or none |
| closed_at | TIMESTAMPTZ | Part held, stone swapped or order cancelled |
| created_at, updated_at | TIMESTAMPTZ | |

### 8.2. Rules

- A row opens in the transaction of the deposit when a ring could not be held, for each stock blank and gemstone that is short. It also opens when a scrapped or blocked part cannot be replaced (step 6 uses the same function). It closes in the transaction that holds the part.
- After the commit: `MATERIAL_SHORTAGE` to the Manager (order, part, how many, in the app) and `MATERIAL_DELAYED` to the customer (app and email; a guest gets the email). One notice per order, not per part.
- The Manager enters an expected date or "cannot be bought", with an optional note. Both can be changed while the row is open. The customer is told each time the answer changes, and an earlier WAIT is asked again when the part became unavailable or the date moved later.
- The customer chooses while the row is open and the Manager has answered:
  - WAIT: not when `unavailable`. The earliest deposit is served first when stock arrives (already in 5a).
  - SUBSTITUTE: gemstones only. Same shape, size and color (7e), active, allowed by the stone rules at that position, enough free stock for all missing pieces of that position. In one transaction: component, the stone in `design_snapshot`, price when it is cheaper, stock held, row closed, audit with old and new. A dearer stone costs the customer nothing. The deposit does not change; the balance becomes smaller. When more was paid than the new total, the Manager gets `REFUND_NEEDS_REVIEW` for the difference.
  - No such stone: SUBSTITUTE is not in `choices`, only WAIT and CANCEL (7e). H4 looks again when the customer chooses.
  - CANCEL: the whole order (V3 has no cancelling of one ring), 100% of what was paid. Allowed as soon as the row is open, also before the Manager answers.
- No choice: the order keeps waiting. Reminder to the customer 3 and 7 days after the Manager's answer, then `ORDER_STALE` to the Manager. Never cancelled automatically. A reminder is never sent twice (event key).
- Races: stock arriving while the customer cancels or swaps, two choices at once, the Manager answering while the row closes: the order is locked first, then the lots in the fixed order of 5a; the loser gets 409.

### 8.3. API

| # | API | Who | Notes |
|---|---|---|---|
| H1 | `GET /admin/inventory/shortages` | `inventory.manage` | Open rows, earliest deposit first, grouped per part with the total missing. `kind`, `page`, `limit` |
| H2 | `PUT /admin/inventory/shortages/:shortageId/answer` | `inventory.manage` | `{ expectedAt }` or `{ unavailable: true }`, `note?`. Date today or later |
| H3 | `GET /orders/:orderId/shortages/:shortageId/substitutes` | Buyer | Equivalent stones with picture, price difference for the customer (0 or minus) |
| H4 | `POST /orders/:orderId/shortages/:shortageId/choice` | Buyer | `{ choice, gemstoneId?, expectedPriceVnd? }` |
| C1 | `POST /admin/orders/:orderId/cancel` | `order.manage` | `{ reason, refundAmountVnd, customerAgreed? }` |

Open shortages are part of `GET /orders/:orderId` and `GET /admin/orders/:orderId`. H4 CANCEL and C1 share one function.

### 8.4. Cancelling after the deposit (C1, H4)

- From PROCESSING, READY_FOR_FULFILLMENT, DELIVERY_FAILED. PENDING_DEPOSIT: cancelled like O7, no refund. Others 409.
- `refundAmountVnd` from 0 to what can be refunded. Less than all of it needs `customerAgreed: true` (412 `CANCEL_NEEDS_CUSTOMER_AGREEMENT`); the agreement goes to the audit log.
- Rings nobody takes (approved 2026-12-31): the preview gives `unclaimedOrderDays` (setting, 60), the customer agrees and `POST /orders` sends it back as `acceptedUnclaimedDays` (412 `ORDER_TERMS_NOT_ACCEPTED`). It is kept as the event `ORDER_TERMS_ACCEPTED`, so a later change of the setting does not touch the order. When a ready order waits for its customer that long without any event of the order, its deliveries or requests, a Manager may cancel it and keep at most the deposit without `customerAgreed`. `GET /admin/orders/:orderId` shows the date as `depositKeepableFrom`. Nothing is cancelled by itself. The reminders of day 3, 7 and 14 say what is still to pay.
- In one transaction: RESERVED stock released (waiting rings served), open shortages closed, workshop blanks and work orders by step 6, order REFUND_PENDING with one PENDING refund (source: the paid deposit), or CANCELLED at once when nothing is refunded. Rings keep their last status, designs stay ORDERED.
- A refund that is already open: 409.
- Order CANCELLED when the refund succeeded (5c). `ORDER_CANCELLED` to the customer when the shop cancels (email because they paid), `REFUND_PAID` when the money is back.
- The old routes `cancel-requests*` (A148, A158, A159, A161) go.

## 9. Part 5c: refunds and payments

Approved 2026-12-29. Branch `refactor/ordering-v3-refunds`. No table changes. The rules of `docs/V3_API_AUDIT.md` 5.6 point 2 and section 5.1 of the Ordering document; the working rules of the old code (`legacy/ordering/ordering-core`: `domain/refund-destination.ts`, `domain/refund-payout-status.ts`, payout adapter) are carried over, not invented again.

| # | API | Who | Notes |
|---|---|---|---|
| R1 | `GET /admin/payments` | `order.read` | `type`, `status`, `search` (order code, transaction code), `from`, `to`, `page`, `limit`. Refunds show how far they are |
| R2 | `GET /admin/payments/summary` | `order.read` | In and out per type in a period, refunds waiting |
| R3 | `GET /admin/orders/:orderId/refund-destinations` | `order.manage` | Accounts that paid, last 4 digits only, what can still be refunded |
| R4 | `POST /admin/orders/:orderId/refunds` | `order.manage` | `{ amountVnd, reason, sourcePaymentId }`. For money that came late or twice, for an overpaid order, and again after FAILED. For a ring that was given back (`after-sales-v3.md`, 5.2) only the exact amount of the refund that failed |
| R5 | `GET /admin/payments/:paymentId/payout-preview` | `order.manage` | Bank, last 4 digits, name, name checked or not, fee, balance, what blocks it |
| R6 | `POST /admin/payments/:paymentId/payouts` | `order.manage` | `{ confirmAccountName }`. Sends once; again gives the stored result |
| R7 | `POST /admin/payments/:paymentId/refresh` | `order.manage` | Asks PayOS again. A deposit too (A191 reconcile is merged here) |
| R8 | `POST /admin/payments/:paymentId/confirm-settlement` | `order.manage` | Paid by hand: `{ transactionCode, evidenceAssetId }`, never after a payout was sent |
| R9 | `POST /admin/payments/:paymentId/mark-failed` | `order.manage` | Only 7 days after sending and only when PayOS answers that it does not know the payout. `{ note }` |
| R10 | `GET /admin/payments/payout-balance` | `order.manage` | |
| R11 | `GET /orders/:orderId/payments/:paymentId/receipt` | Buyer | Built from the data. SUCCEEDED only |
| R12 | `GET /orders/:orderId/invoice` | Buyer | Built from the data, from the deposit on |
| R13 | `GET /orders/:orderId/documents` | Buyer | The PDF files, section 9.1 |
| R14 | `GET /admin/orders/:orderId/documents` | `order.read` | Same answer as R13 |

Dropped: `GET /orders/:orderId/refund-destinations` and `GET /admin/payments/refund-destinations` (R3), `payouts` list (R1), `refund-limit` (R3), `settlement-evidence` (R8 with the common file upload), `refund-requests` (R4), `payouts/:id/refresh` and `reconcile` (R7).

- Nobody sends money but a Manager pressing R6 or R8.
- The amount that can be refunded: paid DEPOSIT and BALANCE minus refunds done and open. Checked with the order locked.
- R6: `payout_snapshot` is written and committed first, then PayOS is called with a reference and idempotency key made from `payments.id`. Rejected for certain: FAILED with a reason. No answer: stays PENDING, asked again by reference, never sent again.
- Asked again every 2 minutes in the first hour, then less often, at most 7 days, then `REFUND_NEEDS_REVIEW`. The plan of asking survives a restart (rows sent and PENDING are swept).
- Success: SUCCEEDED, order REFUND_PENDING becomes CANCELLED when nothing is left to refund or the agreed amount is paid, audit, `REFUND_PAID`. An order that is not being cancelled (difference of a stone) keeps its status.
- Account numbers: read from PayOS each time, never from a client, never stored in full, never logged.
- Payout keys are separate (`PAYOS_PAYOUT_*`, as today). Without them R6 is 503 `PAYOUT_UNAVAILABLE` and only R8 works.
- Money of another amount (5a, W1) has no payment of its own yet, so nothing could be refunded. When such a deposit is closed by the sweep or by a cancel, the payment takes the amount that really came, SUCCEEDED, the order goes to REFUND_PENDING and the audit log keeps the amount that was asked for. From there it is refunded like late money.
- `openRefund` and `refundableOf` in `ordering/shared` are the only way to make a REFUND row; 5b uses them too.
- `PAYOS_BASE_URL` of 5a is used for payouts too; `VIETQR_BASE_URL` optional for the bank list. Tests use the local stand-ins only.

### 9.1. PDF receipts and invoices

Approved 2026-12-31. Branch `feat/ordering-order-papers`. Code in `ordering/order-documents`.

- Every DEPOSIT and BALANCE payment that succeeded has one PDF: an `INVOICE` when it leaves nothing to pay, else a `RECEIPT`. It says what the order was right after that payment, also when it is made later. Refunds and service fees have none.
- One row in `ordering.order_documents` per payment (migration `20261231150000_order_documents`). The file is a private `DOCUMENT` asset in `private/documents/<year>/`, never written again.
- It is made after the commit of the payment, twice at most, and never stops the payment. The notice `PAYMENT_SUCCEEDED` or `DELIVERY_DATE_CONFIRMED` of the customer waits for it and its email brings the file. No email is added. When the file cannot be made, the email goes without it.
- A file that is missing is made when somebody opens R13 or R14. Nothing scans for them.
- R13 and R14 answer `[{ documentId, paymentId, documentType, issuedAt, fileName, sizeBytes, url, urlExpiresAt }]`, oldest first. The link lives 10 minutes. `503 ORDER_DOCUMENTS_UNAVAILABLE` when the storage does not answer.
- `COMMERCE_WEB_BASE_URL` (optional) puts a QR code to `/orders/:orderId` on the paper.
- It is a paper of the shop, not the electronic invoice of the tax office, and it says so.

Checks of 2026-12-31:

| Check | Result |
|---|---|
| Typecheck, eslint, jest, `proto:check`, boundaries, guardrails, build of Commerce, Experience and Gateway | PASS |
| Layout: receipt, invoice, guest without a name, 3 rings, 14 rings over several pages, Vietnamese letters | PASS |
| Made once when asked twice at the same time, none after two failures, made later from the list, storage down | PASS |
| Live on the V3 database: deposit, work, quality check, balance; both files in the storage, both emails with the file; another customer 404, no login 401, staff 200, file without a signed link 403 | PASS |
| Real Resend with a template and an attachment | NOT RUN |
| The email of a home delivery that was booked with the last payment | NOT RUN live |

### Buy now (2027-01-01)

| Check | Result |
|---|---|
| Typecheck, lint, proto check, boundaries, guardrails, whole jest suite, builds | PASS |
| Live on the local database, for a shop ring, a saved design and a quote: preview writes nothing, order, cancel, paid, cart never changed; a design that was in the cart goes back there; cart orders as before; seven wrong bodies refused | PASS |
| Live: order of a quote that ran out meanwhile, cancelled: quote EXPIRED, not in the cart | PASS |
| Test page: signed in, guest with an email code, engraved ring chosen before signing in | PASS |
| Live: a deposit that runs out by the sweep: order CANCELLED, design row gone, not in the cart | PASS |
