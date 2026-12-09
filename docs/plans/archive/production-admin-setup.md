# Production admin setup API plan (PRODU còn thiếu)

## 1. Metadata

- Branch: `feat/production-admin-setup`
- Domain: `production`
- Service: `operations-service` (+ Gateway)
- Feature: quản trị dữ liệu sản xuất của Manager — gói sản xuất, laser profile, route, kỹ năng thợ, dashboard
- Plan status: APPROVED (Kiệt chốt trong chat 09/12/2026)
- Updated: 09/12/2026

## 2. Scope and references

- In scope: 8 API `PRODU-004/005/006/007/009/010/027/028`, gRPC service mới `ProductionSetupService` trong `proto/operations/v1/production.proto`.
- Out of scope: route kích hoạt/ngưng riêng, link tải file SVG/DXF, danh mục skill cố định, seed dữ liệu thật, migration.
- Read: `docs/plans/archive/mf01-mf03-completion.md` (Phase 2), `docs/plans/MEMORA_OPERATIONS_SERVICE_API_IOT_PLAN_FOR_CLAUDE.md`, schema Operations (`jeweler_skills`, `laser_process_profiles`, `production_packages`, `production_routes`), `work-order-snapshots.ts`, `laser-route-configuration.ts`.

## 3. Quyết định đã chốt (09/12)

| # | Chủ đề | Quyết định |
|---|---|---|
| D1 | Quyền | `PRODUCTION_PLAN` cho 004/005/006/007/009/010; `PRODUCTION_ASSIGN` cho 027/028. Không thêm quyền mới. |
| D2 | Tự duyệt laser profile | Cho phép người tạo tự duyệt; lưu `created_by`, `approved_by`, `approved_at`. |
| D3 | Bản laser cũ | Duyệt bản mới không đụng bản cũ: bản cũ giữ `ACTIVE` vì route trỏ đúng id profile. |
| D4 | Route mới | POST kiểm tra đầy đủ rồi tạo version `ACTIVE` ngay; version `ACTIVE` trước đó cùng `route_code` + template chuyển `INACTIVE`, `effective_to = now`. Lệnh đã tạo giữ snapshot. |
| D5 | PUT kỹ năng | Upsert từng kỹ năng: `skillCode`, `level 1–3`, `active?`, `expiresAt?`, `notes?`, `expectedUpdatedAt?`. Ghi `verified_by = Manager`, `verified_at = now`. PUT thay cả dòng: thiếu `expiresAt`/`notes` thì lưu null. |
| D6 | Mã kỹ năng | Tự do theo regex `^[A-Z][A-Z0-9_]{0,59}$` (giống route). |
| D7 | Dashboard | Lệnh theo trạng thái + hoàn thành hôm nay/7 ngày, hàng chờ QC (tổng + chờ QC lại sau lần trượt), sự cố mở (PENDING/APPROVED), tải của thợ (ASSIGNED/IN_PROGRESS theo jewelerId). |
| D8 | Xem gói | Chỉ metadata, không trả link file; có cờ `hasLaserSvg/hasLaserDxf` và danh sách work order dùng gói. |

## 4. API inventory

| API ID | Method | Endpoint | Permission | gRPC | Status |
|---|---|---|---|---|---|
| PRODU-004 | GET | `/api/v1/admin/production/packages/:packageId` | `PRODUCTION_PLAN` | `GetProductionPackage` | APPROVED |
| PRODU-005 | GET | `/api/v1/admin/production/laser-profiles` | `PRODUCTION_PLAN` | `ListLaserProfiles` | APPROVED |
| PRODU-006 | POST | `/api/v1/admin/production/laser-profiles` | `PRODUCTION_PLAN` | `CreateLaserProfile` | APPROVED |
| PRODU-007 | POST | `/api/v1/admin/production/laser-profiles/:profileId/approve` | `PRODUCTION_PLAN` | `ApproveLaserProfile` | APPROVED |
| PRODU-009 | POST | `/api/v1/admin/production/routes` | `PRODUCTION_PLAN` | `CreateProductionRouteVersion` | APPROVED |
| PRODU-010 | GET | `/api/v1/admin/production/dashboard` | `PRODUCTION_PLAN` | `GetProductionDashboard` | APPROVED |
| PRODU-027 | GET | `/api/v1/admin/production/jeweler-skills` | `PRODUCTION_ASSIGN` | `ListJewelerSkills` | APPROVED |
| PRODU-028 | PUT | `/api/v1/admin/production/jeweler-skills/:jewelerId` | `PRODUCTION_ASSIGN` | `UpsertJewelerSkill` | APPROVED |

`GET /admin/production/routes` (PRODU-008) đã có, giữ nguyên.

## 5. Quy tắc nghiệp vụ

### PRODU-005/006/007 Laser profile
- Tạo: `code` regex `^[A-Z][A-Z0-9_]{0,79}$`, `materialId` phải tồn tại trong Commerce (`ListMaterials`), `machineCode` bắt buộc regex `^[a-zA-Z0-9_-]{1,80}$` (vì lập lệnh so khớp máy), `personalizationType` ∈ FINGERPRINT/SOUNDWAVE, `expectedDepthMm > 0`, các thông số theo CHECK DB (power 0–100, speed/frequency > 0, passes ≥ 1, tolerance ≥ 0). Status `DRAFT`, `version_no = max(version của code) + 1` trong transaction có khóa; trùng thì `409`.
- Một `code` chỉ dùng cho một bộ material/machine/type: tạo version mới với bộ khác → `409 LASER_PROFILE_CODE_CONFLICT`.
- Duyệt: chỉ `DRAFT` → `ACTIVE`, `approved_by`, `approved_at = effective_from = now`. Khác `DRAFT` → `409 LASER_PROFILE_NOT_DRAFT`; `expectedUpdatedAt` lệch → `409 LASER_PROFILE_CHANGED`; không thấy → `404`.
- Danh sách: lọc `code`, `materialId`, `machineCode`, `personalizationType`, `status`; phân trang `page/limit` (mặc định 1/20, tối đa 100), sắp theo `code`, `version_no desc`.

### PRODU-009 Route
- Template phải tồn tại (Commerce `GetAdminTemplateById` với actor đã xác minh). Biến thể trong `laserProfiles` phải thuộc template (`ListTemplateVariants`) và `materialId` khớp biến thể.
- Bước: kiểm tra cấu trúc như `resolveProductionSteps` (mã/tên/thứ tự, không trùng, `PREPARE` đầu, `FINISHING` cuối, skill hợp lệ, `LASER_ENGRAVE` phải có binding và skill `LASER_ENGRAVING`, mã có LASER/ENGRAV chỉ được là `LASER_ENGRAVE`). Mỗi binding phải trỏ profile `ACTIVE`, đã duyệt, còn hiệu lực, đúng material/machine/type và `expectedDepthMm ≤ maximumSafeDepthMm`.
- Lưu `steps_json` đúng format Work Order đang đọc (`code`, `name`, `sequenceNo`, `instructions?`, `requiredSkills[]`, `laserProfiles[]` chỉ ở bước khắc, `requiredPermission` theo bước).
- Ghi trong transaction có khóa theo template: `version_no = max + 1` theo template; version `ACTIVE` cũ cùng `route_code` → `INACTIVE`, `effective_to = now`; bản mới `ACTIVE`, `effective_from = now`, `created_by = approved_by = actor`.
- Không có `requestId`: gửi lại sẽ tạo thêm version (bản trước bị ngưng), Manager xem lại qua PRODU-008.
- Trả `201`.

### PRODU-027/028 Kỹ năng thợ
- PUT: IAM `GetUserAuthorization` xác nhận `jewelerId` là user đang hoạt động có `PRODUCTION_STEP_EXECUTE`; không đạt → `404 JEWELER_NOT_FOUND`. `level` 1–3, `expiresAt` phải ở tương lai nếu có, `notes ≤ 2000`. Upsert theo unique `(jeweler_user_id, skill_code)`; `expectedUpdatedAt` lệch → `409 JEWELER_SKILL_CHANGED`. Trả `200`.
- GET: lọc `jewelerId`, `skillCode`, `active`, `effectiveOnly`; phân trang; trả cờ `effective` (active + verified + chưa hết hạn).

### PRODU-004 Gói sản xuất
- Đọc theo id, `404 PRODUCTION_PACKAGE_NOT_FOUND`. Snapshot JSON trả dạng object. Không trả asset key.

### PRODU-010 Dashboard
- Đếm theo trạng thái work order; `completedToday` theo ngày giờ Việt Nam (UTC+7); `awaitingQc` = attempt `AWAITING_QC`, `awaitingQcRecheck` = trong đó có kết quả QC trước đó không đạt; sự cố mở theo PENDING/APPROVED; tải thợ = assignment đang hiệu lực của lệnh ASSIGNED/IN_PROGRESS.

## 6. Acceptance

- [ ] Mỗi API có 401/403 theo quyền, 400 validation, lỗi nghiệp vụ trên.
- [ ] Route tạo xong dùng được ngay cho `GET /admin/production/routes?orderId&ringItemId` và tạo lệnh.
- [ ] Kỹ năng ghi xong được `AssignWorkOrder` chấp nhận.
- [ ] `npm run verify -- --build` xanh.

## 7. Implementation progress log

| Ngày | Phần | Kết quả | Bằng chứng |
|---|---|---|---|
| 09/12 | proto + contracts | Thêm `ProductionSetupService` 8 RPC | `proto:check` OK |
| 09/12 | Operations + Gateway | 8 RPC/route, quyền kiểm ở Gateway theo rule 13; `canExecuteSteps` yêu cầu role JEWELER | `npm run verify -- --build` PASS (348 test, boot 320 ops) |
