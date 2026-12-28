# Ordering V3: orders, deposit, shortage and refunds on `memora_v3`

- Branches, each from local `dev`: `refactor/ordering-v3-deposit` (5a), `refactor/ordering-v3-cancel` (5b), `refactor/ordering-v3-refunds` (5c)
- Domains: `ordering`, with small parts in `inventory`, `personalization`, `design` (Commerce service, contracts, Gateway)
- Sources: `MEMORA_V3_ORDERING_FINAL.md`, `MEMORA_V3_INVENTORY_FINAL.md` section 4, `MEMORA_V3_PERSONALIZATION_FINAL.md` sections 3.2 to 4, MF01 sections 12 to 14, `docs/V3_API_AUDIT.md` section 4.10
- Status: APPROVED 2026-12-28 (overview table, points A to D). 5a is planned below in full; 5b and 5c get their details when their turn comes.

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

All paths are under `/api/v1`. "Buyer" is a signed-in customer or a guest with a verified phone, permission as today (`order.create` where the routes have it). An order of somebody else is 404.

| # | API | Who | Notes |
|---|---|---|---|
| O1 | `POST /orders/preview` | Buyer | New. Prices, delivery fee, deposit, problems and the engraving exactly as it will be engraved. Writes nothing |
| O2 | `POST /orders` | Buyer | 201. Order, rings, components, engravings and a PENDING deposit, then the QR |
| O3 | `GET /orders` | Buyer | `status`, `page`, `limit`. Newest first |
| O4 | `GET /orders/:orderId` | Buyer | Rings, engravings, amounts, payments, what the customer has to do |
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
| S4 | `GET /admin/orders/:orderId` | `order.read` | Also components with what is held from which lot, and the artwork |
| S5 | `GET /admin/orders/:orderId/events` | `order.read` | Audit |

Removed from the Gateway in 5a: ring versions and `design-confirmation` (A142 to A146), quotes on an order and final confirmations (A163 to A174), `production-lock/retry`, `payments/cash`, `unclaimed-case*` and `delivery-follow-ups` (steps 7 and 8 decide them again). Routes of 5b, 5c and of claims stay as they are until their part.

## 3. Placing an order (O1, O2)

Input of both: `itemIds` (cart items, 1 to 20), `fulfillmentMethod` (`DELIVERY`, `STORE_PICKUP`), `deliveryAddress` (`{ address, lat, lng, note? }`, only with DELIVERY). O2 adds `recipientName`, `recipientPhone`, `expectedTotalVnd`, `engravingToken`, `engravingConfirmed`, `storeVisitAccepted`, `returnUrl`, `cancelUrl` (allow-list as today).

- The cart is read and checked by the rules of `GET /cart` (shared code, not a copy): issues, prices, stock of blanks and stones summed over all chosen rings. A Custom ring takes the price of its ACCEPTED quote that is still valid.
- O1 answers issues in `issues`. O2 refuses them: 412 `ORDER_ITEMS_NOT_AVAILABLE` with all of them. A total other than `expectedTotalVnd`: 409 `ORDER_PRICE_CHANGED` with the new total.
- A design with quantity 2 becomes two rings, each with its own components and engravings.
- A guest also sends `guestEmail` (400 `ORDER_GUEST_EMAIL_REQUIRED`). IAM keeps it in `users.email`, not verified; a verified address stays. Emails to a guest go there.
- Guest: only Preset without an engraving, phone verified (ORD-18). Staff cannot order.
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

## 4. Deposit

- W1: signature, then the payment by `request_code`. Paid in full and PENDING: in one transaction, with the order locked, the payment is SUCCEEDED, the order PROCESSING, engravings CONFIRMED, open quote requests and SENT quotes of the ordered designs closed, stock held (section 5), audit. Repeated: nothing changes. Never looked up by the bank reference (it can be 4 digits).
- Another amount: nothing succeeds; audit and `REFUND_NEEDS_REVIEW` to the Manager, with `cause` WRONG_AMOUNT (LATE_MONEY below), which gives the notice its own text.
- The payment is EXPIRED or the order CANCELLED: the payment is SUCCEEDED all the same, the order goes to REFUND_PENDING, nothing is held, `REFUND_NEEDS_REVIEW`. The designs stay in the cart.
- Expiry: a sweep every 30 seconds takes PENDING deposits past `expires_at`, asks PayOS, and only when it says unpaid cancels the link, sets EXPIRED and the order CANCELLED (`Quá hạn cọc`), designs IN_CART again. Paid: as W1. No answer: tried again, nothing changes. Several instances never take the same one.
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
| Real PayOS, OSRM, Garage, Firebase and Resend | NOT RUN |

Known limits:

- Money that the expiry sweep finds is not told over the stream; the page has to read the order again when the time is over.
- The sweep needs Redis. While it is down nothing expires, and a webhook is still taken.
- Money of another amount closes nothing by itself: when the time ends the order is cancelled as unpaid, and the Manager has the notice and the audit row.
- An engraving source that is deleted at the very moment it is ordered can lose its file; the drawing of the order stays.
