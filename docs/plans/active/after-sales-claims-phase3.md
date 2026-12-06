# MF04 đợt 3 · Nhận nhẫn, sửa, QC, trả nhẫn, hoàn tiền, đóng claim API plan

## 1. Metadata

- Branch: chưa tạo (đề xuất `feat/after-sales-claims-phase3` từ `dev`)
- Domain: `after-sales` (có chạm `production`, `fulfillment` của Operations)
- Service: `operations-service`. Gateway nhận HTTP; Commerce chỉ qua contract có sẵn.
- Feature: claim hậu mãi MF04-S05..S09
- Plan status: APPROVED (user, chat 2026-12-05; quyết định ở mục 7) · IMPLEMENTED, merge dev 2026-12-06
- Updated: 2026-12-05

## 2. Scope and references

- **In scope**
  - **Nhánh bảo hành** chạy trọn: nhận nhẫn tại Store → lệnh sửa gắn claim → thợ làm → QC hậu mãi → trả nhẫn bằng QR → đóng claim.
  - **Nhánh đổi trả** tới bước cho phép hoàn tiền: nhận nhẫn trả về (`RETURN_RECEIVED`) → Manager cho phép hoàn tiền. Bước này nối đúng contract `GetReturnReceiptForRefund` mà ORDER-023 (Commerce) đang dùng.
  - Theo dõi người giữ nhẫn, lịch sử claim cho Portal.
- **Out of scope**
  - Bảo dưỡng trả phí hoặc theo gói (đợt 2).
  - REMAKE hoặc SCRAP cần cấp vật tư mới qua Commerce (D2).
  - Nhắc khách không đến nhận 3/7/14 ngày và SLA quá hạn (D8).
  - Giao trả nhẫn tận nhà: đã chốt chỉ tại Store (MF04 §4.6).
- **Read**
  - Requirement: [MF04.md](../../requirements/MF04.md) §4.2 S05–S09, §4.3, §5.1, §5.2, §5.3, AF07, AF09–AF15, BR21–BR28, §7.3.
  - Plan đợt 1: [after-sales-claims-phase1.md](after-sales-claims-phase1.md).
  - Schema Operations: `after_sales.chain_of_custody_events`, `production.work_orders`, `production.production_attempts` (`attempt_type` có `AFTER_SALES`), `production.qc_results` (`qc_type` có `AFTER_SALES`), `fulfillment.handover_sessions` và `handover_records` (`handover_type` có `AFTER_SALES_RETURN`, `handover_scope` có `RING_ITEM`). Các bảng đều đã có cột `claim_id`.
  - Code: `production/work-orders/application/*` (tạo, thực hiện), `production/final-qc/application/final-qc.use-cases.ts`, `fulfillment/handover/application/pickup-handover.use-cases.ts`, `after-sales/claims/infrastructure/prisma-claim-access.repository.ts` (`findReturnReceipt`).
- **Phát hiện khi đọc code**
  - `findReturnReceipt` (dùng cho ORDER-023 hoàn tiền) chỉ trả hợp lệ khi đủ ba điều kiện:
    1. Claim `RESOLUTION_IN_PROGRESS` có `processing_status` ∈ `REFUND_AUTHORIZED`/`REFUND_PENDING`.
    2. Có event `decision_code = 'RETURN_APPROVED'` do nhân viên ghi.
    3. Có custody event `RETURN_RECEIVED` có `received_by_user_id`, `evidence_asset_id`, `condition_note`.
  - Hiện chưa code nào ghi các giá trị này. AFTER-008 đợt 1 ghi `decision_code = 'RETURN'`, tức là chấp nhận theo nhánh đổi trả chứ chưa cho phép hoàn tiền. Đợt 3 thêm bước cho phép hoàn tiền (AFTER-023) để khớp contract.
  - Luồng thợ hiện tại gọi Commerce `markProductionStarted` khi bắt đầu lệnh. Luồng QC gọi `markReady` và `getProductionContext`. Với lệnh của claim, đơn gốc đã `COMPLETED`, nên **phải bỏ qua các lời gọi này**; đơn gốc giữ nguyên `COMPLETED` (MF04 §6, §8.3).
  - Không cần migration: mọi giá trị trạng thái và loại cần dùng đều đã có trong CHECK. `chain_of_custody_events.event_type` không có CHECK.

## 3. API inventory

| API ID | Method | Endpoint | Flow | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AFTER-006 | POST | `/api/v1/admin/claims/:claimId/intake` | MF04-S05 | `CLAIM_INTAKE` | mới `RecordClaimIntake` | APPROVED |
| AFTER-009 | POST | `/api/v1/admin/claims/:claimId/custody-events` | MF04-S05, S06 | `CLAIM_INTAKE` | mới `RecordClaimCustodyEvent` | APPROVED |
| AFTER-010 | POST | `/api/v1/admin/claims/:claimId/work-orders` | MF04-S06 | `CLAIM_DECIDE` | mới `StartClaimRepair` | APPROVED (route admin, D3) |
| PRODU (sửa) | — | route thợ hiện có: start, steps, complete | MF04-S06 | như hiện tại | như hiện tại | APPROVED: bỏ gọi Commerce khi lệnh có `claim_id` |
| AFTER-011 | POST | `/api/v1/admin/claims/:claimId/qc` | MF04-S07 | `FINAL_QC` (D7) | mới `RecordClaimQc` | APPROVED |
| AFTER-023 | POST | `/api/v1/admin/claims/:claimId/refund-authorization` | MF04-S07, §5.1 | `CLAIM_DECIDE` | mới `AuthorizeClaimRefund` | APPROVED |
| AFTER-024 | POST | `/api/v1/admin/claims/:claimId/handback-sessions` | MF04-S08 | `PICKUP_HANDOVER` (D9) | mới `CreateClaimHandbackSession` | APPROVED |
| FULFI-002/003/004 (sửa) | GET/POST | `/fulfillment/handover-sessions/:sessionId[/verify|/complete]` | MF04-S08 | như hiện tại | như hiện tại | APPROVED: nhận phiên `AFTER_SALES_RETURN` |
| AFTER-012 | POST | `/api/v1/admin/claims/:claimId/close` | MF04-S09 | `CLAIM_DECIDE` | mới `CloseClaim` | APPROVED |
| AFTER-013 | GET | `/api/v1/admin/claims/:claimId/timeline` | MF04-S09 | `CLAIM_INTAKE` hoặc `CLAIM_DECIDE` | mới `GetClaimTimeline` | APPROVED |

## 4. Dependencies and order

1. **AFTER-006, AFTER-009.** Mọi bước vật lý sau đó cần biết nhẫn đang ở đâu.
2. **AFTER-013.** Đọc lại toàn bộ để kiểm các bước sau.
3. **AFTER-010 và sửa luồng thợ.** Cần nhẫn đang ở Store, tức là có AFTER-006.
4. **AFTER-011.** Cần lệnh sửa đã hoàn thành.
5. **AFTER-024 và sửa FULFI-002/003/004.** Cần QC PASS.
6. **AFTER-023.** Nhánh đổi trả, cần AFTER-006 `RETURN_RECEIVED`.
7. **AFTER-012.** Cần đủ các bước trên.

## 5. API checklists

### AFTER-006 — POST /api/v1/admin/claims/:claimId/intake

- Status: APPROVED
- Main Flow: MF04-S05, AF11; §3.1 (7)
- Purpose: nhân viên nhận nhẫn của khách tại Store, ghi tình trạng.
- Actor: STORE_STAFF · Permission: `CLAIM_INTAKE`
- Request:
  - Params: `claimId`.
  - Body:
    - `requestId`
    - `conditionNote` (bắt buộc, ≤ 1000)
    - `uploadIds` (≥ 1, ≤ 5 ảnh; dùng AFTER-021 cho nhân viên, D6)
    - `stoneCertificateRef?` (≤ 100)
    - `identityCheckNote` (bắt buộc, ≤ 500: đã xác minh người mang nhẫn tới như thế nào)
- Response:
  - Success: 201 `{ custodyEventId, eventType, holder: STORE, receivedAt }`.
  - Errors:
    - 404.
    - 409 `CLAIM_NOT_READY_FOR_INTAKE`.
    - 409 `ALREADY_IN_CUSTODY`.
    - 409 `UPLOAD_MISSING`.
    - 400.
- Validation and business rules:
  - Nhận khi claim `INSPECTION_REQUIRED`, hoặc `RESOLUTION_IN_PROGRESS` với `claim_type` WARRANTY hoặc RETURN.
  - Claim RETURN thì ghi event `RETURN_RECEIVED`; các trường hợp còn lại ghi `INTAKE_RECEIVED`.
  - Người nhận là nhân viên đang thao tác. Event đi từ `CUSTOMER` sang `STORE`.
  - `evidence_asset_id` lấy theo `uploadId` của ảnh đầu tiên, đủ cho contract `findReturnReceipt`. Toàn bộ danh sách ảnh ghi vào event claim.
  - Nhẫn đang do Store giữ (event mới nhất có `to_holder_type = STORE`) thì 409.
  - Gửi lại cùng `requestId` thì trả kết quả cũ.
- Tables: Ghi `after_sales.chain_of_custody_events`, `after_sales.claim_events`. Đọc `after_sales.claims`.
- gRPC method: mới `RecordClaimIntake`
- Dependencies: đợt 1 (AFTER-008, AFTER-021)

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-009 — POST /api/v1/admin/claims/:claimId/custody-events

- Status: APPROVED
- Main Flow: MF04-S05, S06; §5.2 (mọi lần đổi người giữ tạo event bất biến)
- Purpose: ghi nhẫn chuyển giữa Store và thợ.
- Actor: STORE_STAFF · Permission: `CLAIM_INTAKE`
- Request: Body `requestId`, `toHolderType` (`STORE` | `JEWELER`), `toHolderUserId?` (bắt buộc khi JEWELER), `workOrderId?`, `conditionNote?`, `location?`
- Response: 201 `{ custodyEventId, from, to, handoffAt }`
- Errors: 404; 409 `NOT_IN_CUSTODY`; 409 `INVALID_CUSTODY_TRANSFER`.
- Validation and business rules:
  - Người giữ hiện tại lấy từ event mới nhất. Chỉ cho chuyển STORE → JEWELER và JEWELER → STORE.
  - Chuyển sang thợ thì thợ đó phải là người được giao lệnh sửa của claim (`workOrderId` thuộc claim).
  - Event chỉ được thêm, không sửa, không xoá.
- Tables: Ghi `after_sales.chain_of_custody_events`. Đọc `production.work_orders`.
- gRPC method: mới `RecordClaimCustodyEvent`

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-010 — POST /api/v1/admin/claims/:claimId/work-orders

- Status: APPROVED (route admin, D3)
- Main Flow: MF04-S06; §5.2
- Purpose: tạo lệnh sửa gắn claim, dùng đúng gói sản xuất đã khoá của nhẫn.
- Actor: MANAGER · Permission: `CLAIM_DECIDE`
- Request: Body `requestId`, `routeId`, `reason` (≤ 1000)
- Response: 201 `{ workOrderId, workOrderNo, productionAttemptId, status: PLANNED }`
- Errors:
  - 404.
  - 409 `CLAIM_NOT_READY_FOR_REPAIR`: claim chưa `RESOLUTION_IN_PROGRESS` WARRANTY, hoặc nhẫn chưa ở Store.
  - 409 `OPEN_CLAIM_WORK_ORDER_EXISTS`.
  - 409 `ORIGINAL_PACKAGE_MISSING`.
- Validation and business rules:
  - Đợt 3 chỉ nhận claim **WARRANTY** (D2).
  - Tạo `production_attempts` loại `AFTER_SALES` với `parent_attempt_id` là lần sản xuất PASS gần nhất của nhẫn, `claim_id`, `reason`.
  - Tạo `work_orders` với `claim_id`, `production_package_id` = gói của lần gốc, và route được chọn. Kiểm route theo cách PRODU-012 đang làm.
  - **Không cấp vật tư qua Commerce và không đổi trạng thái đơn gốc.**
  - Giao thợ dùng route PRODU-016 có sẵn.
- Tables: Ghi `production.production_attempts`, `production.work_orders`, `after_sales.claim_events`. Đọc `after_sales.claims`, `after_sales.chain_of_custody_events`, `production.*` của lần gốc.
- gRPC method: mới `StartClaimRepair`
- Dependencies: AFTER-006

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### PRODU (sửa) — luồng thợ cho lệnh của claim

- Status: APPROVED
- Purpose: thợ dùng đúng các route bắt đầu, xong công đoạn, hoàn thành như lệnh thường.
- Validation and business rules:
  - Lệnh có `claim_id` thì không gọi Commerce `markProductionStarted`, `markReady` hay `getProductionContext`. Kiểm điều kiện từ claim thay vì từ trạng thái đơn.
  - Hoàn thành lệnh thì attempt sang `AWAITING_QC`.
  - Lệnh thường giữ nguyên hành vi.
- Code: `production/work-orders/application/work-order-execution.use-cases.ts`, `work-order-management.use-cases.ts` (code của Duy, D1)

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-011 — POST /api/v1/admin/claims/:claimId/qc

- Status: APPROVED
- Main Flow: MF04-S07, AF09; BR21–BR25
- Purpose: Manager QC nhẫn sau khi sửa.
- Actor: MANAGER · Permission: `FINAL_QC` (D7)
- Request:
  - Body: `requestId`, `result` (`PASS` | `FAIL`), `checklist`, `notes?`, `disposition?`, `uploadIds?`.
    - `checklist`: như PRODU-023.
    - `disposition`: bắt buộc khi FAIL, đợt 3 chỉ nhận `REWORK`.
  - Khi FAIL: bắt buộc `notes` và ít nhất 1 ảnh, cùng quy tắc QC đã trả lời Duy.
- Response: 201 `{ qcResultId, result, claimStatus }`
- Errors: 404; 409 `REPAIR_NOT_COMPLETED`; 409 `QC_NOT_INDEPENDENT`; 400.
- Validation and business rules:
  - Lệnh sửa của claim phải xong, attempt ở `AWAITING_QC`.
  - Người QC không được là thợ đã được giao hoặc đã làm công đoạn nào của attempt, giống PRODU-023.
  - Ghi `qc_results` loại `AFTER_SALES` có `claim_id`.
  - PASS: attempt `COMPLETED`, claim `READY_FOR_RETURN`.
  - FAIL + REWORK: attempt về công đoạn sửa, chờ QC lại.
- Tables: Ghi `production.qc_results`, `production.production_attempts`, `after_sales.claims`, `after_sales.claim_events`.
- gRPC method: mới `RecordClaimQc`

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-023 — POST /api/v1/admin/claims/:claimId/refund-authorization

- Status: APPROVED
- Main Flow: MF04-S07, §5.1, AF12, BR19
- Purpose: sau khi nhận nhẫn trả về và kiểm tra, Manager cho phép hoàn tiền. Sau bước này Commerce ORDER-023 tạo được yêu cầu hoàn tiền.
- Actor: MANAGER · Permission: `CLAIM_DECIDE`
- Request: Body `requestId`, `inspectionNote` (bắt buộc, ≤ 2000)
- Response: 200 `{ claimId, processingStatus: REFUND_AUTHORIZED, authorizedAt }`
- Errors: 404; 409 `RETURN_NOT_RECEIVED`; 409 `INVALID_CLAIM_TRANSITION`.
- Validation and business rules:
  - Claim `RESOLUTION_IN_PROGRESS`, `claim_type = RETURN`, đã có custody `RETURN_RECEIVED` đủ trường.
  - Ghi event `MANAGER_DECISION` với `decision_code = 'RETURN_APPROVED'` và người thao tác.
  - Đặt `processing_status = 'REFUND_AUTHORIZED'`.
  - Khớp đúng `findReturnReceipt`, không sửa contract của Commerce.
- Tables: Ghi `after_sales.claims`, `after_sales.claim_events`.
- gRPC method: mới `AuthorizeClaimRefund`

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-024 + FULFI-002/003/004 (sửa) — trả nhẫn tại Store bằng QR

- Status: APPROVED
- Main Flow: MF04-S08, BR27; §4.6 (chỉ tại Store)
- Purpose: tạo phiên trả nhẫn có QR; khách quét; nhân viên hoàn tất. Tạo biên bản bàn giao mới, không dùng lại biên bản bán hàng.
- Actor:
  - Nhân viên tạo phiên và hoàn tất: `PICKUP_HANDOVER` (D9).
  - Chủ claim (tài khoản hoặc guest đã xác minh) đọc QR.
- Request:
  - AFTER-024 body: `requestId`, `recipientName`.
  - Đọc, verify, complete: dùng route FULFI có sẵn.
- Response: như FULFI-001..004 hiện tại, thêm `claimId`.
- Errors: 409 `CLAIM_NOT_READY_FOR_RETURN`; các lỗi QR hiện có.
- Validation and business rules:
  - Claim `READY_FOR_RETURN` và nhẫn đang ở Store.
  - Phiên `handover_type = AFTER_SALES_RETURN`, có `claim_id`.
  - Hoàn tất thì tạo `handover_records` với `handover_scope = RING_ITEM`, `ring_item_id`, `claim_id`. Ghi custody event `RETURNED_TO_CUSTOMER` (STORE → CUSTOMER).
  - **Không gọi Commerce `CompleteOrderAfterHandover`.**
  - Khách đọc phiên bằng quyền chủ claim, không bằng quyền chủ đơn.
- Tables: Ghi `fulfillment.handover_sessions`, `fulfillment.handover_records`, `after_sales.chain_of_custody_events`, `after_sales.claim_events`.
- gRPC method: mới `CreateClaimHandbackSession`; các RPC FULFI hiện có nhận thêm nhánh claim.
- Code: `fulfillment/handover/application/pickup-handover.use-cases.ts` (Duy, D1)

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-012 — POST /api/v1/admin/claims/:claimId/close

- Status: APPROVED
- Main Flow: MF04-S09, §6.1, BR28
- Purpose: đóng claim khi đã xong mọi nghĩa vụ.
- Actor: MANAGER · Permission: `CLAIM_DECIDE`
- Request: Body `requestId`, `closingNote?`, `refundTransactionRef` (bắt buộc với claim RETURN, ≤ 120: mã giao dịch hoàn tiền chuyển khoản, D5)
- Response: 200 `{ claimId, status: CLOSED, closedAt }`
- Errors: 404; 409 `CLAIM_OBLIGATIONS_PENDING` (kèm danh sách thiếu).
- Validation and business rules:
  - **WARRANTY:** có QC hậu mãi PASS mới nhất, có biên bản trả nhẫn `AFTER_SALES_RETURN` hoàn tất, custody cuối là `CUSTOMER`.
  - **RETURN:** đã cho phép hoàn tiền (`REFUND_AUTHORIZED`, AFTER-023) và Manager ghi `refundTransactionRef` (D5); đối soát tự động với Commerce để sau. Ghi chú xử lý nhẫn (giữ kho hoặc huỷ) trong `closingNote`.
  - Ghi `closed_at`, `resolved_at`, event `STATUS_CHANGED`. Chưa trừ lượt gói (đợt 2).
- Tables: Ghi `after_sales.claims`, `after_sales.claim_events`. Đọc `production.qc_results`, `fulfillment.handover_records`, `after_sales.chain_of_custody_events`.
- gRPC method: mới `CloseClaim`

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-013 — GET /api/v1/admin/claims/:claimId/timeline

- Status: APPROVED
- Main Flow: MF04-S09
- Purpose: Portal xem toàn bộ lịch sử claim.
- Actor: STORE_STAFF, MANAGER · Permission: `CLAIM_INTAKE` hoặc `CLAIM_DECIDE`
- Response:
  - Success: 200 `{ claim, events[], custody[], workOrders[], qcResults[], handovers[] }`, sắp theo thời gian. Ảnh trả bằng URL ký 300 giây, response `no-store`.
  - Errors: 404
- Tables: Đọc `after_sales.*`, `production.work_orders`, `production.qc_results`, `fulfillment.handover_records`
- gRPC method: mới `GetClaimTimeline`

#### implement-api checklist

- [ ] Approved method, path, request, response, and permission confirmed
- [ ] No duplicate route, RPC, DTO, or migration
- [ ] Owning service enforces rules and data ownership
- [ ] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

## 6. Acceptance criteria and test cases

- [ ] Claim bảo hành: nhận nhẫn → lệnh sửa → thợ bắt đầu, xong (không gọi Commerce) → QC PASS → `READY_FOR_RETURN` → QR trả nhẫn → đóng `CLOSED`; đơn gốc vẫn `COMPLETED`
- [x] QC FAIL thiếu ghi chú hoặc ảnh thì 400; FAIL + REWORK thì quay lại sửa và phải QC lại
- [x] Người QC từng làm attempt thì 409 `QC_NOT_INDEPENDENT`
- [ ] (đã chứng minh bằng spec tới `eligible: true`; chưa chạy ORDER-023 thật) Đổi trả: nhận nhẫn (`RETURN_RECEIVED`) → cho phép hoàn tiền → `GetReturnReceiptForRefund` trả `eligible: true` → ORDER-023 tạo được yêu cầu hoàn tiền
- [x] Chuyển nhẫn sang thợ không thuộc lệnh của claim thì 409; event custody không sửa, xoá được
- [x] Đóng khi còn thiếu QC hoặc biên bản trả nhẫn thì 409 kèm danh sách thiếu
- [x] Biên bản trả nhẫn là bản mới `AFTER_SALES_RETURN`/`RING_ITEM`; không gọi `CompleteOrderAfterHandover`
- [x] Lệnh sản xuất thường (không có `claim_id`) giữ nguyên hành vi cũ

## 7. Pending decisions

Tất cả đã chốt trong chat ngày 2026-12-05:

- [x] **D1:** làm. QC hậu mãi và phiên trả nhẫn viết ở use case riêng, chỉ dùng chung hàm kiểm QC độc lập. Sửa production tối thiểu (nhánh `claim_id`). Báo Duy.
- [x] **D2:** chỉ claim bảo hành, sửa và làm lại (REPAIR/REWORK). REMAKE và SCRAP để sau; bảo dưỡng chờ đợt 2.
- [x] **D3:** AFTER-023 cho phép hoàn tiền, AFTER-024 tạo phiên trả nhẫn. AFTER-010 là route admin `POST /admin/claims/:claimId/work-orders`.
- [x] **D4:** Manager bấm đóng (AFTER-012).
- [x] **D5:** Manager đóng claim RETURN kèm `refundTransactionRef`; đối soát tự động với Commerce để sau.
- [x] **D6:** nhận nhẫn bắt buộc ít nhất 1 ảnh.
- [x] **D7:** QC hậu mãi dùng quyền `FINAL_QC`, cùng quy tắc độc lập.
- [x] **D8:** nhắc khách không đến nhận và SLA để sau.
- [x] **D9:** trả nhẫn dùng quyền `PICKUP_HANDOVER`.

## 8. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-05 | AFTER-006 (+ staff upload) | PART A: `POST /admin/claims/:claimId/intake` (`CLAIM_INTAKE`), RPC `RecordClaimIntake`. Staff photo route `POST /admin/claims/:claimId/evidence/uploads` (RPC `InitiateStaffClaimEvidenceUpload`) reuses the AFTER-021 validation and key scheme through `ClaimIntakeUseCases.initiateUpload`. Custody `INTAKE_RECEIVED` or `RETURN_RECEIVED` (CUSTOMER to STORE), `evidence_asset_id` = first upload, photos and notes in a claim event (`RESOLUTION`, no new event type, hidden from the customer view). 409 `CLAIM_NOT_READY_FOR_INTAKE`, `ALREADY_IN_CUSTODY`, `UPLOAD_MISSING`; advisory lock per claim; requestId is the event id | tsc, eslint, jest (249 passed), proto:check, boundaries, guardrails PASS; specs `claim-custody.use-cases.spec.ts`, `prisma-claim-custody.repository.spec.ts`, `claim-policy.custody.spec.ts`. No live DB or storage |
| 2026-12-05 | AFTER-009 | PART A: `RecordClaimCustodyEvent`. STORE to JEWELER and JEWELER to STORE only; jeweler must hold the active assignment of an open Work Order of the claim; 409 `NOT_IN_CUSTODY`, `INVALID_CUSTODY_TRANSFER`, `CLAIM_NOT_OPEN`; append-only, idempotent by requestId | same checks and specs |
| 2026-12-05 | AFTER-010 | PART A: `StartClaimRepair` (`CLAIM_DECIDE`). WARRANTY in RESOLUTION_IN_PROGRESS with the ring in STORE; `AFTER_SALES` attempt (parent = latest COMPLETED attempt of the ring) and Work Order `WO-CL-*` on the original package, no materials, no Commerce call. Route rules shared with PRODU-012 (`assertActiveRoute`, `resolveProductionSteps`). 409 `CLAIM_NOT_READY_FOR_REPAIR`, `OPEN_CLAIM_WORK_ORDER_EXISTS`, `ORIGINAL_PACKAGE_MISSING` | same checks; `claim-repair.use-case.spec.ts`, `prisma-claim-work-order.repository.spec.ts` |
| 2026-12-05 | PRODU (sửa) | PART A: Work Order with `claim_id` skips Commerce (`markProductionStarted`, `getProductionContext`) and is gated by the claim (`RESOLUTION_IN_PROGRESS`); PRODU-016 assign, list and get accept claim Work Orders; completing sets the attempt to `AWAITING_QC`. Sales Work Orders unchanged. `final-qc` not touched | same checks; `work-order-execution.use-cases.spec.ts` (claim and sales paths) |
| 2026-12-05 | AFTER-013 | PART A: `GetClaimTimeline` (`CLAIM_INTAKE` or `CLAIM_DECIDE`): claim, events, custody, claim Work Orders with attempts, QC results, handover records, each sorted ascending; photos presigned GET 300 s, no object keys, `no-store` | same checks; `claim-custody.use-cases.spec.ts` (timeline signing). No live DB |
| 2026-12-05 | AFTER-008 (sửa) | PART B: decision RETURN is stored as `decision_code = 'RETURN_APPROVED'` (other decisions unchanged); replay compares the mapped code. Order is now RETURN_APPROVED, then intake `RETURN_RECEIVED`, then AFTER-023. Intake of a RETURN claim in `INSPECTION_REQUIRED` is refused (`CLAIM_NOT_READY_FOR_INTAKE`) so the receipt always follows the approval | tsc, eslint, jest, proto:check, boundaries, guardrails PASS; `claim-return-flow.spec.ts` |
| 2026-12-05 | AFTER-023 | PART B: `AuthorizeClaimRefund` (`CLAIM_DECIDE`). Uses `RETURN_RECEIPT_SELECT` and `findValidReturnReceipt` shared with `findReturnReceipt`, so the two cannot drift. Sets `processing_status = REFUND_AUTHORIZED`, event `RESOLUTION`/`REFUND_AUTHORIZED`. 409 `RETURN_NOT_RECEIVED`, `INVALID_CLAIM_TRANSITION`; replay by requestId | same checks; spec proves decide RETURN, intake, AFTER-023, then `findReturnReceipt` returns `eligible: true`. ORDER-023 itself not run |
| 2026-12-05 | AFTER-011 | PART B: `RecordClaimQc` (`FINAL_QC`), claim-scoped in `ClaimWorkOrderUseCases` (production). `qc_results` `AFTER_SALES`; PASS: attempt `COMPLETED`, claim `READY_FOR_RETURN`; FAIL needs notes, 1+ photo, disposition REWORK only (REMAKE/SCRAP 400); FAIL+REWORK reopens the claim Work Order and its attempt to `IN_PROGRESS` and sets the last step back to `PENDING` (Final QC REWORK needs Commerce materials and an order, so it is not reused). 409 `REPAIR_NOT_COMPLETED`, `QC_NOT_INDEPENDENT`. `final-qc` untouched; the independence rule is re-implemented over the claim attempt lineage | same checks; `prisma-claim-qc.repository.spec.ts`, `claim-qc.use-case.spec.ts` |
| 2026-12-05 | AFTER-024 + FULFI-002/003/004 | PART B: `CreateClaimHandbackSession` (`PICKUP_HANDOVER`); `ClaimHandbackUseCases` in `fulfillment/handover` with its own repository and QR helper. `PickupHandoverUseCases` get/verify/complete first ask `ClaimHandbackUseCases.find` and delegate for `AFTER_SALES_RETURN` sessions; the sales path is unchanged. The claim requester (account) reads the QR. Complete writes `RING_ITEM` record, `RETURNED_TO_CUSTOMER` custody, claim event; no `CompleteOrderAfterHandover`. Responses gain optional `claimId` (proto additive). 409 `CLAIM_NOT_READY_FOR_RETURN` | same checks; `claim-handback.spec.ts` (claim path and sales path) |
| 2026-12-05 | AFTER-012 | PART B: `CloseClaim` (`CLAIM_DECIDE`). WARRANTY: latest AFTER_SALES QC PASS, `AFTER_SALES_RETURN` record, holder CUSTOMER; RETURN: `REFUND_AUTHORIZED` (or `REFUND_PENDING`) and `refundTransactionRef` (400 when missing, stored in the event; `processing_status` becomes `REFUND_COMPLETED`, no CHECK on that column). 409 `CLAIM_OBLIGATIONS_PENDING:<ITEM>,...`; idempotent; no plan usage deduction | same checks; `claim-return-flow.spec.ts` |
| 2026-12-05 | AFTER-013 | PART B: timeline already reads `qc_results` and `handover_records` by `claim_id`; QC fail notes and photos now appear in events (presigned) | same checks |
| 2026-12-05 | AFTER-025 | `GET /claims/:claimId/handback-session` (`GetOwnClaimHandbackSession`): claim requester (account with `CLAIM_SUBMIT_OWN` or verified guest) reads the active `AFTER_SALES_RETURN` session with the live QR; Operations checks `requester_customer_identity_id`, 404 otherwise or without a session; `no-store`; reuses `ClaimHandbackUseCases.get`. FULFI-002 and the sales path unchanged | tsc, eslint, jest, proto:check, boundaries, guardrails PASS; spec `claim-handback-own.spec.ts` |
| 2026-12-06 | Tất cả | Merge dev `d8e033f`; tsc, eslint, jest 199, proto, boundaries, guardrails, build PASS. Không migration. Chưa deploy; chưa chạy end-to-end | merge dev |
| 2026-12-06 | AFTER-011 | Xoá bản after-sales (`RecordClaimQc`, `ClaimQcUseCase`, route trong `claims.controller.ts`) vì trùng route với `ClaimQcController` của Duy trong `production/final-qc` (bản này đang chạy, có REMAKE). User chốt giữ bản Duy | `npm run verify -- --build` PASS |
| 2026-12-06 | AFTER-006, AFTER-008, AFTER-009 | Gộp một hợp đồng MF04 (Kiệt và Duy đồng ý): ba route chỉ nhận hợp đồng của Duy (`RecordClaimDecision`, `ReceiveClaimRing`, `RecordClaimCustodyEvent` với `action`). Xoá nhánh đoán body, DTO, RPC `DecideClaim`, `RecordClaimIntake`, use case, repo, proto và kiểu hợp đồng cũ. Intake bỏ multipart, dùng `uploadIds` đã HEAD-verify (ảnh từ `POST /admin/claims/:claimId/evidence/uploads`; staff thêm `application/pdf` cho chứng từ đồng ý). Intake `RETURN` đặt `processingStatus` `RETURN_RECEIVED` (trước là `REFUND_AUTHORIZED`, làm AFTER-023 không chạy được); `evidence_asset_id` là upload đầu tiên | `npm run verify` |
