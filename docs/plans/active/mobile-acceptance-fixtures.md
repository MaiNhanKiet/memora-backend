# Bộ dữ liệu nghiệm thu Customer Mobile · kế hoạch

- Nguồn: mục "Gói bàn giao nên trả về cho Mobile" (mục 2) trong handoff Mobile và mục 4 của `customer-mobile-handoff.md`.
- Môi trường: chỉ có production `https://api.memora.style` (không có staging, không có PayOS sandbox).
- Trạng thái: APPROVED (Kiệt, 08/12/2026, qua câu hỏi); **tạm hoãn tạo** tài khoản và đơn (Kiệt, 08/12), làm ngay trước buổi nghiệm thu của Mobile vì đơn chưa trả P1 tự hết hạn sau 24 giờ. Cần hộp thư nhận mã đăng ký cho 2 Customer. Chưa tạo bản ghi nào ngoài ảnh gallery của BAR_001_SW (đã làm 08/12).
- Updated: 2026-12-08

## 1. Hiện trạng production (08/12)

- Tài khoản theo vai trò: CUSTOMER 11, STORE_STAFF 5, MANAGER 2, ADMIN 2, JEWELER 1, DELIVERY_STAFF 1.
- Đơn: `AWAITING_P1` 6, `AWAITING_P2` 9, `PENDING_FINAL_QUOTE` 2, `CANCELLED` 11. **Chưa có đơn nào qua sản xuất, QC hay bàn giao**, nên chưa có Memory hay Claim thật để nghiệm thu.
- Catalog: 5 mẫu `ACTIVE`; BAR_001_SW có 3 ảnh gallery, 4 mẫu còn lại gallery rỗng.

## 2. Nguyên tắc

1. Tạo qua API thật theo đúng vai trò (Customer, Manager, Store, Jeweler, Shipper), không ghi thẳng DB, để dữ liệu đi đúng luồng nghiệp vụ và ràng buộc.
2. Đánh dấu dữ liệu thử: email Customer dạng `qa.mobile.<n>@<domain của nhóm>`; ghi chú đơn bắt đầu bằng `[QA-MOBILE]`.
3. Không ghi mật khẩu, token hay khóa vào repo hoặc file gửi Mobile. Tài khoản thử gửi qua kênh riêng của nhóm.
4. Ghi định danh bản ghi (orderId, ringItemId, claimId, cardId…) và kết quả mong đợi vào mục 5.

## 3. Bản ghi cần có

| Nhóm | Bản ghi | Trạng thái cần đạt | Cách tạo | Tiền thật? |
| --- | --- | --- | --- | --- |
| Tài khoản | Customer A, Customer B (so quyền) | Đã xác minh email | Đăng ký qua API | Không |
| Catalog | Mẫu có gallery: BAR_001_SW; mẫu gallery rỗng: BYPASS_001_SW; ca 404 và cấu hình không tương thích | Có sẵn | Không cần tạo | Không |
| All-NONE | Đơn pickup và đơn delivery | Một đơn ở `AWAITING_P1`, một đơn đã qua P1 | Customer A đặt qua `POST /orders` | Có (P1 30%) |
| FP/SW | Đơn SoundWave 1 nhẫn | `AWAITING_P1` → nguồn đã upload → `SUBMITTED` | Customer A; upload âm thanh qua API | Có (P1) |
| Hai nhẫn | Đơn 2 nhẫn cùng gói, một `SHARED` một `SEPARATE` | Có nguồn và placement | Customer A | Có (P1) |
| Mixed | Đơn 1 nhẫn NONE + 1 nhẫn FP/SW | `AWAITING_P1` | Customer A | Không nếu dừng ở P1 |
| Quote cũ/mới | Đơn có Final Quote bị thay sau yêu cầu sửa | Có 2 quote | Manager duyệt yêu cầu sửa | Có (P1) |
| Hoàn tất | Đơn đã bàn giao có Memory | Qua sản xuất, QC, P3, bàn giao | Manager lập lệnh, Jeweler làm, QC, Store bàn giao | Có (P1 + P3) |
| Hậu mãi | Claim WARRANTY trên đơn hoàn tất | Có quyết định và báo giá dịch vụ | Customer tạo, Manager xử lý | Có thể (phí dịch vụ) |

## 4. Đã chốt (08/12/2026)

- **Chỉ tạo các trạng thái trước thanh toán.** Không thanh toán PayOS bằng tiền thật cho dữ liệu thử. Các ca sau thanh toán (sản xuất, P3, bàn giao, Memory, Claim) nghiệm thu khi có đơn thật đi hết luồng.
- **Nhóm tự thao tác các vai trò nhân viên trên Portal** (Manager, Jeweler, Store, Shipper) khi cần; BE ghi lại định danh bản ghi. Không chia sẻ mật khẩu cho Claude.
- **Nghiệm thu cả vân tay (FP):** nhóm có thiết bị chụp tại Store.
- **Giữ dữ liệu thử làm dữ liệu mẫu** (đánh dấu `[QA-MOBILE]`), không hủy sau nghiệm thu.

Do đó các dòng cần tiền thật ở mục 3 (đơn đã qua P1, quote cũ/mới sau P1, đơn hoàn tất, Claim) chuyển sang "chờ đơn thật".

## 5. Bàn giao cho Mobile

Sau khi tạo: bảng định danh bản ghi theo từng mục handoff, kết quả mong đợi khi gọi API, ghi chú tài khoản nào dùng cho ca nào. Không kèm credential.

## 6. Nhật ký

| Ngày | Việc | Kết quả |
| --- | --- | --- |
| 2026-12-08 | Gallery BAR_001_SW | 3 ảnh render (phối cảnh làm ảnh đại diện, cạnh, mặt trên) upload vào bucket `memora-catalog` bằng khóa `memora-commerce-catalog`, ghi `gallery_images` (cùng định dạng API gallery); `GET /catalog/templates/{id}` trả 3 ảnh đúng thứ tự, CDN trả 200. |
