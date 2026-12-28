# Design V3, first part: the cart of Preset rings on `memora_v3`

- Branch: `refactor/design-v3-preset-cart` (from local `dev`, after Selling V3)
- Domain: `design` (Commerce service, contracts, Gateway)
- Sources: `MEMORA_V3_DESIGN_FINAL.md`, MF01 sections 09 and 13, `docs/V3_API_AUDIT.md` A124 to A130
- Status: built 2026-12-28. Pulled forward from the Design step, because a Preset ring needs no quote.

V3 is a new database. Nothing is migrated from `memora`, and nothing in this plan may run against it.

## 1. Scope

In: the six cart routes for Preset rings without engraving.

Out, with the Design step: Studio, drafts, engraving, Digital Memory, Custom rings (they enter the cart with their ACCEPTED quote). Ordering reads the cart in its own step. The Gateway routes of `design/drafts` still point at the legacy code, which is not hosted, and answer an error until then.

## 2. API list (6)

All paths are under `/api/v1`. The caller is a customer (Bearer), a guest with a verified phone (`X-Guest-Access`) or a guest session (`X-Guest-Session`); staff get 403 `CART_CUSTOMER_ONLY`. Every route answers the whole cart.

| # | API | Change |
|---|---|---|
| G1 | `GET /cart` | V3 fields. No longer creates a cart |
| G2 | `POST /cart/items` | `ringVariantId`, `stones`, `quantity`. The same ring raises the quantity of its item |
| G3 | `PATCH /cart/items/:itemId` | `quantity`, or `ringVariantId` with `stones` |
| G4 | `DELETE /cart/items/:itemId` | Deletes the row of a Preset ring |
| G5 | `POST /cart/validate-checkout` | `itemIds`. The cart as if it only held these items |
| G6 | `POST /cart/claim-guest` | Bearer or `X-Guest-Access`, with `X-Guest-Session` |

Dropped: `POST /cart/abandon`.

## 3. Rules

- A cart is the rows of `design.ring_designs` with status IN_CART. The cart of a guest session is in Redis (`commerce:guest-cart:<session>`, 30 days after the last change) on the `QUEUE_REDIS_*` instance, which never evicts keys. The cache instance may drop them.
- No price is stored and no stock is held (DES-03). Each answer reads the catalog, prices and stock again.
- An item that can no longer be ordered stays with its `issues` and is left out of `totalVnd`: the ring or a stone stopped selling, a part has no price, or the stock is short. Stock is compared with what all the items need together. Texts never say how many are left.
- Adding or changing an item that cannot be ordered is refused with 412 `CART_ITEM_NOT_AVAILABLE` and every reason. Lowering the quantity is always allowed.
- Two changes of one item at once: the later one gets 409 `CART_ITEM_CHANGED`.
- Claiming empties the guest cart in one step, so claims at the same time move it once. When saving fails the lines go back. A ring the cart already has gets the higher quantity.
- Limits: 50 items, 100 rings of one item. They are technical limits, not a business rule.

## 4. Shared code

`price-ring.ts` and `engraving-names.ts` moved from Pricing to `modules/shared/price-book`; the links to files of Experience moved from Catalog to `modules/shared/experience-grpc`. `RingConfigurationReader.loadMany` reads several rings in one go.

## 5. Checks

2026-12-28, on the development machine:

| Check | Result |
|---|---|
| Typecheck, lint, proto check, boundaries, guardrails, build of Commerce and Gateway | PASS |
| Jest | 1,492 passed, 5 skipped, 1 failed: the legacy `pickup-holiday.spec.ts` (fixed date 2026-12-17). The 217 saved tests of Selling V3 pass with the moved code |
| Local stack, 26 live checks over HTTP | PASS: guest session, customer, staff; shortage, unpublished ring, price change, three claims at once, four changes at once |
| Test page in a browser | PASS: add, change, check, sign in, claim |
| The cart of a guest with a verified phone, live | NOT RUN: needs the Firebase emulator |
| CI, Docker image builds, the server | NOT RUN |

Open:

- `docs/api/*.md` and `test/automation/**` still describe the old cart; they change with ordering (step 5).
- Web, portal and mobile still call the old fields.
