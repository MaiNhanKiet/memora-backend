# Kiểm tra tồn kho phôi nhẫn và đá thường ở luồng khách

## 1. Metadata

- Branch: `feat/design-cart-stock-check` (tạo từ `dev` khi bắt đầu làm)
- Domain: `design` (giỏ), `ordering` (tạo đơn), `catalog` (cờ còn hàng), `inventory` (đọc tồn)
- Service: `commerce-service` (+ Gateway cho trường đọc mới)
- Plan status: APPROVED (Kiệt chốt 09/12/2026). Đang triển khai trên `feat/design-cart-stock-check`.
- Updated: 09/12/2026

## 2. Hiện trạng (đọc code 09/12)

- Kho tính theo đơn vị trong `inventory.stock_lots`: `RING_BLANK` theo `template_variant_id`, `GEMSTONE` theo `gemstone_option_id`. Còn trống = `quantity_on_hand − quantity_reserved`, chỉ lô `ACTIVE`.
- Giỏ (`AddCartItem`, `UpdateCartItem`, lưu draft, `ValidateCheckout`) gọi `resolveGemstoneSelections`. Hàm này chỉ kiểm tra trạng thái catalog: biến thể, mẫu, vật liệu, tùy chọn đá đang `ACTIVE`. Riêng đá kiểm định thì kiểm tra còn trống.
- `CreateOrder` giữ đá kiểm định (`HOLD`), báo giá/P1 chuyển sang `RESERVED`. Phôi và đá thường chưa được kiểm tra.
- Phôi và đá thường chỉ được trừ khi Manager tạo lệnh sản xuất (`AllocateProductionMaterials` tăng `quantity_reserved`). Có sẵn `findAvailableStock` (chỉ đọc, dùng cho tư vấn AI) và `previewProductionMaterials` (tính vật tư cần cho một nhẫn).

## 3. Quyết định đã chốt (09/12)

| # | Chủ đề | Quyết định |
|---|---|---|
| S1 | Phương án | Chỉ kiểm tra, không giữ hàng. Không đổi logic giữ/nhả/phân bổ hiện có. |
| S2 | Vị trí kiểm tra | (a) `ValidateCheckout` trả issue `OUT_OF_STOCK` và `CreateOrder` kiểm lại trong transaction, thiếu thì `409 OUT_OF_STOCK`. (b) `AddCartItem`/`UpdateCartItem` chặn món hết hàng. (c) Thêm cờ `inStock` khi đọc giỏ và biến thể/tùy chọn đá để FE làm mờ. |
| S3 | Cách đếm | Còn trống = trong kho − đã giữ − nhu cầu của các đơn đang mở mà nhẫn chưa được phân bổ vật tư. |
| S4 | Phạm vi | Chỉ luồng khách (user và guest). Nhân viên sửa báo giá cuối / đổi gói không bị chặn. |
| S5 | Chưa có lô kho | Biến thể/tùy chọn đá chưa có lô nào coi là hết hàng. Trước khi release phải kiểm tra và nhập lô cho các món đang bán trên server. |
| S6 | Thời điểm | Làm sau khi đợt PRODU merge vào `dev`, trên nhánh riêng. |

## 4. Thiết kế đề xuất

1. **Hàm đọc chung** trong `inventory-core`, đặt sau một port để `design`/`ordering`/`catalog` dùng: `getSellableStock({ variantIds, gemstoneOptionIds }, tx?)`.
   - Trả số còn bán được cho từng biến thể và tùy chọn đá.
   - Còn bán được = tổng lô `ACTIVE` (`on_hand − reserved`) − nhu cầu mở.
   - **Nhu cầu mở** là các `ring_items` của đơn chưa ở `CANCELLED`/`EXPIRED`/`COMPLETED` và chưa có allocation lô kho đang hiệu lực. Mỗi nhẫn cần 1 phôi theo biến thể của version hiện hành, cộng các tùy chọn đá thường của version đó. Lượng đá tính đúng như `previewProductionMaterials`, dùng chung hàm thay vì viết lại.
   - Đá kiểm định giữ nguyên luồng hiện tại, không tính ở đây.
2. **Nhu cầu của lượt hiện tại:** khi checkout 2 nhẫn cùng biến thể hoặc dùng chung tùy chọn đá thì cộng dồn nhu cầu trước khi so.
3. **Thêm/sửa món trong giỏ:** món hết hàng trả `409 OUT_OF_STOCK`. Message có `variantId` hoặc `gemstoneOptionId` nằm trong phần chi tiết, theo kiểu lỗi đang dùng ở cart.
4. **`ValidateCheckout`:** thêm issue `{ draftId, code: 'OUT_OF_STOCK', message }` vào mảng `issues` hiện có, giữ nguyên hợp đồng.
5. **`CreateOrder`:** kiểm tra trong transaction `RepeatableRead` hiện có, trước khi ghi đơn. Thiếu thì `409 OUT_OF_STOCK`. Hai đơn đồng thời vẫn có thể cùng lấy món cuối (chấp nhận theo S1), Manager thấy khi phân bổ như hiện nay.
6. **Cờ đọc:** cờ `inStock` là số còn bán được > 0.
   - Gắn vào từng draft trong `GetCart`.
   - Gắn vào biến thể trong `ListTemplateVariants`/`GetTemplateConfigurationOptions` và vào tùy chọn đá khi đọc cấu hình mẫu.
   - Proto chỉ thêm trường `optional bool in_stock`, không đổi trường cũ.
7. **Luồng nhân viên** (báo giá cuối, đổi gói phía admin, tạo lệnh): không gọi hàm kiểm tra.

## 5. Còn để ngỏ (hỏi khi bắt đầu làm)

- Các trạng thái đơn tính là "đang mở" và cách nhận biết "đã phân bổ" sẽ được xác nhận lại bằng code khi triển khai. Đề xuất mặc định: mọi trạng thái trừ `CANCELLED`/`EXPIRED`/`COMPLETED`; "đã phân bổ" = có allocation `stock_lot_id` ở `RESERVED`/`ALLOCATED`/`CONSUMED`.
- Đã chốt S5. Việc cần làm trước release: đối chiếu biến thể và tùy chọn đá đang bán với `stock_lots` trên server.

## 6. Acceptance

- [ ] Giỏ chặn món hết hàng, checkout báo `OUT_OF_STOCK`, `CreateOrder` trả 409 khi thiếu.
- [ ] Đơn đang mở chưa phân bổ bị trừ vào số còn bán.
- [ ] Luồng nhân viên không đổi hành vi.
- [ ] `inStock` có trên giỏ, biến thể, tùy chọn đá; FE/Mobile được báo trường mới.
- [ ] `npm run verify -- --build` xanh.

## 7. Implementation progress log

| Ngày | Phần | Kết quả | Bằng chứng |
|---|---|---|---|
| 09/12 | Dữ liệu server | Kiểm tra: 30 biến thể đang bán chưa có lô phôi (13 lô cũ thuộc mẫu QA đã lưu trữ), 6/19 tùy chọn đá thường không có lô. Theo yêu cầu, đã seed lô mẫu `[SEED-SAMPLE]`: 30 lô phôi × 20 và 6 lô đá × 100, có phiếu `RECEIVE`. Script và rollback ở `D:/1_CAPSTON/MEMORA/server-scripts/stock-seed/`. Sau seed: 30/30 biến thể và 19/19 tùy chọn còn hàng. | `seed-sample-stock.sql`, truy vấn kiểm tra |
| 09/12 | Chặn ghi | Module `shared/sellable-stock` (domain thuần + truy vấn Prisma). Thêm vào giỏ: 409 `OUT_OF_STOCK:<json>`. Sửa item: chỉ kiểm khi đổi biến thể hoặc đá, sửa cỡ/gói/Memory không bị chặn. Checkout: issue `OUT_OF_STOCK` theo thứ tự draft, trừ dồn. Tạo đơn: kiểm lại trong transaction, 409. | 8 test tạm qua rồi xóa; truy vấn nhu cầu chạy thử trên server: 7 nhẫn mở chưa phân bổ |
| 09/12 | Cờ đọc `inStock` | Proto thêm `TemplateVariantResponse.in_stock = 15`, `GemstoneOptionResponse.in_stock = 12`, `CartItemDraft.in_stock = 18`. Gán ở `ListTemplateVariants`, `GetTemplateConfigurationOptions` (đá cần chứng chỉ không gán) và `GetCart` (mỗi draft xét riêng). Gateway DTO và Swagger đã cập nhật. | `npm run verify -- --build` PASS (276 test, boot 320 ops) |
