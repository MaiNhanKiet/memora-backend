# Selling V3: catalog, pricing and inventory on `memora_v3`

- Branch: `refactor/catalog-v3-selling` (from local `dev`, after Operations was merged into Commerce)
- Domains: `catalog`, `pricing`, `inventory` (Commerce service, contracts, Gateway; two internal RPCs in Experience)
- Sources: `MEMORA_V3_CATALOG_FINAL.md`, `MEMORA_V3_PRICING_FINAL.md`, `MEMORA_V3_INVENTORY_FINAL.md`, `MEMORA_V3_SCHEMA.sql`, `docs/V3_API_AUDIT.md` sections 4.7, 4.8, 4.11
- Status: APPROVED 2026-12-28 (API list). Done when a Manager publishes a ring and a guest sees it in the catalog.

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it.

## 1. Scope

In: the 33 routes below on the V3 tables of `catalog`, `pricing` and `inventory`.

Out, each in its own step: holding stock at the deposit, listing and releasing allocations (step 5), issuing stock (step 6), `custom_blank_orders` (steps 5 and 6), Custom estimates (step 4). The old code of design, ordering, personalization, production, fulfillment and after-sales stays in the repository on the legacy Prisma client, keeps compiling and keeps its tests, but `CommerceServiceModule` does not load it: its tables do not exist in V3. Its routes answer an error until their step.

## 2. API list (33)

All paths are under `/api/v1`. `P` = public. Admin catalog routes need `catalog.manage`, pricing `price.manage`, inventory `inventory.manage`.

| # | API | Auth | Change |
|---|---|---|---|
| C1 | `GET /catalog/templates` | P | V3 fields |
| C2 | `GET /catalog/templates/:templateId` | P | Also returns what configuration-options, 3d-assets and gemstone-slots returned |
| C3 | `GET /catalog/templates/:templateId/variants` | P | V3 fields |
| C4 | `GET /catalog/materials` | P | With `displayInfo` |
| C5 | `GET /catalog/ring-sizes` | P | New |
| C6 | `GET /catalog/gemstones` | P | Renamed from `gemstone-options` |
| C7 | `POST /catalog/configurations/validate` | P | By `stone_rules` |
| C8 | `GET /admin/catalog/templates` | A | |
| C9 | `POST /admin/catalog/templates` | A | |
| C10 | `GET /admin/catalog/templates/:templateId` | A | |
| C11 | `PATCH /admin/catalog/templates/:templateId` | A | Takes over publish, pause, resume, archive, gallery, GLB and stone rules |
| C12 | `GET /admin/catalog/materials` | A | New, with inactive ones |
| C13 | `POST /admin/catalog/materials` | A | |
| C14 | `PATCH /admin/catalog/materials/:materialId` | A | |
| C15 | `POST /admin/catalog/variants` | A | Several SKUs in one call |
| C16 | `PATCH /admin/catalog/variants/:variantId` | A | |
| C17 | `GET /admin/catalog/gemstones` | A | New |
| C18 | `POST /admin/catalog/gemstones` | A | Renamed |
| C19 | `PATCH /admin/catalog/gemstones/:gemstoneId` | A | New |
| C20 | `GET /admin/catalog/gemstone-types` | A | New |
| C21 | `POST /admin/catalog/gemstone-types` | A | New |
| C22 | `PATCH /admin/catalog/gemstone-types/:code` | A | New |
| P1 | `POST /pricing/estimates` | P | Preset only, answers 200 |
| P2 | `GET /admin/pricing/items` | A | |
| P3 | `POST /admin/pricing/items` | A | May carry the first price |
| P4 | `GET /admin/pricing/versions` | A | |
| P5 | `POST /admin/pricing/versions` | A | Ends the previous price in the same transaction |
| I1 | `GET /admin/inventory/stock-lots` | A | Ring blanks and gemstones in one list |
| I2 | `POST /admin/inventory/stock-lots` | A | Receipt |
| I3 | `POST /admin/inventory/stock-lots/:lotId/block` | A | New |
| I4 | `POST /admin/inventory/stock-lots/:lotId/unblock` | A | New |
| I5 | `GET /admin/inventory/movements` | A | |
| I6 | `POST /admin/inventory/adjustments` | A | Reason required |

Removed: `GET /catalog/collections`, `GET /catalog/collections/:code`, `GET /catalog/gemstone-options`, `GET /catalog/resize-policies`, `GET /catalog/templates/:id/{configuration-options,3d-assets,gemstone-slots}`; under `/admin/catalog`: `templates/:id/{publish,pause,resume,archive,gallery,gallery/upload-urls,glb,glb/uploads,glb/pending,glb/pending/apply,gemstone-layout}`, `gemstone-options`, `compatibilities`, `resize-policies`; pricing `versions/:id/{approve,reject}` and all `/admin/pricing/rules*`; inventory `ring-blanks*`, `gemstone-batches*`, `certified-gemstones`, and `allocations*` (list and release come back in step 5).

## 3. Common rules

- Existing envelope, error filter, UUID and DTO validation, Swagger. JSON names are camelCase; the keys INSIDE the JSON columns (`geometrySchema`, `geometrySpec`, `stoneRules`, `stoneRulesOverride`, `displayInfo`) stay as stored (snake_case).
- Millimetres and grams are JSON numbers with at most 3 decimals. Money is an integer number of VND. Timestamps are ISO.
- Lists: `page` (1), `limit` (20, at most 100), `meta` like the other lists. Materials, sizes and gemstone types are short: no paging.
- Every `PATCH` takes optional `expectedUpdatedAt`; another stored value is `409 <ENTITY>_CHANGED`. Only fields that are sent change. An empty body is `400`.
- Errors carry a stable code as the gRPC message, as in IAM and Platform V3. A refused business rule is `412` (the gRPC mapping has no 422); a bad JSON column is `400 CATALOG_DATA_INVALID`. A failed check with several reasons returns them all in `details: [{ code, message, field? }]`, Vietnamese messages: throw `ReasonedException` (`libs/common`). gRPC carries at most 4 KB of reasons; what does not fit is counted in a last `MORE_ERRORS`.
- Nothing is deleted. `isActive = false` hides it from new choices (CAT-23, CAT-24).
- Money, weight and mm use decimals or integers, never binary floating point sums. Material amount = weight × price per gram, rounded half up to 1 VND.
- Audit (`platform.audit_events`) is inserted in the SAME transaction through one shared helper. Actions: `TEMPLATE_PUBLISHED`, `TEMPLATE_UNPUBLISHED` (entity `ring_templates`), `PRICE_CHANGED` (`price_versions`, changes `{ "price_item": id, "amount_vnd": [old, new] }`), `STOCK_LOT_BLOCKED`, `STOCK_LOT_UNBLOCKED` (`stock_lots`). Receipts and adjustments are already in `stock_movements`.

## 4. Catalog

### 4.1. Files

A template or gemstone stores asset ids. The Manager uploads through `POST /assets/uploads` with `isPrivate: false`. Commerce never touches the object storage. Two new internal RPCs on `PlatformAssetService` (Experience):

- `ResolveAssets(ids, verify_stored)` → rows that exist and are not deleted: `id, asset_type, mime_type, size_bytes, is_private, stored?, url?`. `url` only for public files. The link of a public file is stable for an hour (signing date rounded down to the hour, valid 2 hours), so browsers can cache GLB files.
- `ReadGlbStructure(asset_id)` → node names of a stored GLB (reads the header and the JSON chunk with a range request), or a reason: `NOT_GLB`, `TOO_LARGE`, `CORRUPT`.

A file that is missing, private, deleted, not uploaded or of another type is `ASSET_NOT_USABLE` with the field. When Experience is down, reads of the catalog still answer, with `url: null`; writes that need a check answer `503`.

### 4.2. JSON rules (validated on every write)

- `geometrySchema`: `{ ring_type: "CLOSED"|"OPEN", zones: { CODE: [names] }, parameters?: [names] }`, at least one zone.
- `stoneRules`: `{}` or `{ GROUP: { allowed_stone_types[], allowed_shapes[], min_quantity, max_quantity, min_diameter_mm, max_diameter_mm (ROUND), min_length_mm, max_length_mm, min_width_mm, max_width_mm (other shapes), default_stone_type? } }`. Types must exist in `gemstone_types`. min ≤ max. A group that allows ROUND needs the diameters, one that allows another shape needs length and width.
- `stoneRulesOverride`: same groups as the template, only the fields that differ; merged field by field, then the merged result is validated (CAT-14).
- `geometrySpec`: `zones` with the names the schema declares (plus `weight_g`), `parameters`, `limits` (min/max pairs around the value in `zones`), `stone_anchors: { GROUP: [node] }`, `slot_base_mm: { GROUP: mm }`, `blocked_pairs: [{ groups: [a, b], blocked_mm: [[x, y]] }]`, `engraving_zones: [{ code, node, types?, glb_asset_id?, ar_target?, mm_per_uv?, default?, size_limits_mm?, size_mm?, max_chars?, font?, text? }]`. `types` are `TEXT`, `SOUNDWAVE`, `FINGERPRINT`.
- The first engraving zone is the main place of the ring, the others are extra ones. `scripts/data/add-engraving-zones.mjs` adds `SHOULDER_RIGHT` and `INNER_BAND` (sound wave or text, fixed 8.5 × 2 mm) from the `*_ENGRAVE_ZONES.glb` files to the variants that lack them, and `--remove` takes them away. Several waves on one ring stay a Preset; each place costs its engraving fee.
- Unknown keys are refused, so a typing mistake is not stored silently.
- Against the GLB in effect (override, else template): every node in `stone_anchors` and `engraving_zones` exists (an engraving zone with its own `glb_asset_id` is checked in that file), a node is used once, and every node `GEM_SLOT_*` of the file is in `stone_anchors`: the number of stones comes from the GLB. The number of nodes of a group lies between its merged min and max quantity (a plain blank has none).

### 4.3. Variants

- `usage` is computed: `CUSTOM` when the template has stone groups and the variant has no anchors (a plain blank, only a starting point for Custom), else `PRESET`.
- `POST` body `{ templateId, variants: [{ materialId, ringSizeId, sku, standardWeightG, glbAssetId?, geometrySpec, stoneRulesOverride?, isActive? }] }`, 1 to 200, all or nothing, the errors name the index. `409 SKU_EXISTS`. Two variants with the same template, material, size AND the same geometry and GLB: `VARIANT_DUPLICATE`.
- `PATCH`: `standardWeightG, glbAssetId (null = inherit), geometrySpec, stoneRulesOverride, isActive`. Template, material, size and SKU never change: make another SKU.
- Item: `{ variantId, templateId, sku, usage, material: { materialId, code, name, renderColorHex }, ringSize: { ringSizeId, code, innerDiameterMm }, standardWeightG, stoneCount, glb: { assetId, url }, geometrySpec, stoneRules (merged), engravingFiles: [{ assetId, url }], blankPriceVnd|null, inStock }`; admin also `isActive, stoneRulesOverride, glbAssetId, laborSource: "VARIANT"|"TEMPLATE"|null, quantityAvailable, createdAt, updatedAt`.
- Public list: only active variants of an active template with active material and size. Filters `materialId`, `ringSizeId`, `usage`.

### 4.4. Templates

- `POST` `{ code, name, description?, galleryAssetIds?, glbAssetId, geometrySchema, stoneRules }` creates it NOT published. `409 TEMPLATE_CODE_EXISTS`. Code: upper case letters, digits, `-`, `_`.
- `PATCH` takes the same fields except `code`, plus `isActive`. Changing the GLB, the schema or the stone rules re-validates every active variant that inherits it; one that breaks refuses the change with its SKU.
- Publishing (`isActive: true`) checks and lists everything that is missing at once: GLB usable, at least 1 gallery image, at least 1 active PRESET variant with active material and size, each such variant has a material price and a labor price in effect, each group with slots has at least one active gemstone that fits and has a price. Stock is not needed. Error `TEMPLATE_NOT_READY` with details `GLB_MISSING, GALLERY_EMPTY, NO_PRESET_VARIANT, MATERIAL_PRICE_MISSING, LABOR_PRICE_MISSING, GEMSTONE_PRICE_MISSING, …`.
- Public list item: `{ templateId, code, name, description, coverImage: { assetId, url }|null, ringType, hasStones, hasEngraving, priceFromVnd|null, inStock, materials: [{ materialId, name, renderColorHex }] }`. Filters: `search` (code, name), `materialId`, `ringSizeId`. Published templates with at least one visible PRESET variant, newest first. A ring that is sold out stays in the list with `inStock: false`.
- `priceFromVnd`: the cheapest visible PRESET variant plus, for each group, one of its cheapest fitting active gemstone per slot (the anchors of the variant, as in 4.6). Without all prices the variant is skipped; none left: `null`.
- Public detail: list fields plus `gallery: [{ assetId, url }]`, `glb`, `geometrySchema`, `stoneRules`, `materials` (with `displayInfo`), `ringSizes`, `gemstoneTypes` (with `displayInfo`) and `gemstones` that fit any group (as C6). Unpublished or unknown: `404 TEMPLATE_NOT_FOUND`.
- Admin list: filters `search`, `isActive`; item adds `isActive, variantCount, updatedAt`. Admin detail adds every variant (admin form) and `publishIssues` (the same check, so the screen shows what is missing before the click).

### 4.5. Materials, sizes, gemstones, types

- Material `{ materialId, code, name, renderColorHex, displayInfo, pricePerGramVnd|null }`, admin adds `isActive, createdAt, updatedAt`. `code` never changes. `displayInfo` keys and ranges of section 4.6 of the Catalog document (durability and sparkle 1 to 5); unknown keys refused.
- Size `{ ringSizeId, code, innerDiameterMm }`, by diameter. Eight fixed sizes, read only.
- Gemstone `{ gemstoneId, sku, name, gemstoneType, origin, shape, lengthMm, widthMm, heightMm, color, glb: { assetId, url }|null, unitPriceVnd|null, inStock }`; admin adds `isActive, quantityAvailable, createdAt, updatedAt`. Public: active ones of an active type. Filters `gemstoneType, shape, color, search`. A ROUND stone has length = width. `PATCH`: `name, glbAssetId, isActive`; the physical data and SKU never change (CAT-16).
- Gemstone type `{ code, name, displayInfo }`, admin adds `isActive, createdAt, updatedAt`.
- Switching a material, a type or a gemstone off hides what depends on it from new choices; it never edits the variants.

### 4.6. Check a configuration (C7)

Body `{ ringVariantId, stones: [{ positionCode, gemstoneId, quantity }], engravings?: [{ zoneCode, engravingType }] }`. Always `200` `{ isValid, errors: [{ code, message, field }] }`. Codes: `VARIANT_NOT_AVAILABLE, VARIANT_CUSTOM_ONLY, STONE_GROUP_UNKNOWN, STONE_QUANTITY_INVALID (also a missing group with a minimum), GEMSTONE_NOT_AVAILABLE, GEMSTONE_TYPE_NOT_ALLOWED, GEMSTONE_SHAPE_NOT_ALLOWED, GEMSTONE_SIZE_NOT_ALLOWED, STONE_PAIR_BLOCKED, ENGRAVING_ZONE_UNKNOWN, ENGRAVING_TYPE_NOT_ALLOWED, ENGRAVING_ZONE_REPEATED`. The number of stones of a PRESET variant equals the number of its anchors in each group: another number of stones is another variant. Stock is not an error.

## 5. Pricing

- Types: `MATERIAL_PER_GRAM, TEMPLATE_LABOR_FEE, VARIANT_LABOR_FEE, GEMSTONE_UNIT, ENGRAVING_FEE`.
- P2 item: `{ priceItemId, priceType, target: { type: "MATERIAL"|"TEMPLATE"|"VARIANT"|"GEMSTONE"|"ENGRAVING", id?, code, name }, unit: "VND_PER_GRAM"|"VND_PER_RING"|"VND_PER_STONE"|"VND_PER_ENGRAVING", isActive, currentPrice: { priceVersionId, amountVnd, effectiveFrom, effectiveTo }|null, nextPrice: same|null }`. Filters `priceType, templateId (its labor fee and those of its variants), search`.
- P3 `{ priceType, materialId | ringTemplateId | ringVariantId | gemstoneId | engravingType, amountVnd?, effectiveFrom? }`: exactly the reference its type needs, else `400 PRICE_TARGET_INVALID`; unknown target `404 PRICE_TARGET_NOT_FOUND`; already there `409 PRICE_ITEM_EXISTS`. With `amountVnd` the first version is created in the same transaction.
- P4 needs `priceItemId`; newest `effectiveFrom` first; version adds `createdBy: { userId, fullName }`, `createdAt`, `state: "PAST"|"CURRENT"|"SCHEDULED"` (computed).
- P5 `{ priceItemId, amountVnd, effectiveFrom? }`: integer 0 to 100 billion; no date means now; a date in the past is `400 PRICE_DATE_IN_PAST` (one minute of clock difference counts as now). The item row is locked. The version in effect at that moment ends there; when a later one is already scheduled, the new one ends where that begins. The same start as a price that is scheduled and not yet in effect replaces that amount (it was never used). A price that has taken effect is never edited (PRI-13). `priceItemId` unknown: `404 PRICE_ITEM_NOT_FOUND`. The exclusion constraint stays the last guard and maps to `409 PRICE_CHANGED_CONCURRENTLY`.
- P1 body as C7. Not valid: the C7 errors as `details` of `CONFIGURATION_INVALID`. No price in effect for a part: `PRICE_NOT_CONFIGURED` with the parts (PRI-17, never 0). Answer `{ ringVariantId, pricedAt, lines: [{ kind: "MATERIAL"|"LABOR"|"GEMSTONE"|"ENGRAVING", label, priceVersionId, quantity, unit?, unitPriceVnd, subtotalVnd, gemstoneId?, engravingType?, positionCodes? }], totalVnd }`; the same gemstone in several groups is one line. Labor: the variant fee when it has a price in effect, else the template fee (PRI-06). The example of the Pricing document (RV02) must give 1,380,000.

## 6. Inventory

- Lot `{ lotId, lotCode, kind: "BLANK"|"GEMSTONE", ringVariantId?, gemstoneId?, sku, name, quantityOnHand, quantityReserved, quantityAvailable, unitCostVnd|null, supplierName|null, status, receivedAt, updatedAt }`. `name` of a blank: template, material and size.
- I1 filters `kind, ringVariantId, gemstoneId, status, search (lot code, SKU)`; newest receipt first.
- I2 `{ ringVariantId | gemstoneId, quantity (1 to 100000), lotCode?, unitCostVnd?, supplierName?, receivedAt? }`. Exactly one reference. No `lotCode`: `<SKU>-<YYMM>-<NN>` with the next free number, Vietnam time. `receivedAt` not in the future. Writes the lot and its `RECEIVE` movement in one transaction (INV-03). `409 LOT_CODE_EXISTS`. An inactive SKU can still be received.
- I3, I4: `{ reason }` required when blocking. Same state again: `200`, nothing written. Blocking does not touch what is reserved; step 5 moves it.
- I5 item `{ movementId, lotId, lotCode, sku, movementType, quantityChange, reason|null, performedBy: { userId, fullName }, createdAt }`; filters `lotId, ringVariantId, gemstoneId, movementType, fromDate, toDate`.
- I6 `{ lotId, quantityChange (not 0), reason (3 to 500) }`: the lot row is locked; below reserved or 0: `STOCK_BELOW_RESERVED`. Returns the lot. The Gateway sends no quantity it computed itself.
- `inStock` in the catalog: a variant is in stock when active lots have at least 1 available blank. A template is in stock when a visible PRESET variant is, and each of its groups has a fitting active gemstone with enough stones for that ring. Gemstone: at least 1.

## 7. Where the code is

### 7.1. Contracts

One proto file, package and contract folder per domain, handwritten like the others:

| Domain | Proto | Package | TypeScript |
|---|---|---|---|
| Catalog | `proto/catalog/v1/catalog.proto` | `memora.catalog.v1` | `libs/contracts/src/catalog/` |
| Pricing | `proto/pricing/v1/pricing.proto` | `memora.pricing.v1` | `libs/contracts/src/pricing/` |
| Inventory | `proto/inventory/v1/inventory.proto` | `memora.inventory.v1` | `libs/contracts/src/inventory/` |

`proto/commerce/v1/{catalog,pricing,inventory}.proto` and their contracts stay as they are for the legacy code only (Design, Ordering, Personalization, Production, the consultation chat). Commerce no longer hosts them. New code never imports them; they go with the last legacy caller. The Gateway uses only the new ones for the 33 routes.

JSON columns travel as `*_json` strings; the Gateway returns them as objects. Money is `int64` read as a string and returned as a number (all amounts are below 2^53).

### 7.2. Shared code inside Commerce

Domains do not import each other's internals. What more than one of them needs is in `modules/shared/`:

| Folder | Built by | Content |
|---|---|---|
| `ring-configuration/` | catalog | JSON types and parsers, `mergeStoneRules`, `variantUsage`, `gemstoneFits`, `checkConfiguration` (pure) and `RingConfigurationReader` (loads a variant with template, material, size and the chosen gemstones) |
| `price-book/` | done | `PriceBook.load(client, { at, materialIds?, templateIds?, variantIds?, gemstoneIds?, engravingTypes? })` → prices in effect in ONE query, with `materialPerGram`, `labor`, `gemstone`, `engraving`, `blankPrice`; pure `materialAmount` |
| `stock-levels/` | done | `availableStock(client, { variantIds?, gemstoneIds? })` → available quantity per SKU from ACTIVE lots |
| `audit-trail/` | done | `recordAudit(tx, { actorUserId, action, entityType, entityId?, changes? })` |

`client` is the V3 `PrismaService` or a transaction. These readers are what Design, Ordering and Production use later.

## 8. Checks

2026-12-28, on the development machine:

| Check | Result |
|---|---|
| Typecheck, lint, proto check, boundaries (1620 files), guardrails (16), build of the four services | PASS |
| Jest | 1,703 passed, 5 skipped, 1 failed: the legacy `pickup-holiday.spec.ts` books the fixed date 2026-12-17, now in the past |
| Local stack, 29 live checks over HTTP | PASS: guest, customer, store staff and Manager; publish and unpublish; two edits at once; estimate; price change; receipt, adjustment and block |
| Real GLB files: 4 templates, 54 variants, 14 gemstones created and published through the API | PASS |
| Real PostgreSQL: 8 price changes, 8 automatic lot codes and 8 adjustments at once | PASS |
| Public template list | 10 queries with 4 and with 12 templates; 200 variants saved in 275 ms |
| CI, Docker image builds, real Garage storage, the server | NOT RUN |

Open:

- A body over the size limit answers 500 instead of 413 on every route (`HttpExceptionFilter`, older than this step).
- The demo row RV02 has 3 stones per side and the Pricing document 2; the document's numbers were checked in a unit test.
- A demo variant with an empty geometry (SOL-A) blocks changes of the GLB, schema or stone rules of its template until it gets one.
- `test/automation/**` and `docs/api/*.md` still call the removed routes; they change with their flows (step 5 on).
- Web, portal and mobile still call the old routes.
