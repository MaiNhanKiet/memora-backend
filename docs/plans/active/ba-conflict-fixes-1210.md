# Plan D · Sửa hệ thống theo chốt xung đột BA (XB1, XB2, XB7)

## 1. Thông tin

- Nguồn: `C:\Users\kietmn\Downloads\fix\BA_HANDOFF_2026-12-10.md`, mục "Kết quả chốt nhóm B" (Kiệt chốt trong chat 10/12/2026).
- Service: Commerce (XB1), Operations (XB2, XB7), Gateway (DTO/Swagger).
- Trạng thái plan: APPROVED (quyết định nghiệp vụ đã chốt). Chưa triển khai.
- Các điểm B còn lại (XB3, XB4, XB5, XB6, XB8) chỉ sửa tài liệu, không có trong plan này.

## 2. Việc cần làm

### XB1 · Lưu chế độ nhận hàng ban đầu khi đơn chuyển sang nhận tại Store

- **Hiện tại:** `apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-order-handover.repository.ts` (~L100) ghi đè `orders.fulfillment_mode = 'PICKUP'` khi Operations gọi chuyển đơn giao nhà sang nhận tại Store (sau 2 lượt giao hụt có tính theo B10, hoặc 2 lần khách từ chối D-1 theo 04b). Không lưu chế độ ban đầu hay lý do.
- **Thay đổi:**
  - Migration Commerce (additive): thêm vào `ordering.orders` các cột nullable `original_fulfillment_mode VARCHAR(20)`, `fulfillment_mode_changed_at TIMESTAMPTZ(6)`, `fulfillment_mode_change_reason VARCHAR(40)`; CHECK lý do thuộc `DELIVERY_ATTEMPTS_EXHAUSTED` | `DELIVERY_DECLINES_EXHAUSTED`.
  - Lần chuyển đầu tiên ghi `original_fulfillment_mode = 'DELIVERY'` (chỉ khi cột còn null), thời điểm và lý do; lần gọi lặp idempotent không ghi đè.
  - Lý do do Operations truyền: thêm `optional string reason` vào request RPC chuyển sang nhận tại Store (proto additive); Operations gửi đúng lý do ở hai nhánh B10 và 04b. Thiếu lý do (bản cũ) thì ghi `DELIVERY_ATTEMPTS_EXHAUSTED`.
  - Bản đọc đơn cho Manager/Store (chi tiết đơn admin) và cho khách trả thêm `fulfillmentModeChange { originalMode, changedAt, reason } | null`.
- **Không đổi:** các luồng đang dựa vào `fulfillment_mode` (hiển thị, nhắc nhận, bàn giao) giữ nguyên.

### XB2 · Đóng claim đổi trả chỉ khi tiền hoàn đã chi xong

- **Hiện tại (đã kiểm code):**
  - Luồng đóng claim theo quyết định (`ClaimResolutionUseCases.close` khi claim có `decisionVersion`) **đã** đòi Commerce báo `hasPendingRefund = false` và `ringRefundSettled = true` (tiền hoàn nhẫn đã `SUCCEEDED` đủ). Luồng chính hiện nay đã đúng BR28.
  - Luồng đóng claim cũ `closeStandardClaim` (claim không có quyết định nào) chỉ kiểm `processing_status` là `REFUND_AUTHORIZED`/`REFUND_PENDING` (`missingForReturn`), **không** kiểm tiền đã chi.
- **Thay đổi:** áp cùng kiểm tra cho `closeStandardClaim` với claim đổi trả: gọi `getClaimFinanceStatus`, còn khoản hoàn đang chờ hoặc chưa đủ `SUCCEEDED` thì 409 `CLAIM_OBLIGATIONS_PENDING:REFUND_SETTLEMENT`. Khoản chuyển tay được tính là đã chi khi chứng từ đã được người thứ hai xác nhận (Commerce đã chuyển giao dịch sang `SUCCEEDED` ở bước xác nhận; kiểm lại khi làm).
- **Rủi ro:** claim cũ đang chờ đóng mà chưa chi tiền sẽ không đóng được nữa; cần đếm số claim như vậy trên production trước khi release.

### XB7 · Hẹn nhận tại Store cũng chặn ngày lễ

- **Hiện tại:** `PickupCalendar.pickupDates` (`apps/operations-service/src/modules/fulfillment/appointments/application/pickup-calendar.ts`) chỉ lọc ngày trong tuần (thứ 2–thứ 7) và giờ đóng cửa; không đọc ngày lễ. Giao nhà đã chặn ngày lễ qua port `BUSINESS_HOLIDAYS`.
- **Thay đổi:**
  - Danh sách ngày hẹn nhận bỏ ngày lễ (dùng cùng port `BUSINESS_HOLIDAYS`); đặt/đổi hẹn nhận vào ngày lễ → 400 `PICKUP_DATE_NOT_AVAILABLE` (theo cách đặt tên của giao nhà `DELIVERY_DATE_NOT_AVAILABLE`).
  - Tạo QR nhận tại Store và các mốc nhắc dùng cùng lịch: kiểm lại các nơi gọi `PickupCalendar` (`pickup-appointment.use-cases.ts`, `process-pickup-notification.use-case.ts`, `pickup-handover.use-cases.ts`).
  - Manager tạo ngày lễ trùng ngày đã có lịch nhận tại Store: vẫn tạo, **không tự huỷ**, response hiện có `deliveryImpact` thêm danh sách đơn hẹn nhận bị ảnh hưởng (`affectedPickupCount`, `affectedPickupOrderIds`) bên cạnh đơn giao nhà.
- **Không đổi:** lịch nhận đã đặt trước khi tạo ngày lễ vẫn giữ (Manager liên hệ khách).

### XC3 · Gợi ý hoàn tiền gói bảo dưỡng khi hoàn nhẫn đổi trả

- **Quy tắc (Kiệt chốt 10/12/2026):** claim đổi trả luôn huỷ gói bảo dưỡng của nhẫn (đã làm khi đóng claim). Giá gói (POLISHING_3Y, 500.000đ) chỉ được hoàn khi gói chưa có lượt đã dùng hoặc đang giữ (claim khác đã dùng hoặc đang giữ lượt, theo C5). Hệ thống **gợi ý**; Manager vẫn nhập và duyệt số tiền trong trần hiện có, không bị chặn.
- **Hiện tại (đã kiểm code):**
  - Trần hoàn `maximumRefundAmount` (`GET /admin/payments/:transactionId/refund-limit?claimId=`, Commerce `getReturnRefundLimit` -> `prepareRingRefund` trong `prisma-ordering-payments.delegate.ts`) tính từ dòng Final Quote của nhẫn, gồm dòng `MAINTENANCE_PLAN` (giá gói nằm trong quote_items của đơn). Trần chỉ **giữ lại** giá gói khi Operations báo `maintenancePlanUsed` (có claim ĐÃ ĐÓNG dùng gói).
  - Operations (`prisma-claim-access.repository.ts` `findReturnReceipt`) đếm claim đóng có `maintenance_plan_id`; claim đã duyệt nhưng chưa đóng (giữ lượt) chưa được tính.
- **Thay đổi (additive):**
  - Operations `GetReturnReceiptForRefund` thêm `optional bool maintenance_plan_reserved` (claim khác của nhẫn có `maintenance_plan_id`, chưa ở trạng thái cuối, không tính claim đổi trả đang xét).
  - Commerce `ReturnRefundLimit` thêm `optional double suggested_refund_amount` và `optional ReturnRefundBreakdown breakdown { ringAmount, maintenancePlanAmount, maintenancePlanRefundable, maintenancePlanUsed }`. `maintenancePlanUsed` = đã dùng hoặc đang giữ lượt; `maintenancePlanRefundable` = có gói và chưa dùng/giữ; `ringAmount` = giá nhẫn trong Final Quote (kèm phần điều chỉnh) không gồm gói.
  - `suggestedRefundAmount = max(0, min(maximumRefundAmount, ringAmount + (maintenancePlanRefundable ? maintenancePlanAmount : 0) - đã hoàn cho nhẫn))`. Luôn ≤ trần; chỉ gợi ý.
  - Quan hệ với trần: trần **không đổi**. Gói chưa dùng: trần và gợi ý cùng gồm giá gói. Gói đã dùng (claim đóng): cả hai đều bỏ giá gói. Gói đang giữ lượt (claim chưa đóng): trần vẫn gồm giá gói (Manager có thể nhập tới trần), gợi ý bỏ giá gói.
  - Gateway: `ReturnRefundLimitDto` thêm `suggestedRefundAmount?`, `breakdown?` (Swagger); không thêm route.
- **Không đổi:** luồng duyệt/tạo yêu cầu hoàn, trần theo nhẫn, việc huỷ gói khi đóng claim.

## 3. Thứ tự và nhánh

- Một nhánh `fix/fulfillment-ba-conflicts-1210` từ `origin/dev` (3 việc nhỏ, ít chồng lấn).
- Thứ tự: XB2 (nhỏ nhất) → XB7 → XB1 (có migration Commerce và proto) → XC3 (bổ sung ngày 10/12/2026).

## 4. Test chính

- [x] XB1: chuyển sang nhận tại Store do giao hụt và do từ chối D-1 lưu đúng chế độ ban đầu, thời điểm, lý do; gọi lặp không ghi đè; bản đọc trả `fulfillmentModeChange`.
- [x] XB2: `closeStandardClaim` claim đổi trả còn khoản hoàn chờ hoặc chưa chi đủ → 409; đã chi đủ → đóng được; luồng đóng theo quyết định không đổi.
- [x] XB7: danh sách ngày hẹn nhận bỏ ngày lễ; đặt/đổi vào ngày lễ → 400; tạo ngày lễ trả đơn hẹn nhận bị ảnh hưởng, không huỷ lịch.
- [x] XC3: gói chưa dùng → gợi ý gồm giá gói; có lượt đã dùng hoặc đang giữ → gợi ý bỏ giá gói; nhẫn không có gói → chỉ giá nhẫn; gợi ý không vượt trần; Operations báo đúng `maintenancePlanUsed` / `maintenancePlanReserved`.

## 5. Release

- Migration Commerce (XB1) chạy trước khi deploy Commerce.
- Trước release đếm claim đổi trả đang chờ đóng mà chưa chi tiền (XB2).
- Báo FE: trường mới `fulfillmentModeChange`, mã lỗi `PICKUP_DATE_NOT_AVAILABLE`, `affectedPickup*` khi tạo ngày lễ, và (XC3) `suggestedRefundAmount` + `breakdown` ở `refund-limit` (chỉ gợi ý, vẫn nhập tối đa `maximumRefundAmount`).
- Deploy Operations trước hoặc cùng Commerce cho XC3 (thiếu `maintenancePlanReserved` thì gợi ý coi như không có lượt đang giữ); gateway/proto chỉ thêm trường optional.

## 6. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Lập plan | Rà code 3 việc; XB2 phát hiện luồng chính đã đúng, chỉ luồng đóng claim cũ thiếu kiểm | Chat |
| 10/12/2026 | Triển khai XB2, XB7, XB1, XC3 (nhánh `fix/fulfillment-ba-conflicts-1210`, chưa commit) | XB2: `close` claim cũ (không decisionVersion, trạng thái REFUND_AUTHORIZED/REFUND_PENDING) gọi `getClaimFinanceStatus`, còn hoàn chờ hoặc `ringRefundSettled` sai → 409 `CLAIM_OBLIGATIONS_PENDING:REFUND_SETTLEMENT`; claim đã CLOSED bỏ qua kiểm để replay vẫn chạy; chuyển khoản tay: người thứ hai xác nhận (`confirm`, khác `staffId`) → `settleRefund` chuyển giao dịch sang SUCCEEDED. XB7: `PickupCalendar` đọc `BUSINESS_HOLIDAYS`, `pickupDates` thành async, đặt/đổi hẹn ngày lễ → 400 `PICKUP_DATE_NOT_AVAILABLE`, tạo ngày lễ trả `affectedPickupCount/affectedPickupOrderIds` (proto `HolidayDeliveryImpact` 3, 4). XB1: migration Commerce `20261210110000_order_fulfillment_mode_change` (3 cột nullable + CHECK lý do), `SwitchReturnedDeliveryToPickup` thêm `optional string reason`, worker Operations gửi lý do theo `notice` của sự kiện, `fulfillmentModeChange` ở chi tiết đơn admin và khách. XC3: `suggestedRefundAmount` + `breakdown` ở `refund-limit`, Operations thêm `maintenance_plan_reserved`. | `npm run verify -- --build` PASS (typecheck, lint, jest 760 test, proto, boundaries, guardrails, boot 377 operations, build). Jest mới: claim-resolution-close.use-case.spec (7), pickup-holiday.spec (4), order-fulfillment-mode-change.spec (10), handover-follow-up-reason.spec (2), return-refund-suggestion.spec (5), prisma-claim-access-plan-use.spec (3). **Chưa chạy:** migration trên DB thật (chỉ `prisma generate`), E2E/gRPC thật giữa các service, đếm claim đổi trả chờ đóng trên production (XB2), `docs/api/api-by-role.md` (không đổi route) |
