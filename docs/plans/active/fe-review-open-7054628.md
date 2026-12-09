# Xử lý bản rà FE `BE_REVIEW_OPEN_7054628_2026-12-09.md`

- Nguồn: `Downloads/fix/BE_REVIEW_OPEN_7054628_2026-12-09.md`, bản FE rà trên `main@7054628`. Mình đã kiểm code: PROD-01, PROD-02, WEB-MF02-01 và WEB-MF04-02 đúng như FE mô tả.
- Trạng thái: APPROVED, Kiệt chốt trong chat ngày 09/12/2026.
- Nhánh:
  - `feat/ordering-fe-review-0912` cho Commerce: WEB-MF02-01, WEB-MF04-01, WEB-MF04-02, MF02-Q1, MF02-Q2.
  - `feat/production-fe-review-0912` cho Operations: PROD-01, PROD-02, MF03-D1, MF03-D2, MF03-U1.
- Proto chỉ thêm, không đổi số field cũ. Mã lỗi nghiệp vụ nằm trong message của exception.

## Commerce

| Mã | Quyết định |
|---|---|
| WEB-MF02-01 | `revision` của version (ORDER-008 trả về, ORDER-009 dùng làm `expectedRevision`) băm thêm lựa chọn đá hiện tại. Lựa chọn đá được sắp theo `slotNumber`, mỗi slot gồm `[slotNumber, gemstoneOptionId, certifiedGemstoneId ?? null]`. Khi ghi: khoá dòng version, tính lại revision từ DB rồi so với `expectedRevision`. Lệch thì trả 409 với mã hiện có. Thành công thì trả revision mới. |
| WEB-MF04-02 | Adapter PayOS tách ba kết quả: có thông tin (`FOUND`), PayOS xác nhận không có link (`NOT_FOUND`, chỉ khi PayOS trả mã "không tồn tại" rõ ràng), và lỗi hoặc mã chưa rõ (`UNAVAILABLE`). Khi retry gặp `PENDING`: nếu `NOT_FOUND` thì đánh dấu giao dịch cũ `FAILED` rồi tạo giao dịch và link mới ngay trong request đó; nếu `UNAVAILABLE` thì giữ `PENDING` và trả 503. Không bao giờ tạo link thứ hai khi trạng thái chưa rõ. |
| WEB-MF04-01 | Thêm `GET /claims/{claimId}/payments` cho chủ claim. Trả danh sách các lần thanh toán phí dịch vụ gồm `transactionId`, `quoteId`, `status`, `amount`, `createdAt`, `expiresAt?`, `paidAt?`. `checkoutUrl` chỉ có khi `PENDING` và chưa hết hạn. Route này chỉ đọc, không làm tăng số lần thanh toán. Người không phải chủ claim nhận đúng lỗi như route POST. |
| MF02-Q1 | `GET /admin/orders/{orderId}` thêm cho mỗi nhẫn: `currentVersion { id, versionNo, status, revisionKind, submittedAt?, managerApprovedAt?, customerConfirmedAt? }` và `finalQuoteBlocker` (null khi đủ điều kiện, ngược lại là mã lý do). Mã lý do lấy chung logic với điều kiện tạo Final Quote, không viết logic thứ hai. |
| MF02-Q2 | Thêm `GET /admin/orders/{orderId}/quotes/preview`, quyền giống lệnh tạo quote. Commerce tự dựng đúng `items[]` mà lệnh tạo quote sẽ kiểm: dòng `GEMSTONE` kèm `gemstone { ringItemId, slotNumber, gemstoneOptionId, optionName, certifiedGemstoneId?, certificateNumber? }` cùng giá và tổng. Route chỉ đọc. Đơn chưa đủ điều kiện thì trả đúng lỗi như lệnh tạo. |

## Operations

| Mã | Quyết định |
|---|---|
| PROD-01 | Có `expectedUpdatedAt` thì cập nhật có điều kiện `id` và `updated_at = expected`. Không khớp dòng nào thì trả `409 JEWELER_SKILL_CHANGED`. Không có `expectedUpdatedAt` thì chỉ tạo mới; kỹ năng đã tồn tại (kể cả vừa được người khác tạo) cũng trả `409 JEWELER_SKILL_CHANGED`. |
| PROD-02 | `GET /admin/production/routes` thêm chế độ lọc `templateId` (kèm `routeCode` tùy chọn), trả các tuyến `ACTIVE` của mẫu đó. Chế độ cũ theo `orderId` và `ringItemId` giữ nguyên; gửi cả hai chế độ cùng lúc thì trả 400. `POST` nhận `expectedActiveRouteId` (UUID hoặc null; bỏ trống tính là null). Trong advisory lock: tuyến active cùng mã khác với giá trị kỳ vọng thì trả `409 PRODUCTION_ROUTE_CHANGED`. |
| MF03-D1 | Thêm `GET /admin/fulfillment/delivery-trips/{tripId}/incidents/{incidentId}/resolution-preview`, trả danh sách kiện sẽ về Store (gồm `deliveryId`, `orderId`, trạng thái, hành động), các phiên QR sẽ bị thu hồi, và `scopeToken`. Danh sách lấy chung hàm chọn kiện với lệnh ghi. `RESOLVE_INCIDENT` nhận thêm `expectedScopeToken` (tùy chọn); có gửi mà lệch thì trả `409 INCIDENT_SCOPE_CHANGED`. |
| MF03-D2 | Bản đọc chuyến giao thêm cho mỗi kiện `requeueEligibility { eligible, reason?, operationalReturnAt?, storeReceivedAt?, requiresNewDate }`, tính bằng chung quy tắc với `REQUEUE_DELIVERY`. |
| MF03-U1 | Đơn `DELIVERY` đã chuyển sang nhận tại Store (case bắt đầu từ `DELIVERY_PICKUP_READY`) được quyết định giống hệt đơn `PICKUP`: liên hệ, gia hạn, và chỉ huỷ được đơn All-NONE chưa trả đủ. Hàng vẫn giữ tại Store. Đơn giao chưa về Store trả `409 UNCLAIMED_CASE_NOT_STORE_HELD`. |

## Nhật ký

| Ngày | Phần | Kết quả |
|---|---|---|
| 09/12 | Kế hoạch | Đã chốt 10 mục. |
| 09/12 | Commerce + Operations | Hai agent làm trong hai worktree; mình review và sửa thêm hai chỗ: điều kiện ghi kỹ năng thợ khớp theo cả mili giây (cột lưu micro giây), bỏ `managerApprovedAt` vì Commerce không lưu mốc này. MF03-U1: sau lượt giao hụt thứ hai Commerce đã chuyển đơn sang `PICKUP`, nên luồng cũ vốn xử lý được; thay đổi lần này để phòng trường hợp chưa chuyển. Mã `101` của PayOS lấy từ báo cáo của người tích hợp, cần thử trên sandbox. `npm run verify -- --build` PASS (334 thao tác). Merge `dev@33a95b3`. |
| 09/12 | Release | `main@84235d6`: CI và deploy xanh, health 200, Swagger 334 thao tác, R55–R57 có trên production (gọi không đăng nhập trả 401). |
