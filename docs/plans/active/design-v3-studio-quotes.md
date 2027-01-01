# Design V3: Studio, quotes and AI blanks on `memora_v3`

- Branches, each from local `dev`: `refactor/design-v3-studio` (part A), `refactor/design-v3-quotes` (part B), `feat/design-v3-ai-blanks` (part C), `feat/design-v3-engraving-lock` (part D)
- Domains: `design`, `personalization` (Commerce service, contracts, Gateway; small additions in Experience)
- Sources: `MEMORA_V3_DESIGN_FINAL.md`, `MEMORA_V3_PERSONALIZATION_FINAL.md`, `MEMORA_V3_PRICING_FINAL.md` section 7.1, MF01 sections 02 to 12, `docs/V3_API_AUDIT.md` sections 4.9 to 4.11
- Status: APPROVED 2026-12-28 (overview table, parts A, B and C; part D the same day)

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it. No table or column changes.

## 1. Scope

In: saved designs, engraving text and sound wave at design time, engraved Preset rings in the cart, Custom rings from a blank, the estimate, the quote flow, blanks made by AI.

Out: orders and the deposit (step 5); capturing fingerprints, drawing the artwork with the Python worker, the last confirmation of the engraving (`ring_engravings`, steps 5 and 6); Digital Memory content.

Where MF01 and the V3 documents differ, the user chose V3 (2026-12-28): editing a design keeps the quotes of older versions; a Custom ring goes through the cart; the price of a workshop is a cost, never plus 20 %.

## 2. API list

All paths are under `/api/v1`. Every route needs a signed-in customer unless stated. Another customer's id is `404`. Staff get `403 DESIGN_CUSTOMER_ONLY`.

### Part A: designs and engraving sources

| # | API | Permission | Notes |
|---|---|---|---|
| D1 | `GET /designs` | signed in | `status`, `designType`, `page`, `limit`. Newest change first |
| D2 | `POST /designs` | signed in | 201 |
| D3 | `GET /designs/:designId` | signed in | |
| D4 | `PATCH /designs/:designId` | signed in | Only sent fields change. `expectedUpdatedAt` optional |
| D5 | `DELETE /designs/:designId` | signed in | DRAFT without quote requests |
| D6 | `POST /designs/estimates` | signed in | "Ước tính từ" of a Custom ring that need not be saved |
| E1 | `GET /engraving-sources` | `source.manage` | My SRC, `sourceType` |
| E2 | `POST /engraving-sources` | `source.manage` | After `POST /assets/uploads` (AUDIO) |
| E3 | `PATCH /engraving-sources/:sourceId` | `source.manage` | `name` |
| E4 | `DELETE /engraving-sources/:sourceId` | `source.manage` | Deletes the stored files |
| E5 | `GET /personalization/policies/current` | public | Kept, served by V3 |
| E6 | `GET /personalization/soundwave/styles` | public | Kept, served by V3 |
| G2 | `POST /cart/items` | as today | Also `{ designId }` instead of `ringVariantId` with `stones` |

Removed: `GET /design/drafts/:id`, `POST /design/drafts/:id/duplicate`, `POST /design/drafts/design-code/{preview,redeem}`, the share-link routes of a draft, `/admin/design/reviews*`, `POST /orders/:id/soundwave/uploads/{initiate,complete}`.

### Part B: quotes

| # | API | Permission |
|---|---|---|
| Q1 | `POST /designs/:designId/quote-requests` | `quote.request` |
| Q2 | `GET /designs/:designId/quote-requests` | `quote.request` |
| Q3 | `POST /quote-requests/:requestId/cancel` | `quote.request` |
| Q4 | `POST /quotes/:quoteId/accept` | `quote.request` |
| Q5 | `POST /quotes/:quoteId/reject` | `quote.request` |
| Q6 | `POST /quote-requests/:requestId/restore` | `quote.request` |
| Q7 | `POST /quotes/:quoteId/renew` | `quote.request` |
| M1 | `GET /admin/quote-requests` | `quote.assess` or `quote.approve` |
| M2 | `GET /admin/quote-requests/:requestId` | `quote.assess` or `quote.approve` |
| M3 | `POST /admin/quote-requests/:requestId/assess` | `quote.assess` |
| M4 | `POST /admin/quote-requests/:requestId/price-preview` | `quote.approve` |
| M5 | `POST /admin/quote-requests/:requestId/quotes` | `quote.approve` |
| M6 | `POST /admin/quote-requests/:requestId/return` | `quote.approve` |

### Part C: AI blanks

| # | API | Notes |
|---|---|---|
| A1 | `GET /designs/:designId/shape-chat` | The talk so far, and what is left of the two limits |
| A2 | `POST /designs/:designId/shape-chat` | `message` and/or `answers` |
| A3 | `POST /designs/:designId/blank-generations` | 202. Sends the prompt the server kept, never one from the client |
| A4 | `GET /designs/:designId/blank-generations/current` | Stage, percent, error |
| A5 | `POST /designs/:designId/blank-versions/:glbAssetId/select` | Uses an earlier version again |

## 3. Common rules

As in `selling-v3.md` section 3. Fields of a design are camelCase and typed in HTTP and gRPC; the stored JSON keeps the snake_case keys of section 4 of the Design document. Stored JSON never leaves as a string.

Two kinds of problems:

- **Refused** (400 or 412, nothing saved): what can never be right. Wrong types, unknown ids, a measure outside the limits of the blank, `memoryEnabled` without a fingerprint or sound wave, a Preset with something only a Custom ring may have.
- **`issues`** (`{ code, message, field }`, Vietnamese messages): what is missing or no longer sold. A draft is saved with them. The cart (Preset) and a quote request (Custom) need an empty list, else 412 with all of them in `details`.

## 4. Designs (part A)

### 4.1. Shape

```jsonc
{
  "name": "Lá xanh",              // optional, 1 to 100
  "designType": "PRESET",         // or CUSTOM
  "ringVariantId": "…",           // PRESET: required. CUSTOM: the blank it starts from, or absent
  "materialId": "…", "ringSizeId": "…",   // CUSTOM only: when they differ from the blank, or there is none
  "changes": { "bandWidthMm": 4, "bandThicknessMm": 2, "faceWidthMm": 10 },   // CUSTOM only
  "glbScale": 0.92,               // CUSTOM with an AI blank only
  "stones": [{ "positionCode": "MAIN", "gemstoneId": "…", "quantity": 1,
               "placements": [{ "position": [0, 10.2, 0], "rotation": [0, 0, 0] }] }],   // placements: CUSTOM only
  "engravings": [
    { "engravingType": "TEXT", "zoneCode": "INNER_TEXT", "text": "A & B", "font": "Great Vibes", "heightMm": 2 },
    { "engravingType": "SOUNDWAVE", "zoneCode": "…", "engravingSourceId": "…", "style": "CLASSIC", "segmentStartMs": 1200 },
    { "engravingType": "FINGERPRINT", "zoneCode": "…" }
  ],                              // each may have "placement": { position, rotation, widthMm }, CUSTOM only
  "memoryEnabled": false,
  "quantity": 1
}
```

The answer adds `designId`, `status`, `glb` (`{ assetId, url }` of an AI blank), `ring` (SKU, template, material and size names, cover) when there is a blank, names of stones and sources, `issues`, `createdAt`, `updatedAt`. Lists and answers never say how many are in stock.

### 4.2. Rules

- A design belongs to `users.id` of the customer (`customerIdentityId` of the actor, like the cart). A guest, verified or not, cannot use these routes (DES-09).
- PRESET: `checkConfiguration` with the engravings. `changes`, `placements`, `placement`, `materialId`, `ringSizeId`, `glbScale` are refused with 412 `DESIGN_NEEDS_CUSTOM` and every reason, so the page can ask first (DES-20). The page then sends `designType: "CUSTOM"`. CUSTOM never goes back to PRESET.
- CUSTOM from a blank: any active variant, `usage` CUSTOM included. `changes` keys map to `geometry_spec.limits`: `band_width_mm` to BAND width, `band_thickness_mm` to BAND thickness, `face_width_mm` to FACE width. A key is allowed only when the blank has both the minimum and the maximum of it.
- CUSTOM without a blank and without an AI model: the draft is allowed, with the issue `BLANK_MISSING`. It is where part C starts.
- Stones of a CUSTOM ring: active gemstones. Either `placements` (as many as `quantity`), or none when the group exists on the blank and has enough anchors. Positions are finite and within 60 mm of the origin. Two placed stones nearer than the sum of their radii: issue `STONES_OVERLAP`. Everything else about feasibility is the Jeweler's decision.
- Engravings: one per zone. PRESET: only zones of the blank with that type. CUSTOM: such a zone, or a `placement`. TEXT: issue when empty; at most `max_chars` of the zone, else 50; no control characters or line breaks. SOUNDWAVE: a source of this customer, type SOUNDWAVE, not deleted; a missing one is an issue (DES-21). The segment is `SOUNDWAVE_SEGMENT_MS` long and ends within 30 s. FINGERPRINT: a sample only, no source.
- `ai_versions` is never read from or written by these routes, and is kept when a design changes.
- Editing: DRAFT and IN_CART. ORDERED: 409 `DESIGN_ORDERED`. An IN_CART Preset stays in the cart and the cart shows its issues. Turning it into CUSTOM takes it out of the cart (DRAFT). Renaming never does anything else.
- Two edits at once: the later one gets 409 `DESIGN_CHANGED`.
- At most 100 designs in DRAFT per customer (technical limit).

### 4.3. Cart

- `POST /cart/items { designId }`: own DRAFT Preset without issues, priced and in stock, becomes IN_CART. A Custom design: 412 `CART_QUOTE_REQUIRED`. Already IN_CART: the cart as it is.
- An item adds `designType`, `designName`, `engravings`, `memoryEnabled`. The price includes ENGRAVING_FEE per engraving.
- An engraved line never merges with another line. `PATCH /cart/items/:id` changes its quantity; `ringVariantId` with `stones` on an engraved line is 412 `CART_EDIT_DESIGN`: edit the design.
- `DELETE`: a line with a name or an engraving goes back to DRAFT, another one is deleted.

### 4.4. Estimate

Section 7.1 of the Pricing document, in `modules/shared` so part B stores the same numbers. Weight: the plain blank (`usage` CUSTOM) of the same template, material and size, else the blank itself; `weightSource` PLAIN_VARIANT, BASE_VARIANT or AI_MINIMUM (`custom_estimate`). When material or size differ from the blank: the variant of the same template with them, else the weight of the blank with the price of the chosen material. A part without a price is in `missing`, never 0, and then there is no total. Answer: `{ weightSource, weightG, lines, totalVnd?, missing, pricedAt }`.

### 4.5. Engraving sources

- E2 `{ assetId, name, consentVersion }`. The file: AUDIO, uploaded by this customer, really stored, not used by another source. `consentVersion` must be the current one, else 412 `CONSENT_VERSION_OUTDATED`. `consented_at` is the time of the server. The same file again: the same source.
- E4 deletes the objects in the storage, empties both columns, sets `deleted_at`, and writes `ENGRAVING_SOURCE_DELETED` to the audit log in the same transaction. Repeated: 204. When the storage fails nothing changes and the answer is 503. Designs keep the id and get an issue.
- Until part D (section 7) `processed_asset_id` stayed NULL. The Python worker cuts and draws one style of one segment, which is the artwork of a ring (after the deposit); the page draws the preview from the audio itself.
- The recording is played with `GET /assets/:assetId/url`, only for its owner. Staff never get it (PER-09).

Experience: `DeleteAssets(ids)` on `PlatformAssetService` (object and `deleted_at`, idempotent), `uploaded_by_user_id` in `ResolvedAsset`.

## 5. Quotes (part B)

Design document 3.2, 3.3, 5.1, 5.2 and DES-04 to DES-19. Decisions on top of it:

- The version number of a request is its place among the requests of the design by `created_at`.
- Q1 locks the design. No other PENDING request (409 `QUOTE_REQUEST_PENDING`). Not the same ring that a Jeweler answered with NEEDS_CHANGES or REJECTED in any version of this design (409 `QUOTE_DESIGN_UNCHANGED`, decided 2026-12-30); name and memory are no change. The daily limit counts under an advisory lock of the customer, Vietnam days (409 `QUOTE_REQUEST_LIMIT_REACHED`). The snapshot is the stored config with `name`, `ring_variant_id`, `glb_asset_id` and `estimate`; of `ai_versions` only the one in use. An incomplete estimate is stored with its `missing`.
- Q3: PENDING, or APPROVED without a quote. Repeated: 200.
- What the customer sees per request: `versionNo`, `stage` (`WAITING_REVIEW`, `WAITING_PRICE`, `NEEDS_CHANGES`, `REJECTED`, `CANCELLED`, `QUOTED`), the snapshot, `reviewNote` only for NEEDS_CHANGES and REJECTED, and quotes with `priceVnd`, `lines`, `managerNote`, `expectedCompletionDate`, `validUntil`, `status`. With QUOTED also `approvedMeasures` (`bandWidthMm`, `bandThicknessMm`, `faceWidthMm`; added 2027-01-01): what the Jeweler approved, because it may differ from the snapshot when the customer asked in `customerNote` for more than the limits of the template. Never `craftDays`, `workshopQuote`, a supplier, a cost, the reason of a return, or who did it.
- M3: `{ result: "APPROVED"|"NEEDS_CHANGES"|"REJECTED", technicalSpec: { weightG, bandWidthMm, bandThicknessMm, faceWidthMm? }, approvedVariantId?, reviewNote? }`. Only PENDING; two at once: the second gets 409. No money anywhere in the request or the answer to a Jeweler: M1 and M2 leave `estimate`, lines and quotes out without `quote.approve`.
- M3 also needs `technicalSpec.craftDays` (1 to 365, added 2026-12-28): the days the Jeweler needs, without waiting for a workshop. M2 gives it to the Manager, and `defaultValidDays` (`quote_valid_days`). The page suggests the completion date: today + days the price is held + `leadTimeDays` of the workshop + `craftDays`. The Manager may choose another one; the customer reads only the date. A review from before has no `craftDays`.
- M4 and M5: `{ laborVnd, expectedCompletionDate, managerNote?, workshopQuote?, validDays? }`. Material from `weightG` and the current price of the chosen material, stones and engravings from the current prices, labor typed by the Manager. `workshopQuote` is required exactly when there is no `approvedVariantId` (DES-17). Stock of the stones, and of the approved blank, is checked. `validUntil`: 23:59:59 Vietnam time, `quote_valid_days` days later. `quote_code` is `BG` and at least 6 digits or letters, unique, retried on a clash.
- A SENT or ACCEPTED quote past `valid_until` reads as EXPIRED everywhere. It is written as EXPIRED by the next change that touches it, so the unique index never blocks a new quote. A new quote on the same request needs no new review.
- Q4 in one transaction with the design locked: the quote is SENT and in time, the design is not ORDERED; the design gets the config, name excepted, blank and model of that version, `ai_versions` kept, and IN_CART; other open quotes of the design become CANCELLED with a reason. Accepted twice: 200.
- Leaving the cart (DELETE, or an edit of the design): the ACCEPTED quote is SENT again with `responded_at` NULL, or EXPIRED, and the design is DRAFT. A Custom line of the cart takes its price from the quote; issues: `QUOTE_EXPIRED`, stock of stones and approved blank.
- Q5 `{ reason? }`, only SENT.
- Q6, added 2026-12-30: the design becomes this version again, name excepted and `ai_versions` kept, as a DRAFT to be worked on. Every version stays in the history. What was changed since and never sent is lost. A design in the cart leaves the cart and its quote is SENT again. 409 `DESIGN_ORDERED`. A version a Jeweler refused still cannot be sent unchanged (Q1).
- Q7, added 2027-01-01: a new price for the same version when its newest quote EXPIRED. No body, answers the version. Nobody reviews the ring again. Material, stones and engravings at the prices of now, labor of the old quote, `quote_valid_days` again, completion date = today + the days between the old quote and its completion date. The old quote stays as it was.
  - Approved blank in the catalog and expired at most 30 days ago: the new quote is SENT at once. `created_by_user_id` is who sent the last one, `price_snapshot.renewed_from` the old quote; staff read `isAutomatic: true`. Audit `QUOTE_RENEWED` by the customer. The customer still has to take it: into the cart (Q4) or buy now (O2).
  - A workshop makes the blank, the approved blank is gone, or more than 30 days: the stage is WAITING_PRICE again. Stored as `reason` on the expired quote, no new column. M2 gives `renewal: { laborVnd, expectedCompletionDate }` and the last `workshopQuote` to fill the form in; M5 answers it. Asked twice: nothing changes. Audit `QUOTE_RENEWAL_ASKED`.
  - Refused: 409 `QUOTE_NOT_EXPIRED`, `QUOTE_ALREADY_OPEN`, `DESIGN_ORDERED`; 412 `QUOTE_NOT_POSSIBLE` (no stock or no price) and `QUOTE_DESIGN_INCOMPLETE`, with the parts in `details`.
- M6 `{ reason }`: APPROVED without any quote, or one that waits for a new price (Q7), and no other PENDING request; `technical_spec` is kept; audit `QUOTE_REQUEST_RETURNED` with the old numbers. Also audited: `QUOTE_REQUEST_ASSESSED`, `QUOTE_SENT`.
- Time to answer, added 2027-01-01: the store means to answer within `quote_response_days` (2) working days, the Jeweler and the Manager together. Counted from the day after the request, or after the customer asked for a new price (Q7, `responded_at` of the expired quote), until the store closes; no Sundays and no `store_holidays`. A return to the Jeweler (M6) does not start it again.
  - Q2, M1 and M2 give `respondBy`, only for WAITING_REVIEW and WAITING_PRICE, null when the design was ordered. It is computed when read, never stored. M1 lists the earliest first. Without the settings the answer comes without it.
  - Late: nothing closes and the customer gets no message, the page says that it takes longer. Once an hour a timer tells the Manager (`QUOTE_PRICING_NEEDED`, `cause` `REVIEW_OVERDUE` or `PRICE_OVERDUE`), and the Jewelers when it is their turn (`QUOTE_REVIEW_NEEDED`, `cause` `OVERDUE`). In the app only, once for each wait. Audit `QUOTE_REQUEST_OVERDUE` with `waiting_since`, by the system.
- Notices after the commit, one event key each, a failure is only logged: `QUOTE_REVIEW_NEEDED` to JEWELER (Q1, M6), `QUOTE_PRICING_NEEDED` to MANAGER (M3 approved; Q7 with `cause` `RENEWAL_ASKED`, or `RENEWED` when there is nothing to do), `QUOTE_RESULT` to the customer (M3 not approved, M5).
- Staff see the model of a customer through a short link from Experience (`with_private_links` on `ResolveAssets`, never for FINGERPRINT), only MODEL_3D.

## 6. AI blanks (part C)

The flow of the local project `test/test-glb`, moved to the server.

- **Talk**: LightRAG `POST /v1/ring-design/analyze` (`docs/plans/active/ring-design-prompt-analyzer.md`), called by Commerce. `history` and `spec` live in Redis per design (7 days after the last message), at most 12 turns are sent. A READY answer keeps `meshyPrompt` and `summary`; the customer reads both. Only the shape is discussed: size, metal, stones and text have their own steps.
- **Generation** (one attempt): 1. picture of the ring (text-to-image, or image-to-image from the customer's reference picture); 2. front, side and back views (`generate_multi_view`); 3. `multi-image-to-3d`, GLB only, no texture, remeshed to 30,000 triangles. Models and base URL come from the environment with the defaults of `test-glb`.
- One BullMQ job per attempt (`commerce-ai-blanks`), put back with a delay between two polls, so closing the page does not stop it. State, stage, percent and error are in Redis. A restart goes on with the task ids it stored and never pays twice for one stage: `orderedAt` is written before the paid request, `taskId` right after it, and an attempt with the first and without the second fails after 2 minutes as `BLANK_INTERRUPTED`.
- An attempt ends after 30 minutes. A failed order is never repeated; a poll, a download or an upload without an answer is, with a pause of 10 to 60 seconds.
- The GLB is copied to our storage at once (Meshy links expire): private MODEL_3D of the customer, checked as a GLB of at most 25 MB. Then `ai_versions` gets the entry of section 4.1 of the Design document and `glb_asset_id` points at it, in one transaction.
- Limits: `ai_generation_design_limit` (finished versions of the design plus the one running) and `ai_generation_daily_limit` (Redis, Vietnam day). An attempt that fails for a technical reason is given back, in the same script that ends it. It is not given back when the customer deleted or ordered the design or chose another blank. One running attempt per design. Double click: the same attempt. At the limits: 409 `AI_GENERATION_DESIGN_LIMIT_REACHED`, `AI_GENERATION_DAILY_LIMIT_REACHED`.
- A design with a running attempt can be edited; the result is added to it. Deleted in between: the file is deleted. A new version or another choice takes an IN_CART design out of the cart, as every edit does (section 5).
- Only for CUSTOM without `ringVariantId`. `glbScale` comes from the page (inner hole of the model against the size); a new version clears it.
- The reference picture is an own IMAGE (jpg or png), sent to Meshy as a data URI: our storage cannot be reached from outside.
- Deleting a design also deletes the files of its AI blanks, after the commit. A design with a quote request is never deleted, so no snapshot or ordered ring loses its model.
- Without a Meshy key or the LightRAG address A2, A3 and A4 answer 503 `AI_BLANK_UNAVAILABLE`; A1, A5 and everything else work. `AI_BLANK_TRY_AGAIN`: configured, but no answer now.
- Never logged: the key, prompts, messages, links.

## 7. Engraving content before the quote (part D, approved 2026-12-28)

Branch `feat/design-v3-engraving-lock`. Decision of the team: text and sound wave are complete before a quote request (Custom) or an order (Preset) and are locked by the deposit. A fingerprint is taken in the store after the deposit, or chosen from the account while designing. This replaces "keep or replace after the deposit" of MF01, MF02 and the V3 documents. No table or column changes.

Parts of the decision that belong to later steps: the last look and the lock at the deposit, and refusing to delete a source an order uses (step 5); taking the fingerprint, drawing it, reminders (step 6).

### 7.1. Python worker

Two new calls, section 2.9 of `docs/api/personalization/processing-worker.md`. They get bytes and answer bytes: no storage, no order, no keys. The old calls stay as they are.

- `POST /v1/soundwave/clean { audioBase64 }` answers the canonical recording: WAV, 44-byte header, mono, 16 bit, 16,000 Hz, so `durationMs = (size - 44) / 32`. Refuses with 422 `AUDIO_UNREADABLE`, `AUDIO_DURATION_INVALID` (not 3 to 30 seconds), `AUDIO_SILENT`.
- `POST /v1/soundwave/draw { audioBase64, segmentStartMs, style }` answers `{ svg, levels, processorVersion }` for a canonical recording. Same input, same drawing. 422 `SEGMENT_OUT_OF_RANGE`, `AUDIO_SILENT` (nothing to hear in these three seconds).

### 7.2. APIs

| # | API | Permission | Change |
|---|---|---|---|
| E2 | `POST /engraving-sources` | `source.manage` | Cleans the recording before the row is written |
| E1, E2, E3 | answers of a sound wave | `source.manage` | `durationMs`; absent when it was never cleaned |
| E7 | `GET /engraving-sources/:sourceId/wave?style=&segmentStartMs=` | `source.manage` | New. `{ svg, style, segmentStartMs }`, the drawing that will be engraved |
| E8 | `GET /personalization/fingerprint/frames` | public | Served by V3, like E6 |
| M7 | `GET /admin/quote-requests/:requestId/waves/:zoneCode` | `quote.assess` or `quote.approve` | New. The same drawing, of the snapshot. Staff never get the recording (PER-09) |
| D1 to D6, Q1 | designs and quotes | as today | A FINGERPRINT engraving gets `style` and an optional `engravingSourceId` |

### 7.3. Rules

- E2: checks as today, then download, clean, store the canonical file as a private AUDIO asset of the customer, then the row with `raw_asset_id` and `processed_asset_id`. A source of a recording that cannot be used never exists. 422 `ENGRAVING_AUDIO_UNREADABLE`, `ENGRAVING_AUDIO_DURATION`, `ENGRAVING_AUDIO_SILENT`: the uploaded file is deleted, the customer uploads another one. Worker or storage without an answer: 503, nothing is deleted, the same call can be repeated. Two calls with one file: one source, and the second canonical file is discarded.
- E4 deletes both files, as today.
- `issues` of a design, so Q1 and the cart refuse it: `ENGRAVING_SOURCE_NOT_READY` (no `processed_asset_id`), `ENGRAVING_SEGMENT_OUT_OF_RANGE` (`segmentStartMs + 3000` is past the end; duration from `size_bytes`). Read from the database, no call to the worker.
- Q1 also has every sound wave drawn before it writes anything: 422 `ENGRAVING_AUDIO_SILENT` when the chosen seconds are silent, 503 when the worker or the storage does not answer. Step 5 does the same before the deposit of a Preset ring.
- FINGERPRINT: `style` is `NATURAL` (default, also for designs saved before), `CIRCLE`, `HEART` or `SQUARE`. `engravingSourceId`, when given, is an own FINGERPRINT source that is not deleted: `ENGRAVING_SOURCE_UNKNOWN` and `ENGRAVING_SOURCE_DELETED` as for a sound wave. Without one there is no issue: it is taken in the store.
- The engraving of a snapshot is what the Jeweler judged: type, zone, text, font, height, recording, segment, style, placement.
- The recording, its base64 and the drawing are never logged.

## 8. Checks

### Part A (2026-12-28)

| Check | Result |
|---|---|
| Typecheck of the root project and the four apps, lint, proto check, boundaries, guardrails | PASS |
| Unit tests, whole suite in 4 shards | 1,679 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| Build of the four apps | PASS |
| Live calls through HTTP, Gateway, gRPC, Commerce and Experience on the local V3 database: designs, estimates, engraving sources with a real upload and delete, engraved Preset ring in the cart | PASS, 39 of 39 |
| Two real connections changing one design at the same moment | NOT RUN |
| Garage storage, Python worker (`GET /personalization/soundwave/styles` answered 503 without it) | NOT RUN |

Known limits:

- The estimate uses the weight of the original blank when no variant exists in the chosen material, so
  it is too low for a denser metal. The page shows it as an estimate; the quote decides.
- Measures can be changed only on a blank with both a minimum and a maximum in `geometry_spec.limits`.
- `GET /personalization/fingerprint/frames` called an RPC that V3 did not host (fixed in part D).


### Part B (2026-12-28)

| Check | Result |
|---|---|
| Typecheck of the root project and the four apps, lint, proto check, boundaries, guardrails | PASS |
| Unit tests, whole suite in 4 shards | 1,789 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| The use cases of quotes, designs and cart on the V3 migrations in an in-process PostgreSQL | PASS |
| Build of the four apps | PASS |
| Live calls through HTTP on the local V3 database with a customer, a Jeweler and a Manager: request, review, return, price preview, quote with a workshop blank and with a stock blank, accept, cart, edit, new version, expiry, rejection, cancel, daily limit, notices, and no amount in an answer to a Jeweler | PASS, 59 of 59 |
| Two calls at the same moment: request, assess, send, accept, last request of the day | PASS |
| Garage storage, private link of an AI model | NOT RUN |

Known limits:

- An ordered design keeps its open requests and quotes. Commerce refuses to change them; ordering has to close them.
- Notes are free text: nothing stops a Manager from writing a cost in `managerNote` (DES-15).

### Part C (2026-12-28)

| Check | Result |
|---|---|
| Typecheck of the root project and the four apps, lint, proto check, boundaries, guardrails | PASS |
| Unit tests, whole suite in 4 shards | 1,945 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| Talk, two generations, choosing a version and deleting the design on the V3 migrations in an in-process PostgreSQL, with a local HTTP stand-in for Meshy, LightRAG and the storage, and Redis replaced by a map | PASS, one temporary test |
| Build of the changed apps | PASS |
| Live calls through HTTP on the local V3 database and a real Redis, with a stand-in for Meshy, LightRAG and the storage: talk, three stages, three clicks at once (one attempt, three paid orders), edit and delete while it runs, failure given back, reference picture, choosing a version, deleted files | PASS, 35 of 35 |
| All services stopped in the middle of a stage and started again: the attempt goes on, no order is repeated | PASS |
| Upload to Garage, the real Meshy and the real LightRAG | NOT RUN |

Known limits:

- An order whose answer was lost may still be paid at Meshy. It is not repeated, and the attempt is given back to the customer.
- A process that stops between writing the row of a file and storing its id leaves that row, and at most one file, in the storage.
- The talk of a deleted design stays in Redis until its 7 days are over.
- The rate limits of A2 (20 per minute) and A3 (10 per minute) are per client IP, as everywhere in the Gateway.

### Part D (2026-12-28)

| Check | Result |
|---|---|
| Typecheck of the root project, the Gateway and Commerce, lint of the changed files, proto check, boundaries, guardrails | PASS |
| Unit tests, whole suite in 4 shards | 2,017 passed, 5 skipped, 1 failed: `pickup-holiday.spec.ts`, which failed before this work |
| Worker 1.2.0: its whole suite and ruff | 169 passed, 19 skipped (no potrace on this machine) |
| Build of the Gateway and Commerce | PASS |
| Live calls through HTTP with the real Python worker and a stand-in for the storage: webm, ogg, mp3, m4a and wav; too short, too long, silent and unreadable files; one file saved twice at once; the drawing for the customer, the Jeweler and the Manager; every new issue; deleted files | PASS, 45 of 45 |
| A quote request with three silent seconds is refused | PASS |
| Worker stopped while a recording is saved (503, repeat the call) | Unit test only |
| Garage storage | NOT RUN |

Known limits:

- Recordings saved before part D were never cleaned. The customer has to upload them again.
- `GET /cart` does not tell that the chosen seconds are silent; the quote request does, and step 5 has to for a Preset ring.
- The worker change lives in `memora-python-services`, branch `feat/worker-v3-soundwave`. V3 needs worker 1.2.0.

### Days to make a Custom ring (2026-12-28)

| Check | Result |
|---|---|
| Typecheck, lint of the changed files, proto check, boundaries, guardrails, build of the Gateway and Commerce | PASS |
| Unit tests: whole suite before the test data had the new field (only those tests and `pickup-holiday.spec.ts` failed), then the tests of quotes | 94 of 94 in the tests of quotes |
| Live calls: review without days or with 0 refused, both numbers for the Manager, quote sent, only the date for the customer | PASS, 7 of 7 |

### A new price for an expired quote (2027-01-01)

| Check | Result |
|---|---|
| Typecheck, lint of the changed files, proto check, boundaries, guardrails, whole jest suite, build of the Gateway, Commerce and Experience | PASS |
| Live on the local database: open quote refused, another customer 404, two clicks make one quote, labor kept, dearer stone in the new price, days counted from today, no stones 412 with the part | PASS |
| Live: workshop and older than 30 days go to the Manager with the form filled in, asked twice, returned to the Jeweler, approved and priced again | PASS |
| Live: an expired quote of a ring in the cart, then the new one into the cart | PASS |
| Test page: customer, Manager | PASS |
| The email of a new price through the real Resend | NOT RUN |

### Time to answer a quote request (2027-01-01)

| Check | Result |
|---|---|
| Typecheck, lint of the changed files, proto check, boundaries, guardrails, whole jest suite, build of the Gateway, Commerce and Experience | PASS |
| Live on the local database, with the timer shortened to 4 seconds: deadline for the customer and the staff, Sunday and holiday left out, told once to the right role, late request still quoted, a renewal counted from the asking, order of the list, setting changed and 0 refused | PASS |
| Test page: customer in time and late, Manager list and detail | PASS |
