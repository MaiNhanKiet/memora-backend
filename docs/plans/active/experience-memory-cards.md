# Experience Service — Memory Cards & Digital Memories API Plan

## 1. Metadata

- Branch: `DuyPQ`
- Domain: `memory`
- Service: `experience-service` (Gateway HTTP → Experience gRPC)
- Feature: Memory Cards, PIN Protection, Memory Contents (Media/Text), Access Grants & Shared Access Sessions
- Plan status: `COMPLETED`
- Updated: 2026-11-18
- Source references:
  - `docs/duypq/MEMORA_API_MASTER_SPECIFICATION_v1.0_AGENT.md` (Rows 206–219, `MEMOR-001` .. `MEMOR-014`)
  - `db/MEMORA_BM04_PostgreSQL_74_tables.sql` (schema `memory`, tables `memory_cards`, `memory_contents`, `access_grants`)
  - `apps/experience-service/prisma/schema.prisma`

---

## 2. Scope and References

### 2.1 In Scope
- Toàn bộ 14 API thuộc domain `memory` (`MEMOR-001` đến `MEMOR-014`):
  1. **Thẻ Ký ức (Memory Cards):**
     - `MEMOR-001`: Xem danh sách Memory Cards mà người dùng sở hữu (`GET /api/v1/memory/cards`).
     - `MEMOR-002`: Xem thông tin chi tiết một Memory Card (`GET /api/v1/memory/cards/:cardId`).
     - `MEMOR-003`: Kích hoạt thẻ sau khi khách nhận nhẫn (`POST /api/v1/memory/cards/:cardId/activate`).
  2. **Bảo mật thẻ bằng mã PIN (PIN Protection):**
     - `MEMOR-004`: Thiết lập mã PIN lần đầu cho thẻ (`POST /api/v1/memory/cards/:cardId/pin`).
     - `MEMOR-005`: Đổi mã PIN (`PUT /api/v1/memory/cards/:cardId/pin`).
     - `MEMOR-006`: Reset mã PIN bằng chữ ký xác thực (`POST /api/v1/memory/cards/:cardId/pin/reset`).
  3. **Nội dung Ký ức số (Memory Contents):**
     - `MEMOR-007`: Xem danh sách nội dung kỷ niệm (ảnh, video, văn bản, layout) (`GET /api/v1/memory/cards/:cardId/contents`).
     - `MEMOR-008`: Thêm mới hoặc cập nhật nội dung kỷ niệm (`PUT /api/v1/memory/cards/:cardId/contents`).
     - `MEMOR-009`: Khởi tạo presigned URL upload media lên Object Storage (`POST /api/v1/memory/cards/:cardId/media/initiate`).
  4. **Chia sẻ quyền truy cập cho người thân (Access Grants & Web Sessions):**
     - `MEMOR-010`: Mời người thân/bạn bè cùng truy cập thẻ (`POST /api/v1/memory/cards/:cardId/grants`).
     - `MEMOR-011`: Xem danh sách các lời mời và quyền đã cấp (`GET /api/v1/memory/cards/:cardId/grants`).
     - `MEMOR-012`: Thu hồi quyền truy cập (`DELETE /api/v1/memory/cards/:cardId/grants/:grantId`).
     - `MEMOR-013`: Người được mời đổi invitation token lấy phiên truy cập (`POST /api/v1/memory/invitations/redeem`).
     - `MEMOR-014`: Xem nội dung Memory qua Web Session (không cần tạo tài khoản) (`GET /api/v1/memory/access/:accessSessionId`).

### 2.2 Out of Scope
- Domain `platform` (Notifications, AI conversations, LightRAG, Evidence assets, Audit logs, System configurations) sẽ được lập kế hoạch trong giai đoạn sau.
- Vật lý NFC chip trên nhẫn hoặc phần cứng đọc thẻ (Mobile App WebAR / NFC reader thuộc về frontend client).

---

## 3. Database Constraints & Schema Rules

Dựa trên baseline PostgreSQL schema `memory`:

```sql
-- 1. memory.memory_cards
ALTER TABLE memory.memory_cards ADD CONSTRAINT memory_memory_cards_a875f08b_ck 
  CHECK (status IN ('PENDING', 'ACTIVE', 'DISABLED', 'DELETED'));
ALTER TABLE memory.memory_cards ADD CONSTRAINT memory_memory_cards_e5c0cf0c_ck 
  CHECK (pin_failed_attempts >= 0);
CREATE UNIQUE INDEX memory_memory_cards_ring_item_id_13e03f7_uq 
  ON memory.memory_cards (ring_item_id);

-- 2. memory.memory_contents
ALTER TABLE memory.memory_contents ADD CONSTRAINT memory_memory_contents_e7c67353_ck 
  CHECK (content_type IN ('TEXT', 'IMAGE', 'AUDIO', 'VIDEO'));
ALTER TABLE memory.memory_contents ADD CONSTRAINT memory_memory_contents_cfdbf519_ck 
  CHECK ((content_type='TEXT' AND text_content IS NOT NULL AND btrim(text_content)<>'') 
      OR (content_type<>'TEXT' AND asset_key IS NOT NULL));
ALTER TABLE memory.memory_contents ADD CONSTRAINT memory_memory_contents_82de98d3_ck 
  CHECK (sort_order >= 0);
ALTER TABLE memory.memory_contents ADD CONSTRAINT memory_memory_contents_fa8d4372_ck 
  CHECK (status IN ('ACTIVE', 'HIDDEN', 'DELETED'));

-- 3. memory.access_grants
ALTER TABLE memory.access_grants ADD CONSTRAINT memory_access_grants_b06aab3c_ck 
  CHECK (status IN ('PENDING', 'ACTIVE', 'REVOKED', 'EXPIRED'));
```

---

## 4. Danh sách API chi tiết (14 APIs)

### [MEMOR-001] GET /api/v1/memory/cards
- **Chức năng:** Khách hàng xem danh sách Memory Cards mà mình sở hữu.
- **Actor:** `Customer` (JWT qua Gateway, lấy `customerIdentityId` từ `toVerifiedActor`).
- **Input:** Query pagination (page, limit).
- **Output:** Danh sách thẻ kèm trạng thái (`PENDING`, `ACTIVE`, `DISABLED`), cờ `hasPin` (boolean), số lần thử PIN sai, ngày kích hoạt.
- **gRPC Method:** `MemoryService.ListMyCards(ListMyCardsRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-002] GET /api/v1/memory/cards/:cardId
- **Chức năng:** Xem thông tin chi tiết một thẻ ký ức.
- **Actor:** `Customer` (Chủ sở hữu hoặc người được cấp quyền `access_grants`).
- **Input:** `cardId` (UUID v4).
- **Output:** Chi tiết card, `ringItemId`, trạng thái, `isOwner`, `isLocked`, ngày tạo.
- **gRPC Method:** `MemoryService.GetCardDetail(GetCardDetailRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-003] POST /api/v1/memory/cards/:cardId/activate
- **Chức năng:** Kích hoạt thẻ sau khi khách hàng đã nhận bàn giao nhẫn thành công (Order `DELIVERED`).
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `cardId` (UUID v4), body tuỳ chọn `{ initialPin?: string }`.
- **Quy tắc:** Thẻ chuyển từ `PENDING` sang `ACTIVE`. Gán `activated_at = NOW()`.
- **gRPC Method:** `MemoryService.ActivateCard(ActivateCardRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-004] POST /api/v1/memory/cards/:cardId/pin
- **Chức năng:** Thiết lập mã PIN lần đầu (4-6 chữ số) cho thẻ ký ức.
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `{ pin: string }` (4–6 ký tự số).
- **Quy tắc:** Băm bằng `hash-wasm` (Argon2id hoặc PBKDF2/bcrypt) lưu vào `pin_hash`. Chỉ áp dụng khi `pin_hash IS NULL`.
- **gRPC Method:** `MemoryService.SetupPin(SetupPinRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-005] PUT /api/v1/memory/cards/:cardId/pin
- **Chức năng:** Đổi mã PIN thẻ.
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `{ currentPin: string, newPin: string }`.
- **Quy tắc:** Xác minh `currentPin` khớp `pin_hash`. Cập nhật `pin_updated_at = NOW()`, reset `pin_failed_attempts = 0`.
- **gRPC Method:** `MemoryService.ChangePin(ChangePinRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-006] POST /api/v1/memory/cards/:cardId/pin/reset
- **Chức năng:** Mở khóa hoặc Reset PIN khi quên mã (dành cho chủ sở hữu).
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `{ newPin: string, verificationCode: string }`.
- **Quy tắc:** Xác minh danh tính chủ sở hữu (OTP qua email chủ sở hữu), reset số lần nhập sai `pin_failed_attempts = 0`, gỡ `pin_locked_until = NULL`.
- **gRPC Method:** `MemoryService.ResetPin(ResetPinRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-007] GET /api/v1/memory/cards/:cardId/contents
- **Chức năng:** Xem nội dung Ký ức số (hình ảnh, video, văn bản kỷ niệm).
- **Actor:** Chủ sở hữu hoặc người được cấp quyền (yêu cầu gửi kèm `pin` hoặc `accessSessionToken` hợp lệ).
- **Input:** Header/Body/Query `{ pin?: string }`.
- **Quy tắc:** Nếu thẻ có PIN, phải xác thực PIN đúng; nếu sai tăng `pin_failed_attempts` (khóa 15 phút nếu sai quá 5 lần). Trả về danh sách `memory_contents` sắp xếp theo `sort_order`.
- **gRPC Method:** `MemoryService.ListCardContents(ListCardContentsRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-008] PUT /api/v1/memory/cards/:cardId/contents
- **Chức năng:** Tạo mới hoặc cập nhật một mục kỷ niệm (Text, Image, Video, Audio).
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `{ items: Array<{ id?: string, contentType: 'TEXT'|'IMAGE'|'VIDEO'|'AUDIO', title?: string, textContent?: string, assetKey?: string, sortOrder?: number }> }`.
- **Quy tắc:** Đảm bảo toàn vẹn check constraint (`TEXT` phải có `text_content`, loại khác phải có `asset_key`).
- **gRPC Method:** `MemoryService.UpdateCardContents(UpdateCardContentsRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-009] POST /api/v1/memory/cards/:cardId/media/initiate
- **Chức năng:** Khởi tạo presigned URL để client tải trực tiếp hình ảnh/video kỷ niệm lên Object Storage (S3/MinIO).
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `{ fileName: string, contentType: string, fileSize: number }`.
- **Output:** `{ uploadUrl: string, assetKey: string, expiresAt: string }`.
- **gRPC Method:** `MemoryService.InitiateMediaUpload(InitiateMediaUploadRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-010] POST /api/v1/memory/cards/:cardId/grants
- **Chức năng:** Mời người thân/bạn bè truy cập Memory Card qua Email.
- **Actor:** `Customer` (Chủ sở hữu).
- **Input:** `{ granteeEmail: string, ttlDays?: number }`.
- **Output:** Tạo bản ghi `access_grants` trạng thái `PENDING`, sinh mã `invitationToken` ngẫu nhiên bảo mật (HMAC/SHA256).
- **gRPC Method:** `MemoryService.CreateAccessGrant(CreateAccessGrantRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-011] GET /api/v1/memory/cards/:cardId/grants
- **Chức năng:** Xem danh sách người đã được chia sẻ quyền truy cập.
- **Actor:** `Customer` (Chủ sở hữu).
- **Output:** Danh sách các email, trạng thái (`PENDING`, `ACTIVE`, `REVOKED`), ngày mời, ngày hết hạn.
- **gRPC Method:** `MemoryService.ListAccessGrants(ListAccessGrantsRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-012] DELETE /api/v1/memory/cards/:cardId/grants/:grantId
- **Chức năng:** Thu hồi quyền truy cập của một người.
- **Actor:** `Customer` (Chủ sở hữu).
- **Quy tắc:** Cập nhật trạng thái `REVOKED`, gán `revoked_at = NOW()`, `revoked_by_user_id`.
- **gRPC Method:** `MemoryService.RevokeAccessGrant(RevokeAccessGrantRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-013] POST /api/v1/memory/invitations/redeem
- **Chức năng:** Người nhận thư mời đổi `invitationToken` lấy phiên truy cập Web (`accessSessionId`).
- **Actor:** Khách vãng lai / Người nhận thư mời (Public hoặc Verified Guest).
- **Input:** `{ invitationToken: string }`.
- **Quy tắc:** Kiểm tra token hợp lệ, chưa hết hạn, cập nhật `access_grants` sang `ACTIVE`. Trả về `accessSessionId` kèm TTL.
- **gRPC Method:** `MemoryService.RedeemInvitation(RedeemInvitationRequest)`
- **Trạng thái:** `PROPOSED`

### [MEMOR-014] GET /api/v1/memory/access/:accessSessionId
- **Chức năng:** Xem nội dung Ký ức số thông qua phiên Web Session (không bắt buộc có tài khoản MEMORA).
- **Actor:** Khách có phiên web session hợp lệ (Public / Guest).
- **Input:** Header/Param `{ accessSessionId: string, pin?: string }`.
- **Quy tắc:** Nếu thẻ có PIN thì phải cung cấp PIN đúng; trả về nội dung `memory_contents` đã được làm sạch (sanitized).
- **gRPC Method:** `MemoryService.GetMemoryBySession(GetMemoryBySessionRequest)`
- **Trạng thái:** `PROPOSED`

---

## 5. Danh mục File dự kiến tạo và chỉnh sửa

### 5.1 Protobuf & Contracts
- Tạo mới: `proto/experience/v1/memory.proto`
- Tạo mới: `libs/contracts/src/experience/memory.grpc.ts`
- Cập nhật: `libs/contracts/src/index.ts` (export experience contracts)

### 5.2 API Gateway (`apps/api-gateway/src/modules/memory/`)
- Cấu trúc phân lớp:
  - `clients/`: `memory-grpc.client.ts`
  - `cards/`:
    - `controllers/memory-cards.controller.ts`
    - `dto/memory-card.dto.ts`
    - `docs/memory-cards.swagger.ts`
    - `mappers/memory-cards.mapper.ts`
  - `contents/`:
    - `controllers/memory-contents.controller.ts`
    - `dto/memory-content.dto.ts`
    - `docs/memory-contents.swagger.ts`
    - `mappers/memory-contents.mapper.ts`
  - `grants/`:
    - `controllers/memory-grants.controller.ts`
    - `dto/memory-grant.dto.ts`
    - `docs/memory-grants.swagger.ts`
    - `mappers/memory-grants.mapper.ts`
  - `memory.module.ts`: Khai báo và import vào `app.module.ts`.

### 5.3 Experience Service (`apps/experience-service/src/modules/memory/`)
- Tuân thủ nghiêm ngặt `Domain -> Feature -> Layer`:
  - `cards/`:
    - `presentation/memory-card.grpc.controller.ts` (kèm `ExperienceInternalGrpcAuthGuard`)
    - `application/memory-card.service.ts`
    - `infrastructure/memory-card.repository.ts`
  - `contents/`:
    - `presentation/memory-content.grpc.controller.ts`
    - `application/memory-content.service.ts`
    - `infrastructure/memory-content.repository.ts`
  - `grants/`:
    - `presentation/memory-grant.grpc.controller.ts`
    - `application/memory-grant.service.ts`
    - `infrastructure/memory-grant.repository.ts`
- Cập nhật:
  - `apps/experience-service/src/modules/memory/memory.module.ts`
  - `apps/experience-service/src/grpc/experience-grpc.registry.ts` (đăng ký `proto/experience/v1/memory.proto`)

---

## 6. Quyết định Kỹ thuật (Technical Decisions)

1. **Thuật toán Băm mã PIN (`pin_hash`):**
   - Sử dụng thư viện `hash-wasm` (đã có sẵn trong `package.json` của repo) với thuật toán **Argon2id** (hoặc `bcrypt` salt rounds 10), đảm bảo mã PIN 4-6 số không thể bị brute-force ngay cả khi database bị dump.
2. **Cơ chế chống Brute-force mã PIN:**
   - Mỗi lần xác thực sai: `pin_failed_attempts += 1`.
   - Nếu `pin_failed_attempts >= 5`: gán `pin_locked_until = NOW() + INTERVAL '15 minutes'`.
   - Nếu nhập đúng: reset `pin_failed_attempts = 0`.
3. **Mã Invitation Token (`invitation_token_hash`):**
   - Client nhận link mời có token ngẫu nhiên dạng `hex` 64 ký tự (tạo bằng `crypto.randomBytes(32)`).
   - Trong database chỉ lưu hash SHA-256 của token (`invitation_token_hash`), chống lộ token khi đọc trộm database.
4. **Presigned Upload Media:**
   - Hỗ trợ định dạng ảnh/video/audio (JPEG, PNG, MP4, MP3). Key lưu trữ chuẩn: `memories/${cardId}/${contentId}/${timestamp}.${ext}`.

---

## 7. Kế hoạch triển khai tuần tự theo từng Slice (Implementation Checklist)

- [x] **Slice 1:** Proto & Contracts definition (`proto/experience/v1/memory.proto` & `libs/contracts/src/experience/memory.grpc.ts`).
- [x] **Slice 2:** Memory Cards Management (`MEMOR-001`, `MEMOR-002`, `MEMOR-003`).
- [x] **Slice 3:** PIN Protection & Security (`MEMOR-004`, `MEMOR-005`, `MEMOR-006`).
- [x] **Slice 4:** Memory Contents & Media Upload (`MEMOR-007`, `MEMOR-008`, `MEMOR-009`).
- [x] **Slice 5:** Sharing, Access Grants & Web Session Access (`MEMOR-010`, `MEMOR-011`, `MEMOR-012`, `MEMOR-013`, `MEMOR-014`).
- [x] **Slice 6:** Verification & End-to-End manual testing report.

## 8. P0 · Bảo mật Memory PIN sau bàn giao

- **Nhánh** `DuyPQ`, baseline sau merge `f88a76a`. **Trạng thái** `AWAITING_APPROVAL`, cập nhật 05/12/2026. Các dấu hoàn thành ở mục 7 ghi nhận bản API ban đầu.
- **Phạm vi** `MF03-S10`, `MF03-BR33–35`, backlog BE–FE `0.1–0.3`. Experience sở hữu thẻ, PIN và quyền mở nội dung. IAM sở hữu xác minh email và OTP. Gateway giữ hợp đồng HTTP cho Web/Mobile. [Main Flow](../../requirements/MF03.md#L747) · [Backlog mới](fe-review-be-backlog.md#L62) · [Checklist Leader](../../duypq/BE_CHECKLIST_REVIEW.md#L430)
- **Nguồn hợp đồng** [API Master](../../duypq/MEMORA_API_MASTER_SPECIFICATION_v1.0_AGENT.md#L405) · [API checklist MF03](../../api/main-flow-api-checklist.md#L455) · [Plan tổng, lựa chọn 3A](mf01-mf03-completion.md#L515) · [Ranh giới service](../../architecture/memora-backend-4-service.md#L13) · [Quyền IAM hiện hành](../../architecture/iam-permission-matrix.md#L115)
- **Các mục theo dõi riêng** tự kích hoạt sau bàn giao (`4.2`), OTP người nhận khi đổi lời mời và email mời (`4.14`), chỉnh sửa nội dung sau P1 (`4.15`), TTL link media (`4.16`) và WebAR. Quyền đã chia sẻ dùng chính sách hiện hành, tồn tại tới lúc chủ thẻ thu hồi. Hạn nhận lời mời và hạn mở khóa PIN là hai mốc riêng. [Backlog Memory](fe-review-be-backlog.md#L144)

### 8.1. Hiện trạng xác minh trên code

- Đặt PIN, đổi PIN và reset đã có API. Experience đang kiểm chủ thẻ. Đặt/đổi PIN và phát lời mời còn thiếu điều kiện `ACTIVE`. Reset hiện chỉ nhận `newPin`. Hai API đọc nội dung còn dùng `?pin=` và kiểm PIN khi thẻ có PIN. [Gateway PIN](../../../apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts#L110) · [Reset DTO](../../../apps/api-gateway/src/modules/memory/cards/dto/memory-card.dto.ts#L83) · [Nội dung của chủ thẻ](../../../apps/api-gateway/src/modules/memory/contents/controllers/memory-contents.controller.ts#L38) · [Nội dung theo phiên chia sẻ](../../../apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts#L113)
- Quyền nhận lời mời đang đổi thành phiên chia sẻ bằng `MEMOR-013`. `MEMOR-014` tra phiên theo hash và đọc trạng thái grant. Repository giữ `invite_expires_at` và `revoked_at` riêng. Dùng grant hiện có để kiểm quyền ở mỗi lần mở khóa và xem nội dung. [Code chia sẻ](../../../apps/experience-service/src/modules/memory/grants/application/memory-grant.use-cases.ts#L205) · [Schema](../../../apps/experience-service/prisma/schema.prisma#L17)
- Danh mục IAM có `MEMORY_MANAGE_OWN`, `MEMORY_SHARE_OWN` và `MEMORY_REVOKE_SHARE_OWN`. API Memory hiện xác thực tài khoản ở Gateway và kiểm sở hữu tại Experience. Hai API đọc/cấp phiên cho người được mời dùng bằng chứng phiên chia sẻ hiện hành. Riêng API Master cũ còn ghi quyền đề xuất và các field reset khác runtime. Giữ phạm vi phân quyền hiện hành theo quyết định BE–FE, cập nhật contract sau duyệt. [Ma trận quyền](../../architecture/iam-permission-matrix.md#L115) · [MF01 quyết định quyền](../../requirements/MF01.md#L311)

### 8.2. Inventory HTTP và trình tự

Tất cả đường dẫn dưới đây có prefix `/api/v1`. Các route ghi `PROPOSED` cần duyệt tên và payload trước khi triển khai. `EXISTING` mô tả route đã có, thay đổi nghiệp vụ ghi trong từng dòng.

| API hoặc thao tác | HTTP và trạng thái | Quyền hoặc bằng chứng | Request → phần `data` và lỗi | RPC Experience, dữ liệu |
|---|---|---|---|---|
| `MEMOR-004` · Đặt PIN | `POST /memory/cards/{cardId}/pin` · EXISTING | Chủ thẻ, tài khoản đăng nhập | `{pin}` → response hiện có. Thẻ chưa `ACTIVE` hoặc đã có PIN trả `409`. | `SetupPin` · `memory_cards` |
| `MEMOR-005` · Đổi PIN | `PUT /memory/cards/{cardId}/pin` · EXISTING | Chủ thẻ, tài khoản đăng nhập và PIN hiện tại đúng | `{oldPin,newPin}` → response hiện có. Thẻ chưa `ACTIVE` trả `409`. Sai PIN và khóa PIN dùng policy hiện hành. | `ChangePin` · `memory_cards` |
| `MEMOR-010` · Phát lời mời | `POST /memory/cards/{cardId}/grants` · EXISTING | Chủ thẻ, tài khoản đăng nhập | Body và response lời mời hiện có. Thẻ chưa `ACTIVE` trả `409`. | `CreateAccessGrant` · `memory_cards`, `access_grants` |
| Xin OTP đặt lại PIN | `POST /memory/cards/{cardId}/pin/reset/challenge` · PROPOSED | Chủ thẻ, tài khoản đăng nhập, thẻ `ACTIVE` đã đặt PIN | Body rỗng → HTTP `202` và `{challengeId,expiresInSeconds,retryAfterSeconds,maskedEmail}`. `409` nếu trạng thái thẻ hoặc email chưa đủ điều kiện, `429` khi gửi quá hạn mức, `503` nếu IAM, Redis hoặc email tạm lỗi. | `RequestPinResetChallenge` → IAM `IssueMemoryPinResetChallenge` · đọc `memory_cards`, IAM Redis |
| `MEMOR-006` · Đặt lại PIN | `POST /memory/cards/{cardId}/pin/reset` · EXISTING | Chủ thẻ, tài khoản đăng nhập, OTP đã cấp đúng thẻ | `{challengeId,otp,newPin}` → response reset hiện có. `400` với payload sai dạng, `401` với OTP sai/hết hạn/đã dùng, `409` khi thẻ hoặc PIN đã đổi trong lúc xác minh, `429` với giới hạn thử. | `ResetPin` → IAM `ConsumeMemoryPinResetChallenge` · `memory_cards`, IAM Redis |
| Chủ thẻ mở khóa | `POST /memory/cards/{cardId}/contents/unlock` · PROPOSED | Chủ thẻ, tài khoản đăng nhập, thẻ `ACTIVE`, PIN đúng | `{pin}` → HTTP `200` và `{unlockToken,expiresInSeconds}`. Thẻ sai chủ hoặc PIN sai bị chặn theo quyền/policy hiện hành, thẻ chưa `ACTIVE` trả `409`. | `UnlockCardContents` · `memory_cards`, kho phiên ngắn hạn |
| Người được mời mở khóa | `POST /memory/access/{accessSessionId}/unlock` · PROPOSED | Phiên chia sẻ hợp lệ, grant và thẻ `ACTIVE`, PIN đúng | `{pin}` → HTTP `200` và `{unlockToken,expiresInSeconds}`. Phiên/grant bị thu hồi hoặc sai bị từ chối. Áp dụng policy PIN hiện hành. | `UnlockMemoryBySession` · `access_grants`, `memory_cards`, kho phiên ngắn hạn |
| `MEMOR-007` · Chủ thẻ xem | `GET /memory/cards/{cardId}/contents` · EXISTING | Chủ thẻ, tài khoản đăng nhập, `X-Memory-Unlock` nếu thẻ có PIN | Giữ response nội dung. Bỏ query `pin`. Bằng chứng mở khóa bắt buộc mà thiếu, sai hoặc hết hạn trả `403` với mã để FE mở màn hình nhập PIN. | `ListCardContents` · `memory_cards`, `memory_contents`, kho phiên ngắn hạn |
| `MEMOR-014` · Người được mời xem | `GET /memory/access/{accessSessionId}` · EXISTING | Phiên chia sẻ hiện hành, grant và thẻ `ACTIVE`, `X-Memory-Unlock` nếu có PIN | Giữ response nội dung. Bỏ query `pin`. Trả lỗi quyền riêng với grant đã thu hồi và phiên mở khóa đã hết hạn. | `GetMemoryBySession` · `access_grants`, `memory_cards`, `memory_contents`, kho phiên ngắn hạn |

`MEMOR-012` thu hồi và `MEMOR-013` nhận lời mời là phụ thuộc hiện có. Đợt này giữ luồng nhận lời mời hiện hành và tiếp tục kiểm grant đang có hiệu lực khi cấp/đọc phiên mở khóa. [Danh sách API liên quan](../../api/main-flow-api-checklist.md#L468)

### 8.3. Quy tắc OTP, PIN và mở khóa

1. **Gate trạng thái và sở hữu.** Gateway tạo `VerifiedActor` từ principal. Experience kiểm lại theo `customerIdentityId`, trạng thái `ACTIVE` và thẻ chưa xóa. Đặt PIN kiểm trạng thái và PIN đang trống trong điều kiện ghi, đổi/reset kiểm trạng thái và PIN đã quan sát. Phát lời mời kiểm trạng thái trong cùng transaction tạo grant. Giữ luồng đọc bản nháp của chủ thẻ đối với thẻ chưa có PIN. Bản nháp có PIN từ dữ liệu cũ vẫn giữ kiểm soát truy cập cho tới lúc thẻ đủ điều kiện.
2. **OTP riêng cho reset PIN.** Experience kiểm owner/thẻ trước khi gọi IAM qua kết nối gRPC có xác thực nội bộ, dùng mẫu [Operations → IAM](../../../apps/operations-service/src/modules/shared/iam-grpc/iam-grpc.module.ts). IAM gửi tới email tài khoản đang hoạt động và đã được IAM xác minh. Payload HTTP không có email đích. Tách purpose `MEMORY_PIN_RESET`, hash OTP với bí mật IAM, ràng challenge với `userId`, `customerIdentityId`, `cardId`, phiên bản PIN và email tại thời điểm gửi. Đề xuất mã 6 số, hạn 5 phút, tối đa 5 lần nhập theo ngưỡng OTP hiện có. Dùng ngưỡng gửi lại IAM theo tài khoản/email và thẻ để gửi nhiều lần không tạo thêm ngân sách thử. Challenge mới vô hiệu challenge cũ. Dùng thao tác Redis nguyên tử để kiểm subject, hạn, OTP và tiêu thụ một lần. Khi reset, Experience kiểm lại và ghi có điều kiện. Nếu OTP đã tiêu thụ mà ghi DB thất bại, yêu cầu xin lại mã. [Ngưỡng OTP IAM](../../../apps/iam-service/src/persistence/redis/registration-otp.store.ts#L4) · [Cơ chế gửi/throttle hiện có](../../../apps/iam-service/src/application/auth/email-verification.service.ts#L34)
3. **Mở khóa.** Dùng policy hiện có với 5 lần sai, khóa 15 phút, 4–6 chữ số. Token mở khóa gắn đúng thẻ, đúng phiên bản PIN và đúng ngữ cảnh. Với chủ thẻ, ràng `userId` và `customerIdentityId` đã xác thực. Với người được mời, ràng grant và hash phiên chia sẻ hiện hành. Khi đọc, kiểm lại các ràng buộc trước khi trả dữ liệu hoặc ký media. Đổi/reset PIN làm token gắn PIN cũ mất hiệu lực. Thu hồi grant chặn cả token mở khóa đang còn hạn kể từ lần truy cập tiếp theo. Hết hạn token chỉ yêu cầu nhập lại PIN. [PIN policy](../../../apps/experience-service/src/modules/memory/cards/application/pin-policy.ts#L6)
4. **Vận chuyển và rollout.** POST nhận PIN trong body. GET dùng `X-Memory-Unlock`. Áp dụng `Cache-Control: no-store` cho challenge, mở khóa và nội dung. Redact PIN, OTP, unlock token và ID phiên chia sẻ trên log/tracing. Bổ sung header mới vào [CORS Gateway](../../../apps/api-gateway/src/config/cors.policy.ts) và kiểm preflight từ origin Web được phép. Gỡ đường PIN từ query khỏi Gateway và Experience cùng lần phát hành contract. Proto dự kiến dùng `challenge_id = 5` và `otp = 6` cho `ResetPinRequest`, giữ `reserved 4` và `verification_code`. Dành lại số và tên `pin` ở hai read RPC, thêm `unlock_token` ở số 4 cho owner và 3 cho người được mời. Thẻ có PIN yêu cầu unlock proof hợp lệ kể cả khi caller nội bộ dùng client cũ. Đồng bộ Web/Mobile và cập nhật API Master sau khi duyệt.

### 8.4. Quyết định còn mở và tác động dữ liệu

- **1A · Redis hiện có (đề xuất).** Experience tạo token ngẫu nhiên, lưu hash token cùng scope và dấu nhận diện phiên bản PIN dưới namespace riêng trên Redis Experience đang kết nối qua `QUEUE_REDIS_*`. Kho tự xóa theo TTL. Nếu Redis tạm lỗi, route cần mở khóa trả `503`. Cần kiểm readiness Redis trên staging. OTP vẫn lưu trong Redis IAM. [Redis Experience trong mẫu deploy](../../../deploy/secrets/experience.env.example#L41)
- **1B · Token được Experience ký.** Experience ký token bằng secret riêng của Memory, kiểm hạn/scope và đọc DB để xác minh PIN và grant mỗi lần. Cần cấu hình và quy trình xoay secret. OTP vẫn lưu trong Redis IAM.
- **2A · Hạn mở khóa 15 phút (đề xuất).** Giữ hạn cố định tính từ khi nhập PIN đúng, áp dụng cả chủ thẻ và người được mời.
- **2B · Hạn mở khóa 30 phút.** Cùng hợp đồng, giảm số lần nhập lại PIN.
- **Migration dự kiến** cả hai cách dùng `memory_cards` và `access_grants` hiện có. Mỗi cách đều có thể triển khai với **0 migration PostgreSQL, 0 bảng/cột mới, 0 backfill**. Cấu hình dùng chung cần thêm IAM outbound cho Experience theo cấu trúc env hiện hành. Nhánh 1B thêm secret Memory riêng. Kiểm môi trường phát hành trước khi mở API.

### 8.5. File dự kiến và thứ tự triển khai

1. **Gate `ACTIVE`.** Sửa `apps/experience-service/src/modules/memory/cards/application/card-pin.use-cases.ts`, `cards/application/memory-card.repository.ts`, `cards/infrastructure/prisma-memory-card.repository.ts`, `grants/application/memory-grant.use-cases.ts`, `grants/application/memory-grant.repository.ts`, `grants/infrastructure/prisma-memory-grant.repository.ts`. Các đường dẫn tương đối từ `apps/experience-service/src/modules/memory/` sau file đầu.
2. **OTP reset.** Sửa `proto/iam/v1/iam.proto`, `libs/contracts/src/iam/iam.grpc.ts`, `apps/iam-service/src/application/application.module.ts`, `apps/iam-service/src/application/auth/email-sender.ts`, `apps/iam-service/src/application/auth/resend-email.sender.ts`, `apps/iam-service/src/persistence/redis/redis.module.ts` và `apps/iam-service/src/presentation/grpc/authentication.grpc.controller.ts`. Thêm `apps/iam-service/src/application/auth/memory-pin-reset-otp.service.ts` và `apps/iam-service/src/persistence/redis/memory-pin-reset-otp.store.ts`. Sửa `libs/config/src/env/experience.env.ts` và `deploy/secrets/experience.env.example`. Thêm adapter IAM trong `apps/experience-service/src/modules/memory/cards/infrastructure/` và nối vào `cards/memory-cards.module.ts`, `cards/presentation/memory-card.grpc.controller.ts`. Bổ sung route/DTO/Swagger ở `apps/api-gateway/src/modules/memory/cards/`.
3. **Hai luồng xem.** Sửa `proto/experience/v1/memory.proto`, `libs/contracts/src/experience/memory.grpc.ts`, `apps/api-gateway/src/config/cors.policy.ts`, `apps/api-gateway/src/modules/memory/clients/memory-grpc.client.ts` và controllers, DTO, mapper, Swagger hiện có trong `apps/api-gateway/src/modules/memory/{contents,grants}/`. Nối use case và gRPC controller ở `apps/experience-service/src/modules/memory/{contents,grants}/`. Đặt port, module và adapter kho phiên dùng chung trong `apps/experience-service/src/modules/memory/shared/pin-unlock/` theo các lớp `application/` và `infrastructure/`. Chốt tên adapter sau chọn 1A/1B.
4. **Nghiệm thu và tài liệu.** Chỉnh các spec Memory và IAM hiện có khi phù hợp. Cập nhật `docs/api/main-flow-api-checklist.md`, các mục tương ứng trong `docs/duypq/MEMORA_API_MASTER_SPECIFICATION_v1.0_AGENT.md` và hướng dẫn tích hợp Web/Mobile sau khi đối chiếu chạy thật.

### 8.6. Checklist nghiệm thu

- [ ] Chủ thẻ có thể đặt/đổi PIN và mời khi `ACTIVE`. Thẻ `PENDING`, thẻ đã xóa, sai chủ và request đồng thời không ghi ngoài điều kiện. Bản nháp hợp lệ của chủ thẻ tiếp tục đọc được.
- [ ] Challenge gửi tới đúng email IAM. Sai/hết hạn/đã dùng/sai thẻ/sai người/challenge cũ bị từ chối. Hai request cùng OTP chỉ có một request tiêu thụ thành công. Đổi PIN giữa hai bước vô hiệu reset dựa trên challenge cũ. Có ca xử lý hết lượt, cooldown, lỗi Redis/SMTP và lỗi ghi sau khi tiêu thụ OTP.
- [ ] Chủ thẻ và người được mời xem qua đúng phiên. Token của chủ thẻ không dùng được cho luồng người được mời, giữa hai thẻ hoặc giữa hai grant. Thẻ chưa đặt PIN và đủ quyền vẫn đọc được. Token hết hạn, token dùng sau đổi/reset PIN và grant bị revoke đều bị từ chối. Các route protected trả `no-store` và logger không ghi credential.
- [ ] Kiểm contract Gateway/Swagger, CORS, protobuf, quyền hiện hành, test bảo mật, typecheck, lint, build Gateway/IAM/Experience và các cổng CI repo. Kiểm SMTP/Redis và Web/Mobile trên staging riêng. Ghi kết quả trước khi xác nhận phát hành.
