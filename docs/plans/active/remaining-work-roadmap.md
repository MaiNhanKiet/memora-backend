# Kế hoạch triển khai các phần còn thiếu (sau 09/12/2026)

- Trạng thái: PROPOSED. Đợt 1, 3, 4 đã chốt quyết định. Đợt 5 còn chờ FE trả lời về công nghệ WebAR.
- Cơ sở: checklist `docs/api/main-flow-api-checklist.md` (mục "Còn thiếu"), `cart-stock-check.md`, `production-admin-setup.md`, `fe-review-be-backlog.md`, `session-handoff.md` (06/12, đã cũ), đọc code `dev@133d223`.
- Cách làm mỗi đợt: chốt câu hỏi → plan chi tiết → subagent → review → `npm run verify -- --build` → merge `dev`. Release `main` khi Kiệt bảo.

## Tổng quan

| Đợt | Nội dung | Loại | Migration | Cần chốt | Phụ thuộc |
|---|---|---|---|---|---|
| 1 | Kiểm tra tồn kho phôi/đá thường ở giỏ, checkout, tạo đơn | Code | Không | Xong code 09/12, chờ merge | Đã seed lô mẫu `[SEED-SAMPLE]` trên server |
| 2 | Release `dev` → `main`, báo FE/Mobile, cập nhật handoff | Vận hành | Không | Thời điểm | Đợt 1 (hoặc release trước rồi bật sau) |
| 3 | MF03: Manager xử lý đơn không đến nhận (gia hạn / duyệt hủy) | Code | Không (dùng `fulfillment_events`) | Xong code 09/12 | — |
| 4 | MF04: SLA claim, lịch ngày làm việc, cờ `SLA_OVERDUE`, nhắc/chuyển cấp | Code + job | `20261209090000_claim_sla` (chưa chạy server) | Xong code 09/12 | — |
| 5 | MF03-BR36: ảnh nhận diện AR cho Soundwave | Code | Có thể | Có | Quyết định công nghệ WebAR của FE |
| 6 | Dữ liệu và cấu hình còn chờ | Dữ liệu | Không | Một phần | Product, Mobile, Manager |
| 7 | Nghiệm thu bằng thao tác thật | Kiểm thử | Không | Lịch | Server, thiết bị, PayOS |
| 8 | Dọn backlog cũ | Rà soát | Không | Xong 09/12 | — |

Thứ tự đề xuất: 1 → 2 → 3 → 4 → 5, chạy 6 và 7 song song khi có người/thiết bị, 8 làm xen kẽ.

## Đợt 1 · Kiểm tra tồn kho (đã chốt)

Chi tiết và quyết định S1–S6: `cart-stock-check.md`. Hiện chưa làm dòng code nào.

1. **Kiểm dữ liệu server trước (bắt buộc):** đối chiếu các biến thể và tùy chọn đá đang bán (`ACTIVE`) với `inventory.stock_lots`. Biến thể chưa có lô bị coi là hết hàng (S5). Nếu thiếu, Manager nhập lô qua API kho trước khi bật. Cần Tailscale.
2. **Commerce `inventory-core`:** port `SELLABLE_STOCK`, hàm `getSellableStock(variantIds, gemstoneOptionIds, tx?)`.
   - Công thức: tổng lô `ACTIVE` (`on_hand − reserved`) trừ nhu cầu của đơn đang mở mà nhẫn chưa có allocation lô kho.
   - Dùng lại cách tính vật tư của `previewProductionMaterials`.
3. **`design/cart`:**
   - `AddCartItem`, `UpdateCartItem` (kể cả khi đổi biến thể) trả `409 OUT_OF_STOCK`.
   - `ValidateCheckout` thêm issue `OUT_OF_STOCK`, cộng dồn nhu cầu khi 2 nhẫn dùng chung biến thể hoặc đá.
4. **`ordering`:** `CreateOrder` kiểm lại trong transaction `RepeatableRead`, thiếu thì `409 OUT_OF_STOCK`. Luồng nhân viên không gọi (S4).
5. **Cờ `inStock`:** thêm `optional bool in_stock` vào draft của giỏ, biến thể (`ListTemplateVariants`, `GetTemplateConfigurationOptions`) và tùy chọn đá. Cập nhật Gateway DTO và Swagger.
6. **Test:** unit cho công thức, cộng dồn, đơn đã phân bổ không bị trừ hai lần, biến thể chưa có lô.
7. **Câu hỏi còn mở** (đề xuất mặc định trong `cart-stock-check.md` §5):
   - Trạng thái đơn nào tính là "đang mở".
   - Thế nào là "đã phân bổ".

Ước lượng: 1 nhánh `feat/design-cart-stock-check`, 2 subagent (inventory + cart/ordering, Gateway).

## Đợt 2 · Release và bàn giao

1. Release `dev` → `main`: PRODU 8 API, đổi chất liệu giỏ, tồn kho (nếu xong đợt 1). Chạy `npm run verify -- --build` trên `main`, push, kiểm health và số operations.
2. Tin gửi FE/Mobile:
   - Đổi chất liệu: `templateVariantId`, `409 VARIANT_CHANGE_CONFLICT:<json>`, `TEMPLATE_VARIANT_NOT_AVAILABLE`, `TEMPLATE_VARIANT_NOT_IN_TEMPLATE`.
   - Tồn kho: `OUT_OF_STOCK`, `inStock`.
   - Portal Manager: 8 API PRODU và mã lỗi.
3. Viết lại `session-handoff.md` theo trạng thái 09/12. File này đang dừng ở 06/12; OSRM đã có trong compose.

## Đợt 3 · MF03 đơn không đến nhận (AF06, AF19, BR23)

**Đã có:**
- Job nhắc ngày 3/7/14.
- Ngày 30 tạo sự kiện `PICKUP_MANAGER_CASE` (`fulfillment_events`) hoặc `UNCLAIMED_REVIEW_30` cho claim.
- Mẫu email `UNCLAIMED_REMINDER`, `UNCLAIMED_MANAGER_REVIEW`.
- `POST /admin/orders/:orderId/delivery-follow-ups` cho giao nhà.
- `POST /admin/orders/:orderId/cancel-requests/:requestId/decision`.

**Thiếu:**
- API Manager xem danh sách case quá 30 ngày.
- Quyết định cho đơn nhận tại Store:
  - `EXTEND`: gia hạn, đặt mốc nhắc mới.
  - `APPROVE_CANCELLATION`: chưa trả đủ, khấu trừ theo MF02 A1, không vượt số tiền đã trả thực tế (BR23).
  - `CONTACT/RESCHEDULE`: đơn đã trả đủ, giữ an toàn, không tự bán lại.
- Ghi lý do và audit. Không tự hủy.

**Đã chốt (09/12):**

| # | Chủ đề | Quyết định |
|---|---|---|
| U1 | Route | Route riêng. `GET /admin/orders/unclaimed-cases` liệt kê case quá 30 ngày (lọc đã trả/chưa trả, đang gia hạn). `POST /admin/orders/{orderId}/unclaimed-case/decision` nhận `decision: EXTEND \| FOLLOW_UP \| CANCEL` và `reason` bắt buộc. `CANCEL` dùng lại logic hủy sau Lock có sẵn: chi phí khấu trừ kèm chứng từ, không vượt số đã trả thực tế (BR23). |
| U2 | Gia hạn | Manager nhập hạn mới, tối đa 30 ngày kể từ lúc quyết định. Gửi một lời nhắc 3 ngày trước hạn. Quá hạn thì mở lại case cho Manager. |
| U3 | Đơn đã trả đủ | Chỉ `EXTEND` hoặc `FOLLOW_UP` (giữ nhẫn an toàn, liên hệ, hẹn lại). `CANCEL` chỉ cho đơn chưa trả đủ, trường hợp còn lại trả `409`. Không tự bán lại. |
| U4 | AF19 | Coi như đã có: luồng `cancel-requests` hiện cho khách gửi yêu cầu ở `PRODUCTION_AUTHORIZED`/`IN_PRODUCTION`/`READY_FOR_HANDOVER`, Manager duyệt kèm chi phí. Kiểm lại khi nghiệm thu. |
| U5 | Xử lý nhẫn khi hủy | Manager chọn `HOLD`, `SCRAP` hoặc `RECYCLE_MATERIAL`. Chỉ ghi vào audit và đơn, không tạo biến động kho; kho xử lý tay sau. |
| U6 | Quyền | Role `MANAGER` + `ORDER_MANAGE_OPERATIONS`, như route duyệt hủy. Không thêm quyền mới. |

Không tự hủy đơn. Mỗi quyết định lưu người quyết, lý do và thời điểm.

Migration: có thể cần bảng/cột lưu quyết định nếu không dùng `fulfillment_events`.

## Đợt 4 · MF04 SLA claim (BR29, BR30, AF02, AF16)

**Yêu cầu:**
- Mốc SLA:
  - Triage ≤ 1 ngày làm việc.
  - Manager quyết định ≤ 2 ngày.
  - Kiểm định ≤ 3 ngày kể từ lúc nhận nhẫn.
  - Báo giá ≤ 2 ngày sau `MAINTENANCE_ELIGIBLE`.
  - Sửa/làm lại theo `target_completion_at`.
- Ngày làm việc là thứ 2 đến thứ 7, trừ ngày lễ do Manager cấu hình.
- `SLA_OVERDUE` chỉ là cờ, không tự đóng claim.
- Tạm dừng/tiếp tục SLA phải có lý do và audit. Claim luôn có Claim Owner.

**Hiện có:** `claims.target_completion_at`, `status`, `processing_status`. Chưa có code SLA.

**Đề xuất:**
1. Migration Operations:
   - Bảng `after_sales.business_holidays`.
   - Trên `claims`: thêm cột `sla_overdue_at`/`sla_paused_at`/`sla_pause_reason`, hoặc bảng `claim_sla_milestones`.
2. Hàm tính hạn theo ngày làm việc (domain, không phụ thuộc Prisma) và job BullMQ quét định kỳ để gắn cờ.
3. Thông báo: gửi Claim Owner và Manager qua Experience notifications, cần mẫu mới.
4. API:
   - Manager quản lý ngày lễ (CRUD).
   - Tạm dừng/tiếp tục SLA có lý do.
   - Trả `slaOverdue` và các hạn trong chi tiết và danh sách claim, có lọc theo quá hạn.

**Đã chốt (09/12):**

| # | Chủ đề | Quyết định |
|---|---|---|
| L1 | Lưu trữ | Migration Operations: bảng `after_sales.claim_sla_milestones`, mỗi mốc một dòng (`TRIAGE`, `DECISION`, `INSPECTION`, `QUOTE`, `COMPLETION`). Cột: `due_at`, `met_at`, `overdue_at`, `paused_at`, tổng thời gian đã tạm dừng, lý do, người thao tác. Thêm bảng `after_sales.business_holidays`. |
| L2 | Chuyển cấp | Email qua hệ thống thông báo có sẵn. Báo Claim Owner (`assigned_manager_id`) ngay khi quá hạn. Quá thêm 1 ngày làm việc mà chưa xử lý, hoặc claim chưa có Owner, thì báo mọi Manager. Mỗi mốc mỗi cấp chỉ gửi một lần. |
| L3 | Tạm dừng | Manager tạm dừng và tiếp tục bằng tay, bắt buộc có lý do, chỉ khi đang chờ khách (bổ sung thông tin, gửi nhẫn, thanh toán báo giá). Thời gian tạm dừng cộng vào hạn. Có audit. |
| L4 | Cách tính hạn | Hết ngày làm việc thứ N (23:59 Asia/Ho_Chi_Minh). Ngày làm việc là thứ 2 đến thứ 7, trừ ngày trong `business_holidays`. |
| L5 | Ngày lễ | Manager quản lý bằng quyền `CLAIM_DECIDE`: `GET/POST/DELETE /admin/after-sales/holidays`. |
| L6 | Job | Quét mỗi 15 phút, chỉ đọc các mốc chưa xong đã tới hạn. Gắn cờ, không tự đóng claim, không sửa mốc thời gian gốc. |

**Mốc bắt đầu đề xuất** (chỉnh khi viết plan chi tiết):

| Mốc | Bắt đầu tính | Hạn |
|---|---|---|
| Triage | Lúc `submitted_at` | 1 ngày |
| Decision | Khi rời `TRIAGE_PENDING` | 2 ngày |
| Inspection | Khi có sự kiện nhận nhẫn (custody RECEIVED) | 3 ngày |
| Quote | Khi `MAINTENANCE_ELIGIBLE` | 2 ngày |
| Completion | — | Theo `target_completion_at` |

Mốc được đánh dấu xong khi claim sang bước kế tiếp.

**API đọc:** chi tiết claim trả `sla` gồm các mốc, `overdue` và `paused`. Danh sách claim của Manager có lọc `slaOverdue=true`.

## Đợt 5 · Ảnh nhận diện AR cho Soundwave (BR36, AF25)

**Hiện có:** cột `memory.memory_cards.ar_target_asset_key` và trả ra trong DTO thẻ Memory, nhưng chưa nơi nào ghi giá trị.

**Cần chốt trước:**
1. FE dùng công nghệ WebAR nào (MindAR, 8th Wall, model-viewer...) và định dạng target cần có: ảnh PNG hay file biên dịch `.mind`?
2. Nguồn ảnh:
   - BE tự sinh từ artwork soundwave đã khóa (Operations personalization / production package).
   - Hoặc Staff chụp nhẫn thật lúc QC/bàn giao rồi upload.
3. Thời điểm ghi: lúc khóa thiết kế, lúc QC PASS hay lúc bàn giao? Đổi thiết kế sau đó thì thay target thế nào?
4. Ai được tải target: người có Access Grant/PIN hợp lệ, qua URL ký sẵn ngắn hạn. Nhận diện ảnh không thay cho quyền truy cập (MF03 §5.4).

**Hướng đề xuất (nếu chọn BE tự sinh PNG):**
- Operations xuất PNG từ artwork khóa.
- Experience nhận qua RPC nội bộ và lưu vào bucket private.
- `GET` thẻ trả URL ký sẵn.
- Không nhận diện được thì dùng trang Memory/audio fallback như hiện có.

## Đợt 6 · Dữ liệu và cấu hình

| Việc | Ai | Cách |
|---|---|---|
| Laser profile, route sản xuất, kỹ năng thợ | Manager | Nhập qua PRODU-006/007/009/028. Có thể soạn script gọi API từ danh sách Manager cung cấp. |
| Lô kho phôi/đá cho món đang bán | Manager | API kho có sẵn. Bắt buộc trước khi bật đợt 1. |
| Bộ sưu tập Nocturne, Lumière | Product | Gán biến thể qua `PATCH /admin/catalog/variants/:variantId`. |
| Google login Android | Mobile + Kiệt | Mobile gửi host App Link và package ID. Đặt `assetlinks.json`, điền `MOBILE_APP_LINK_BASE_URL` trong `gateway.env`. |
| Dữ liệu nghiệm thu Mobile | Kiệt | `mobile-acceptance-fixtures.md`, tạo ngay trước buổi nghiệm thu. Cần 2 hộp thư OTP. |

## Đợt 7 · Nghiệm thu bằng thao tác thật

Mỗi mục ghi kết quả vào plan gốc:

1. **All-NONE P1/P3 qua PayOS thật:** webhook, job hết hạn P1, `CASH_NOT_ALLOWED`.
2. **PRODU:** tạo laser profile → duyệt → tạo route → ghi kỹ năng → `GET /admin/production/routes?orderId&ringItemId` → tạo lệnh → phân công.
3. **Đổi chất liệu giỏ:** đổi hợp lệ, đổi vướng đá/cỡ (409), checkout sau khi đổi.
4. **Báo giá hậu mãi SQ-01..04** trên claim thật.
5. **Thu vân tay FP-02/03** với máy quét thật: rút consent, gửi lại `requestId`, `ATTEMPT_PENDING`.
6. **Preview hình khắc PV-01**, hư hỏng/thiếu nhẫn trước bàn giao (MF03-AF15), ORDER-026.
7. **E2E bảo hành và đổi trả** theo `session-handoff.md` §4.3.

## Đợt 8 · Dọn backlog (xong 09/12)

| # | Việc | Kết quả |
|---|---|---|
| 1 | Mục 🟡 của Duy trong `fe-review-be-backlog.md` | Kiểm code: 3.4, 4.14, 4.15, 4.16 đánh ✅ (1.3 đã ✅ từ 05/12). 1.12 code đủ, chuyển sang nghiệm thu máy laser thật (đợt 7). |
| 2 | Đóng 3.9 (tiền mặt) | Đóng: tạm tắt tiền mặt cho mọi đơn (`409 CASH_NOT_ALLOWED`). |
| 3 | BM04 | Giữ SQL gốc 74 bảng; thêm phụ lục `db/MEMORA_BM04_Addendum.md` (12 bảng mới, cột và CHECK mới, migration tạo ra). |
| 4 | 4 cặp DTO trùng tên | Đóng: mỗi tên chỉ còn một class. |
| 5 | Bảng "API theo role" | Script `npm run docs:api-by-role` (thêm `-- --check` để kiểm lệch) sinh `docs/api/api-by-role.md` từ decorator Gateway và RBAC: 332 route (330 Swagger + 2 health). |
| 6 | Permission không còn route dùng | `DESIGN_CHANGE_REQUEST_OWN`, `DESIGN_CHANGE_APPROVE` giữ trong danh mục, ghi chú trong `permissions.ts` và `iam-permission-matrix.md`. |
| 7 | Tài liệu nhắc PERSO-023..025 | Ghi chú "đã gỡ 09/12" ở backlog FE, ma trận quyền và 4 plan cũ; nội dung cũ giữ làm lịch sử. |
| 8 | `session-handoff.md` | Viết lại theo trạng thái sau release `main@343bad6`. |
| 9 | Cache catalog | Làm 09/12 bằng Redis riêng thay vì Valkey (`catalog-read-cache.md`). |

## Nhật ký

| Ngày | Đợt | Kết quả |
|---|---|---|
| 09/12 | — | Lập kế hoạch |
| 09/12 | 3, 4 | Chốt U1–U6 và L1–L6 |
| 09/12 | 1 | Seed lô mẫu trên server; code chặn ghi + cờ `inStock`; verify PASS |
| 09/12 | 3 | `ListUnclaimedCases`/`DecideUnclaimedCase` (Operations), `CancelUnclaimedOrder` (Commerce, dùng chung `applyDecision` với duyệt hủy). Trạng thái case suy từ `fulfillment_events`. Giới hạn: hủy vẫn theo luật hủy sau Lock hiện có (chỉ All-NONE, không có link PayOS đang chờ). |
| 09/12 | 4 | Feature `after-sales/claim-sla`: 2 bảng, job BullMQ 15 phút, 5 route. Giới hạn: QUOTE "met" lấy thời điểm job thấy quote (trễ ≤15 phút); COMPLETION chỉ xuất hiện khi có `target_completion_at` (hiện chưa nơi nào ghi); "mọi Manager" dùng email cấu hình `OPERATIONS_PICKUP_MANAGER_EMAIL` vì IAM chưa có RPC lọc theo role. |
| 09/12 | 3, 4 | `npm run verify -- --build` PASS (276 test, boot 327 ops) |
| 09/12 | 8 | Dọn backlog và tài liệu: backlog FE, BM04 phụ lục, API theo role, ghi chú permission, handoff |
| 10/12 | 4 | Sửa mốc COMPLETION: Manager nhập `targetCompletionAt` khi duyệt 5 quyết định có làm việc trên nhẫn (bắt buộc), đổi qua `PUT /admin/claims/{claimId}/target-completion` có lý do (sự kiện `TARGET_COMPLETION_CHANGED`, migration Operations `20261210170000`). Kiệt chốt trong chat. `npm run verify -- --build` PASS (593 test, 374 ops). |
