# MF04 đợt 1 · Gửi claim, phân loại và quyết định (after-sales) API plan

## 1. Metadata

- Branch: chưa tạo (đề xuất `feat/after-sales-claims-phase1` từ `dev`)
- Domain: `after-sales`
- Service: `operations-service` (Gateway nhận HTTP; gọi Commerce và IAM qua contract có sẵn)
- Feature: claim hậu mãi MF04-S01..S03
- Plan status: APPROVED (user, chat 2026-12-05; quyết định ở mục 7)
- Updated: 2026-12-05

## 2. Scope and references

- **In scope**
  - S01: 8 điều kiện gửi claim đã chốt 2026-12-05 (MF04 §7.3). Gồm mở cho FP/SW và giao nhà, cho guest, cho nhân viên tạo hộ, mỗi nhẫn một claim đang mở.
  - S01: khách huỷ claim; ảnh bằng chứng (backlog 4.4).
  - S02: phân loại có chống bằng chứng đổi giữa chừng (backlog 4.5).
  - S03: yêu cầu bổ sung, kiểm tra trực tiếp, Manager quyết định (AFTER-008) và kiểm quyền lợi (AFTER-014) (backlog 4.3, 4.6).
- **Out of scope**
  - Đợt 2: báo giá dịch vụ, AFTER-015/016.
  - Đợt 3: AFTER-006/009..013, SLA.
  - Kích hoạt gói sau bàn giao: backlog 4.1, MF03.
  - Data rights: AFTER-017/018.
- **Read**
  - Requirement: [MF04.md](../../requirements/MF04.md) §2, §3, §4.2–4.6, §5, §5.3, §7, §7.3.
  - Checklist và backlog: [main-flow-api-checklist.md](../../api/main-flow-api-checklist.md) MF04, [fe-review-be-backlog.md](../../api/fe-review-be-backlog.md) 4.3–4.6.
  - Ghi chú FE: FE notes G11 (05/12).
  - Bảng mã API: [MEMORA_OPERATIONS_SERVICE_API_IOT_PLAN_FOR_CLAUDE.md](../MEMORA_OPERATIONS_SERVICE_API_IOT_PLAN_FOR_CLAUDE.md) (danh sách AFTER-001..018).
  - Quyền: [iam-permission-matrix.md](../../architecture/iam-permission-matrix.md).
  - Schema: Prisma Operations (`after_sales.claims`, `claim_events`, `maintenance_plans`, `chain_of_custody_events`), baseline CHECK và migration `20261201120000_after_sales_claim_evidence_events`.
  - Proto và contract: `proto/operations/v1/after-sales.proto`, `libs/contracts/src/operations/after-sales.grpc.ts`.
  - Code: `apps/operations-service/src/modules/after-sales/claims/**`, `apps/api-gateway/src/modules/after-sales/claims/**`.
- **Not found (NEEDS_REVIEW)**
  - `docs/plans/active/after-sales-claim-resolution.md`. `mf01-mf03-completion.md` (Duy) trỏ tới file này là "plan hậu mãi" cho AFTER-008/014/015/016, nhưng không có trên nhánh nào (kiểm `git log --all`). Xem mục 7, P1.

## 3. API inventory

| API ID | Method | Endpoint | Flow | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AFTER-001 | POST | `/api/v1/claims` | MF04-S01, S02 | `CLAIM_SUBMIT_OWN` + guest đã xác minh | `SubmitOwnClaim` (sửa) | EXISTING, sửa APPROVED |
| AFTER-002 | GET | `/api/v1/claims` | MF04-S01 | `CLAIM_SUBMIT_OWN` + guest | `ListOwnClaims` | EXISTING, sửa APPROVED |
| AFTER-003 | GET | `/api/v1/claims/:claimId` | MF04-S01 | `CLAIM_SUBMIT_OWN` + guest | `GetOwnClaim` (thêm `evidenceRevision`) | EXISTING, sửa APPROVED |
| AFTER-004 | POST | `/api/v1/claims/:claimId/evidence` | MF04-S01 | `CLAIM_SUBMIT_OWN` + guest | `AddOwnClaimEvidence` (thêm ảnh) | EXISTING, sửa APPROVED |
| AFTER-021 | POST | `/api/v1/claims/:claimId/evidence/uploads` | MF04-S01 | `CLAIM_SUBMIT_OWN` + guest | mới `InitiateClaimEvidenceUpload` | APPROVED |
| AFTER-019 | POST | `/api/v1/claims/:claimId/cancel` | MF04-S01, §5.3 | `CLAIM_SUBMIT_OWN` + guest | mới `CancelOwnClaim` | APPROVED |
| AFTER-020 | POST | `/api/v1/admin/claims` | MF04-S01, BR02 | `CLAIM_CREATE_ON_BEHALF` (STORE_STAFF) | mới `SubmitClaimOnBehalf` | APPROVED |
| AFTER-005 | GET | `/api/v1/admin/claims` | MF04-S02 | `CLAIM_INTAKE` / `CLAIM_DECIDE` | `ListClaimTriageQueue` | EXISTING |
| AFTER-007 | POST | `/api/v1/admin/claims/:claimId/triage` | MF04-S02 | `CLAIM_INTAKE` hoặc `CLAIM_DECIDE` | `TriageClaim` (thành ghi gợi ý tuỳ chọn) | EXISTING, sửa APPROVED |
| AFTER-008 | POST | `/api/v1/admin/claims/:claimId/decisions` | MF04-S03, AF02 | `CLAIM_DECIDE` (MANAGER) | mới `DecideClaim` | APPROVED |
| AFTER-014 | GET | `/api/v1/claims/:claimId/maintenance-eligibility` | MF04-S03/S04 | `CLAIM_SUBMIT_OWN` + guest | mới `GetClaimEligibility` | APPROVED |
| AFTER-022 | GET | `/api/v1/admin/claims/:claimId/eligibility` | MF04-S03 | `CLAIM_DECIDE` | dùng chung `GetClaimEligibility` (actor admin) | APPROVED |

Mã mới đã cấp 2026-12-05: AFTER-019 huỷ claim, AFTER-020 nhân viên tạo hộ, AFTER-021 khởi tạo upload ảnh, AFTER-022 Manager đọc quyền lợi.

## 4. Dependencies and order

1. **AFTER-001 (sửa)**: nền cho mọi bước sau.
   - Dùng chung một hàm đọc biên bản bàn giao đủ đơn cho mọi loại đơn.
   - Thêm quy tắc mỗi nhẫn một claim mở.
   - Cho guest gửi.
2. **AFTER-002/003/004 (guest)**: dùng lại cơ chế guest của ORDER-001. AFTER-003 trả `evidenceRevision`, AFTER-007/008 cần trường này.
3. **AFTER-020**: dùng lại toàn bộ kiểm tra của AFTER-001. Chỉ khác người yêu cầu (chủ đơn) và người tạo (nhân viên).
4. **AFTER-019**: cần trạng thái từ bước 1.
5. **AFTER-021, AFTER-004 ảnh**: bucket Operations (P3).
6. **AFTER-007 (sửa)**: cần `evidenceRevision` từ bước 2.
7. **AFTER-014, AFTER-022**: đọc hạn bảo hành, đổi trả và gói. Gói chỉ có dữ liệu khi backlog 4.1 (Duy) xong.
8. **AFTER-008**: dùng `evidenceRevision` và AFTER-014 để Manager quyết định.

## 5. API checklists

### AFTER-001 — POST /api/v1/claims (sửa)

- Status: EXISTING, sửa APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S01
- Purpose: khách hoặc guest gửi yêu cầu hậu mãi cho một nhẫn đã bàn giao.
- Actor: CUSTOMER; guest All-NONE đã xác minh OTP (`X-Guest-Access`)
- Permission: `CLAIM_SUBMIT_OWN`; guest đi qua `@AllowGuest({ verified: true })` như ORDER-001
- Request:
  - Body (giữ nguyên): `requestId`, `orderId`, `ringItemId`, `claimType` (loại khách đề nghị), `issueCategory`, `description`, `discoveredAt?`, `requestedResolution?`, `evidenceNote?`
- Response:
  - Success: 201, như hiện tại (claim summary + `eligibility` preview)
  - Errors:
    - 400: dữ liệu sai.
    - 404: không phải chủ đơn, hoặc nhẫn không thuộc đơn.
    - 409 `ORDER_NOT_HANDED_OVER`: đơn chưa `COMPLETED` hoặc chưa có biên bản đủ đơn.
    - 409 `OPEN_CLAIM_EXISTS`: nhẫn đã có claim đang mở; kèm `claimId`.
    - 503: Commerce không phản hồi.
- Validation and business rules (MF04 §7.3, chốt 2026-12-05):
  1. Đơn `COMPLETED` và có biên bản bàn giao đủ đơn khớp `finalConfirmationId` cùng version từng nhẫn.
     - Bỏ điều kiện chỉ All-NONE nhận tại cửa hàng.
     - Nhận mọi biên bản bàn giao đủ đơn mà Operations có: nhận tại cửa hàng, và giao nhà khi FULFI-012 (backlog 3.7) có.
  2. Nhẫn thuộc đơn; requester là chủ đơn (`ownerIdentityId`).
  3. Không chặn theo hạn bảo hành hoặc đổi trả. Response vẫn trả `eligibility` preview.
  4. Mỗi nhẫn chỉ một claim mở: claim có trạng thái khác `CLOSED`/`REJECTED`/`CANCELLED` thì trả 409.
     - Cách chặn (P6 đã chốt): transaction giữ `pg_advisory_xact_lock` theo khoá `memora:claim-ring:<ringItemId>`, kiểm claim mở rồi mới tạo. Không migration.
     - AFTER-020 dùng cùng khoá.
  5. **Phân loại tự động (P4 đã chốt):**
     - Tạo xong, claim chuyển ngay `SUBMITTED → DECISION_PENDING`, ghi hai event `STATUS_CHANGED`.
     - Event thứ hai có `metadata_json.systemSuggestion` là loại hệ thống gợi ý:
       - còn trong 7 ngày đổi trả và khách chọn `RETURN` → `RETURN`;
       - còn bảo hành → `WARRANTY`;
       - còn lại → `MAINTENANCE`.
     - Đây chỉ là gợi ý, không ghi vào `claim_type`; `claim_type` vẫn là loại khách đề nghị cho tới khi Manager quyết.
  6. Gửi lại cùng `requestId` và cùng nội dung thì trả bản cũ, như hiện tại.
- Tables:
  - Ghi: `after_sales.claims`, `after_sales.claim_events`.
  - Đọc: `fulfillment.handover_records`, `fulfillment.handover_sessions`, và Commerce context qua RPC.
- gRPC method: `SubmitOwnClaim`. Proto thêm reason, contract không đổi.
- Existing code: `apps/operations-service/src/modules/after-sales/claims/application/claim-intake.use-cases.ts` (`submit`), `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts`
- Dependencies: Commerce `getContext` (có sẵn). Biên bản giao nhà phụ thuộc backlog 3.7.

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-002 / AFTER-003 — GET /api/v1/claims, GET /api/v1/claims/:claimId (guest)

- Status: EXISTING, sửa APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S01
- Purpose: khách hoặc guest xem claim của mình.
- Actor: CUSTOMER, guest đã xác minh
- Permission: `CLAIM_SUBMIT_OWN` + `@AllowGuest({ verified: true })`
- Request:
  - Params: `claimId` (AFTER-003).
  - Query: `page`, `limit`, `status?` (AFTER-002), như hiện tại.
- Response:
  - Success: AFTER-003 thêm `evidenceRevision` (số lần thêm bằng chứng) và `processingStatus` (để khách thấy `NEED_MORE_INFO`).
  - Errors: 404 khi không phải chủ claim.
- Validation and business rules: lọc theo `requester_customer_identity_id` của actor. Guest có `customerIdentityId` từ `X-Guest-Access`.
- Tables: Đọc `after_sales.claims`, `after_sales.claim_events`
- gRPC method: `ListOwnClaims`, `GetOwnClaim` (thêm field)
- Existing code: `claim-intake.use-cases.ts` (`listOwn`, `getOwn`)
- Dependencies: AFTER-001

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-004 / AFTER-021 — bằng chứng (ghi chú + ảnh)

- Status: APPROVED (AFTER-004 sửa, AFTER-021 mới)
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S01, AF02
- Purpose: khách hoặc guest gửi thêm mô tả và ảnh cho claim của mình.
- Actor: CUSTOMER, guest đã xác minh
- Permission: `CLAIM_SUBMIT_OWN` + guest
- Request:
  - AFTER-021, body: `requestId`, `contentType` (`image/jpeg`, `image/png`, `image/webp`), `byteSize` (≤ 10 MB đề xuất). Trả URL PUT ký sẵn 300 giây và `uploadId`.
  - AFTER-004, body: `requestId`, `evidenceNote?`, `uploadIds?` (tối đa 5 ảnh mỗi lần, đề xuất). Phải có ít nhất một trong hai.
- Response:
  - Success: AFTER-004 trả `evidenceId`, `createdAt`, `evidenceRevision` mới.
  - Errors:
    - 404.
    - 409 `CLAIM_NOT_OPEN`: claim đã kết thúc.
    - 409 `UPLOAD_MISSING`: file chưa lên storage.
    - 400: file sai loại hoặc quá lớn.
- Validation and business rules:
  - Chỉ claim đang mở.
  - File phải tồn tại trên storage (HEAD) trước khi gắn.
  - Key file theo claim, ví dụ `after-sales/claims/{claimId}/evidence/{uploadId}`; không nhận key từ client.
  - Khách đọc lại ảnh qua URL ký trong AFTER-003.
  - Thêm bằng chứng khi claim đang `NEED_MORE_INFO` thì claim chuyển lại `DECISION_PENDING` (ghi event `STATUS_CHANGED`).
- Tables: Ghi `after_sales.claim_events` (`EVIDENCE_ADDED`, ảnh lưu trong `metadata_json`; P3 đã chốt bucket Operations, jpeg/png/webp ≤ 10 MB, tối đa 5 ảnh mỗi lần)
- gRPC method: `AddOwnClaimEvidence` (thêm `upload_ids`); mới `InitiateClaimEvidenceUpload`
- Existing code: `claim-intake.use-cases.ts` (`addEvidence`), `ObjectStoragePort` của personalization (dùng lại hoặc tách lên shared)
- Dependencies: AFTER-001, P3

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-019 — POST /api/v1/claims/:claimId/cancel

- Status: APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04 §5.3 (`SUBMITTED → CANCELLED`)
- Purpose: khách tự huỷ claim trước khi Manager quyết định.
- Actor: CUSTOMER, guest đã xác minh
- Permission: `CLAIM_SUBMIT_OWN` + guest
- Request: Body `requestId`, `reason?` (≤ 500)
- Response:
  - Success: 200 `{ claimId, status: CANCELLED, cancelledAt }`. Gọi lại khi đã `CANCELLED` thì trả cùng kết quả.
  - Errors: 404; 409 `CLAIM_NOT_CANCELLABLE` khi claim đã `INSPECTION_REQUIRED`, `RESOLUTION_IN_PROGRESS` hoặc đã kết thúc.
- Validation and business rules:
  - Chỉ huỷ được trước khi Manager chấp nhận hoặc từ chối: từ `SUBMITTED`, `TRIAGE_PENDING`, `DECISION_PENDING` hoặc `NEED_MORE_INFO`.
  - Không huỷ khi Store đang giữ nhẫn. Đợt 1 chưa có intake nên chưa xảy ra, nhưng vẫn kiểm `chain_of_custody_events` rỗng.
  - Ghi `cancellation_reason`, `closed_at`, event `STATUS_CHANGED`.
- Tables:
  - Ghi: `after_sales.claims`, `after_sales.claim_events`.
  - Đọc: `after_sales.chain_of_custody_events`.
- gRPC method: mới `CancelOwnClaim`
- Existing code: —
- Dependencies: AFTER-001

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-020 — POST /api/v1/admin/claims

- Status: APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S01, MF04-BR02
- Purpose: nhân viên cửa hàng tạo claim hộ khách tại Store.
- Actor: STORE_STAFF
- Permission: `CLAIM_CREATE_ON_BEHALF` (đã có trong RBAC v1, gán STORE_STAFF)
- Request: Body giống AFTER-001, cộng thêm `customerVerificationNote` (bắt buộc, ≤ 500; nhân viên ghi cách đã xác minh khách, P7 đã chốt)
- Response:
  - Success: 201, như AFTER-001.
  - Errors: như AFTER-001. 403 khi thiếu quyền.
- Validation and business rules:
  - Chạy đúng các kiểm tra của AFTER-001, trừ bước "requester là chủ đơn": người yêu cầu được **lấy từ chủ đơn** trong Commerce context, không nhận từ client.
  - `created_by_user_id` là nhân viên đang đăng nhập.
  - Event ghi actor là nhân viên, kèm ghi chú xác minh.
  - Khách xem claim này qua AFTER-002/003 như claim tự gửi.
- Tables:
  - Ghi: `after_sales.claims`, `after_sales.claim_events`.
  - Đọc: như AFTER-001.
- gRPC method: mới `SubmitClaimOnBehalf`. Có thể dùng chung message với `SubmitOwnClaim`.
- Existing code: dùng lại `ClaimIntakeUseCases.submit`
- Dependencies: AFTER-001

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-007 — POST /api/v1/admin/claims/:claimId/triage (sửa)

- Status: EXISTING, sửa APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S02
- Purpose: phân loại đã tự động (P4). AFTER-007 chỉ còn để nhân viên hoặc Manager **ghi gợi ý loại kèm lý do** cho Manager tham khảo; không bắt buộc.
- Actor: STORE_STAFF, MANAGER
- Permission: `CLAIM_INTAKE` hoặc `CLAIM_DECIDE` (một trong hai)
- Request: Body hiện có (`proposedClaimType`, `reason`) cộng `expectedEvidenceRevision` (bắt buộc)
- Response:
  - Success: như hiện tại.
  - Errors: 409 `EVIDENCE_CHANGED` khi khách vừa thêm bằng chứng sau lúc nhân viên mở.
- Validation and business rules:
  - So `expectedEvidenceRevision` với số event `EVIDENCE_ADDED` hiện tại, trong cùng transaction.
  - Nhận claim ở `DECISION_PENDING` (không đổi trạng thái, chỉ ghi event gợi ý).
  - Claim cũ còn `TRIAGE_PENDING` thì chuyển sang `DECISION_PENDING`.
- Tables: Ghi `after_sales.claims`, `after_sales.claim_events`
- gRPC method: `TriageClaim` (thêm field)
- Existing code: `claim-intake.use-cases.ts` (`triage`)
- Dependencies: AFTER-003 `evidenceRevision`

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-008 — POST /api/v1/admin/claims/:claimId/decisions

- Status: APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S03, AF02, AF03, AF17; BR04, BR05, BR06, BR07
- Purpose: Manager ra quyết định cho claim. Một route cho mọi loại quyết định.
- Actor: MANAGER
- Permission: `CLAIM_DECIDE`
- Request:
  - Body:
    - `requestId`
    - `expectedEvidenceRevision`
    - `decision`:
      - `REQUEST_INFO`: yêu cầu khách bổ sung.
      - `REQUIRE_INSPECTION`: khách mang nhẫn tới kiểm tra.
      - `WARRANTY`, `MAINTENANCE`, `RETURN`: chấp nhận theo nhánh.
      - `REJECT`: từ chối.
    - `reason` (bắt buộc, ≤ 2000)
    - `policyBasis?` (≤ 500)
    - `requiredInfo?` (bắt buộc khi `REQUEST_INFO`)
- Response:
  - Success: 200 `{ claimId, status, processingStatus, claimType, decisionId, decidedAt }`
  - Errors:
    - 404.
    - 409 `EVIDENCE_CHANGED`.
    - 409 `INVALID_CLAIM_TRANSITION`.
    - 409 `RETURN_WINDOW_CLOSED`: `RETURN` sau 7 ngày mà không có lý do bảo hành thất bại, xem quy tắc.
    - 400.
- Validation and business rules:
  - Chỉ nhận claim ở `TRIAGE_PENDING`, `DECISION_PENDING` hoặc `INSPECTION_REQUIRED`. Khi `NEED_MORE_INFO` thì chỉ nhận `REJECT`, nếu khách không bổ sung.
  - Mỗi quyết định ghi một event `MANAGER_DECISION` (`decision_code`, `reason`, `policy_basis`, actor) và đổi trạng thái:

    | Quyết định | Trạng thái | Ghi chú |
    | --- | --- | --- |
    | `REQUEST_INFO` | `NEED_MORE_INFO` (trạng thái mới, P5) | Khách thêm bằng chứng thì về `DECISION_PENDING` |
    | `REQUIRE_INSPECTION` | `INSPECTION_REQUIRED` | Khách mang nhẫn tới; intake ở đợt 3 |
    | `WARRANTY` / `MAINTENANCE` / `RETURN` | `RESOLUTION_IN_PROGRESS`, `claim_type` ghi loại Manager chọn | Loại khách đề nghị giữ trong event submit (BR04, BR05) |
    | `REJECT` | `REJECTED`, trạng thái kết thúc (P8) | Có lý do; trả nhẫn nếu Store đang giữ (AF17, đợt 3) |

  - `WARRANTY` cần hạn bảo hành còn hiệu lực **tại thời điểm gửi claim** (BR06).
  - `RETURN` trong 7 ngày từ bàn giao, hoặc sau 7 ngày khi `policyBasis` ghi bảo hành không khắc phục được (§5.1).
  - Không đặt `maintenance_plan_id` ở đợt 1. Gói chỉ gắn khi dịch vụ được duyệt theo gói, ở đợt 2.
  - Gửi lại cùng `requestId` thì trả kết quả cũ.
- Tables:
  - Ghi: `after_sales.claims`, `after_sales.claim_events`.
  - Đọc: `fulfillment.handover_records` (mốc bàn giao).
- Migration (P5): Operations thêm `NEED_MORE_INFO` vào CHECK `claims.status`. Nếu cần event mới cho gợi ý hoặc huỷ, thêm vào CHECK `claim_events.event_type` trong cùng migration. Chỉ nới CHECK, không đổi dữ liệu.
- gRPC method: mới `DecideClaim`
- Existing code: —
- Dependencies: AFTER-007 (`DECISION_PENDING`), `evidenceRevision`, AFTER-014 (hiển thị quyền lợi)

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

### AFTER-014 — GET /api/v1/claims/:claimId/maintenance-eligibility

- Status: APPROVED
- Domain / Feature / Service: after-sales / claims / Operations
- Main Flow: MF04-S03, S04; §3.2, §4.5, §4.6, §7.2
- Purpose: cho biết nhẫn của claim còn bảo hành, đổi trả và gói tới đâu.
- Actor: chủ claim (CUSTOMER, guest); Manager qua AFTER-022 `GET /api/v1/admin/claims/:claimId/eligibility` (P9 đã chốt)
- Permission: `CLAIM_SUBMIT_OWN` + guest; AFTER-022 dùng `CLAIM_DECIDE`
- Request: Params `claimId`
- Response:
  - Success: 200

    ```
    {
      handedOverAt,
      warranty: { until, coveredAtSubmission },
      directReturn: { until, openAtSubmission },
      plan: null | {
        planCode, status, endsAt,
        currentPeriod: { startsAt, endsAt, used, limit },
        usableAtSubmission
      }
    }
    ```

  - Errors: 404
- Validation and business rules:
  - Mọi mốc tính tại `submitted_at` của claim (BR06).
  - Gói:
    - Lấy `maintenance_plans` theo `ring_item_id`. Chỉ dùng được khi `ACTIVE`, chưa quá `ends_at`, và kỳ 12 tháng hiện tại còn dưới 2 lượt.
    - Lượt đã dùng là số claim `CLOSED` có `maintenance_plan_id` khớp trong kỳ (§7.2, AF20).
    - Chưa có gói thì `plan: null`.
- Tables: Đọc `after_sales.claims`, `after_sales.maintenance_plans`, `fulfillment.handover_records`
- gRPC method: mới `GetClaimEligibility`
- Existing code: `eligibilityPreview` trong `claim-intake.use-cases.ts` (tính hạn bảo hành, đổi trả). Mở rộng từ hàm này.
- Dependencies: backlog 4.1 (Duy) kích hoạt gói. Trước khi có, `plan` luôn null.

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [x] Checks recorded with PASS/FAIL/NOT RUN

## 6. Acceptance criteria and test cases

### AFTER-001

- [ ] Đơn FP/SW nhận tại cửa hàng đã bàn giao đủ thì gửi được (khi 3.5 có dữ liệu)
- [x] Đơn chưa `COMPLETED` hoặc chưa có biên bản đủ đơn thì 409 `ORDER_NOT_HANDED_OVER`
- [x] Nhẫn đã có claim mở thì 409 `OPEN_CLAIM_EXISTS` kèm `claimId`; claim cũ đã `CLOSED`/`REJECTED`/`CANCELLED` thì gửi được
- [ ] Hai request đồng thời cho cùng nhẫn chỉ tạo một claim
- [ ] Guest đã OTP gửi được cho đơn All-NONE của mình; guest khác hoặc chưa OTP bị từ chối
- [x] Quá 12 tháng hoặc chọn RETURN sau 7 ngày vẫn gửi được, kèm `eligibility`
- [x] Người khác chủ đơn nhận 404
- [x] Claim mới vào thẳng `DECISION_PENDING`, có event gợi ý loại; `claim_type` vẫn là loại khách chọn

### AFTER-002 / AFTER-003

- [ ] Guest chỉ thấy claim của danh tính mình; AFTER-003 có `evidenceRevision`, `requiredInfo` khi `NEED_MORE_INFO` (không dùng `processingStatus`, vì `NEED_MORE_INFO` đã là status)

### AFTER-004 / AFTER-021

- [x] Ảnh đúng loại và kích thước thì gắn được; file chưa tải lên thì 409; claim đã kết thúc thì 409
- [x] Thêm bằng chứng khi `NEED_MORE_INFO` thì claim quay lại hàng chờ; `evidenceRevision` tăng

### AFTER-019

- [x] Huỷ từ `SUBMITTED`/`TRIAGE_PENDING` được; gọi lại trả cùng kết quả; sau khi Manager đã quyết định thì 409

### AFTER-020

- [x] Nhân viên có quyền tạo được; người yêu cầu là chủ đơn, người tạo là nhân viên; thiếu quyền thì 403; thiếu ghi chú xác minh thì 400

### AFTER-007

- [x] `expectedEvidenceRevision` lệch thì 409 `EVIDENCE_CHANGED`

### AFTER-008

- [x] Mỗi loại quyết định cho đúng trạng thái và ghi event `MANAGER_DECISION` có lý do
- [x] `WARRANTY` khi quá hạn bảo hành tại thời điểm gửi thì 409; `RETURN` sau 7 ngày không có căn cứ thì 409
- [x] Quyết định trên claim đã kết thúc thì 409 `INVALID_CLAIM_TRANSITION`; lặp `requestId` trả kết quả cũ
- [ ] Không phải Manager thì 403

### AFTER-014

- [ ] Chưa có gói thì `plan: null`; có gói `ACTIVE` còn lượt thì `usableAtSubmission=true`; đã dùng 2 lượt trong kỳ thì false
- [ ] Không phải chủ claim thì 404

### AFTER-022

- [ ] Manager có `CLAIM_DECIDE` đọc được quyền lợi của mọi claim; thiếu quyền thì 403; claim không tồn tại thì 404

## 7. Pending decisions

Tất cả đã chốt trong chat ngày 2026-12-05:

- [x] **P1:** nhánh `origin/DuyPQ` (`bc3e05b`) không có thay đổi after-sales hay plan hậu mãi nào. Kiệt làm đợt 1; báo Duy để tránh trùng nếu Duy có code chưa push.
- [x] **P2:** AFTER-019 huỷ claim, AFTER-020 nhân viên tạo hộ, AFTER-021 khởi tạo upload ảnh, AFTER-022 Manager đọc quyền lợi.
- [x] **P3:** ảnh lưu ở bucket Operations, đường dẫn file ghi trong `claim_events.metadata_json` (`EVIDENCE_ADDED`). jpeg/png/webp, ≤ 10 MB, tối đa 5 ảnh mỗi lần.
- [x] **P4:** phân loại tự động. Claim vào thẳng `DECISION_PENDING` kèm gợi ý loại do hệ thống tính; AFTER-007 thành ghi gợi ý tuỳ chọn (`CLAIM_INTAKE` hoặc `CLAIM_DECIDE`). Đã ghi vào MF04 §7.3 vì khác requirement S02.
- [x] **P5:** thêm `NEED_MORE_INFO` vào CHECK `claims.status` bằng migration Operations.
- [x] **P6:** advisory lock theo `ring_item_id`, không migration.
- [x] **P7:** AFTER-020 bắt buộc `customerVerificationNote`, ghi vào event.
- [x] **P8:** `REJECTED` và `CANCELLED` là trạng thái kết thúc, không chuyển `CLOSED`.
- [x] **P9:** thêm AFTER-022 `GET /api/v1/admin/claims/:claimId/eligibility` (`CLAIM_DECIDE`).
- [x] **P10:** `claimType` giữ bắt buộc, là loại khách đề nghị; Manager ghi loại cuối ở AFTER-008.
- [ ] **P11 (theo dõi, không chặn):** giao nhà (3.7), FP/SW tại cửa hàng (3.5), kích hoạt gói (4.1) do Duy làm; đợt 1 chạy được ngay với đơn All-NONE nhận tại cửa hàng.

## 8. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-05 | AFTER-001 | Implemented on branch feat/after-sales-claims-phase1 (PART A), not merged. Any full-order handover proof, advisory lock per ring, `OPEN_CLAIM_EXISTS:<claimId>`, auto triage to `DECISION_PENDING`, verified guest | tsc, eslint, jest, proto:check, boundaries, guardrails PASS; specs `claim-intake.use-cases.spec.ts`, `prisma-claim-intake.repository.spec.ts`, `claim-policy.spec.ts`. No live DB or Commerce |
| 2026-12-05 | AFTER-002 | Implemented (PART A): verified guest via `ClaimOwnerAccessService` | same checks; `claim-owner-access.service.spec.ts` |
| 2026-12-05 | AFTER-003 | Implemented (PART A): `evidenceRevision`, photo presigned GET 300 s, `no-store`, guest. `processingStatus` left to PART B (needs `NEED_MORE_INFO`) | same checks |
| 2026-12-05 | AFTER-004 | Implemented (PART A): `uploadIds` (max 5, HEAD checked), `evidenceNote` optional, `CLAIM_NOT_OPEN`, `UPLOAD_MISSING`, returns `evidenceRevision`, guest. `NEED_MORE_INFO` back to `DECISION_PENDING` left to PART B | same checks |
| 2026-12-05 | AFTER-021 | Implemented (PART A): `InitiateClaimEvidenceUpload`, server-built key, no new table | same checks; no live storage |
| 2026-12-05 | AFTER-019 | Implemented (PART A): `CancelOwnClaim`, `CLAIM_NOT_CANCELLABLE`, idempotent | same checks |
| 2026-12-05 | AFTER-020 | Implemented (PART A): `SubmitClaimOnBehalf`, shares the AFTER-001 use case and lock | same checks |
| 2026-12-05 | AFTER-005 | PART B: default queue = SUBMITTED, TRIAGE_PENDING, DECISION_PENDING, INSPECTION_REQUIRED, NEED_MORE_INFO; items carry `evidenceRevision`. Permission rule unchanged (CLAIM_INTAKE or CLAIM_DECIDE) | tsc, eslint, jest, proto:check, boundaries, guardrails PASS; `prisma validate` PASS (dummy URL). No live DB |
| 2026-12-05 | AFTER-007 | PART B: optional suggestion, CLAIM_INTAKE or CLAIM_DECIDE, required `expectedEvidenceRevision`, `EVIDENCE_CHANGED`; suggestion stored as MANAGER_DECISION `TYPE_SUGGESTION`; legacy SUBMITTED/TRIAGE_PENDING moves to DECISION_PENDING | same; `prisma-claim-decision.repository.spec.ts` |
| 2026-12-05 | AFTER-004 | PART B: evidence while NEED_MORE_INFO moves the claim to DECISION_PENDING (STATUS_CHANGED) in the same transaction | same |
| 2026-12-05 | AFTER-003 | PART B: `requiredInfo` shown while NEED_MORE_INFO; no `processingStatus` (status is enough) | same |
| 2026-12-05 | AFTER-019 | PART B: NEED_MORE_INFO is now cancellable | `claim-decision-policy.spec.ts` |
| 2026-12-05 | AFTER-008 | PART B implemented, not merged. `DecideClaim`, migration `20261205120000_after_sales_claim_need_more_info` written, NOT applied | same; specs `claim-decision.use-case.spec.ts`, `claim-decision-policy.spec.ts` |
| 2026-12-05 | AFTER-014 | PART B implemented, not merged. `GetClaimEligibility` owner scope | `claim-eligibility.use-case.spec.ts`; plan data untested against a DB |
| 2026-12-05 | AFTER-022 | PART B implemented, not merged. Same RPC with `adminScope`, CLAIM_DECIDE | same |
| 2026-12-05 | Tất cả | Review đạt (Kiệt). tsc, eslint, jest 234 pass (spec mới chạy xong đã xoá), proto, boundaries, guardrails, prisma validate PASS. Chưa merge, migration chưa chạy | review trong worktree |
| 2026-12-05 | Tất cả | Merge dev `cd0093a`; migration `20261205120000_after_sales_claim_need_more_info` đã áp lên DB server (`prisma:operations:migrate:deploy`). Chưa deploy | migrate status: up to date |
| 2026-12-06 | AFTER-006, AFTER-008, AFTER-009 | Gộp một hợp đồng MF04 (Kiệt và Duy đồng ý): ba route chỉ nhận hợp đồng của Duy (`RecordClaimDecision`, `ReceiveClaimRing`, `RecordClaimCustodyEvent` với `action`). Xoá nhánh đoán body, DTO, RPC `DecideClaim`, `RecordClaimIntake`, use case, repo, proto và kiểu hợp đồng cũ. Intake bỏ multipart, dùng `uploadIds` đã HEAD-verify (ảnh từ `POST /admin/claims/:claimId/evidence/uploads`; staff thêm `application/pdf` cho chứng từ đồng ý). Intake `RETURN` đặt `processingStatus` `RETURN_RECEIVED` (trước là `REFUND_AUTHORIZED`, làm AFTER-023 không chạy được); `evidence_asset_id` là upload đầu tiên | `npm run verify` |
