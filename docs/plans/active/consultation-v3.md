# Consultation V3: advice chat and knowledge documents on `memora_v3`, ring refused at the counter

- Branches, each from local `dev`: `refactor/platform-v3-consultation` (9a), `feat/ordering-v3-counter-refusal` (9b)
- Domains: `platform` in Experience (9a), a read of `catalog` in Commerce (9a), `ordering` (9b)
- Sources: `MEMORA_V3_PLATFORM_FINAL.md` (3.5, 3.6, PLA-01, PLA-02, PLA-05, PLA-07, PLA-08), `docs/V3_API_AUDIT.md` section 4.6 (A047 to A058), MF01 part 1, MF03 BR-28 and the EX below it
- Status: APPROVED 2026-12-30 (9a, then 9b; commit and merge into local `dev`, no push)

These 12 routes were left out of step 2 and never got a step: they still use the tables of the old database and answer 500 on V3. Nothing is migrated from `memora`.

## 1. Part 9a: data

`platform.chat_messages` and `platform.knowledge_documents`, exactly as in the V3 SQL. No other table or column. What the old tables had and V3 has not:

| Old | V3 |
|---|---|
| `ai_conversations` | No row. A conversation is the messages with one `conversation_id` |
| Owner of a guest's conversation | Redis, for as long as a guest session lives (30 days). Its messages have `user_id` NULL |
| `context_json` (needs of the customer) | `metadata.profile` of the newest message that has one |
| Title | `metadata.title` of the first message when one was given, otherwise the start of the first question |
| `status` of a conversation | Gone, also from the answers |
| Trace, model, intent | `metadata` of the answer |
| Key, version, type, checksum, reviewer of a document | Gone. A new version is a new document; the Manager switches the old one off |
| `ingestion_status`, `last_ingestion_error` | `status`; the reason of a failure is in the audit log |

`metadata` has snake_case keys. An answer always has `ring_template_ids` and `source_document_ids`.

## 2. Part 9a: chat

| API | Route | Change |
|---|---|---|
| C1 | `POST /ai/conversations` | Gives a `conversationId`. No row before the first message |
| C2 | `GET /ai/conversations` | From the messages; only conversations with a message |
| C3 | `POST /ai/conversations/:conversationId/messages` | Writes the question and the answer |
| C4 | `GET /ai/conversations/:conversationId/messages` | Also `ringTemplateIds`; `references` are documents |
| C5 | `POST /ai/conversations/claim-guest` | Sets `user_id` on the messages of the guest session |

- Somebody else's conversation, and one that does not exist, is 404 (PLA-08). A guest who proved a phone or email owns by `users.id`, as in the cart. An anonymous guest owns by the session.
- After the merge of a guest profile the conversations follow (`guest-merge.repository.ts` already moves `chat_messages`).
- A failed turn keeps the masked question with its error code and is not sent to the model again.
- Fingerprints, codes, card and phone numbers stay masked before anything is stored or sent, as today.
- The chat never creates an order, a price or a blank (PLA-07). Its texts and buttons follow the V3 flows.
- Limit of messages per owner and the time limit of one turn stay.
- A guest who proved a phone may use all five routes, as in the cart; the web sends `X-Guest-Access`.

How it turned out:

- C1 needs the queue Redis: 503 `CONSULTATION_UNAVAILABLE` while it is away. A conversation with a message of an account or a proven guest does not need it to find its owner, but every message still needs it for the limit.
- A claim marks Redis first and moves the messages then. An answer that is being written looks for its owner before and after it is saved, so it ends with the new one. Of two accounts that claim one session at once, one gets all of it.
- `claimedCount` counts the conversations with a message that this call moved.
- A proven guest who opened a conversation, wrote nothing and was then merged into an account finds 404 there; the web opens a new one.
- An answer without any citation is hidden too, but only while some document is leaving the index or is read again: it could come from that one.
- The history keeps an old answer, and the titles of its documents, after they were switched off.

Added later the same day (`feat/platform-v3-closing-details`):

- C4 also gives `actions`, the buttons under the answer, and `isFailed` on a question that got no answer. The codes are kept in `metadata.action_codes`, the texts are today's. Somebody with an account does not get SIGN_IN from their time as a guest. An answer from before has no buttons.
- Prices are not kept: the page reads today's from the catalog with `ringTemplateIds`.
- 429 `CONSULTATION_RATE_LIMITED` says how long to wait: `details: [{ code: "RETRY_AFTER_SECONDS", message: "420" }]`, until the ten minutes or the day (UTC) are over.

Questions for the store, added 2026-12-30 (`feat/ordering-v3-five-gaps`), MF01:

| API | Route | Notes |
|---|---|---|
| C6 | `POST /ai/conversations/:conversationId/store-questions` | `{ question }`. An account or a guest who proved a phone. The assistant does not answer it |
| T1 | `GET /admin/store-questions` | `status` WAITING (oldest first) or ANSWERED, pages; with the name and contact of the customer from IAM |
| T2 | `GET /admin/store-questions/:questionId` | Also at most 20 messages from before the question |
| T3 | `POST /admin/store-questions/:questionId/answer` | `{ answer }`, once. The customer reads it in the chat |

- T1 to T3 need `knowledge.manage`. No table or column: the question and the answer are messages, the state is `metadata.to_store` of the question, and the answer has `metadata.answers_message_id` and `answered_by_user_id`. C4 gives `storeQuestionStatus` and `answersMessageId`, never who answered.
- Both count as messages for the limit and the masking, and neither is sent to the model.
- `STORE_QUESTION_RECEIVED` to the Managers and `STORE_QUESTION_ANSWERED` to the customer, in the app only.
- 404 `STORE_QUESTION_NOT_FOUND`, 409 `STORE_QUESTION_ANSWERED`.

## 3. Part 9a: rings the chat suggests

A read-only RPC in `catalog.v1`, answered from the V3 catalog, prices and stock. Only what a customer can buy now is suggested. The "price from" is the one of the catalog page, for the asked material and stone, with the engraving fee when an engraving is asked for. A Preset ring without stock is "hết hàng", not "đặt làm": V3 does not order it. A ring the customer names is found by code or name: found, several, not sold, not found.

Commerce away: the chat still answers from the documents, without rings.

How it turned out: `CatalogAdviceService` in `catalog.v1` (`GetRingChoices`, `SearchRings`). A ring that is sold out is only counted, unless the customer named it. A budget is compared with what is in stock. A named ring without a price or a blank is "not sold".

## 4. Part 9a: knowledge documents

Permission `knowledge.manage`. The file goes up through `POST /assets/uploads` (`DOCUMENT`); `POST /admin/knowledge/documents/uploads` is gone.

| API | Route | Notes |
|---|---|---|
| K1 | `POST /admin/knowledge/documents` | `{ title, assetId, containsNoPersonalData: true }`. PROCESSING, then ACTIVE or FAILED by itself |
| K2 | `GET /admin/knowledge/documents` | `status`, `search` in the title, pages |
| K3 | `GET /admin/knowledge/documents/:documentId` | With a link of a few minutes to the file |
| K4 | `POST .../:documentId/activate` | INACTIVE: PROCESSING, then ACTIVE |
| K5 | `POST .../:documentId/deactivate` | ACTIVE: INACTIVE at once, then out of the index |
| K6 | `POST .../:documentId/reindex` | FAILED; ACTIVE too, when the file must be read again |

- The person who adds a document answers for it: there is no second approval (V3 has no field for one).
- `lightrag_doc_id` is set as long as the index has the document. INACTIVE with an id means: still to be removed. A sweep repeats what a crash or an outage left: PROCESSING without a job, INACTIVE with an id.
- PLA-07: an answer that cites a document which is not in use any more is not shown.
- PDF, Markdown and text. A Word file is refused: the Python service cannot read it.
- One file belongs to one document.
- Every step is in the audit log with who did it; the text of a document is never logged.

How it turned out:

- Every attempt has its own `lightrag_doc_id`, `<document id>-<8 hex>`, which also ends the name in the index. So a late answer from an old attempt is recognised, and two workers cannot leave two copies.
- Tried four times (after 30 seconds, 2 minutes, 8 minutes), then FAILED with a reason. A refusal of the file is final at once. FAILED keeps the id until the index is clean.
- A removal that fails is repeated by the sweep (every minute), not by its job: a waiting job would keep a new activation out.
- During K6 the chat does not use the document until it is ACTIVE again.
- K1 with the bytes of a document that is PROCESSING or ACTIVE is 409 `KNOWLEDGE_CONTENT_EXISTS`; the detail names that document. One that is INACTIVE or FAILED is not in the way. Two different files with the same text still pass: LightRAG refuses the second and it ends FAILED.
- K1 to K6 give `uploadedByName`. It comes from IAM and is null while IAM is away.
- The file of a document is never deleted when another service gives up its files (PLA-02).

## 5. Part 9b: a ring the customer refuses at the counter

`POST /admin/orders/:orderId/handover/refuse`, `order.manage`, `{ reason, ringItemIds? }`, answers the order. Row S9 of `fulfillment-v3.md`. No migration.

- Only a READY_FOR_FULFILLMENT order without a booked delivery. A day on hold is given back.
- The chosen rings wait for a Jeweler again (REWORK), the order is PROCESSING. The Jeweler reads the reason; nobody is charged; the serial number and the issued stock stay. With several rings the Manager has to say which.
- An open QR of the balance is closed first. When PayOS does not answer nothing changes (503). Money that came at the same moment is recorded and counts.
- The customer hears that the ring is ready after the next passed check, as the first time.
- Who wants the money back instead: the Manager cancels the order as before.
- `GET /admin/orders/:orderId` says for each ring why it was last made again: `rework: { reason: LOST or REFUSED, note, decidedAt }`. The customer does not get it.

| Answer | When |
|---|---|
| 409 `ORDER_NOT_READY` | Not ready, handed over, or already refused |
| 409 `HANDOVER_IS_DELIVERY` | A delivery is booked |
| 409 `ORDER_PARCEL_NOT_BACK` | The parcel is not in the store |
| 409 `ORDER_BALANCE_CHANGED` | The balance changed meanwhile; repeat |
| 412 `ORDER_REWORK_RINGS_REQUIRED` | Several rings and none named |
| 404 `ORDER_RING_NOT_FOUND` | A ring of another order |
| 503 `PAYMENT_UNAVAILABLE` | PayOS does not answer |

## 6. Open

- How long messages of anonymous guests are kept (V3 document, section 9): not decided, nothing is deleted.
- The Python service reads one bucket (`S3_BUCKET`). On the server it must be the bucket of `EXPERIENCE_OBJECT_STORAGE_*`.
- The index of V3 starts empty. With documents of the old system in it, every answer that cites one is hidden.
- The old and the new system must not share one queue Redis: the name of the knowledge queue is the same.

## 7. Checks

2026-12-30, with 9a and 9b together, on this machine.

| Check | Result |
|---|---|
| `tsc`, `eslint` of the changed files, `proto:check`, boundaries, guardrails | PASS |
| `jest` | 3370 PASS, 1 FAIL: `pickup-holiday.spec.ts` of the old code, a fixed date in the test |
| The specs of 9a, 9b and their neighbours on a real PostgreSQL and Redis | PASS |
| `nest build` of the four applications | PASS |
| Live, two Gateways, stand-ins of LightRAG and PayOS: 9a | 93 PASS |
| Live: 9b | 40 PASS |
| Live again: production, deliveries, failed deliveries | 313 PASS |
| The real LightRAG, a real model, PayOS, the server | NOT RUN |

The five gaps of 2026-12-30 (Q6 of the quotes, a day the store cancels, `storeFault`, the pickup code of an order, C6 and T1 to T3):

| Check | Result |
|---|---|
| `tsc`, `eslint` of the changed files, `proto:check`, boundaries, guardrails | PASS |
| `jest`, whole suite before its old expectations were changed | 2806 PASS, 36 FAIL: the changed answers, and one spec of deleted code that cannot load |
| `jest` of the changed and new specs after that | PASS |
| `nest build` of the four applications | PASS |
| Live, two Gateways and two Commerce, stand-ins of PayOS and LightRAG | 57 of 57 PASS |
| Live again: production, counter, failed and lost deliveries | 350 PASS; 3 lines expect only `CHOOSE_DELIVERY_DATE` after a parcel came back, where `COLLECT_AT_STORE` is now offered too |
| Specs on a real PostgreSQL and Redis, the server, real services | NOT RUN |
