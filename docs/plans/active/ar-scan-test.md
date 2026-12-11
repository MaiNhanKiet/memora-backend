# AR scan test API plan

## 1. Metadata

- Branch: `feat/memory-ar-scan-test` (backend), `feat/worker-ar-scan` (memora-python-services)
- Domain: `memory` (Experience) with `personalization` (Operations, AR worker)
- Service: Gateway → Experience (scan targets, scan session, PIN) → Operations (worker call) → Python worker
- Feature: `ar-scan-test`
- Plan status: APPROVED (Kiệt, 2026-12-11): every ring, no sign-in, PIN guards the contents; staff pre-production scan; release now
- Updated: 2026-12-11

## 2. Scope and references

- **In scope:** a real camera frame is matched against ring AR targets with the same matcher the AR check uses (`ar-sift-1`, worker `ar_check.locate`). The same HTML-lab architecture (server-side matching), no on-device AR library.
- **Out of scope:** storing frames; any change to the AR check rules, to target creation or to the memory card content.
- **Facts (prod, 2026-12-11):** 37 memory cards, **0 with an AR target**. Targets are built when production of an FP/SW ring is planned. Until then only AR-SCAN-03 has something to match.

## 3. API inventory

| API ID | Method | Endpoint | Permission | gRPC | Status |
|---|---|---|---|---|---|
| W-AR-SCAN | POST | worker `/v1/ar/scan` | worker secret (Operations only) | — | IMPLEMENTED |
| AR-SCAN-02 | POST | `/api/v1/memory/ar-scan` | `@Public`, 30/min | Experience `ScanMemoryAr` → Operations `ArTargetService.MatchArFrame` | IMPLEMENTED |
| AR-SCAN-04 | POST | `/api/v1/memory/ar-scan/{scanToken}/unlock` | `@Public`, 10/min, card PIN | Experience `UnlockMemoryByArScan` | IMPLEMENTED |
| AR-SCAN-05 | GET | `/api/v1/memory/ar-scan/{scanToken}` | `@Public`, `X-Memory-Unlock` | Experience `GetMemoryByArScan` | IMPLEMENTED |
| AR-SCAN-03 | POST | `/api/v1/admin/design/reviews/{reviewId}/ar-scan` | `DESIGN_REVIEW` | Operations `DesignReviewService.ScanDesignReviewAr` | IMPLEMENTED |
| AR-SCAN-01 | POST | `/api/v1/memory/cards/{cardId}/ar-scan` | — | — | DROPPED (replaced by AR-SCAN-02) |

## 4. Design

- **Worker** `POST /v1/ar/scan {frameBase64, targets [{id, key}] 1..200}`: JPEG/PNG ≤ 3 MB, ≤ 4096 px a side, scaled to a 960 px long side; SIFT of the frame computed once; references cached per key (LRU 256, 10 min). Answer `{matched, targetId?, confidence?, inliers?, correlation?, quad?, frameWidth, frameHeight, skipped}`. Errors: 400 bad base64, 413 `FRAME_TOO_LARGE`, 422 `IMAGE_UNREADABLE`. Frame never stored nor logged.
- **Operations** `ArFrameScanService` (shared source-processing): frame ≤ 3 MB, 1..200 targets, maps worker errors to 400 `AR_FRAME_*` / 503 `AR_SCAN_UNAVAILABLE`. `MatchArFrame` (internal, Experience) accepts `isArTargetPngKey` keys only. `ScanDesignReviewAr` scans the placement artwork (`artworkOfStored`) of a SUBMITTED / IN_REVIEW version.
- **Experience** `memory/ar-scan`: targets = ACTIVE, non-deleted cards with an AR target **and** a PIN (most recently updated 200). A match opens a scan session: random 64-hex token, `sha256('ar-scan:' + token)` → `AR_SCAN:{cardId}` in the memory-unlock Redis store, 15 min. `MemoryPinUnlock` scope `AR_SCAN {scanHash}`: the unlock token is bound to that scan session and the card's PIN hash; PIN lockout (5 tries → 15 min) is shared with every other unlock. The card id is not returned by the scan.
- **Gateway:** multipart `frame` (image/jpeg|png, ≤ 3 MB), `Cache-Control: private, no-store`, gRPC timeout 15 s.

## 5. Acceptance criteria and test cases

- [x] A synthesized frame of a target matches (also at 1920 px, quad in frame pixels); a blank frame does not; missing targets are `skipped` — `tests/api/test_ar.py`.
- [x] Bad base64 400, unreadable 422, 401 without secret, non-`personalization/` key 400 — worker tests.
- [x] Only `target.png` keys reach the worker from `MatchArFrame`; frame/target limits; worker errors mapped — `get-signature-artwork-url.use-case.spec.ts`.
- [x] Staff scan uses the reviewed artwork; 409 after the version left review — `ring-wavecode-try.spec.ts`.
- [x] Scan session needs the PIN; unlock bound to the scan session; scan token ≠ unlock token; inactive card 404; no worker call when there is no target — `memory-grant.use-cases.spec.ts`.
- [ ] Live scan of a real engraved ring (needs a production FP/SW order with an AR target).

## 6. Implementation progress log

| Date | API ID | Result | Evidence |
|---|---|---|---|
| 2026-12-11 | W-AR-SCAN | DONE | worker `pytest` 175 passed, `ruff check` clean |
| 2026-12-11 | AR-SCAN-02..05, AR-SCAN-03 | DONE | `npm run verify -- --build` (typecheck, lint, jest, proto, boundaries, guardrails, boot, build) |
