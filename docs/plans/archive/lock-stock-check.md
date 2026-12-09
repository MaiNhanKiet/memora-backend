# Kiểm tồn kho trước Production Lock

- Nguồn: ảnh `allnone.png` (luồng All-NONE 07/12): "Bắt buộc P1 thành công và đủ điều kiện tồn kho/reservation trước Production Lock".
- Trạng thái: APPROVED (Kiệt chốt trong chat 09/12/2026). Nhánh `feat/ordering-lock-stock-check`.

## Quyết định

| # | Chủ đề | Quyết định |
|---|---|---|
| L1 | Phạm vi, cách đếm | Mọi đơn trước khi tạo Lock (All-NONE sau P1, FP/SW sau P2 hoặc sau xác nhận). Còn đủ = lô `ACTIVE` (`on_hand − reserved`) − nhu cầu của các đơn **đã Lock** (`PRODUCTION_AUTHORIZED`, `IN_PRODUCTION`) mà nhẫn chưa có allocation lô kho, không tính chính đơn này; phải ≥ nhu cầu của đơn (1 phôi mỗi nhẫn + 1 đơn vị mỗi đá thường theo version đã xác nhận). Đơn chưa trả tiền không chặn đơn đã trả. Đá kiểm định giữ kiểm `RESERVED` như hiện có. |
| L2 | Khi thiếu | Không tạo Lock; đơn giữ trạng thái; gắn `attentionReason = STOCK_UNAVAILABLE` kèm món thiếu để Manager thấy. |
| L3 | Giữ hàng | Chỉ kiểm, không tăng `quantity_reserved`; phân bổ vẫn ở PRODU-012. |
| L4 | Thử lại | Job tự thử mỗi 30 phút trong 7 ngày; route `POST /admin/orders/{orderId}/production-lock/retry` (MANAGER + `ORDER_MANAGE_OPERATIONS`) thử ngay, dùng được cả cho `PRODUCTION_LOCK_RETRY_EXHAUSTED`. |

## Nhật ký

| Ngày | Phần | Kết quả |
|---|---|---|
| 09/12 | Commerce + Gateway | `findSellableStock` thêm tùy chọn chỉ trừ đơn đã Lock; kiểm trong `createAndApplyLock`, lỗi `StockUnavailableForLock` (`STOCK_UNAVAILABLE`); tự thử lại 30 phút × 336 lần bằng `payment_action_retry_count` từ mốc 1000 (không migration); RPC `RetryProductionLock` + R54; `stockShortages` tính khi đọc chi tiết đơn. Đơn FP/SW chờ Lock sau xác nhận chỉ thử lại qua R54. `npm run verify -- --build` PASS (331 thao tác). |
