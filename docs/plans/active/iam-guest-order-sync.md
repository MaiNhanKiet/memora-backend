# Plan B · Khách đồng ý đồng bộ đơn guest vào tài khoản (mục 13 bản rà FE 10/12)

## 1. Thông tin

- Nguồn: mục 13 `BE_HANDOFF_OPEN_2026-12-10.md`; quyết định 10/12 (Kiệt, chat): bỏ tự gắn D1 cho lần đăng nhập sau release, thêm API liệt kê và API đồng bộ, Account hiện mục "Đồng bộ đơn"; tài khoản đã tự gắn từ 09/12 giữ nguyên.
- Service: IAM (identity), Gateway (route, ghép dữ liệu đơn), Commerce (đọc đơn theo identity guest, chỉ đọc).
- Trạng thái plan: APPROVED (Kiệt chốt mục 5 trong chat 10/12/2026). Đã triển khai trên nhánh `feat/iam-guest-order-sync` (10/12/2026), chưa merge, xem mục 7.
- Plan gốc bị thay đổi: `docs/plans/archive/iam-primary-customer-identity.md` (D1).

## 2. Hiện trạng (đã kiểm code)

- `PrimaryIdentityService.ensureForSession` (`apps/iam-service/src/application/users/primary-identity.service.ts`): mỗi lần cấp phiên cho CUSTOMER chưa có primary, `ensurePrimaryForAccount` gắn identity guest đã xác minh cùng email (sớm nhất) **làm primary** (`claimEarliestVerifiedGuest`), không có thì tạo mới. Tài khoản Admin tạo (`createdByUserId` khác null) không gắn (D3). Lỗi không chặn đăng nhập (D5).
- Một email chỉ có một identity guest đã xác minh (`resolveOrCreateVerifiedGuestByEmail` khoá theo email).
- Mỗi user một primary (`isPrimaryForUser`). `POST /identities/link-account` trả 409 khi đã có primary.
- Mọi dữ liệu nghiệp vụ gắn chủ bằng **một** `customer_identity_id`: Commerce (đơn, giỏ, báo giá, thanh toán), Operations (lịch giao, claim, bàn giao), Experience (thẻ Memory, thông báo). `VerifiedActor` mang một `customerIdentityId` (primary).

## 3. Hai phương án

### A. Chờ khách quyết định trước khi tạo primary (đề xuất)

- Đăng nhập: CUSTOMER chưa có primary mà có identity guest cùng email đã xác minh (và tài khoản tự đăng ký) → **không tự gắn, không tạo primary**; ghi trạng thái "chờ đồng bộ".
- `GET /identities/me` trả thêm `guestOrderSync: { status: 'PENDING' | 'NONE', ... }`.
- `GET /identities/me/guest-orders`: Gateway lấy identity guest từ IAM (đúng email đã xác minh của tài khoản) rồi đọc từ Commerce danh sách đơn của identity đó (mã đơn, ngày, trạng thái, tổng tiền). Chỉ đọc.
- `POST /identities/me/guest-orders/sync`: gắn identity guest làm primary (dùng lại `linkVerifiedGuestAsPrimary` + thu hồi guest access token như D1) → mọi đơn, lịch giao, claim, Memory cũ thuộc tài khoản ngay, không chuyển dữ liệu giữa service.
- **Không có lựa chọn "không đồng bộ"** (Kiệt chốt): khách được để sau, nhưng khi mua hàng phải đồng bộ.
- Khi khách còn `PENDING` mà thêm giỏ, đặt đơn hoặc gọi route cần identity khách: 409 `GUEST_ORDER_SYNC_REQUIRED`; FE hiện "Bạn có X đơn trước đây với email này, cần đồng bộ vào tài khoản để tiếp tục" kèm danh sách và nút Đồng bộ. Phần Account luôn hiện mục "Đồng bộ đơn" khi `PENDING`.
- Ưu: không đổi cách kiểm chủ ở Commerce/Operations/Experience; không di chuyển dữ liệu; an toàn. Nhược: không đồng bộ thì không mua được (đúng ý chốt).

### B. Đồng bộ bất cứ lúc nào (gộp identity)

- Đăng nhập luôn tạo primary mới; identity guest gắn vào user dạng phụ khi khách bấm đồng bộ (sau này, bất cứ lúc nào).
- Hoặc B1: `VerifiedActor` mang thêm danh sách identity của user; **mọi** chỗ kiểm chủ ở Commerce, Operations, Experience đổi sang "thuộc tập identity" (nhiều chục use case).
- Hoặc B2: chuyển chủ dữ liệu (`owner_customer_identity_id`…) từ identity guest sang primary ở cả 3 service qua RPC nội bộ, không có transaction chung (cần saga/bù trừ).
- Ưu: khách đồng bộ lúc nào cũng được. Nhược: phạm vi lớn, rủi ro lộ hoặc mất quyền sở hữu, cần plan và test lớn.

## 4. Không đổi

- Tài khoản đã tự gắn từ 09/12 tới nay giữ nguyên.
- D3 (tài khoản Admin tạo không gắn identity guest), D5 (lỗi không chặn đăng nhập), D6 (refresh token không qua bước này).
- Tra đơn bằng OTP cho đơn guest.

## 5. Đã chốt (10/12/2026)

| # | Quyết định |
|---|---|
| 5.1 | Phương án A; được đồng bộ sau; chưa đồng bộ thì khi mua hàng bắt buộc đồng bộ (không có "không đồng bộ") |
| 5.2 | Còn `PENDING` mà thêm giỏ/đặt đơn/route cần identity khách → 409 `GUEST_ORDER_SYNC_REQUIRED`, FE hỏi đồng bộ |
| 5.3 | Danh sách đơn guest: mã đơn, ngày đặt, trạng thái, tổng tiền, số nhẫn |
| 5.4 | Đồng bộ không cần OTP lại (email tài khoản đã xác minh, trùng email guest); ghi audit |

## 6. API dự kiến (phương án A)

| Method | Route | Quyền | Ghi chú |
|---|---|---|---|
| GET | `/identities/me` | đăng nhập | thêm `guestOrderSync` |
| GET | `/identities/me/guest-orders` | đăng nhập, CUSTOMER | chỉ khi `PENDING`; Gateway ghép IAM + Commerce |
| POST | `/identities/me/guest-orders/sync` | đăng nhập, CUSTOMER | idempotent theo `requestId`; 409 khi không còn `PENDING` |

## 7. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Chốt mục 5 | APPROVED: A + bắt buộc đồng bộ khi mua, không OTP, danh sách đơn cơ bản | Chat |
| 10/12/2026 | Rà code IAM | Xác nhận ràng buộc một primary/một identity guest mỗi email, D1 gắn guest làm primary | Mục 2 |
| 10/12/2026 | Triển khai phương án A | IAM: đăng nhập không tự gắn nữa; tài khoản tự đăng ký có identity guest đã xác minh cùng email thì không tạo primary (trạng thái `PENDING` suy ra từ dữ liệu: chưa có primary + có identity guest gắn được, không thêm cột, không migration). Admin tạo (D3), D5, D6 giữ nguyên; tài khoản đã gắn từ 09/12 không đổi. `ValidateAccessToken` trả thêm `guest_order_sync_pending` (optional), RPC mới `GetMyGuestOrderSync`, `SyncMyGuestOrders` (khoá advisory theo email, kiểm lại cùng email/đã xác minh/ACTIVE/chưa gắn, thu hồi guest access token, audit `guest_identity_linked` `source=guest_order_sync`, idempotent theo `requestId` qua Redis 24 giờ). Commerce: RPC chỉ đọc `ListGuestIdentityOrders` (actor USER chưa có identity, id guest do Gateway lấy từ IAM). Gateway: `GET /identities/me` thêm `guestOrderSync {status, orderCount?}`; `GET /identities/me/guest-orders` (409 `GUEST_ORDER_SYNC_NOT_PENDING` khi không chờ); `POST /identities/me/guest-orders/sync`; interceptor chung trả 409 `GUEST_ORDER_SYNC_REQUIRED` cho route mua hàng được đánh dấu (thêm giỏ, claim giỏ guest, validate-checkout, tạo đơn) và cho mọi route mà service báo thiếu customer identity, chỉ khi principal đang `PENDING`. Sau khi đồng bộ, request kế tiếp với cùng access token đã mang `customerIdentityId` mới (IAM đọc primary mỗi request), FE không cần refresh token; SSE đang mở nên kết nối lại. **Chưa chạy**: đăng nhập thật bằng mật khẩu/Google, DB thật (không chạy migration nào vì không cần), Redis thật, FE thật, E2E qua mạng | `npm run verify -- --build`, test đơn vị IAM/Commerce/Gateway mới (giữ trong repo), `docs/api/api-by-role.md` sinh lại |
