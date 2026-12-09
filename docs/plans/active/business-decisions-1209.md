# Business decisions 09/12 — kế hoạch sửa BE

## 1. Metadata

- Nguồn quyết định: `MEMORA_Business_Decisions_Leader_Confirmation.md`, Leader (Kiệt) chốt 09/12/2026 sau khi rà từng mục với BE. Bản trong repo: không có (file BA giữ ngoài repo).
- Base: `dev@f1ffb81`
- Service: Operations (fulfillment, after-sales, personalization), Commerce (ordering), IAM, Gateway
- Plan status: AWAITING_APPROVAL (quyết định nghiệp vụ đã APPROVED; từng gói việc dưới đây chờ duyệt để làm)
- Updated: 09/12/2026

## 2. Phạm vi

**Trong phạm vi:** các mục Leader chốt "cần sửa BE": B2, B3, B4, B5, B8, B10, B11, C1, C2, C3 (PayOS Payout), C5.

**Không cần sửa code (BE đã đúng quyết định):** A1, A2, A3, A4, A5, B1, B6, B7, B9, C4, C6, C3 phần "một Manager". Chỉ cập nhật tài liệu BA (mục 6).

**Ngoài phạm vi:** Final QC FP/SW (plan riêng `final-qc-fp-sw.md`), mọi thay đổi Store scoping (hệ thống chỉ có một Store).

## 3. Tóm tắt quyết định cần sửa BE

| Mục | Quyết định                                                                                                                                                                                                                                                                                                                                                     | Gói việc |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| B2  | Giữ chỗ tối đa 24 giờ kể từ lúc đặt, không quá 15:00 D-1, mốc nào trước áp dụng; email nhắc 12 giờ trước khi hết hạn; đổi ngày không làm mới hạn                                                                                                                                                                                                               | WP5      |
| B3  | Tỷ lệ 85% sức chứa vào bảng cài đặt, chỉ Admin đổi (`SYSTEM_SETTINGS_MANAGE`), giới hạn 50–100%; Manager xem bằng `DELIVERY_ASSIGN`                                                                                                                                                                                                                            | WP3      |
| B4  | Không giao ngày lễ; dùng chung danh sách `after_sales.business_holidays` với SLA bảo hành                                                                                                                                                                                                                                                                      | WP4      |
| B5  | Manager gỡ lịch/chuyến chưa phát hành, ghi lý do, mời khách chọn lại miễn phí, giữ credit                                                                                                                                                                                                                                                                      | WP6      |
| B8  | Phí giao lại 30.000đ vào bảng cài đặt, Admin đổi, 0–500.000đ; phí chốt vào từng lần giao lúc mở                                                                                                                                                                                                                                                                | WP3      |
| B10 | `SYSTEM_UNAVAILABLE` và `PACKAGE_DAMAGED` không tính lượt, phí 0đ, Manager xác nhận lý do lúc mở lần giao lại; Manager bác thì tính lượt, phí theo cờ lỗi do khách                                                                                                                                                                                             | WP7      |
| B11 | Đơn giao nhà không còn lịch hợp lệ: vào lại danh sách gọi; đồng hồ 30 ngày cộng dồn, dừng khi có lịch hợp lệ; hết 30 ngày: cờ + danh sách Manager + 1 email; đặt lịch tối đa 30 ngày tới; đơn đang chờ tính từ mốc thật, lần đầu gửi 1 email tổng hợp                                                                                                          | WP4, WP8 |
| C1  | Có role staff đang hiệu lực (kể cả kèm CUSTOMER): chặn đăng nhập Google và chặn liên kết mới; không xoá liên kết cũ; `FORMER_STAFF` dùng Google như khách                                                                                                                                                                                                      | WP2      |
| C2  | FP/SW đã trả P1, trước Lock: khách yêu cầu, Manager duyệt; khấu trừ mặc định 0đ (Manager được nhập khoản khác 0 kèm bằng chứng, tối đa số đã thu); nhả đá; dữ liệu vân tay/sóng âm gốc giữ 30 ngày rồi tự xoá; từ chối consent sau P1 cũng theo luồng này; đơn trộn NONE + FP/SW huỷ cả đơn; sửa nội dung thông báo P1 lúc đặt hàng                            | WP9      |
| C3  | Hoàn qua PayOS Payout về tài khoản đã thanh toán; nhiều tài khoản thì người yêu cầu chọn (refund do staff tạo: staff chọn theo xác nhận của khách), chi tối đa tổng đơn đã thu về tài khoản đã chọn; tra cứu tên bắt buộc khi đã cấu hình; Manager duyệt rồi bấm chi; MEMORA chịu phí; lỗi thì về luồng chuyển tay; dùng `@payos/node`, worker đối soát 2 phút | WP10     |
| C5  | Khoá theo gói khi duyệt `APPROVE_PLAN_MAINTENANCE` để hai claim đồng thời không vượt quota                                                                                                                                                                                                                                                                     | WP1      |

## 4. Gói việc

Mỗi gói một nhánh từ `dev` mới nhất, merge riêng. Thứ tự: nhỏ và độc lập trước, C3 cuối cùng vì cần khoá PayOS chi hộ.

### WP1 — C5: khoá quota gói bảo dưỡng (Operations after-sales)

- Hiện trạng: [claim-resolution.use-cases.ts:232](../../../apps/operations-service/src/modules/after-sales/claims/application/claim-resolution.use-cases.ts#L232) kiểm `getClaimEligibility` ngoài transaction, rồi repository mới ghi quyết định. Hai Manager duyệt cùng lúc có thể cùng thấy còn suất.
- Sửa: trong transaction ghi quyết định ([prisma-claim-resolution.repository.ts](../../../apps/operations-service/src/modules/after-sales/claims/infrastructure/prisma-claim-resolution.repository.ts)), `SELECT … FOR UPDATE` dòng `after_sales.maintenance_plans` rồi đếm lại suất đã giữ/đã dùng trong kỳ; hết suất thì `409 MAINTENANCE_PLAN_QUOTA_EXHAUSTED`.
- Không đổi contract, không migration.
- Test: hai lần duyệt song song trên gói còn 1 suất thì đúng một lần thành công; từ chối claim thì nhả suất.

### WP2 — C1: staff chỉ đăng nhập bằng mật khẩu (IAM)

- Trước khi làm: đếm (chỉ đọc) số tài khoản có role staff đang hiệu lực mà đã liên kết Google trên server.
- Sửa trong [google-auth.service.ts](../../../apps/iam-service/src/application/auth/google-auth.service.ts), [google-mobile-login.service.ts](../../../apps/iam-service/src/application/auth/google-mobile-login.service.ts) và luồng liên kết Google trong [users.service.ts](../../../apps/iam-service/src/application/users/users.service.ts):
  - User có bất kỳ role đang hiệu lực khác `CUSTOMER` thì: đăng nhập Google (web, mobile) trả `403 STAFF_GOOGLE_LOGIN_FORBIDDEN`; bắt đầu liên kết Google trả `403 STAFF_GOOGLE_LINK_FORBIDDEN`.
  - Không xoá liên kết cũ. `FORMER_STAFF` (không còn role staff) dùng Google bình thường.
  - Cách xác định "staff" dùng chung với `userAccountTypeOf` (đã có cho `accountType`).
- Không đổi proto. Gateway chỉ map mã lỗi mới.
- Test: staff đăng nhập Google bị chặn; staff kiêm CUSTOMER bị chặn; FORMER_STAFF được; customer không đổi; đăng nhập mật khẩu và refresh không đổi; không lộ việc email thuộc staff trước khi xác minh Google.

### WP3 — B3, B8: bảng cài đặt vận hành (Operations fulfillment + IAM permission + Gateway)

- Hiện trạng: `0.85` viết cứng ở [prisma-delivery-trip.repository.ts:1821](../../../apps/operations-service/src/modules/fulfillment/delivery/infrastructure/prisma-delivery-trip.repository.ts#L1821), [:2053](../../../apps/operations-service/src/modules/fulfillment/delivery/infrastructure/prisma-delivery-trip.repository.ts#L2053), [prisma-delivery-appointment.repository.ts:225](../../../apps/operations-service/src/modules/fulfillment/appointments/infrastructure/prisma-delivery-appointment.repository.ts#L225), [:561](../../../apps/operations-service/src/modules/fulfillment/appointments/infrastructure/prisma-delivery-appointment.repository.ts#L561); `30_000` ở [prisma-delivery-handover.repository.ts:612](../../../apps/operations-service/src/modules/fulfillment/delivery/infrastructure/prisma-delivery-handover.repository.ts#L612). Phí đã được lưu vào `deliveries.adjustment_amount` lúc mở lần giao lại, nên đổi phí sau không ảnh hưởng lần đã mở.
- Migration (Operations, schema `fulfillment`):
  - `operational_settings` (`key` PK, `value_json`, `updated_by_user_id`, `updated_at`), seed 2 khoá: `DELIVERY_BOOKABLE_CAPACITY_RATIO = 0.85`, `REDELIVERY_FEE_VND = 30000`.
  - `operational_setting_changes` (lịch sử: key, giá trị cũ, giá trị mới, người đổi, thời điểm, requestId).
- IAM: permission mới `SYSTEM_SETTINGS_MANAGE`, cấp cho `ADMIN` (seed idempotent theo catalog). Đây là thay đổi phân quyền đã được Leader duyệt ngày 09/12.
- API:
  - `GET /api/v1/admin/operational-settings`: đọc. Quyền `DELIVERY_ASSIGN` (Manager, đã chốt) hoặc `SYSTEM_SETTINGS_MANAGE` (Admin); Gateway kiểm theo permission, không theo role.
  - `PATCH /api/v1/admin/operational-settings/{key}`: `{ requestId, value, expectedUpdatedAt }`, quyền `SYSTEM_SETTINGS_MANAGE`. Giới hạn: tỷ lệ 0.5–1.0; phí 0–500000, số nguyên. Sai phiên bản: `409`.
- Đọc cài đặt có cache ngắn trong Operations (đọc DB mỗi lần cũng được vì ít truy vấn); SQL dùng tham số thay hằng số.

### WP4 — B4, B11 (cửa sổ 30 ngày): lịch giao tránh ngày lễ (Operations)

- Fulfillment gọi port lịch ngày lễ do after-sales export (không import repository của domain khác), dựa trên [business-calendar.ts](../../../apps/operations-service/src/modules/after-sales/claim-sla/domain/business-calendar.ts) và bảng `after_sales.business_holidays`.
- Danh sách ngày đặt được ([prisma-delivery-appointment.repository.ts:225-230](../../../apps/operations-service/src/modules/fulfillment/appointments/infrastructure/prisma-delivery-appointment.repository.ts#L225-L230)): loại ngày lễ, cửa sổ tối đa 30 ngày tới (hiện `LIMIT 31`).
- Kiểm khi đặt/đổi ngày ([delivery-appointment.use-cases.ts:246](../../../apps/operations-service/src/modules/fulfillment/appointments/application/delivery-appointment.use-cases.ts#L246)): Chủ nhật hoặc ngày lễ hoặc quá 30 ngày thì `400 DELIVERY_DATE_NOT_AVAILABLE`. Mốc E+2 vẫn tính ngày lịch.
- Tạo ngày lễ trùng ngày đã có lịch giao: vẫn tạo, response thêm `affectedDeliveryCount` và danh sách mã đơn để Manager xử lý (B5). Không tự huỷ lịch.
- Không migration.

### WP5 — B2: giữ chỗ 24 giờ và email nhắc (Operations, Commerce nếu cần)

- `appointments.payment_deadline_at` đã có cột và đã được ghi khi đặt lịch ([prisma-delivery-appointment.repository.ts:601](../../../apps/operations-service/src/modules/fulfillment/appointments/infrastructure/prisma-delivery-appointment.repository.ts#L601)). Khi đặt lịch giao nhà chưa đủ tiền: `payment_deadline_at = min(lúc đặt + 24 giờ, 15:00 D-1 giờ VN)`.
- Đổi ngày khi chưa trả đủ **không làm mới** hạn: mốc 24 giờ tính từ lần đặt đầu tiên của lượt chưa trả hiện tại; hạn mới = `min(hạn cũ, 15:00 D-1 của ngày mới)`. Lịch bị nhả rồi khách đặt lại thì là lượt mới, có 24 giờ mới.
- Luồng nhả lịch khi hết hạn (`DELIVERY_PAYMENT_CUTOFF` trong [process-pickup-notification.use-case.ts](../../../apps/operations-service/src/modules/fulfillment/appointments/application/process-pickup-notification.use-case.ts) và [check-delivery-payment-cutoff.use-case.ts](../../../apps/commerce-service/src/modules/ordering/ordering-core/application/check-delivery-payment-cutoff.use-case.ts)) dùng `payment_deadline_at` thay vì luôn là 15:00 D-1. Cần đọc kỹ chỗ Commerce tính credit tại mốc cắt trước khi sửa.
- Thông báo mới `DELIVERY_HOLD_REMINDER`: gửi lúc `payment_deadline_at − 12 giờ`, một lần (idempotent). Nếu lúc đặt còn dưới 12 giờ thì không gửi nhắc; email xác nhận giữ chỗ ghi rõ hạn.
- Hết hạn: nhả lịch, huỷ QR, gửi email (đã có); tiền đến trễ thành credit (đã có). Đơn quay lại danh sách gọi và đồng hồ B11 chạy lại (WP8).

### WP6 — B5: Manager gỡ lịch, mời khách chọn lại (Operations + Gateway)

- RPC mới `UnscheduleDelivery` (fulfillment), route `POST /api/v1/admin/deliveries/{deliveryId}/unschedule` với `{ requestId, reason }`, quyền `DELIVERY_REASSIGN`.
- Điều kiện: đơn giao nhà đang có lịch hợp lệ; chuyến chưa phát hành (chưa dispatch). Sai trạng thái: `409`.
- Hiệu ứng trong một transaction: huỷ lịch (trạng thái mới phân biệt "Store gỡ", ví dụ `CANCELLED_BY_STORE`), gỡ khỏi chuyến DRAFT, thu hồi QR bàn giao, ghi `fulfillment_events` kèm lý do. Không đụng credit bên Commerce. Gửi email mời khách chọn ngày mới miễn phí.
- Đồng hồ B11 tạm dừng với lý do `STORE_UNSCHEDULED` cho tới khi khách đặt lại (WP8).
- Khác với `REQUEUE_DELIVERY` (sau sự cố trên đường giao), không tạo lần giao mới, không tính lượt.

### WP7 — B10: lý do không tính lượt (Operations)

- Lý do lỗi phía MEMORA: `SYSTEM_UNAVAILABLE`, `PACKAGE_DAMAGED` ([fulfillment.grpc.ts:1030](../../../libs/contracts/src/operations/fulfillment.grpc.ts#L1030)).
- Migration: `deliveries.attempt_counted boolean not null default true`, `deliveries.fault_confirmed_by_user_id`, `deliveries.fault_confirmed_at`.
- Lúc Manager mở lần giao lại ([PrepareRedelivery](../../../apps/api-gateway/src/modules/fulfillment/delivery/dto/delivery-trip.dto.ts)): nếu lần hụt có lý do thuộc nhóm trên, Manager phải gửi `confirmMemoraFault: true` (hoặc `false` nếu thấy shipper chọn sai). `true` thì `attempt_counted = false`, phí 0đ, cấm `customerAtFault = true`. Không gửi trường này với các lý do khác thì giữ như cũ. Manager gửi `false` (bác lý do của shipper) thì lần hụt được tính lượt, phí theo cờ `customerAtFault` như hiện tại, và ghi lại việc bác lý do.
- Mọi chỗ đang so `attempt_no === 2` ([prisma-delivery-appointment.repository.ts:136-144, 507, 611](../../../apps/operations-service/src/modules/fulfillment/appointments/infrastructure/prisma-delivery-appointment.repository.ts#L136)) đổi sang "số lần hụt có tính lượt". `attempt_no` vẫn là số thứ tự lần giao.
- Proto thêm trường optional (additive). Test: hụt vì lỗi hệ thống không đẩy sang PICKUP; `QR_NOT_VERIFIED` vẫn tính.

### WP8 — B11: đồng hồ 30 ngày và case cho Manager (Operations + Gateway)

- Migration (`fulfillment`): `delivery_booking_clocks` (`order_id` PK, `accumulated_seconds`, `running_since` nullable, `paused_reason`, `escalated_at`, `manager_note`, `updated_at`).
- Bắt đầu chạy khi gửi email "QC đạt, mời đặt lịch" cho đơn giao nhà. Dừng khi có lịch hợp lệ hoặc khi Store gỡ lịch (WP6). Chạy lại khi lịch bị nhả vì chưa trả (WP5). Kết thúc khi bàn giao hoặc chuyển PICKUP.
- Danh sách gọi 16:30 gồm cả đơn bị nhả lịch (hiện chỉ gồm đơn chưa từng đặt).
- Worker hằng ngày: `accumulated + (now − running_since) ≥ 30 ngày` và chưa `escalated_at` thì gắn cờ và gửi một email cho Manager (`OPERATIONS_PICKUP_MANAGER_EMAIL`, hiện còn trống trên server).
- API: `GET /api/v1/admin/deliveries/unbooked-overdue` (quyền `DELIVERY_ASSIGN`); `POST /api/v1/admin/deliveries/unbooked-overdue/{orderId}/note` `{ requestId, note }`. Không có thao tác tự động nào.
- Backfill đơn đang chờ đặt lịch: tính từ mốc email QC đạt thật, trừ thời gian đã có lịch hợp lệ nếu xác định được từ `appointments`/`fulfillment_events`. Đơn đã quá 30 ngày vào danh sách ngay; lần chạy đầu gửi **một email tổng hợp** thay vì từng email. Script dry-run trước khi chạy trên server. Xoá seed data (`SEED-ORD-*`) trước khi bật.

### WP9 — C2: huỷ đơn FP/SW sau P1, trước Lock (Commerce + Operations)

- Hiện trạng: [prisma-order-cancellation.repository.ts:141-152](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-order-cancellation.repository.ts#L141-L152) chỉ nhận yêu cầu huỷ khi mọi nhẫn là `NONE` (luồng sau Lock).
- Thêm nhánh: đơn có nhẫn FP/SW (kể cả đơn trộn NONE + FP/SW; luôn huỷ cả đơn, không huỷ từng nhẫn), P1 đã `SUCCEEDED`, chưa có Production Lock thì nhận yêu cầu huỷ (route khách hiện có, quyền `ORDER_CANCEL_REQUEST_OWN`; guest đã xác minh nếu route guest đã hỗ trợ). Đơn FP/SW sau Lock vẫn `409`.
- Manager duyệt qua `decide` hiện có: khấu trừ mặc định 0; nhập khác 0 thì bắt buộc bằng chứng và tối đa bằng số đã thu. Tiền hoàn tạo refund theo luồng hoàn tiền (WP10, hoặc chuyển tay khi WP10 chưa xong).
- Khách từ chối ký consent vân tay/sóng âm sau khi trả P1 cũng đi luồng này (một lý do huỷ), không có đường riêng.
- Thông báo lúc đặt hàng (`preP1Acknowledgement.p1NonrefundAcknowledged`, [create-order.request.dto.ts:42-48](../../../apps/api-gateway/src/modules/ordering/checkout-orders/dto/create-order.request.dto.ts#L42-L48)) hiện nói "từ chối ký consent sau khi cọc thì không được hoàn P1 tự động". Sửa: giữ tên trường để không phá contract, đổi mô tả Swagger thành "huỷ trước khi khoá sản xuất cần Manager duyệt, hoàn sau khi trừ chi phí thực tế (nếu có)"; FE đổi chữ và gửi `noticeVersion` mới. Đơn cũ vẫn áp dụng C2.
- Khi duyệt: nhả đá đang giữ; báo Operations dừng cá nhân hoá qua port `OPERATIONS_CANCELLATION_CONTROL` có sẵn.
- Operations personalization: đánh dấu dữ liệu nguồn (ảnh vân tay, file âm thanh và dữ liệu dẫn xuất) của đơn huỷ, job xoá sau 30 ngày; chỉ giữ audit. Cần liệt kê đủ nơi lưu (DB + object storage) trước khi làm.

### WP10 — C3: hoàn tiền qua PayOS Payout (Commerce ordering + Gateway)

Theo thiết kế lab `D:\1_CAPSTON\MEMORA\test\payos-test` (đã chạy LIVE).

- **Cấu hình:** `PAYOS_PAYOUT_CLIENT_ID`, `PAYOS_PAYOUT_API_KEY`, `PAYOS_PAYOUT_CHECKSUM_KEY` (kênh chi hộ, khác kênh thu); tuỳ chọn `CASSO_APP_ID`/`CASSO_APP_SECRET` hoặc `VIETQR_CLIENT_ID`/`VIETQR_API_KEY` để tra cứu tên (không đặt cả hai cặp); cờ `COMMERCE_PAYOS_PAYOUT_ENABLED` mặc định tắt. Thiếu khoá thì chỉ có luồng chuyển tay.
- **Tài khoản đích:**
  - Lấy từ PayOS `GET payment-requests/{orderCode}` mỗi lần chi; không nhận số tài khoản từ client.
  - Mở rộng `PayosPaymentInfo.transactions` ([payos.gateway.ts:50](../../../apps/commerce-service/src/modules/ordering/ordering-core/application/payos.gateway.ts#L50)) với `counterAccountBankId`, `counterAccountBankName`, `counterAccountName`, `counterAccountNumber`.
  - Chuẩn hoá BIN theo danh mục ngân hàng VietQR, cache 24 giờ.
  - Thiếu số tài khoản, BIN không xác định, hoặc một link có nhiều người trả mâu thuẫn: không chi tự động.
- **Nhiều tài khoản trong một đơn:**
  - API trả danh sách "tài khoản có thể hoàn" của đơn: id giao dịch nguồn, ngân hàng, 4 số cuối, tên người chuyển, số tiền.
  - Yêu cầu hoàn có `refundDestinationTransactionId`: khách chọn khi tự yêu cầu huỷ; refund do Store Staff tạo (claim, điều chỉnh) thì staff chọn theo xác nhận của khách và ghi chú nguồn xác nhận. Bắt buộc khi có từ 2 tài khoản; tự chọn khi chỉ có 1. Manager thấy tài khoản đích (đã che) khi duyệt và bấm chi.
  - Số chi về tài khoản đã chọn tối đa bằng **tổng đơn đã thu** trừ phần đã hoàn (không giới hạn theo số tài khoản đó đã trả). Một lệnh chi cho một refund.
- **Tra cứu tên:**
  - Đã cấu hình thì bắt buộc tra trước khi chi; tên (chuẩn hoá) phải khớp tên người chuyển trong PayOS. Kết quả tra có hạn 5 phút.
  - Chưa cấu hình thì Manager tự xác nhận. Cấu hình thiếu một nửa thì chặn chi.
- **Lưu trữ:** migration `ordering.refund_payouts`
  - `id`, `refund_transaction_id`, `source_transaction_id`
  - `reference_id` unique, `idempotency_key` unique, `request_fingerprint`, `payout_id`
  - `amount`, `estimated_fee`, `to_bin`, `account_last4`, `recipient_name`, `lookup_verified`
  - `status`, `approval_state`, `error_code`, `bank_reference`
  - `requested_by_user_id`, các mốc thời gian
  - Không lưu đủ số tài khoản: lấy lại từ PayOS mỗi lần.
- **API Manager:** cùng guard với `confirm-settlement` hiện có: `@Roles('MANAGER')` cộng `ORDER_MANAGE_OPERATIONS`.
  - `GET /api/v1/admin/payments/{refundTransactionId}/payout-preview`: tài khoản đích (đã che), kết quả tra cứu, số dư nguồn chi, phí ước tính (`estimateCredit`).
  - `POST /api/v1/admin/payments/{refundTransactionId}/payouts` `{ requestId, lookupVerificationId? }`: kiểm lại tài khoản, số dư và số còn hoàn được; chặn khi còn lệnh `SUBMITTING`/`PROCESSING`/`UNKNOWN` cho cùng refund; gọi PayOS với idempotency key.
- **Trạng thái:**
  - Worker trong Commerce đối soát lệnh `PROCESSING`/`UNKNOWN` mỗi 2 phút (`payouts.get` hoặc tìm theo `referenceId`), giãn dần khi lệnh để lâu, dừng sau 7 ngày và báo Manager. Manager có nút làm mới: `POST /api/v1/admin/payments/payouts/{payoutId}/refresh`.
  - `SUCCEEDED` thì refund thành đã quyết toán, cùng trạng thái cuối với `confirm-settlement`.
  - `FAILED`/`CANCELLED`/`REJECTED`/`REVERSED` thì refund về chờ chuyển tay (luồng evidence + confirm hiện có), có ghi lý do. Không tự tạo lệnh thay thế.
- **Phí:** MEMORA chịu; khách nhận đủ. Lưu phí ước tính để đối soát.
- **Thư viện (đã chốt):** thêm dependency `@payos/node` v2 như lab, chỉ dùng cho chi hộ (`payouts.create/get/list/estimateCredit`, `payoutsAccount.balance`), bọc sau port `PayoutGateway` trong `infrastructure/`. Phần thu tiền ([payos.provider.ts](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/payment/payos.provider.ts), HTTP trực tiếp) giữ nguyên.
- **Ngoài code:** đưa khoá kênh chi hộ lên env server, nạp số dư nguồn chi qua trang quản trị PayOS; test LIVE với số tiền nhỏ như lab.

## 5. Kiểm tra chung cho mọi gói

- [ ] `npm run verify -- --build` PASS
- [ ] Test theo từng gói ở trên (task spec xoá sau khi chạy)
- [ ] Migration dry-run `BEGIN … ROLLBACK` trên server trước khi deploy, có backup
- [ ] Cập nhật `docs/api/main-flow-api-checklist.md` và file gửi FE

## 6. Tài liệu BA cần sửa (không phải code)

- BR-22: thay bảng tỷ lệ bằng G07 (chi phí thực tế, một Manager duyệt, kèm bằng chứng) — A5.
- BR-26: một Manager cho mọi mức hoàn tiền, bỏ ngưỡng hai Manager trên 5 triệu — C3.
- Quy tắc V2: Manager yêu cầu sửa thì khách sửa tiếp V3, V4… không tốn lượt, không giới hạn vòng — A1.
- NONE khoá từ lúc tạo đơn; muốn đổi thì huỷ khi chưa trả và đặt lại — A2.

## 7. Câu hỏi kỹ thuật và việc ngoài code

- [x] WP10: dùng `@payos/node` v2 cho chi hộ (chốt 09/12).
- [x] WP10: worker đối soát 2 phút + nút làm mới cho Manager (chốt 09/12).
- [ ] WP8: `OPERATIONS_PICKUP_MANAGER_EMAIL` trên server còn trống; cần điền trước khi bật email case.
- [ ] WP9: danh sách đủ nơi lưu dữ liệu vân tay/sóng âm cần xoá sau 30 ngày (BE tự rà khi làm WP9, không cần quyết định).
- [ ] Xoá seed data FE (`SEED-ORD-*`) trên server trước khi bật WP8 và trước khi có khách thật.

## 8. Implementation progress log

| Date | WP  | Result | Evidence |
| ---- | --- | ------ | -------- |
