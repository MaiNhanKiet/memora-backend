# FE handoff 09/12 · các mục BE còn thiếu

- Nguồn: `C:\Users\kietmn\Downloads\fix\BE_HANDOFF_OPEN_2026-12-09.md` (FE gửi 09/12).
- Trạng thái: APPROVED (Kiệt chốt trong chat 09/12). Nhánh `feat/fe-handoff-open-1209`.
- Ngoài phạm vi đợt này: V2-01..05 (chờ tài liệu quyết định V1/V2 07/12), POLICY-01..03 (đã chốt trước, chỉ phản hồi), CAT-DATA-01 (dữ liệu), RELEASE-01 (release), MF04-01 (đã làm đợt 4).

## Quyết định

| Mã | Quyết định |
|---|---|
| SQ-01b | `previewToken` băm thêm credit đã trả, giao dịch đang chờ và trạng thái quote; lệch thì `409 PREVIEW_CHANGED`. Work Order `IN_PROGRESS` kiểm lại ngay trước khi ghi, chấp nhận khoảng hở chéo service còn lại. |
| FP-03b | Khóa advisory theo `sessionId` bao bước kiểm lệnh chờ, ghi lệnh và phát. Yêu cầu thứ hai `409 ATTEMPT_PENDING`; cùng `requestId` trả lệnh cũ, không phát thêm. |
| IAM-01 | `GET /admin/users?q=` (2–100 ký tự), khớp một phần không phân biệt hoa thường trên email hoặc họ tên, lọc ở IAM trước phân trang, dùng chung `status`. |
| MF03-03 | `GET /admin/fulfillment/handover-sessions?orderId=` quyền `PICKUP_HANDOVER`: các phiên của đơn, mới nhất trước, trạng thái, hạn, lúc xác minh, cờ `replaceable`. Không trả mã QR. |
| MF03-01 | `GET /fulfillment/delivery-trips/{tripId}/dispatch-manifest` quyền `DELIVERY_DISPATCH`: stop kèm nhẫn trong kiện (ringItemId, số thứ tự, mẫu, chất liệu, cỡ). Không trả địa chỉ, số điện thoại khách. |
| QUOTE-01 | Quote mới lưu slot/option vào metadata dòng đá. Mọi quote trả `gemstone { slotNumber?, gemstoneOptionId, optionName, certifiedGemstoneId?, certificateNumber? }`; quote cũ đọc bù từ snapshot version. API versions nhẫn trả đá theo slot. |
| MF03-02 | D-3 chỉ là email nhắc theo quyết định 04/12; không thêm API. Chỉ phản hồi FE. |
| MF03-04 (bổ sung đợt 3) | Case đơn không đến nhận trả các mốc nhắc đã gửi (3/7/14/30, nhắc gia hạn). Email nhắc gia hạn dùng mẫu riêng `UNCLAIMED_EXTENSION_REMINDER`. |

## Nhật ký

| Ngày | Mục | Kết quả |
|---|---|---|
| 09/12 | IAM-01 | `ListUsersRequest.query = 3`; lọc `status` AND (email OR full_name ILIKE). Đã kiểm bằng adapter giả: Prisma 7 gửi nguyên giá trị vào `ILIKE ('%' \|\| $1 \|\| '%')`, không tự escape, nên BE escape `\ % _` là đúng (backslash được giữ nguyên). |
| 09/12 | SQ-01b | Token preview băm thêm credit ròng, các khoản đã trả, hoàn tiền và giao dịch chờ (sổ phí dịch vụ), cùng trạng thái quote. Ghi đọc lại sổ trong transaction sau khóa claim. Giữ mã lỗi đã phát hành `409 QUOTE_PREVIEW_CHANGED:<token>` thay vì `PREVIEW_CHANGED`. Kiểm Work Order đã nằm ngay trước khi ghi, không đổi. |
| 09/12 | QUOTE-01 | `QuoteLineItem.gemstone = 10` (`QuoteLineGemstone`: slotNumber?, slotNumbers[], gemstoneOptionId, optionName, certifiedGemstoneId?, certificateNumber?). Quote mới lưu slot vào metadata dòng; quote cũ suy từ version, bỏ slot khi mơ hồ. Versions nhẫn thêm certifiedGemstoneId, certificateNumber, optionName. `slot_index` trên server bắt đầu từ 1 (đã kiểm: 1–2, 7 slot). |
