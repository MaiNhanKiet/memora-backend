# MF04 đợt 2 · Quyền lợi, gói bảo dưỡng, báo giá dịch vụ API plan

## 1. Metadata

- Branch: chưa tạo (đề xuất `feat/after-sales-claims-phase2`, tạo từ `dev` **sau khi `DuyPQ` đã merge**)
- Domain: `after-sales` (Operations) + `ordering`, `pricing` (Commerce)
- Service: `operations-service`, `commerce-service`; Gateway nhận HTTP
- Feature: claim hậu mãi MF04-S04 (bảo dưỡng theo gói hoặc trả phí), kích hoạt gói sau bàn giao MF03-S09
- Plan status: SUPERSEDED · Duy đã làm toàn bộ đợt 2 trên `DuyPQ` (`174dbba`, `ea2993a`, `90f2544`, `3067294`), merge `dev` 06/12 (`7a3be1d`). Contract claim gộp về bản Duy (`88a4d98`). Plan giữ lại để tra quyết định E1–E7.
- Updated: 2026-12-05

## 2. Scope and references

- **In scope**
  - **Bảng giá dịch vụ `SERVICE`** (backlog 0.14): đánh bóng 150.000đ, đổi size 300.000đ, siết hoặc gắn đá 200.000đ/viên (MF04 §4.6).
  - **Kích hoạt gói `POLISHING_3Y` sau bàn giao** (backlog 4.1), ghi `after_sales.maintenance_plans`; Manager thử lại khi lỗi (AFTER-016); xem danh sách gói (AFTER-015).
  - **Bảo dưỡng theo gói:** Manager chọn MAINTENANCE "theo gói" ở AFTER-008, claim gắn `maintenance_plan_id`, lượt bị trừ khi claim `CLOSED` (BR12, AF20).
  - **Bảo dưỡng trả phí:**
    - Nhân viên hoặc Manager phát hành báo giá dịch vụ.
    - Khách chấp nhận (ORDER-025, đã có) và trả 100% qua PayOS (ORDER-026, đã có), hoặc từ chối.
    - Trả đủ tiền mới được tạo lệnh sửa.
    - Báo giá sửa đổi tạo version mới.
  - **Mở đợt 3 cho MAINTENANCE:** AFTER-010 (lệnh sửa) và AFTER-012 (đóng claim) nhận claim bảo dưỡng; claim khách từ chối báo giá được trả nhẫn và đóng.
- **Out of scope**
  - REMAKE/SCRAP cấp vật tư mới.
  - Nhắc khách và SLA.
  - Giao trả tận nhà.
  - Bán gói sau bàn giao (đã chốt không bán).
- **Read**
  - Requirement: [MF04.md](../../requirements/MF04.md) §3.2, §4.3, §4.5, §4.6, §7.1, §7.2, AF04–AF06, AF19–AF21, BR12, BR14; [MF03.md](../../requirements/MF03.md) S09.
  - Plan liên quan: [mf01-mf03-completion.md](mf01-mf03-completion.md) (Duy: kích hoạt gói, dòng 264 và 353–354), [commerce-claims-quotes.md](commerce-claims-quotes.md) (ORDER-024/025), plan đợt 1 và đợt 3.
  - Schema Commerce: `ordering.quotes`.
    - CHECK: `quote_type = 'SERVICE'` bắt buộc có `claim_id`.
    - Unique `(claim_id, quote_type, version_no)`.
    - `status` không có CHECK.
  - Schema Commerce: `ordering.quote_items`.
    - `component_type` có `SERVICE`.
    - `price_source_type` có `PRICE_VERSION` và `MANUAL`.
  - Schema Operations: `after_sales.maintenance_plans` (`ring_item_id`, `plan_code`, `coverage_json`, `starts_at`, `ends_at`, `status`, `purchased_quote_item_id`, `activated_at`).
  - Contract: `AuthorizeClaimQuoteAccess` (Commerce → Operations, action VIEW/ACCEPT/PAY).
  - Code `DuyPQ` (`8a4db7f`): đã seed giá gói `POLISHING_3Y` 500.000đ. **Chưa** có seed `SERVICE`, chưa có code ghi `maintenance_plans`, chưa có phát hành báo giá dịch vụ.
- **Không cần migration** (dựa trên schema đã đọc).

## 3. API inventory

| API ID | Method | Endpoint | Flow | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- | --- |
| SEED-0.14 | — | seed pricing `SERVICE` | MF04 §4.6 | — | — | ✅ đã chạy DB server 05/12 (script `prisma:commerce:seed:service-prices`) |
| PLAN-ACTIVATE (nội bộ) | — | sau FULFI-004 hoàn tất bàn giao | MF03-S09 | hệ thống | mới `ActivateMaintenancePlans` (Operations) + mới `ListPurchasedMaintenancePlans` (Commerce) | APPROVED · **Duy làm** (4.1) |
| AFTER-015 | GET | `/api/v1/admin/maintenance-plans` | MF04-S04 | `CLAIM_DECIDE` hoặc `ORDER_READ_OPERATIONS` | mới `ListMaintenancePlans` | APPROVED · Kiệt |
| AFTER-016 | POST | `/api/v1/admin/orders/:orderId/maintenance-plans/activate` | MF03-S09, MF04-AF21 | `CLAIM_DECIDE` | dùng `ActivateMaintenancePlans` | APPROVED · **Duy làm** cùng 4.1 |
| AFTER-008 (sửa) | POST | `/api/v1/admin/claims/:claimId/decisions` | MF04-S03/S04 | `CLAIM_DECIDE` | `DecideClaim` (thêm `coverage`) | APPROVED · Kiệt |
| ORDER-027 | POST | `/api/v1/admin/claims/:claimId/service-quotes` | MF04-S04, BR14, AF06 | `CLAIM_SERVICE_QUOTE_MANAGE` | mới `IssueServiceQuote` (Commerce) | APPROVED · Kiệt |
| ORDER-028 | POST | `/api/v1/claims/:claimId/quotes/:quoteId/decline` | MF04-AF05 | khách hoặc guest (như ORDER-025) | mới `DeclineServiceQuote` (Commerce) | APPROVED · Kiệt |
| ORDER-024/025/026 | — | đã có | MF04-S04 | như hiện tại | như hiện tại | EXISTING · sửa APPROVED · Kiệt |
| CLAIM-SETTLEMENT (nội bộ) | — | Operations hỏi Commerce | MF04-S04, S09 | hệ thống | mới `GetClaimServiceSettlement` (Commerce) | APPROVED · Kiệt |
| AFTER-010 / AFTER-012 / AFTER-024 (sửa) | — | route đợt 3 | MF04-S06..S09 | như đợt 3 | như đợt 3 | APPROVED · Kiệt: nhận MAINTENANCE |

## 4. Dependencies and order

1. **`DuyPQ` merge vào `dev`, và đợt 3 đã merge.** Đợt 2 sửa đúng các file đó.
2. **SEED-0.14.** Báo giá cần giá `SERVICE`.
3. **PLAN-ACTIVATE → AFTER-016 → AFTER-015.** Bảo dưỡng theo gói cần gói thật.
4. **AFTER-008 (coverage).** Cần AFTER-014 đọc được gói.
5. **ORDER-027, ORDER-028, sửa ORDER-024/025/026.**
6. **CLAIM-SETTLEMENT, sau đó AFTER-010/012/024 nhận MAINTENANCE.**

## 5. API checklists

### SEED-0.14 — giá dịch vụ `SERVICE`

- Status: APPROVED
- Purpose: tạo price item loại `SERVICE` có phiên bản giá hiệu lực.
- Rules:
  - Mã ổn định `SERVICE_POLISH` (150.000), `SERVICE_RESIZE` (300.000), `SERVICE_STONE_TIGHTEN` (200.000/viên).
  - Seed idempotent theo mã, không ghi đè giá đã được Manager sửa.
  - "Khắc lại do mòn" và "móp, gãy" không có giá cố định, báo giá theo từng ca bằng dòng `MANUAL` (E4).
- Tables: `pricing.price_items`, `pricing.price_versions`
- Code: `apps/commerce-service/prisma/seed.ts` (Duy)

### PLAN-ACTIVATE (nội bộ) + AFTER-016 + AFTER-015 — gói `POLISHING_3Y`

- Status: APPROVED
- Main Flow: MF03-S09, MF04 §3.2, §4.5, §7.2, AF21
- Purpose:
  - Sau khi bàn giao đủ đơn, tạo gói cho từng nhẫn đã mua gói trong báo giá cuối đã xác nhận.
  - Lỗi thì Manager thử lại được.
  - Portal xem danh sách gói.
- Rules (theo plan MF01–MF03 dòng 264, 353–354):
  - Commerce `ListPurchasedMaintenancePlans(orderId)` trả các dòng `MAINTENANCE_PLAN` của báo giá cuối đã xác nhận: `quoteItemId`, `ringItemId`, `planCode`, điều khoản.
  - Operations tạo `maintenance_plans` **một lần theo `purchased_quote_item_id`** (idempotent):
    - `starts_at = activated_at` = thời điểm bàn giao trên biên bản; `ends_at` = cộng 36 tháng.
    - `coverage_json` lưu điều khoản đã mua: 2 lượt mỗi kỳ 12 tháng, phạm vi làm sạch, đánh bóng, làm mới bề mặt nhẹ.
    - `status = ACTIVE`.
  - Kích hoạt chạy **sau khi** FULFI-004 hoàn tất. Lỗi không đảo trạng thái `COMPLETED` của đơn; ghi log để AFTER-016 thử lại. Retry giữ nguyên mốc bàn giao.
  - Khi có biên bản giao nhà (3.7) thì dùng chung thao tác này.
  - AFTER-016:
    - Body: `requestId`.
    - Kiểm đơn `COMPLETED` và có biên bản bàn giao đủ đơn.
    - Trả danh sách gói đã có hoặc vừa tạo.
  - AFTER-015:
    - Query: `orderId?`, `ringItemId?`, `status?`, phân trang.
    - Trả gói kèm số lượt đã dùng ở kỳ hiện tại, tính bằng hàm của AFTER-014.
- Tables: Ghi `after_sales.maintenance_plans`. Đọc `fulfillment.handover_records`, Commerce qua RPC.
- Code chạm: `fulfillment/handover` (gọi kích hoạt sau khi hoàn tất), module mới `after-sales/maintenance`, Commerce ordering (RPC đọc dòng gói)
- Errors: 404; 409 `ORDER_NOT_HANDED_OVER`; 503 khi Commerce lỗi

### AFTER-008 (sửa) — MAINTENANCE theo gói hoặc trả phí

- Status: APPROVED
- Request: thêm `coverage` (`PLAN` | `PAID`), bắt buộc khi `decision = MAINTENANCE`.
- Rules:
  - `PLAN`:
    - AFTER-014 phải trả `usableAtSubmission = true`; nếu không thì 409 `PLAN_NOT_USABLE`.
    - Ghi `maintenance_plan_id`.
    - Chỉ dùng cho việc trong phạm vi gói (MF04 §4.5); Manager xác nhận bằng `reason`.
  - `PAID`: không gắn gói. Claim chờ báo giá dịch vụ.
  - Không đổi các quyết định khác.
- Tables: Ghi `after_sales.claims` (`maintenance_plan_id`), `after_sales.claim_events`

### ORDER-027 — POST /api/v1/admin/claims/:claimId/service-quotes

- Status: APPROVED
- Main Flow: MF04-S04, BR14, AF06
- Purpose: phát hành báo giá dịch vụ cho claim bảo dưỡng trả phí, hoặc phát hành version mới khi phạm vi thay đổi.
- Actor: MANAGER · Permission: `CLAIM_SERVICE_QUOTE_MANAGE` (đã gán MANAGER trong RBAC)
- Request:
  - Body:
    - `requestId`
    - `lines[]`:
      - `{ serviceCode, quantity }` lấy giá từ bảng `SERVICE`, hoặc
      - `{ manual: { description, unitAmount, quantity } }` cho dịch vụ báo giá theo ca (E4).
    - `note?`
- Response: 201, quote như ORDER-024 (`quoteId`, `versionNo`, `status: ISSUED`, các dòng, tổng tiền)
- Errors:
  - 404.
  - 409 `CLAIM_NOT_PAID_MAINTENANCE`: claim không phải MAINTENANCE `PAID` đang `RESOLUTION_IN_PROGRESS`.
  - 409 `QUOTE_ALREADY_PAID`.
  - 400.
- Rules:
  - Commerce hỏi Operations `AuthorizeClaimQuoteAccess` với action mới `ISSUE_QUOTE`. Operations kiểm claim MAINTENANCE `PAID`, chưa đóng.
  - Giá lấy theo phiên bản giá đang hiệu lực, ghi `price_version_id`. Dòng `MANUAL` bắt buộc có mô tả.
  - Version mới chuyển version `ISSUED` trước đó sang `SUPERSEDED`, nếu version trước chưa thanh toán (AF06). Đã thanh toán thì 409; xử lý chênh lệch để sau.
  - Hạn hiệu lực xem E5.
- Tables: Ghi `ordering.quotes` (`quote_type = SERVICE`, `claim_id`), `ordering.quote_items` (`component_type = SERVICE`)
- gRPC: mới `IssueServiceQuote` (Commerce); `ClaimQuoteAction` thêm `ISSUE_QUOTE`, `DECLINE_QUOTE`

### ORDER-028 — POST /api/v1/claims/:claimId/quotes/:quoteId/decline

- Status: APPROVED
- Main Flow: MF04-AF05
- Purpose: khách từ chối báo giá dịch vụ.
- Actor: chủ claim (tài khoản hoặc guest đã xác minh)
- Request: Body `reason?` (≤ 500)
- Response: 200 `{ quoteId, status: DECLINED, declinedAt }`
- Errors: 404; 409 khi quote không còn `ISSUED`
- Rules:
  - Commerce hỏi Operations `AuthorizeClaimQuoteAccess` với action `DECLINE_QUOTE`.
  - Quote chuyển `DECLINED`. Không thu tiền, không tạo lệnh sửa.
  - Claim đóng qua AFTER-012 sau khi trả nhẫn (nếu Store đang giữ).
- Tables: Ghi `ordering.quotes`

### ORDER-024/025/026 (sửa nhỏ)

- Status: EXISTING, sửa APPROVED
- Rules:
  - Nhận guest đã xác minh, theo cách của đợt 1.
  - ORDER-026 chỉ tạo link thanh toán cho đúng quote `ACCEPTED` mới nhất, nhận `expectedQuoteId` (FE G11).

### CLAIM-SETTLEMENT (nội bộ) — Operations hỏi Commerce trạng thái báo giá và thanh toán

- Status: APPROVED
- Purpose:
  - AFTER-010 chỉ tạo lệnh sửa cho claim MAINTENANCE `PAID` khi quote `ACCEPTED` đã thanh toán đủ (`SATISFIED`).
  - AFTER-012 biết quote đã bị từ chối.
- Contract: `GetClaimServiceSettlement(claimId)` trả `{ latestQuoteId, quoteStatus, paymentStatus, paidAmount, totalAmount }`
- Rules: chỉ đọc. Commerce không cho lỗi, gọi chậm hay lệch dữ liệu làm hỏng quyết định bên Operations: Commerce không trả lời thì 503 và không tạo lệnh sửa.

### AFTER-010 / AFTER-012 / AFTER-024 (sửa) — mở cho MAINTENANCE

- Status: APPROVED
- Rules:
  - **AFTER-010:** nhận thêm claim MAINTENANCE.
    - `PLAN`: luôn cho phép.
    - `PAID`: cần CLAIM-SETTLEMENT báo `SATISFIED`, nếu không thì 409 `SERVICE_NOT_PAID`.
  - **AFTER-012:**
    - MAINTENANCE: cần QC PASS và đã trả nhẫn; với `PAID` thêm điều kiện đã thanh toán đủ.
    - Quote bị từ chối: cho đóng khi nhẫn không ở Store, tức là chưa từng nhận hoặc đã trả lại; ghi kết quả `SERVICE_DECLINED` vào event.
    - Lượt gói tự trừ khi claim `CLOSED`, vì AFTER-014 đếm claim `CLOSED` có `maintenance_plan_id`. Không ghi thêm gì.
  - **AFTER-024:** cho tạo phiên trả nhẫn khi claim đã có quote bị từ chối và nhẫn đang ở Store, không cần QC.

## 6. Acceptance criteria and test cases

- [ ] Bàn giao đơn có nhẫn mua `POLISHING_3Y` → có `maintenance_plans` `ACTIVE`, đúng mốc bàn giao và hạn 36 tháng; gọi lại AFTER-016 không tạo trùng
- [ ] Claim MAINTENANCE `PLAN` khi gói còn lượt → đi trọn luồng sửa, QC, trả nhẫn, đóng; AFTER-014 sau đó báo `used` tăng 1; claim thứ 3 trong cùng kỳ bị 409 `PLAN_NOT_USABLE`
- [ ] Claim MAINTENANCE `PAID` → báo giá → khách chấp nhận → trả tiền → AFTER-010 mới cho tạo lệnh; chưa trả thì 409 `SERVICE_NOT_PAID`
- [ ] Báo giá version 2 thay thế version 1 chưa thanh toán; khách không chấp nhận được version cũ
- [ ] Khách từ chối báo giá → trả nhẫn (nếu đang giữ) → đóng claim; không có giao dịch nào
- [ ] Guest đã xác minh xem, chấp nhận, trả tiền, từ chối báo giá của claim mình

## 7. Pending decisions

Tất cả đã chốt trong chat ngày 2026-12-05:

- [x] **E1:** Duy làm PLAN-ACTIVATE (4.1) và AFTER-016, vì cùng thao tác kích hoạt gói trong plan MF01–MF03 của Duy. Kiệt làm phần còn lại sau khi `DuyPQ` merge: AFTER-015, AFTER-008 `coverage`, ORDER-027/028, CLAIM-SETTLEMENT, sửa ORDER-024/025/026, mở AFTER-010/012/024 cho MAINTENANCE, và mở API quản trị giá cho loại `SERVICE`. SEED-0.14 đã xong.
- [x] **E2:** AFTER-016 là "Manager thử lại kích hoạt gói"; không làm màn quản lý chính sách gói.
- [x] **E3:** AFTER-008 MAINTENANCE kèm `coverage: PLAN | PAID`, do Manager chọn.
- [x] **E4:** cho dòng giá `MANUAL`, bắt buộc mô tả, chỉ Manager có `CLAIM_SERVICE_QUOTE_MANAGE` tạo được.
- [x] **E5:** báo giá dịch vụ không có hạn mặc định; chỉ mất hiệu lực khi có version mới.
- [x] **E6:** khách từ chối thì trả nhẫn không cần QC (AFTER-024), rồi đóng claim qua AFTER-012.
- [x] **E7:** hoàn tiền chênh lệch khi đổi phạm vi sau lúc khách đã trả: để sau. Đợt 2 chặn phát hành version mới khi quote đã thanh toán.

## 8. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
