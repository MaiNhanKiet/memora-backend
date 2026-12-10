# Plan D · Sửa hệ thống theo chốt xung đột BA (B1, B2, B7)

## 1. Thông tin

- Nguồn: `C:\Users\kietmn\Downloads\fix\BA_CONFLICTS_2026-12-10.md`, mục "Kết quả chốt nhóm B" (Kiệt chốt trong chat 10/12/2026).
- Service: Commerce (B1), Operations (B2, B7), Gateway (DTO/Swagger).
- Trạng thái plan: APPROVED (quyết định nghiệp vụ đã chốt). Chưa triển khai.
- Các điểm B còn lại (B3, B4, B5, B6, B8) chỉ sửa tài liệu, không có trong plan này.

## 2. Việc cần làm

### B1 · Lưu chế độ nhận hàng ban đầu khi đơn chuyển sang nhận tại Store

- **Hiện tại:** `apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-order-handover.repository.ts` (~L100) ghi đè `orders.fulfillment_mode = 'PICKUP'` khi Operations gọi chuyển đơn giao nhà sang nhận tại Store (sau 2 lượt giao hụt có tính theo B10, hoặc 2 lần khách từ chối D-1 theo 04b). Không lưu chế độ ban đầu hay lý do.
- **Thay đổi:**
  - Migration Commerce (additive): thêm vào `ordering.orders` các cột nullable `original_fulfillment_mode VARCHAR(20)`, `fulfillment_mode_changed_at TIMESTAMPTZ(6)`, `fulfillment_mode_change_reason VARCHAR(40)`; CHECK lý do thuộc `DELIVERY_ATTEMPTS_EXHAUSTED` | `DELIVERY_DECLINES_EXHAUSTED`.
  - Lần chuyển đầu tiên ghi `original_fulfillment_mode = 'DELIVERY'` (chỉ khi cột còn null), thời điểm và lý do; lần gọi lặp idempotent không ghi đè.
  - Lý do do Operations truyền: thêm `optional string reason` vào request RPC chuyển sang nhận tại Store (proto additive); Operations gửi đúng lý do ở hai nhánh B10 và 04b. Thiếu lý do (bản cũ) thì ghi `DELIVERY_ATTEMPTS_EXHAUSTED`.
  - Bản đọc đơn cho Manager/Store (chi tiết đơn admin) và cho khách trả thêm `fulfillmentModeChange { originalMode, changedAt, reason } | null`.
- **Không đổi:** các luồng đang dựa vào `fulfillment_mode` (hiển thị, nhắc nhận, bàn giao) giữ nguyên.

### B2 · Đóng claim đổi trả chỉ khi tiền hoàn đã chi xong

- **Hiện tại (đã kiểm code):**
  - Luồng đóng claim theo quyết định (`ClaimResolutionUseCases.close` khi claim có `decisionVersion`) **đã** đòi Commerce báo `hasPendingRefund = false` và `ringRefundSettled = true` (tiền hoàn nhẫn đã `SUCCEEDED` đủ). Luồng chính hiện nay đã đúng BR28.
  - Luồng đóng claim cũ `closeStandardClaim` (claim không có quyết định nào) chỉ kiểm `processing_status` là `REFUND_AUTHORIZED`/`REFUND_PENDING` (`missingForReturn`), **không** kiểm tiền đã chi.
- **Thay đổi:** áp cùng kiểm tra cho `closeStandardClaim` với claim đổi trả: gọi `getClaimFinanceStatus`, còn khoản hoàn đang chờ hoặc chưa đủ `SUCCEEDED` thì 409 `CLAIM_OBLIGATIONS_PENDING:REFUND_SETTLEMENT`. Khoản chuyển tay được tính là đã chi khi chứng từ đã được người thứ hai xác nhận (Commerce đã chuyển giao dịch sang `SUCCEEDED` ở bước xác nhận; kiểm lại khi làm).
- **Rủi ro:** claim cũ đang chờ đóng mà chưa chi tiền sẽ không đóng được nữa; cần đếm số claim như vậy trên production trước khi release.

### B7 · Hẹn nhận tại Store cũng chặn ngày lễ

- **Hiện tại:** `PickupCalendar.pickupDates` (`apps/operations-service/src/modules/fulfillment/appointments/application/pickup-calendar.ts`) chỉ lọc ngày trong tuần (thứ 2–thứ 7) và giờ đóng cửa; không đọc ngày lễ. Giao nhà đã chặn ngày lễ qua port `BUSINESS_HOLIDAYS`.
- **Thay đổi:**
  - Danh sách ngày hẹn nhận bỏ ngày lễ (dùng cùng port `BUSINESS_HOLIDAYS`); đặt/đổi hẹn nhận vào ngày lễ → 400 `PICKUP_DATE_NOT_AVAILABLE` (theo cách đặt tên của giao nhà `DELIVERY_DATE_NOT_AVAILABLE`).
  - Tạo QR nhận tại Store và các mốc nhắc dùng cùng lịch: kiểm lại các nơi gọi `PickupCalendar` (`pickup-appointment.use-cases.ts`, `process-pickup-notification.use-case.ts`, `pickup-handover.use-cases.ts`).
  - Manager tạo ngày lễ trùng ngày đã có lịch nhận tại Store: vẫn tạo, **không tự huỷ**, response hiện có `deliveryImpact` thêm danh sách đơn hẹn nhận bị ảnh hưởng (`affectedPickupCount`, `affectedPickupOrderIds`) bên cạnh đơn giao nhà.
- **Không đổi:** lịch nhận đã đặt trước khi tạo ngày lễ vẫn giữ (Manager liên hệ khách).

## 3. Thứ tự và nhánh

- Một nhánh `fix/fulfillment-ba-conflicts-1210` từ `origin/dev` (3 việc nhỏ, ít chồng lấn).
- Thứ tự: B2 (nhỏ nhất) → B7 → B1 (có migration Commerce và proto).

## 4. Test chính

- [ ] B1: chuyển sang nhận tại Store do giao hụt và do từ chối D-1 lưu đúng chế độ ban đầu, thời điểm, lý do; gọi lặp không ghi đè; bản đọc trả `fulfillmentModeChange`.
- [ ] B2: `closeStandardClaim` claim đổi trả còn khoản hoàn chờ hoặc chưa chi đủ → 409; đã chi đủ → đóng được; luồng đóng theo quyết định không đổi.
- [ ] B7: danh sách ngày hẹn nhận bỏ ngày lễ; đặt/đổi vào ngày lễ → 400; tạo ngày lễ trả đơn hẹn nhận bị ảnh hưởng, không huỷ lịch.

## 5. Release

- Migration Commerce (B1) chạy trước khi deploy Commerce.
- Trước release đếm claim đổi trả đang chờ đóng mà chưa chi tiền (B2).
- Báo FE: trường mới `fulfillmentModeChange`, mã lỗi `PICKUP_DATE_NOT_AVAILABLE`, `affectedPickup*` khi tạo ngày lễ.

## 6. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Lập plan | Rà code 3 việc; B2 phát hiện luồng chính đã đúng, chỉ luồng đóng claim cũ thiếu kiểm | Chat |
