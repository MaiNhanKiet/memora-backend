# Checklist API theo main flow (MF01–MF04)

Cập nhật 10/12/2026: **Production `main@f5628cb`** (377 thao tác): bản rà FE 10/12 (mục 01–09, 04b) và đồng bộ đơn guest. Bản trước `main@4cef299` (374 thao tác): cấu hình tập trung, audit log, hộp thư thông báo + SSE, outbox + FCM, 12 loại thông báo mới, template Memory, ngày hoàn tất dự kiến của claim.
Mốc trước 09/12/2026 (tối muộn).
- **Production `main@84235d6`** (334 thao tác): xử lý 10 mục trong bản rà FE `BE_REVIEW_OPEN_7054628` ([kế hoạch](../plans/archive/fe-review-open-7054628.md)).
- **Bản trước `main@8891509`** (331 thao tác): đăng nhập Google trên Mobile quay về app bằng scheme riêng ([kế hoạch](../plans/archive/mobile-google-redirect-uri.md)).
- **Bản trước `main@4500c7f`** (331 thao tác): cache API đọc catalog trên Redis riêng `memora-redis-cache`, không đổi hợp đồng API ([kế hoạch](../plans/archive/catalog-read-cache.md)). Bản khuya `main@7054628` (331 thao tác): kiểm tồn kho trước Production Lock và route thử lại Lock R54 ([kế hoạch](../plans/archive/lock-stock-check.md)). Bản tối `main@343bad6` (330 thao tác): vòng sửa thiết kế V1/V2 và tạm tắt tiền mặt ([kế hoạch](../plans/archive/design-review-v1-v2.md)). Bản release chiều cùng ngày `main@88581ee` (329 thao tác) đã thêm 8 API quản trị sản xuất PRODU, kiểm tra tồn kho và đổi chất liệu trong giỏ ([kế hoạch](../plans/archive/cart-stock-check.md)), đơn không đến nhận và SLA hậu mãi ([lộ trình](../plans/active/remaining-work-roadmap.md)), phản hồi FE 09/12 ([kế hoạch](../plans/archive/fe-handoff-open-1209.md)). Mốc trước: 08/12/2026, 312 thao tác ở `main@efb684c`.

Nguồn: [MF01](../requirements/MF01.md) · [MF02](../requirements/MF02.md) · [MF03](../requirements/MF03.md) · [MF04](../requirements/MF04.md) (mục 4.2 và 8.4), [BM04 Review 2](../requirements/MEMORA_BM04_Review2_Commitment.md) (F-01..F-13), [BM04 74 bảng](../../db/MEMORA_BM04_PostgreSQL_74_tables.sql), các plan trong [docs/plans](../plans/).

**Cách đọc**

- Bảng của từng MF đi theo thứ tự bước trong mục 4.2 của MF đó.
- **Service** là service sở hữu nghiệp vụ và dữ liệu (Commerce, Operations, Experience, IAM). Gateway chỉ nhận HTTP rồi gọi gRPC sang service này.
- **Gọi sang service khác** là contract mà API cần ngoài service sở hữu: gRPC giữa các service, hoặc hệ thống ngoài (PayOS, Python worker, LightRAG, ESP32, object storage). Mọi route đều qua IAM để xác thực, nên cột này không ghi lại.
- **Nhánh** lấy `dev` làm chuẩn:
  - ✅ dev: đã có trên `dev`.
  - 🟡 Chờ nghiệm thu: đã có trên `dev` và đã thử local, chờ nghiệm thu trên staging (nhánh `DuyPQ` đã hợp nhất vào `dev`).
  - ❌ Chưa có: chưa có trên `dev` ở mốc đối chiếu.
  - (nội bộ): chạy qua gRPC, MQTT hoặc queue, không có route HTTP.
- Bảng API của mỗi MF chia theo bước. Ô **API** ghi mã API (in đậm) rồi method và đường dẫn. Dòng không có mã là bước requirement chưa có mã API.
- Một API dùng ở nhiều bước (ví dụ ORDER-016 cho P1, P2, P3) được ghi lại ở mỗi bước.
- **Làm gì**: việc API làm, tóm tắt từ Swagger và plan.
- **Role**: ai gọi được API, lấy từ code chứ không đoán.
  - Dòng 1 là role được cấp quyền (RBAC v1.3), dòng 2 là mã quyền mà Gateway kiểm tra (`@RequirePermissions`). Đổi gán quyền trong IAM thì role đổi theo, không cần sửa code.
  - "User đã đăng nhập, chỉ dữ liệu của mình": route không đòi mã quyền; service sở hữu kiểm tra người gọi là chủ đơn, chủ thẻ hoặc chủ giỏ.
  - "khách vãng lai (phiên guest)" hoặc "khách đã xác minh email": route cũng nhận khách chưa có tài khoản.
  - Route có hai phạm vi (hàng chờ Claim, lệnh sản xuất) ghi từng role với phần dữ liệu họ thấy.
  - "—" là API chưa có, chưa xác định role.
- **Bảng truy vấn**: bảng PostgreSQL mà API thật sự đọc hoặc ghi.
  - Lấy bằng phân tích tĩnh code: route Gateway → RPC → use case, repository → model Prisma hoặc SQL raw. Lấy code `dev`.
  - **Ghi** gồm insert, update, delete. Một số API GET cũng ghi, vì đọc phiên hoặc thẻ sẽ chuyển bản ghi quá hạn sang hết hạn (lazy expiry).
  - Có cả bảng của service khác khi Gateway gọi thẳng service đó, ví dụ ORDER-001 ghi `memory.memory_cards` qua Experience.
  - Bảng có dấu † không thuộc 74 bảng BM04.
  - _Dự kiến._ là bảng suy từ BM04 cho API chưa làm, cần xác nhận khi lập plan.

Khi một API được merge vào `dev`, sửa ô **Nhánh** của dòng đó. Khi thêm mã API mới, thêm dòng vào đúng bước.

## Tổng quan

| Main flow | Dòng API | ✅ dev | 🟡 Chờ nghiệm thu | ❌ Chưa có |
| --- | --- | --- | --- | --- |
| MF01 | 96 | 96 | 0 | 0 |
| MF02 | 52 | 52 | 0 | 0 |
| MF03 | 48 | 47 | 1 | 0 |
| MF04 | 26 | 26 | 0 | 0 |
| Hỗ trợ chung | 19 | 19 | 0 | 0 |
| Route bổ sung chưa có mã API | 57 | 57 | 0 | 0 |

Đếm từ các dòng thật ngày 09/12/2026. "✅ dev" là đã có code trên `dev` và đã release lên production `main@84235d6` (MF03 dòng 45, AR target, đã release `main@c83291d` nhưng chờ bật công tắc); chưa có nghĩa là đã nghiệm thu bằng thao tác thật (xem mục "Còn thiếu hoặc chờ nghiệm thu"). Không còn dòng ❌; dòng 🟡 là ngoại lệ hư hỏng, thiếu nhẫn trước bàn giao (MF03-AF15). ORDER-026 (MF04) tính ✅ nhưng ô Nhánh còn ghi chú 🟡 phần kiểm phiên bản và số tiền. Kế hoạch các phần còn lại: [lộ trình](../plans/active/remaining-work-roadmap.md).

## Quyết định đã chốt với FE (04/12/2026)

Chốt sau khi rà `BE_CHECKLIST_REVIEW.md` của FE. Requirement đã sửa theo: [MF01](../requirements/MF01.md) (AF06, BR31) và [MF03](../requirements/MF03.md) (AF08, AF09, AF11, AF13, AF14, BR12, BR16, BR18), các dòng đổi ghi "Chốt 2026-12-04".

| Chủ đề | Quyết định |
| --- | --- |
| Store | **Hệ thống chỉ có một Store.** Không có bảng, cột, bộ lọc hay quyền theo Store. Admin order, hàng chờ Claim, lệnh sản xuất, Finance và thiết bị vân tay kiểm theo mã quyền và chủ dữ liệu. Seed "hai Store" trong case nghiệm thu bỏ. |
| Giao nhận (MF03) | Theo Delivery Operations: hệ thống phân shipper, Manager phát hành chuyến, shipper không accept/decline mà báo sự cố. QR là cách xác minh duy nhất khi bàn giao, OTP/magic link chỉ để mở hoặc cấp lại QR (thu hồi QR cũ). Bỏ `HANDOVER_OVERRIDE`. Mỗi lần giao hụt trả kiện về Store trong ngày; sau lượt hụt thực tế thứ 2 chuyển sang nhận tại Store. |
| Giỏ khách sau đăng nhập (MF01-BR31) | BE thêm API gộp giỏ (đề xuất `POST /cart/claim-guest`, Bearer + `X-Guest-Session`, idempotent). Sau đăng nhập FE gọi song song API này và AI-005; chỉ bỏ token guest khi cả hai thành công. Swagger AI-005 sửa câu "Drop the guest token afterwards". |
| Chất lượng ảnh vân tay (MF01-AF06) | Điểm chất lượng chỉ là gợi ý `PASS`/`LOW_QUALITY`; nhân viên xem ảnh và quyết định chọn hoặc loại. Giữ code, đã sửa MF01-AF06. |
| SoundWave hai nhẫn dùng chung file (PERSO-035) | Mỗi nhẫn chọn đoạn 3 giây, kiểu sóng và artwork riêng theo Ring Item Version; chỉ file nguồn dùng chung (đúng MF01 mục SHARED). Code hiện lưu một đoạn cho cả nguồn, BE sửa. |
| Nội dung Memory (MF01-BR19, MEMOR-008) | Không bắt buộc khi gửi duyệt thiết kế. Chỉ nhẫn FP/SW bật Memory, sửa được sau P1 thành công và cả sau bàn giao. PUT nội dung nhận expected revision để hai tab không ghi đè. |
| Kích hoạt Memory (MF03-BR33) | Hệ thống tự kích hoạt sau bàn giao đủ đơn, không cần khách opt-in, retry theo từng nhẫn. MEMOR-003 chỉ còn để thử lại khi tự động lỗi. |
| Người nhận lời mời Memory (MEMOR-010, 013) | Phải xác minh OTP gửi tới đúng email được mời; chuyển tiếp link không dùng được. BE gửi email lời mời. |
| Khôi phục đơn guest (G01, MF01-BR07) | Guest OTP lại đúng email đã dùng khi đặt thì xem lại được các đơn All-NONE tạo bằng email đó, kể cả trên thiết bị khác. Không tự gộp vào tài khoản. |
| Route chỉ yêu cầu đăng nhập | Giữ RBAC như hiện tại (không thêm mã quyền `*_OWN`): service kiểm chủ sở hữu, nhân viên chỉ thao tác trên dữ liệu của chính họ. |
| Huỷ sau Lock (MF02-AF15, G07) | Một Manager duyệt hoặc từ chối kèm lý do. Khấu trừ = chi phí thực tế (vật tư đã tiêu, công đã làm) Manager nhập kèm bằng chứng, tối đa bằng số khách đã trả; hoàn phần còn lại. |
| Quyền Finance (G07) | Dùng quyền có sẵn: đọc giao dịch `ORDER_READ_OPERATIONS`, hoàn tiền và đối soát `ORDER_MANAGE_OPERATIONS`. Không đổi RBAC. |
| Final QC độc lập (G08) | Giữ đúng code: người QC không được là người từng được giao hoặc từng làm công đoạn nào của nhẫn (kể cả làm lại), và phải có `FINAL_QC` (MANAGER). |
| Lịch giao (G09, MF03) | Thứ 2–thứ 7, một khung 9h–18h, ngày sớm nhất E+2 (chốt lại 06/12, quyết định 4A: 2 ngày lịch kể từ lúc email mời đặt lịch được gửi, bỏ Chủ nhật). Nhắc D-3, chốt tuyến D-2, báo ngày giao D-1. Giao lại do lỗi khách thu 30.000đ qua PayOS trước khi xuất; lỗi Store hoặc shipper miễn phí. |
| QR bàn giao (G10, MF03-BR12) | Sau khi quét QR thành công phải hoàn tất bàn giao trong 15 phút, quá hạn thì quét lại. |
| Bảo hành, gói và giá dịch vụ (G11, MF04 §4.6) | Bảo hành 12 tháng tự có (cả lỗi khắc FP/SW); đổi trả 7 ngày khi lỗi nghiêm trọng. Gói duy nhất `POLISHING_3Y` (đổi tên từ `LIFETIME_POLISHING`) 500.000đ/nhẫn, chỉ mua lúc đặt nhẫn, thời hạn 3 năm từ kích hoạt, 2 lượt mỗi kỳ 12 tháng (tối đa 6), không cộng dồn, hết hạn thì `EXPIRED`. Không có gói thì trả phí từng lần: đánh bóng 150.000đ, đổi size 300.000đ (+ vật liệu), siết/gắn đá 200.000đ/viên, khắc lại khi mòn và sửa nặng báo giá theo ca. Đổi trả nhẫn thì huỷ gói, hoàn giá gói nếu chưa dùng. Sửa hoặc làm lại theo bảo hành giữ mốc gốc, phần sửa bảo hành tối thiểu 30 ngày. Nhận và trả nhẫn hậu mãi chỉ tại Store. BE cần: đổi mã gói sang `POLISHING_3Y` (enum DTO giỏ hàng, seed `PLAN_POLISHING_3Y`, ngừng `PLAN_LIFETIME_POLISHING`, chuyển các draft và đơn đang lưu mã cũ), seed giá `SERVICE`, kích hoạt gói và bảo hành khi bàn giao, quyết định Claim, phát hành Service Quote, trừ lượt khi đóng Claim. |
| Hoàn tiền, SLA, thanh toán hậu mãi (MF04) | Đổi trả: hoàn số khách thực trả cho các dòng của nhẫn đó (kể cả gói nếu chưa dùng), khoản điều chỉnh cấp đơn chia theo tỷ lệ giá hai nhẫn, phí giao không hoàn trừ khi lỗi MEMORA; hoàn bằng chuyển khoản có chứng từ. Không nhận lại nhẫn sau sửa: nhắc 3/7/14, ngày 30 báo Manager, không tự đóng Claim. Ngày làm việc của SLA: thứ 2–thứ 7 trừ lễ. Phí dịch vụ hậu mãi chỉ qua PayOS. Guest gửi Claim xác minh OTP email. |
| Link media Memory (G12) | Link ký sẵn sống 15 phút. Thu hồi quyền chặn cấp link mới ngay; link đã cấp tự hết hạn. |
| Design Code (G03, MF01-BR29) | Tạo bản nháp mới từ cấu hình bản gốc, kiểm lại variant/đá và tính giá hiện hành; không giữ viên đá định danh hay giá cũ. |
| Thông báo | Giai đoạn này chỉ email: QC đạt (mở đặt ngày), hoá đơn, nhắc chưa nhận ngày 3/7/14 (ngày 30 báo Manager), D-3, D-1, giao hụt, lời mời Memory. Shipper nhận thông báo trong app khi chuyến được phát hành. Thông báo trong web làm sau. |
| Xoá draft khỏi giỏ (DESIG-004) | Xoá thật (giữ code). Sửa Swagger bỏ chữ "xoá mềm". Draft đã chuyển thành đơn vẫn giữ lịch sử qua luồng tạo đơn. |
| ORDER-025 mã trả về | 201 (giữ code), sửa Swagger. |
| BE nhận sửa (không cần Product) | P2 → Production Lock cho FP/SW; bỏ hạn 7 ngày của Final Quote (MF02-BR06); reset PIN phải xác minh mã; đặt PIN, đổi PIN, gửi lời mời yêu cầu thẻ `ACTIVE`; PIN chuyển khỏi query string; hệ thống tự kích hoạt Memory sau bàn giao (MF03-BR33); chặn Memory cho nhẫn NONE (MF01-BR17); kiểm consent khi lưu vị trí khắc, duyệt, gửi duyệt; lưu vị trí khắc tạo version mới thay vì đưa về DRAFT (MF02-AF01); REWORK nhận bằng chứng (MF02-AF10); luồng huỷ sau Lock có Manager duyệt; P1 quá 24 giờ chuyển `EXPIRED_UNPAID`. |
| Swagger BE sửa cho khớp code | PERSO-004 enum `SHARED`/`SEPARATE`/`N/A`; PERSO-012 thêm `PENDING`; quote line có `ringItemId`; INVEN-008 TTL giữ đá kiểm định 7 ngày, xoá hạn khi Lock; DESIG-004 xoá thật; ORDER-025 trả 201; AI-005 giữ token guest tới khi gộp giỏ. |

## Quyết định bổ sung (07/12/2026)

Chốt với Kiệt ngày 07/12 khi xử lý báo cáo đối chiếu của FE. Chi tiết và mã mục ở [kế hoạch](../plans/archive/fe-handoff-remediation.md).

| Chủ đề | Quyết định |
| --- | --- |
| Địa chỉ giao và vùng giao | Chọn phường từ danh sách 168 phường TP.HCM (2 cấp, bỏ quận). Gợi ý địa chỉ qua BE bằng VietMap (chỉ dùng cho học tập, key ở server). Vùng giao: ≤ 30 km đường bộ từ Store và điểm ghim cách đường ≤ 500 m (env `OPERATIONS_DELIVERY_MAX_ROAD_KM`, `OPERATIONS_DELIVERY_MAX_SNAP_METERS`). VietMap lỗi hoặc hết quota thì khách chọn phường, gõ tay, kéo ghim. Chưa cache. |
| Phí giao hàng | Miễn phí giao tận nhà cho mọi đơn trong vùng giao; `deliveryAmount` khác 0 trả 400 `DELIVERY_IS_FREE`. Phí giao lại 30.000đ do lỗi khách vẫn thu. |
| Đơn All-NONE | Tự chốt Final Quote và xác nhận ngay khi checkout (`confirmFinalQuote` + `expectedTotal`), khoá sản xuất sau xác nhận, không thu tiền trước, thanh toán 100% trước bàn giao. Ngoại lệ chuyển Manager. Giá lệch trả 409 `PRICE_CHANGED`. |
| Final Quote | Không hết hạn theo ngày (MF02-BR06); `validUntil` chỉ để tham khảo. |
| Lịch giao | E+2 theo ngày lịch từ lúc email mời đặt lịch được gửi, bỏ Chủ nhật (quyết định 4A, 06/12). Giữ 85% sức chứa mở đặt lịch, xuất phát 08:00, 10 phút mỗi điểm, hạn thanh toán 15:00 D-1. |
| Khung giờ D-1 | Khách phản hồi (`OK` hoặc `NOT_AVAILABLE`) trước 20:00 D-1; không phản hồi coi như đồng ý, không tính phí. `PUBLISH` chuyến chỉ khi email khung giờ của mọi điểm đã `SENT`. |
| Nhận kiện | Shipper chịu trách nhiệm khi nhận đủ lô: quét chỉ ghi nhận; `START_TRIP` cần đủ kiện rồi cả lô sang `OUT_FOR_DELIVERY`. |
| QR nhận tại Store | Khách mất QR tự cấp lại bằng OTP qua email đã xác minh, QR cũ bị thu hồi. |
| Work Order | Hệ thống chọn lô vật tư, Manager xem trước (`preview`), tạo kèm `expectedRouteVersion`. |
| Phân quyền vai trò | Chỉ ADMIN gán hoặc gỡ ADMIN; CUSTOMER không gán hoặc gỡ thủ công; không tự gỡ vai trò của mình; luôn còn ít nhất một ADMIN hoạt động. |
| Văn bản chính sách | FE giữ nội dung theo version; BE chỉ trả mã version (`privacyNoticeVersion`, `consentPolicyVersion`). |

## MF01 · Cấu hình và đặt nhẫn (WF-01)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| MF01-S01 | Xem catalog, tư vấn AI | F-01, F-11 | catalog.ring_templates, template_variants, materials, gemstone_options, gemstone_slots; platform.ai_conversations, ai_messages, lightrag_knowledge_documents |
| MF01-S02 | Cấu hình nhẫn, xem 3D | F-01 | catalog.*, inventory.certified_gemstones |
| MF01-S03 | Ước tính giá, giỏ hàng, chia sẻ, chọn gói bảo dưỡng | F-01, F-03 | pricing.price_items, price_versions, pricing_rules; design.carts, ring_design_drafts, design_codes; platform.share_links |
| MF01-S04 | Checkout, xác minh danh tính | F-03, F-02 | iam.users (V3); design.carts |
| MF01-S05 | Tạo đơn, báo giá tạm | F-03 | ordering.orders, ring_items, ring_item_versions, ring_item_version_gemstones, quotes, quote_items; inventory.allocations; memory.memory_cards |
| MF01-S06 | Thanh toán cọc P1 (chỉ đơn có FP/SW) | F-02, F-03 | ordering.payment_transactions, payment_item_allocations |
| MF01-S07a | Consent | F-02, F-13 | personalization.consents, consent_ring_items |
| MF01-S07b | Lấy vân tay tại cửa hàng (FP) | F-02 | personalization.capture_sessions, capture_attempts, personalization_sources, source_bindings |
| MF01-S07c | Tải hoặc ghi âm soundwave (SW) | F-02, F-12 | personalization.personalization_sources, source_bindings |
| MF01-S07d | Xử lý nguồn qua Python, chạy lại, lấy lại | F-02, F-12 | personalization.personalization_sources, source_bindings |
| MF01-S07e | SW: chọn đoạn 3 giây, kiểu sóng | F-12 | personalization.personalization_sources |
| MF01-S07f | FP: khung, cắt, chốt artwork | F-12 | personalization.personalization_sources |
| MF01-S07g | FP: vị trí, tỉ lệ, góc khắc | F-12 | personalization.personalization_placements |
| MF01-S07h | Thiết kế ký ức (tuỳ chọn, chỉ FP/SW bật Memory). Không kích hoạt, không PIN, không cấp quyền | F-08, F-02 | memory.memory_cards, memory_contents |
| MF01-S08 | Khách duyệt, gửi duyệt | F-02, F-12 | ordering.ring_item_versions; personalization.personalization_placements |

### MF01-S01 · Xem catalog, tư vấn AI

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **CATAL-001**<br>GET `/catalog/templates` | Liệt kê mẫu nhẫn đang bán, có lọc | Public (không cần đăng nhập) | **Đọc:** catalog.ring_templates | Commerce | — | ✅ dev |
| 2 | **CATAL-002**<br>GET `/catalog/templates/:templateId` | Xem chi tiết một mẫu nhẫn | Public (không cần đăng nhập) | **Đọc:** catalog.ring_templates | Commerce | — | ✅ dev |
| 3 | **CATAL-012**<br>GET `/catalog/templates/:templateId`<br>`/variants` | Liệt kê biến thể (chất liệu, size) của mẫu | Public (không cần đăng nhập) | **Đọc:** catalog.template_variants | Commerce | — | ✅ dev |
| 4 | **CATAL-009**<br>GET `/catalog/materials` | Liệt kê chất liệu kim loại | Public (không cần đăng nhập) | **Đọc:** catalog.materials | Commerce | — | ✅ dev |
| 5 | **CATAL-015**<br>GET `/catalog/gemstone-options` | Liệt kê loại đá có thể chọn | Public (không cần đăng nhập) | **Đọc:** catalog.gemstone_options | Commerce | — | ✅ dev |
| 6 | **CATAL-016**<br>GET `/catalog/templates/:templateId`<br>`/gemstone-slots` | Liệt kê vị trí gắn đá của mẫu | Public (không cần đăng nhập) | **Đọc:** catalog.gemstone_slots | Commerce | — | ✅ dev |
| 7 | **CATAL-019**<br>GET `/catalog/resize-policies` | Xem chính sách đổi size theo biến thể | Public (không cần đăng nhập) | **Đọc:** catalog.template_variants | Commerce | — | ✅ dev |
| 8 | **AI-001**<br>POST `/ai/conversations` | Mở cuộc trò chuyện tư vấn AI (khách hoặc user) | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** platform.ai_conversations | Experience | Gateway → IAM `ValidateGuestSession` (khách) | ✅ dev |
| 9 | **AI-002**<br>POST `/ai/conversations/:conversationId`<br>`/messages` | Gửi tin nhắn, AI trả lời kèm gợi ý mẫu nhẫn | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** platform.ai_conversations, platform.ai_messages | Experience | → Commerce `ListMaterials`, `ListGemstoneOptions`, `SearchTemplatesForAdvice`; → LightRAG `/v1/analyze`, `/v1/query` | ✅ dev |
| 10 | **AI-003**<br>GET `/ai/conversations/:conversationId`<br>`/messages` | Xem lịch sử tin nhắn của cuộc trò chuyện | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Đọc:** platform.ai_conversations, platform.ai_messages | Experience | — | ✅ dev |
| 11 | **AI-004**<br>GET `/ai/conversations` | Liệt kê cuộc trò chuyện của tôi | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Đọc:** platform.ai_conversations | Experience | — | ✅ dev |
| 12 | **AI-005**<br>POST `/ai/conversations/claim-guest` | Chuyển cuộc trò chuyện lúc là khách sang tài khoản | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** platform.ai_conversations | Experience | Gateway → IAM `ValidateGuestSession` | ✅ dev |

### MF01-S02 · Cấu hình nhẫn, xem 3D

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13 | **CATAL-003**<br>GET `/catalog/templates/:templateId`<br>`/configuration-options` | Lấy toàn bộ tuỳ chọn cấu hình cho trình 3D | Public (không cần đăng nhập) | **Đọc:** catalog.ring_templates, catalog.materials, catalog.template_variants, catalog.gemstone_slots | Commerce | — | ✅ dev |
| 14 | **CATAL-004**<br>GET `/catalog/templates/:templateId`<br>`/3d-assets` | Lấy file 3D và vị trí đá của mẫu | Public (không cần đăng nhập) | **Đọc:** catalog.ring_templates, catalog.gemstone_slots | Commerce | — | ✅ dev |
| 15 | **INVEN-005**<br>GET `/inventory/certified-gemstones`<br>`/availability` | Kiểm tra đá kiểm định còn hàng | Public (không cần đăng nhập) | **Đọc:** inventory.certified_gemstones | Commerce | — | ✅ dev |
| 16 | **CATAL-021**<br>POST `/catalog/configurations/validate` | Kiểm tra cấu hình nhẫn hợp lệ trước khi vào giỏ | Public (không cần đăng nhập) | **Đọc:** catalog.ring_templates, catalog.template_variants, catalog.gemstone_slots, catalog.template_compatibilities | Commerce | — | ✅ dev |

### MF01-S03 · Ước tính giá, giỏ hàng, chia sẻ, chọn gói bảo dưỡng

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 17 | **PRICI-001**<br>POST `/pricing/estimates` | Ước tính giá theo cấu hình đang chọn | Public (không cần đăng nhập) | **Đọc:** catalog.template_variants, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 18 | **DESIG-001**<br>GET `/cart` | Lấy giỏ hàng đang mở và các thiết kế trong giỏ | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** design.carts | Commerce | Gateway → IAM `ValidateGuestSession` (khách) | ✅ dev |
| 19 | **DESIG-002**<br>POST `/cart/items` | Thêm thiết kế nhẫn vào giỏ, chốt giá tạm | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** design.carts, design.ring_design_drafts<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules | Commerce | Payload có gói bảo dưỡng (price item `MAINTENANCE_PLAN`) và `memoryEnabled` | ✅ dev |
| 20 | **DESIG-003**<br>PATCH `/cart/items/:draftId` | Sửa tuỳ chọn của thiết kế trong giỏ; đổi chất liệu bằng `templateVariantId` cùng mẫu (09/12), đá/cỡ không hợp thì 409 `VARIANT_CHANGE_CONFLICT:<json>` và không lưu | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** design.ring_design_drafts<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules, design.carts | Commerce | Đổi gói bảo dưỡng, `memoryEnabled` | ✅ dev |
| 21 | Chặn bật Memory cho nhẫn NONE (MF01-BR17) | Giỏ (DESIG-002/003) và ORDER-001 trả 400 khi nhẫn NONE bật Memory | Như DESIG-002/003, ORDER-001 | **Đọc:** design.ring_design_drafts | Commerce | — | ✅ dev (giỏ, ORDER-001, provision trả 400) |
| 22 | **DESIG-004**<br>DELETE `/cart/items/:draftId` | Xoá thiết kế khỏi giỏ | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** design.ring_design_drafts<br>**Đọc:** design.carts | Commerce | — | ✅ dev |
| 23 | **DESIG-006**<br>POST `/cart/abandon` | Bỏ giỏ hàng hiện tại | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** design.carts | Commerce | — | ✅ dev |
| 24 | **DESIG-007**<br>GET `/design/drafts/:draftId` | Xem chi tiết một bản thiết kế | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Đọc:** design.ring_design_drafts | Commerce | — | ✅ dev |
| 25 | **DESIG-008**<br>POST `/design/drafts/:draftId/duplicate` | Nhân bản thiết kế vào giỏ đang mở | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Ghi:** design.ring_design_drafts, design.carts<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 26 | ~~**DESIG-009**<br>POST `/design/drafts/:draftId`<br>`/share-links`~~ | Bỏ ở V3: không còn link chia sẻ. Đây cũng là chỗ duy nhất cấp mã thiết kế (`purpose=DESIGN_CODE`), nên V3 không cấp mã mới | — | — | Commerce | — | ❌ Bỏ ở V3 |
| 27 | ~~**DESIG-010**<br>DELETE `/design/drafts/:draftId`<br>`/share-links/:linkId`~~ | Bỏ ở V3 cùng DESIG-009 | — | — | Commerce | — | ❌ Bỏ ở V3 |
| 28 | ~~**PLATF-010**<br>GET `/shares/:shareToken`~~ | Bỏ ở V3: không còn link chia sẻ xem trước 3D | — | — | Experience | — | ❌ Bỏ ở V3 |
| 29 | Nhập Design Code để chép thiết kế vào giỏ trên thiết bị khác (MF01-AF15, BR29, BR30) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** design.ring_design_drafts, design.carts<br>**Đọc:** design.design_codes | Commerce | — | ✅ dev (`POST /design/drafts/design-code/preview`, `.../redeem`) |

### MF01-S04 · Checkout, xác minh danh tính

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | **IAM-024**<br>POST `/guest/sessions` | Tạo phiên khách vãng lai ẩn danh | Public (không cần đăng nhập) | Redis (phiên khách) | IAM | — | ✅ dev |
| 31 | ~~**IAM-011**<br>POST `/identities/guest/verify/request`~~ | Bỏ ở V3: client nhận SMS qua Firebase, không cần API gửi mã | — | — | IAM | — | ❌ Bỏ ở V3 |
| 32 | **IAM-012**<br>POST `/guest/phone/verify` | V3: kiểm Firebase ID token của số điện thoại, tìm hoặc tạo hồ sơ khách | Public (không cần đăng nhập) | **Ghi:** iam.users; Redis (guest access) | IAM | Firebase Auth | 🟡 Chờ nghiệm thu |
| 33 | ~~**IAM-014**<br>POST `/identities/link-account`~~<br>POST `/me/phone/verify` | V3 thay liên kết bằng xác minh SĐT của tài khoản; số của khách thì hỏi rồi chuyển dữ liệu | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** iam.users; khi khách đồng ý: design, ordering, personalization, platform | IAM | Firebase Auth | 🟡 Chờ nghiệm thu |
| 34 | Gộp giỏ khách vào giỏ tài khoản sau khi đăng nhập (MF01-AF01, BR31). Đề xuất `POST /cart/claim-guest` (Bearer + `X-Guest-Session`, idempotent), FE gọi song song với AI-005 | _(xem cột API)_ | — | _chưa xác định_ | Commerce | Gateway → IAM `ValidateGuestSession` | ✅ dev (`POST /cart/claim-guest`) |
| 35 | **DESIG-005**<br>POST `/cart/validate-checkout` | Kiểm tra giỏ đủ điều kiện checkout (giá, tồn, cấu hình); trả thêm `priceLines` (kèm dòng `DELIVERY_FEE` 0đ), `deliveryAmount`, `finalTotal` (gửi làm `expectedTotal`) và `autoFinalQuoteEligible` | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách vãng lai (phiên guest) | **Đọc:** design.carts, catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 36 | **PERSO-004**<br>Source plan SHARED/SEPARATE | Chọn dùng chung hay tách nguồn FP/SW cho 2 nhẫn, gửi kèm lúc tạo đơn | Như ORDER-001 | **Ghi:** ordering.orders | Commerce | Nằm trong payload ORDER-001 (`sourcePlanMode`), không có route riêng | ✅ dev |
| 37 | Xác nhận thông báo privacy trước P1 | Lưu xác nhận đã đọc thông báo quyền riêng tư, gửi kèm lúc tạo đơn | Như ORDER-001 | **Ghi:** ordering.orders | Commerce | Nằm trong payload ORDER-001 (`PreP1Acknowledgement`) | ✅ dev |
| 37a | GET `/personalization/policies/current` | Đọc version consent và thông báo quyền riêng tư đang hiệu lực (FE giữ văn bản theo version) | Public (không cần đăng nhập) | không đụng DB (env `OPERATIONS_CONSENT_POLICY_VERSION`, `OPERATIONS_PRIVACY_NOTICE_VERSION`) | Operations | — | ✅ dev |

### MF01-S05 · Tạo đơn, báo giá tạm

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 38 | **ORDER-001**<br>POST `/orders` | Tạo đơn từ thiết kế trong giỏ, sinh báo giá tạm, tạo thẻ Memory. Đơn All-NONE gửi `confirmFinalQuote: true` + `expectedTotal`: hệ thống tự sinh Final Quote (phí giao 0đ), ghi xác nhận, giữ đá chính thức và xin Production Lock ngay khi checkout; ngoại lệ vẫn tạo đơn chờ Manager (`finalQuoteStatus: PENDING_MANAGER` + `finalQuoteReason`) | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** design.ring_design_drafts, inventory.certified_gemstones, ordering.orders, ordering.quotes, ordering.ring_items, ordering.ring_item_versions, ordering.ring_item_version_gemstones, ordering.quote_items, ordering.final_confirmations, ordering.final_confirmation_items (All-NONE `confirmFinalQuote`), inventory.allocations, inventory.inventory_movements, memory.memory_cards<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, pricing.price_versions, pricing.pricing_rules, inventory.stock_lots | Commerce | Gateway → Experience `ProvisionMemoryCard` (khi `memory_enabled`); Commerce → Operations `CreateProductionLock` (All-NONE đã xác nhận, sau khi commit) | ✅ dev |
| 39 | **ORDER-002**<br>GET `/orders` | Liệt kê đơn của khách | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 40 | **ORDER-003**<br>GET `/orders/:orderId` | Xem chi tiết đơn | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 41 | **ORDER-004**<br>GET `/orders/:orderId/timeline` | Xem mốc trạng thái và các cổng sản xuất của đơn | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 42 | **ORDER-007**<br>GET `/orders/:orderId/items/:ringItemId` | Xem chi tiết một nhẫn trong đơn, kèm thẻ Memory | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards<br>**Đọc:** ordering.orders, ordering.ring_items, inventory.inventory_movements, ordering.final_confirmations, ordering.payment_transactions | Commerce | Gateway → Experience `GetCardByRingItemId` | ✅ dev |
| 43 | **ORDER-010**<br>GET `/orders/:orderId/quotes` | Liệt kê báo giá của đơn | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.quotes | Commerce | — | ✅ dev |
| 44 | **ORDER-005**<br>POST `/orders/:orderId/cancel` | Khách huỷ đơn trước sản xuất, trả đá đang giữ | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.orders, inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements, inventory.stock_lots<br>**Đọc:** ordering.payment_transactions, ordering.ring_items | Commerce | — | ✅ dev |

### MF01-S06 · Thanh toán cọc P1 (chỉ đơn có FP/SW)

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 45 | **ORDER-016**<br>POST `/orders/:orderId/payments` | Tạo link thanh toán PayOS cho đợt P1, P2 hoặc P3 | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.payment_transactions, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_item_version_gemstones | Commerce | → PayOS (tạo link) | ✅ dev |
| 46 | **ORDER-019**<br>POST `/payments/payos/webhook` | Nhận kết quả thanh toán từ PayOS, cập nhật giao dịch và đơn | PayOS (public, kiểm chữ ký) | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | ← PayOS | ✅ dev |
| 47 | **ORDER-017**<br>GET `/orders/:orderId/payments` | Liệt kê giao dịch thanh toán của đơn | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 48 | **ORDER-018**<br>GET `/orders/:orderId/payments`<br>`/:transactionId` | Xem chi tiết một giao dịch | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 49 | SSE /orders/:orderId/payments/stream | Đẩy trạng thái thanh toán realtime cho FE | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 50 | P1 quá 24 giờ chuyển `EXPIRED_UNPAID`, trả đá đang giữ (MF01-AF05, AF13) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** ordering.orders, inventory.allocations | Commerce | Job nội bộ. Code chỉ đọc trạng thái này, chưa có job chuyển | ✅ dev (nội bộ, worker đối soát P1) |

### MF01-S07a · Consent

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 51 | **PERSO-001**<br>POST `/orders/:orderId/consents` | Khách đồng ý xử lý vân tay hoặc giọng nói cho 1–2 nhẫn | CUSTOMER<br>`CONSENT_MANAGE_OWN` | **Ghi:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 52 | **PERSO-002**<br>GET `/orders/:orderId/consents` | Liệt kê consent của khách trong đơn | CUSTOMER<br>`CONSENT_MANAGE_OWN` | **Đọc:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 53 | **PERSO-003**<br>POST `/orders/:orderId/consents`<br>`/:consentId/revoke` | Rút lại consent | CUSTOMER<br>`CONSENT_MANAGE_OWN` | **Ghi:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |

### MF01-S07b · Lấy vân tay tại cửa hàng (FP)

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 54 | **PERSO-047**<br>GET `/fingerprint/capture-devices` | Liệt kê máy lấy vân tay: online/offline, MQTT/USB, phiên đang mở | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts<br>**Đọc:** personalization.capture_device_presence† | Operations | ← ESP32 MQTT `status` (retained, Last Will) | ✅ dev |
| 55 | **PERSO-005**<br>POST `/orders/:orderId/fingerprint`<br>`/capture-sessions` | Nhân viên mở phiên lấy vân tay trên máy, gửi lệnh start | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages†<br>**Đọc:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 56 | **PERSO-043**<br>GET `/orders/:orderId/fingerprint`<br>`/capture-sessions` | Liệt kê phiên lấy vân tay của đơn | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 57 | **PERSO-006**<br>GET `/fingerprint/capture-sessions`<br>`/:sessionId` | Xem phiên lấy vân tay và các lượt quét | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts | Operations | — | ✅ dev |
| 58 | **PERSO-007**<br>MQTT `memora/capture/{deviceCode}/attempts` | Máy gửi ảnh vân tay mỗi lượt quét, lưu ảnh và trả kết quả | Thiết bị ESP32 | **Ghi:** personalization.capture_attempts, personalization.capture_sessions | Operations | ↔ ESP32/AS608 (MQTT) | ✅ dev (nội bộ) |
| 59 | **PERSO-044**<br>POST `/fingerprint/capture-devices`<br>`/:deviceCode/hello` | Trình duyệt báo máy USB vừa kết nối, gửi lại lệnh start nếu có phiên | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_device_presence†, personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | ↔ ESP32 qua USB (trình duyệt làm cầu) | ✅ dev |
| 60 | **PERSO-045**<br>POST `/fingerprint/capture-devices`<br>`/:deviceCode/attempts` | Trình duyệt chuyển lượt quét từ máy USB lên | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_device_presence†, personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | ↔ ESP32 qua USB (trình duyệt làm cầu) | ✅ dev |
| 61 | **PERSO-046**<br>GET `/fingerprint/capture-devices`<br>`/:deviceCode/messages` | Trình duyệt long-poll lệnh và kết quả để ghi xuống máy USB | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_device_presence†<br>**Đọc:** personalization.capture_device_messages† | Operations | ↔ ESP32 qua USB (trình duyệt làm cầu) | ✅ dev |
| 62 | **PERSO-026**<br>GET `/fingerprint/capture-sessions`<br>`/:sessionId/attempts/:attemptNo/image` | Lấy URL ảnh của một lượt quét để nhân viên xem | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts | Operations | — | ✅ dev |
| 63 | **PERSO-027**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/attempts/:attemptNo/reject` | Nhân viên loại một lượt quét | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | — | ✅ dev |
| 64 | **PERSO-028**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/next-attempt` | Yêu cầu máy quét thêm lượt | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | — | ✅ dev |
| 65 | **PERSO-029**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/close` | Đóng phiên không chọn ảnh nào | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | — | ✅ dev |
| 66 | **PERSO-008**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/complete` | Chọn một lượt quét, tạo nguồn vân tay, gắn vào nhẫn, đưa vào hàng xử lý | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.consents, personalization.source_bindings, personalization.personalization_sources, personalization.capture_device_messages†<br>**Đọc:** personalization.consent_ring_items | Operations | → Python worker (BullMQ) | ✅ dev |

### MF01-S07c · Tải hoặc ghi âm soundwave (SW)

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 67 | **PERSO-009**<br>POST `/orders/:orderId/soundwave/uploads`<br>`/initiate` | Khách bắt đầu tải file ghi âm, nhận URL upload | CUSTOMER<br>`SOURCE_AUDIO_UPLOAD_OWN` | **Ghi:** personalization.personalization_sources<br>**Đọc:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext`; → object storage | ✅ dev |
| 68 | **PERSO-010**<br>POST `/orders/:orderId/soundwave/uploads`<br>`/complete` | Khách báo tải xong, kiểm tra file, gắn vào nhẫn, đưa vào hàng xử lý | CUSTOMER<br>`SOURCE_AUDIO_UPLOAD_OWN` | **Ghi:** personalization.personalization_sources, personalization.consents, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext`; → Python worker (BullMQ) | ✅ dev |

### MF01-S07d · Xử lý nguồn qua Python, chạy lại, lấy lại

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 69 | **PERSO-011**<br>GET `/orders/:orderId`<br>`/personalization-sources` | Khách xem nguồn FP/SW của đơn | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.personalization_sources | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 70 | **PERSO-012**<br>GET `/personalization-sources/:sourceId`<br>`/processing` | Xem trạng thái xử lý của nguồn | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.personalization_sources | Operations | — | ✅ dev |
| 71 | **PERSO-013**<br>BullMQ job xử lý nguồn | Gửi nguồn sang Python worker, lưu kết quả (artwork, wavecode) | Hệ thống (queue) | **Ghi:** personalization.personalization_sources<br>**Đọc:** personalization.source_bindings | Operations | → Python worker (HTTP) | ✅ dev (nội bộ) |
| 72 | **PERSO-014**<br>Gắn nguồn vào nhẫn | Tự gắn nguồn vào nhẫn khi nhận nguồn (PERSO-008, 010) | Hệ thống | **Ghi:** personalization.source_bindings | Operations | Tự động khi nhận nguồn (D-P-18), không có route | ✅ dev (nội bộ) |
| 73 | **PERSO-040**<br>POST `/personalization-sources/:sourceId`<br>`/processing/retry` | Chạy lại xử lý cho nguồn vân tay bị lỗi | STORE_STAFF<br>`SOURCE_CAPTURE` | **Ghi:** personalization.personalization_sources<br>**Đọc:** personalization.consents, personalization.capture_sessions | Operations | → Python worker (BullMQ) | ✅ dev |
| 74 | **PERSO-041**<br>POST `/admin/personalization-sources`<br>`/:sourceId/recapture` | Manager cho phép lấy lại vân tay, bỏ nguồn cũ | MANAGER<br>`DESIGN_REVIEW` | **Ghi:** personalization.personalization_sources, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 75 | **PERSO-042**<br>GET `/admin/orders/:orderId`<br>`/personalization-sources` | Nhân viên xem nguồn FP/SW của đơn để duyệt | MANAGER<br>`DESIGN_REVIEW` | **Đọc:** personalization.personalization_sources | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |

### MF01-S07e · SW: chọn đoạn 3 giây, kiểu sóng

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 76 | **PERSO-031**<br>GET `/personalization/soundwave/styles` | Liệt kê kiểu hiển thị sóng âm, lấy từ Python worker, cache 10 phút | Public (không cần đăng nhập) | không đụng DB (lấy từ Python worker, cache trong bộ nhớ) | Operations | → Python worker (cache 10 phút) | ✅ dev |
| 77 | **PERSO-032**<br>GET `/personalization-sources/:sourceId`<br>`/wavecode` | Xem nguồn sóng âm: đoạn 3 giây, các kiểu đã sinh | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.personalization_sources | Operations | — | ✅ dev |
| 78 | **PERSO-033**<br>POST `/personalization-sources/:sourceId`<br>`/wavecode/style` | Đổi kiểu sóng âm đang chọn | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.personalization_sources | Operations | — | ✅ dev |
| 79 | **PERSO-034**<br>POST `/personalization-sources/:sourceId`<br>`/wavecode/accept` | Chốt một kiểu sóng âm, xoá các kiểu khác | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.personalization_sources | Operations | — | ✅ dev |
| 80 | **PERSO-035**<br>POST `/personalization-sources/:sourceId`<br>`/segment` | Chọn lại đoạn 3 giây, xử lý lại | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.personalization_sources | Operations | → Python worker (BullMQ) | ✅ dev |

### MF01-S07f · FP: khung, cắt, chốt artwork

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 81 | **PERSO-036**<br>GET `/personalization/fingerprint`<br>`/frames` | Liệt kê khung vân tay (cố định trong code) | Public (không cần đăng nhập) | không đụng DB (danh sách cố định) | Operations | — | ✅ dev |
| 82 | **PERSO-037**<br>GET `/personalization-sources/:sourceId`<br>`/artwork` | Xem các phiên bản artwork vân tay | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.personalization_sources | Operations | — | ✅ dev |
| 83 | **PERSO-038**<br>POST `/personalization-sources/:sourceId`<br>`/artwork/crops` | Tạo phiên bản artwork mới bằng khung và vùng cắt | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.personalization_sources | Operations | → Python worker (render crop) | ✅ dev |
| 84 | **PERSO-039**<br>POST `/personalization-sources/:sourceId`<br>`/artwork/accept` | Chốt một phiên bản artwork | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.personalization_sources | Operations | — | ✅ dev |

### MF01-S07g · FP: vị trí, tỉ lệ, góc khắc

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 85 | **PERSO-015**<br>GET `/orders/:orderId/items/:ringItemId`<br>`/placement` | Xem vị trí khắc và giới hạn của nhẫn | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.source_bindings, personalization.personalization_placements | Operations | → Commerce `GetOrderPersonalizationContext`, `GetTemplateEngravingSpec`, `ListRingItemVersions` | ✅ dev |
| 86 | **PERSO-016**<br>PUT `/orders/:orderId/items/:ringItemId`<br>`/placement` | Lưu vị trí, tỉ lệ, góc khắc | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.personalization_placements<br>**Đọc:** personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext`, `GetTemplateEngravingSpec`, `ListRingItemVersions`, `ApplyRingItemReviewTransition` | ✅ dev |
| 87 | **PERSO-017**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/placement/validate` | Kiểm tra vị trí khắc, không lưu | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.source_bindings | Operations | → Commerce `GetTemplateEngravingSpec` | ✅ dev |

### MF01-S07h · Thiết kế ký ức (tuỳ chọn, chỉ FP/SW bật Memory). Không kích hoạt, không PIN, không cấp quyền

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 88 | **MEMOR-002**<br>GET `/memory/cards/:cardId` | Xem chi tiết thẻ Memory | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 89 | **MEMOR-007**<br>GET `/memory/cards/:cardId/contents` | Xem nội dung ký ức của thẻ | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards<br>**Đọc:** memory.memory_contents | Experience | — | ✅ dev |
| 90 | **MEMOR-008**<br>PUT `/memory/cards/:cardId/contents` | Ghi đè toàn bộ nội dung ký ức | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_contents<br>**Đọc:** memory.memory_cards | Experience | Sửa được khi thẻ `PENDING` | ✅ dev |
| 91 | **MEMOR-009**<br>POST `/memory/cards/:cardId/media`<br>`/initiate` | Lấy URL upload ảnh, video kỷ niệm | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** memory.memory_cards | Experience | → object storage | ✅ dev |
| 92 | **MEMOR-008**<br>PUT `/memory/cards/:cardId/contents` | Chỉ cho sửa nội dung thẻ của nhẫn FP/SW bật Memory, sau P1 thành công, kèm `expectedRevision` (MF01-BR19, chốt 2026-12-04) | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_contents<br>**Đọc:** memory.memory_cards | Experience | → Commerce `GetMemoryContentEligibility` | ✅ dev |

### MF01-S08 · Khách duyệt, gửi duyệt

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 93 | **ORDER-008**<br>GET `/orders/:orderId/items/:ringItemId`<br>`/versions` | Liệt kê các phiên bản thiết kế của nhẫn, kèm `revisionKind`, `submittedAt`, `customerConfirmedAt`, `parentVersionId` và `designEdit` (lượt sửa còn lại, nút Sửa/Bỏ nháp/Confirm) cho nhẫn FP/SW | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.ring_items, ordering.ring_item_versions | Commerce | — | ✅ dev |
| 94 | **ORDER-009**<br>PATCH `/orders/:orderId/items/:ringItemId`<br>`/versions/current` | Khách sửa bản nháp hiện tại: cỡ nhẫn, Memory, và (từ 09/12) đá thường cùng slot/nhóm qua `gemstoneSelections`; không đổi viên chứng nhận, số lượng hay vị trí đá | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.ring_item_versions, ordering.ring_item_version_gemstones<br>**Đọc:** ordering.orders, ordering.ring_items, catalog.template_compatibilities | Commerce | Tắt `memoryEnabled` không huỷ thẻ đã tạo | ✅ dev |
| 95 | **PERSO-018**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/customer-approvals` | Khách duyệt thiết kế (vị trí khắc và artwork) | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Ghi:** personalization.design_reviews<br>**Đọc:** personalization.personalization_placements, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext`, `ListRingItemVersions`, `ApplyRingItemReviewTransition` | ✅ dev |
| 96 | **PERSO-019**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/submit-review` | Gửi thiết kế đã duyệt cho Manager xem | CUSTOMER<br>`DESIGN_SUBMIT_OWN` | **Đọc:** personalization.personalization_placements, personalization.design_reviews | Operations | → Commerce `GetOrderPersonalizationContext`, `ListRingItemVersions`, `ApplyRingItemReviewTransition` | ✅ dev |

## MF02 · Sản xuất và QC (WF-02)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| MF02-S01 | Manager duyệt thiết kế, yêu cầu sửa | F-04, F-12 | personalization.design_reviews, change_requests; ordering.ring_item_versions |
| MF02-S02/S03 | Đủ điều kiện thiết kế, tạo báo giá cuối | F-04 | ordering.quotes, quote_items |
| MF02-S04 | Khách xác nhận cuối | F-04 | ordering.final_confirmations, final_confirmation_items |
| MF02-S05 | Thanh toán P2, giữ đá kiểm định | F-04, F-05 | ordering.payment_transactions, payment_item_allocations; inventory.allocations, certified_gemstones |
| MF02-AF14/AF15 | Huỷ đơn trước và sau khoá sản xuất | F-04, F-05 | ordering.orders, payment_transactions; inventory.allocations |
| MF02-S06 | Khoá sản xuất (Design Lock) | F-05 | production.design_locks, design_lock_items; ordering.orders |
| MF02-S07 | Lập kế hoạch, phân bổ vật tư, tạo lệnh, giao thợ | F-05, F-12 | production.production_packages, production_routes, laser_process_profiles, production_attempts, work_orders, work_order_assignments, jeweler_skills; inventory.allocations, inventory_movements |
| MF02-S08 | Thợ thực hiện, laser, sự cố | F-05, F-12 | production.work_order_steps, laser_executions, production_exceptions; inventory.inventory_movements |
| MF02-S09/S10 | QC cuối, làm lại, đơn sẵn sàng bàn giao | F-05 | production.qc_results, production_attempts; ordering.orders |

### MF02-S01 · Manager duyệt thiết kế, yêu cầu sửa

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **PERSO-020**<br>GET `/admin/design/reviews` | Manager xem hàng đợi duyệt thiết kế: bản hiện hành `SUBMITTED` hoặc `IN_REVIEW`, kèm `versionStatus`, `versionNo`, `revisionKind`; bản khách đã rút không hiện | MANAGER<br>`DESIGN_REVIEW` | **Đọc:** personalization.design_reviews, personalization.personalization_placements, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 2 | **PERSO-021**<br>GET `/admin/design/reviews/:reviewId` | Xem chi tiết một yêu cầu duyệt, kèm `versionNo`, `revisionKind` | MANAGER<br>`DESIGN_REVIEW` | **Đọc:** personalization.design_reviews, personalization.personalization_placements, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 3 | **PERSO-022**<br>POST `/admin/design/reviews/:reviewId`<br>`/decide` | Manager duyệt hoặc yêu cầu sửa thiết kế (kèm lý do, theo exact version). Nhận bản `SUBMITTED` hoặc `IN_REVIEW`; còn `SUBMITTED` thì tự Start Review trong cùng thao tác | MANAGER<br>`DESIGN_REVIEW` | **Ghi:** personalization.design_reviews, ordering.ring_item_versions<br>**Đọc:** personalization.personalization_placements, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext`, `ApplyRingItemReviewTransition` (`START_REVIEW`, `APPROVE_REVIEW`, `REQUEST_CHANGES`) | ✅ dev |
| 4 | **PERSO-022A**<br>POST `/admin/design/reviews/:reviewId`<br>`/start` | Manager bắt đầu review (`SUBMITTED` → `IN_REVIEW`); từ đó khách không sửa hay rút bản được nữa. Lặp lại khi đã `IN_REVIEW` thì trả trạng thái hiện tại | MANAGER<br>`DESIGN_REVIEW` | **Ghi:** ordering.ring_item_versions<br>**Đọc:** personalization.design_reviews, personalization.personalization_placements | Operations | → Commerce `GetOrderPersonalizationContext`, `ApplyRingItemReviewTransition` (`START_REVIEW`) | ✅ dev |
| 5 | POST `/orders/:orderId/items/:ringItemId`<br>`/versions/draft` (thay PERSO-023) | Khách mở bản sửa: từ bản `SUBMITTED` chưa review hoặc `MANAGER_APPROVED` chưa Confirm thì tốn 1 lượt (`CUSTOMER_EDIT`), bản cũ `SUBMITTED` chuyển `WITHDRAWN` rời hàng đợi; từ `CHANGES_REQUESTED` thì không tốn lượt (`MANAGER_REQUESTED`). Lỗi `409 DESIGN_EDIT_QUOTA_USED`, `DESIGN_IN_REVIEW`, `DESIGN_DRAFT_OPEN`, `DESIGN_EDIT_NOT_ALLOWED`, `VERSION_CHANGED:<id>` | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.ring_item_versions, ordering.ring_items<br>**Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 5b | DELETE `/orders/:orderId/items/:ringItemId`<br>`/versions/draft?expectedDraftVersionId=` | Khách bỏ nháp chưa Submit: nháp `DISCARDED`, quay về bản cũ (bản đã rút vào lại hàng đợi), không mất lượt. Lỗi `409 DESIGN_DRAFT_NOT_FOUND`, `VERSION_CHANGED:<id>` | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.ring_item_versions, ordering.ring_items | Commerce | — | ✅ dev |
| 6 | POST `/orders/:orderId/items/:ringItemId`<br>`/design-confirmation` (thay PERSO-024/025) | Khách chốt bản `MANAGER_APPROVED` (`expectedVersionId`); bắt buộc trước Final Quote; chốt rồi không sửa nữa; lặp lại idempotent. Lỗi `409 DESIGN_NOT_APPROVED`, `VERSION_CHANGED:<id>` | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.ring_item_versions | Commerce | — | ✅ dev |

### MF02-S02/S03 · Đủ điều kiện thiết kế, tạo báo giá cuối

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7 | **ORDER-011**<br>POST `/admin/orders/:orderId/quotes` | Nhân viên tạo báo giá cuối (nháp) | STORE_STAFF, MANAGER<br>`ORDER_MANAGE_OPERATIONS` | **Ghi:** ordering.quotes<br>**Đọc:** ordering.orders, ordering.ring_items, ordering.ring_item_versions | Commerce | — (gate: mọi version `MANAGER_APPROVED` hoặc `REVIEW_NOT_REQUIRED`) | ✅ dev |
| 8 | **ORDER-012**<br>PATCH `/admin/orders/:orderId/quotes`<br>`/:quoteId` | Sửa báo giá cuối khi còn nháp | STORE_STAFF, MANAGER<br>`ORDER_MANAGE_OPERATIONS` | **Ghi:** ordering.quotes, ordering.quote_items<br>**Đọc:** ordering.orders, ordering.ring_items, ordering.ring_item_versions | Commerce | — | ✅ dev |
| 9 | **ORDER-013**<br>POST `/admin/orders/:orderId/quotes`<br>`/:quoteId/publish` | Gửi báo giá cuối cho khách | STORE_STAFF, MANAGER<br>`ORDER_MANAGE_OPERATIONS` | **Ghi:** ordering.quotes, ordering.orders<br>**Đọc:** ordering.ring_items, ordering.ring_item_versions, ordering.quote_items | Commerce | — | ✅ dev |
| 10 | **ORDER-013**<br>GET `/orders/:orderId/quotes/:quoteId` | Khách xem một báo giá | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.quotes | Commerce | — | ✅ dev |

### MF02-S04 · Khách xác nhận cuối

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11 | **ORDER-014**<br>POST `/orders/:orderId`<br>`/final-confirmations` | Khách xác nhận báo giá cuối | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.orders, ordering.quotes, ordering.final_confirmations, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.ring_items, ordering.ring_item_versions, ordering.quote_items, ordering.ring_item_version_gemstones | Commerce | — | ✅ dev |
| 12 | **ORDER-015**<br>GET `/orders/:orderId`<br>`/final-confirmations` | Xem các lần xác nhận cuối | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.orders, ordering.final_confirmations | Commerce | — | ✅ dev |
| 13 | **ORDER-015**<br>POST `/orders/:orderId/quotes/reject` | Khách từ chối báo giá cuối | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.orders, ordering.quotes<br>**Đọc:** ordering.ring_items, ordering.ring_item_versions | Commerce | — | ✅ dev |

### MF02-S05 · Thanh toán P2, giữ đá kiểm định

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14 | **ORDER-016**<br>POST `/orders/:orderId/payments` | Tạo link thanh toán PayOS cho đợt P1, P2 hoặc P3 | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.payment_transactions, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_item_version_gemstones | Commerce | → PayOS | ✅ dev |
| 15 | **ORDER-019**<br>POST `/payments/payos/webhook` | Nhận kết quả thanh toán từ PayOS, cập nhật giao dịch và đơn | PayOS (public, kiểm chữ ký) | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | ← PayOS | ✅ dev |
| 16 | **ORDER-020**<br>POST `/admin/payments/:transactionId`<br>`/reconcile` | Đối soát lại giao dịch với PayOS | STORE_STAFF, MANAGER<br>`ORDER_MANAGE_OPERATIONS` | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | → PayOS | ✅ dev |
| 17 | **INVEN-007**<br>POST `/admin/inventory/allocations/hold` | Giữ phôi hoặc đá kiểm định cho đơn | MANAGER<br>`INVENTORY_ALLOCATE` | **Ghi:** inventory.stock_lots, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_items | Commerce | — | ✅ dev |
| 18 | **INVEN-008**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/reserve` | Chuyển phần giữ sang đặt chỗ chắc chắn | MANAGER<br>`INVENTORY_ALLOCATE` | **Ghi:** inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements<br>**Đọc:** inventory.stock_lots | Commerce | — | ✅ dev |
| 19 | **INVEN-011**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/release` | Trả phần giữ về kho | MANAGER<br>`INVENTORY_ALLOCATE` | **Ghi:** inventory.allocations, inventory.certified_gemstones, inventory.stock_lots, inventory.inventory_movements | Commerce | — | ✅ dev |
| 20 | POST `/admin/inventory/allocations/:allocationId/extend-reservation` | Gia hạn giữ đá kiểm định: 7 ngày, khách trễ tối đa 14 ngày (MF02-BR14, AF06); gửi kèm `expectedExpiresAt` | MANAGER<br>`INVENTORY_ALLOCATE` | **Ghi:** inventory.allocations | Commerce | — | ✅ dev (backlog 1.16) |

### MF02-AF14/AF15 · Huỷ đơn trước và sau khoá sản xuất

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 21 | **ORDER-005**<br>POST `/orders/:orderId/cancel` | Khách huỷ đơn trước sản xuất, trả đá đang giữ | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.orders, inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements, inventory.stock_lots<br>**Đọc:** ordering.payment_transactions, ordering.ring_items | Commerce | Chỉ huỷ được trước sản xuất | ✅ dev |
| 22 | Gửi yêu cầu huỷ sau khoá, Manager duyệt hoặc từ chối (MF02-AF15, BR24) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** ordering.orders<br>**Đọc:** production.design_locks | Commerce | → Operations dừng lệnh sản xuất, xử lý vật tư (chưa có RPC) | ✅ dev (`POST /orders/:orderId/cancel-requests`, `POST /admin/orders/:orderId/cancel-requests/:requestId/decision`) |

### MF02-S06 · Khoá sản xuất (Design Lock)

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 23 | **PRODU-002**<br>gRPC `CreateProductionLock` | Commerce gọi khi đơn đủ điều kiện, khoá thiết kế để sản xuất | Hệ thống (Commerce) | **Ghi:** production.design_locks<br>**Đọc:** production.production_packages | Operations | Commerce → Operations, sau khi đủ điều kiện thanh toán | ✅ dev (nội bộ) |
| 24 | **PRODU-001**<br>GET `/orders/:orderId/production-lock` | Xem khoá sản xuất của đơn. Đơn đã xác nhận mà chưa khoá: trả 200 `status: NOT_LOCKED` kèm `blockedReason` (`CONFLICT` hoặc `RETRYING`) và `blockedCode`, thay vì 404 | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách đã xác minh email | **Đọc:** production.design_locks, production.design_lock_items | Operations | → Commerce (khi chưa có Lock, kiểm điều kiện khoá) | ✅ dev |

### MF02-S07 · Lập kế hoạch, phân bổ vật tư, tạo lệnh, giao thợ

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | **PRODU-003**<br>Tạo gói sản xuất | Gói thông tin sản xuất của nhẫn, tạo cùng lệnh sản xuất | Hệ thống | **Ghi:** production.production_packages | Operations | Tạo kèm khi tạo lệnh (PRODU-012) | ✅ dev (nội bộ) |
| 26 | **PRODU-004**<br>GET `/admin/production/packages`<br>`/:packageId` | Xem gói sản xuất | MANAGER<br>`PRODUCTION_PLAN` | **Đọc:** production.production_packages, production.work_orders | Operations | — | ✅ dev |
| 27 | **PRODU-005**<br>GET `/admin/production/laser-profiles` | Liệt kê thông số laser | MANAGER<br>`PRODUCTION_PLAN` | **Đọc:** production.laser_process_profiles | Operations | — | ✅ dev |
| 28 | **PRODU-006**<br>POST `/admin/production/laser-profiles` | Tạo thông số laser | MANAGER<br>`PRODUCTION_PLAN` | **Ghi:** production.laser_process_profiles | Operations | → Commerce `ListMaterials` | ✅ dev |
| 29 | **PRODU-007**<br>POST `/admin/production/laser-profiles`<br>`/:profileId/approve` | Duyệt thông số laser | MANAGER<br>`PRODUCTION_PLAN` | **Ghi:** production.laser_process_profiles | Operations | — | ✅ dev |
| 30 | **PRODU-008**<br>GET `/admin/production/routes` | Liệt kê quy trình sản xuất | — | _Dự kiến._ **Đọc:** production.production_routes | Operations | — | ✅ dev |
| 31 | **PRODU-009**<br>POST `/admin/production/routes` | Tạo quy trình sản xuất | MANAGER<br>`PRODUCTION_PLAN` | **Ghi:** production.production_routes<br>**Đọc:** production.laser_process_profiles | Operations | → Commerce `GetAdminTemplateById`, `ListTemplateVariants` | ✅ dev |
| 32 | **PRODU-011**<br>Tạo lần sản xuất (attempt) | Lần sản xuất của nhẫn, tạo cùng lệnh sản xuất | Hệ thống | **Ghi:** production.production_attempts | Operations | Tạo kèm khi tạo lệnh (PRODU-012) | ✅ dev (nội bộ) |
| 33 | **PRODU-012**<br>POST `/admin/production/work-orders` | Tạo lệnh sản xuất, gói và lần sản xuất, phân bổ vật tư | MANAGER<br>`PRODUCTION_PLAN`, `INVENTORY_ALLOCATE` | **Ghi:** production.work_orders, production.production_packages, production.production_attempts, production.production_exceptions<br>**Đọc:** production.design_locks, production.production_routes, production.qc_results | Operations | → Commerce `GetOrderProductionContext`, `AllocateProductionMaterials`; → IAM `GetUserAuthorization` | ✅ dev |
| 34 | **PRODU-013**<br>GET `/admin/production/work-orders` | Manager liệt kê lệnh sản xuất | MANAGER<br>`PRODUCTION_PLAN` | **Đọc:** production.work_orders | Operations | — | ✅ dev |
| 35 | **PRODU-016**<br>POST `/admin/production/work-orders`<br>`/:workOrderId/assignments` | Giao lệnh cho thợ đủ kỹ năng | MANAGER<br>`PRODUCTION_ASSIGN` | **Ghi:** production.work_orders, production.work_order_assignments<br>**Đọc:** production.jeweler_skills | Operations | → IAM `GetUserAuthorization` | ✅ dev |
| 36 | **PRODU-027**<br>GET `/admin/production/jeweler-skills` | Xem kỹ năng của thợ | MANAGER<br>`PRODUCTION_ASSIGN` | **Đọc:** production.jeweler_skills | Operations | — | ✅ dev |
| 37 | **PRODU-028**<br>PUT `/admin/production/jeweler-skills`<br>`/:jewelerId` | Cập nhật kỹ năng của thợ | MANAGER<br>`PRODUCTION_ASSIGN` | **Ghi:** production.jeweler_skills | Operations | → IAM `GetUserAuthorization` | ✅ dev |
| 38 | **PRODU-010**<br>GET `/admin/production/dashboard` | Bảng tổng quan sản xuất | MANAGER<br>`PRODUCTION_PLAN` | **Đọc:** production.work_orders, production.work_order_assignments, production.production_attempts, production.qc_results, production.production_exceptions | Operations | — | ✅ dev |
| 39 | **INVEN-009**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/allocate` | Gán vật tư cho lần sản xuất | MANAGER<br>`INVENTORY_ALLOCATE` | **Ghi:** inventory.allocations, inventory.certified_gemstones<br>**Đọc:** inventory.stock_lots | Commerce | — | ✅ dev |

### MF02-S08 · Thợ thực hiện, laser, sự cố

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 40 | **PRODU-014**<br>GET `/production/work-orders/assigned` | Thợ xem lệnh được giao | JEWELER<br>`PRODUCTION_STEP_EXECUTE` | **Đọc:** production.work_orders | Operations | — | ✅ dev |
| 41 | **PRODU-015**<br>GET `/production/work-orders`<br>`/:workOrderId` | Thợ xem chi tiết lệnh | MANAGER: mọi lệnh<br>`PRODUCTION_PLAN`<br>JEWELER: lệnh được giao<br>`PRODUCTION_STEP_EXECUTE` | **Đọc:** iam.users, iam.user_roles, iam.role_permissions, production.work_orders | Operations | — | ✅ dev |
| 42 | **PRODU-017**<br>POST `/production/work-orders`<br>`/:workOrderId/start` | Thợ bắt đầu lệnh, báo Commerce đơn vào sản xuất | JEWELER<br>`PRODUCTION_STEP_EXECUTE` | **Ghi:** production.work_orders, production.production_attempts<br>**Đọc:** production.jeweler_skills | Operations | → Commerce `MarkOrderProductionStarted` (Commerce kiểm tra lại qua Operations `GetWorkOrderStartProof`) | ✅ dev |
| 43 | **PRODU-018**<br>POST `/production/work-orders`<br>`/:workOrderId/steps/:stepId/complete` | Thợ hoàn tất một bước | JEWELER<br>`PRODUCTION_STEP_EXECUTE` | **Ghi:** production.work_order_steps<br>**Đọc:** production.production_exceptions, production.jeweler_skills, production.work_orders | Operations | — | ✅ dev |
| 44 | **PRODU-019**<br>POST `/production/work-orders`<br>`/:workOrderId/complete` | Thợ hoàn tất lệnh, tiêu hao vật tư | JEWELER<br>`PRODUCTION_STEP_EXECUTE` | **Ghi:** production.production_attempts, production.work_orders<br>**Đọc:** production.production_exceptions | Operations | → Commerce `ConsumeProductionMaterials` | ✅ dev |
| 45 | **PRODU-020**<br>POST `/production/work-orders`<br>`/:workOrderId/laser/authorize` | Cho phép chạy laser khắc | — | _Dự kiến._ **Ghi:** production.laser_executions<br>**Đọc:** production.laser_process_profiles | Operations | — | ✅ dev |
| 46 | **PRODU-021**<br>POST `/production/work-orders`<br>`/:workOrderId/laser/executions` | Ghi lại một lần chạy laser | — | _Dự kiến._ **Ghi:** production.laser_executions | Operations | — | ✅ dev |
| 47 | **PRODU-025**<br>POST `/production/work-orders`<br>`/:workOrderId/exceptions` | Thợ báo sự cố trong sản xuất | JEWELER<br>`PRODUCTION_STEP_EXECUTE` | **Ghi:** production.production_exceptions<br>**Đọc:** production.work_orders | Operations | — | ✅ dev |
| 48 | **PRODU-026**<br>POST `/admin/production/exceptions`<br>`/:exceptionId/resolve` | Manager xử lý sự cố: làm tiếp hoặc làm lại | MANAGER<br>`PRODUCTION_EXCEPTION_APPROVE` | **Ghi:** production.production_exceptions, production.work_orders, production.production_attempts<br>**Đọc:** production.qc_results, production.work_order_assignments, production.work_order_steps, production.production_packages | Operations | — | ✅ dev |
| 49 | **INVEN-010**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/consume` | Tiêu hao vật tư đã gán, ghi biến động kho | MANAGER<br>`INVENTORY_ALLOCATE` | **Ghi:** inventory.allocations, inventory.certified_gemstones, inventory.stock_lots, inventory.inventory_movements | Commerce | — | ✅ dev |

### MF02-S09/S10 · QC cuối, làm lại, đơn sẵn sàng bàn giao

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 50 | **PRODU-022**<br>GET `/admin/production/qc/queue` | Hàng đợi QC cuối. Nhẫn FP/SW kèm `engraving` (artwork đã khoá, URL ký) và `laserExecution` | MANAGER<br>`FINAL_QC` | **Đọc:** production.production_attempts, production.qc_results, production.work_orders, production.production_packages, production.production_exceptions, production.design_locks, production.design_lock_items, production.work_order_steps, production.laser_executions | Operations | — | ✅ dev |
| 51 | **PRODU-023**<br>POST `/admin/production/attempts`<br>`/:attemptId/qc` | Ghi kết quả QC cuối (không sửa được). Checklist theo từng nhẫn: FP/SW bắt buộc `engraving`, NONE không gửi | MANAGER<br>`FINAL_QC` | **Ghi:** production.production_attempts, production.qc_results<br>**Đọc:** production.work_order_assignments, production.work_order_steps | Operations | → Commerce `MarkOrderReadyForHandover` (Commerce kiểm tra lại qua Operations `GetOrderFinalQcProof`) | ✅ dev |
| 52 | **PRODU-024**<br>POST `/admin/production/qc/:qcResultId`<br>`/disposition` | Quyết định sửa, làm lại hoặc huỷ sau QC trượt. Lỗi khắc chỉ REMAKE (khắc lại từ artwork đã khoá) | MANAGER<br>`PRODUCTION_DISPOSITION` | **Ghi:** production.qc_results, production.production_attempts, production.production_exceptions, production.work_orders<br>**Đọc:** production.work_order_steps, production.production_packages | Operations | → Commerce `WriteOffProductionMaterials` | ✅ dev |

## MF03 · Thanh toán cuối và bàn giao (WF-03)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| MF03-S01..S03 | Kiểm tra đơn, tính số dư, thanh toán cuối | F-06 | ordering.payment_transactions, payment_item_allocations |
| MF03-S04 | Hoá đơn, biên lai PDF | F-06 | platform.evidence_assets |
| MF03-S05 | Chuẩn bị nhận hàng hoặc giao hàng | F-07 | fulfillment.handover_sessions, deliveries; after_sales.chain_of_custody_events |
| MF03-S06 | Xác minh người nhận | F-07 | fulfillment.handover_sessions |
| MF03-S07/S08 | Bàn giao đủ đơn, hoàn tất đơn | F-07 | fulfillment.handover_records, deliveries; ordering.orders |
| MF03-§5.1 | Đơn chưa thanh toán hoặc chưa đến nhận | F-06, F-07 | ordering.orders; platform.notifications |
| MF03-S09 | Kích hoạt bảo hành, gói bảo dưỡng, thẻ Memory | F-08 | after_sales.maintenance_plans; memory.memory_cards |
| MF03-S10 | Memory: PIN, nội dung, lời mời, truy cập, chia sẻ 3D (không chặn hoàn tất đơn) | F-08, F-13 | memory.memory_cards, memory_contents, access_grants; platform.share_links |

### MF03-S01..S03 · Kiểm tra đơn, tính số dư, thanh toán cuối

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **ORDER-016**<br>POST `/orders/:orderId/payments` | Tạo link thanh toán PayOS cho đợt P1, P2 hoặc P3 | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.payment_transactions, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_item_version_gemstones | Commerce | → PayOS (P3 hoặc 100% với All-NONE) | ✅ dev |
| 2 | **ORDER-019**<br>POST `/payments/payos/webhook` | Nhận kết quả thanh toán từ PayOS, cập nhật giao dịch và đơn | PayOS (public, kiểm chữ ký) | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | ← PayOS | ✅ dev |
| 3 | POST `/admin/orders/:orderId/payments/cash` | Tạm tắt từ 09/12: mọi đơn trả `409 CASH_NOT_ALLOWED`, chỉ thu qua PayOS. Giữ route để bật lại sau (trước đây ghi `STORE_CASH` cho đơn All-NONE nhận tại Store) | STORE_STAFF, MANAGER<br>`ORDER_MANAGE_OPERATIONS` | — | Commerce | — | ✅ dev |

### MF03-S04 · Hoá đơn, biên lai PDF

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | **ORDER-021**<br>GET `/orders/:orderId/payments`<br>`/:transactionId/receipt` | Lấy biên lai của giao dịch | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách đã xác minh email | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 5 | **ORDER-022**<br>GET `/orders/:orderId/invoice` | Lấy hoá đơn hoặc tóm tắt đơn | User đã đăng nhập, chỉ dữ liệu của mình<br>hoặc khách đã xác minh email | **Đọc:** ordering.orders, ordering.sales_document_jobs† | Commerce | — | ✅ dev |

### MF03-S05 · Chuẩn bị nhận hàng hoặc giao hàng

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6 | **FULFI-001**<br>POST `/admin/fulfillment`<br>`/handover-sessions` | Mở phiên nhận hàng tại cửa hàng | STORE_STAFF<br>`PICKUP_HANDOVER` | **Ghi:** fulfillment.handover_sessions<br>**Đọc:** production.work_order_steps, fulfillment.handover_records | Operations | → Commerce `GetPickupOrderContext` | ✅ dev |
| 7 | **FULFI-006**<br>POST `/admin/fulfillment/deliveries` | Tạo nhiệm vụ giao hàng | MANAGER<br>`DELIVERY_ASSIGN` | **Ghi:** fulfillment.deliveries | Operations | → Commerce `GetOrderDeliveryContext` | ✅ dev |
| 8 | **FULFI-007**<br>GET `/admin/fulfillment/deliveries` | Manager liệt kê nhiệm vụ giao | MANAGER<br>`DELIVERY_ASSIGN` | **Đọc:** fulfillment.deliveries | Operations | — | ✅ dev |
| 9 | **FULFI-008**<br>POST `/admin/fulfillment/deliveries`<br>`/:deliveryId/assign` | Giao nhiệm vụ cho nhân viên giao nhận | MANAGER<br>`DELIVERY_ASSIGN` | **Ghi:** fulfillment.deliveries | Operations | → IAM `GetUserAuthorization` | ✅ dev |
| 10 | **FULFI-009**<br>GET `/fulfillment/deliveries/assigned` | Nhân viên giao xem nhiệm vụ của mình | DELIVERY_STAFF<br>`DELIVERY_ACCEPT` | **Đọc:** fulfillment.deliveries | Operations | — | ✅ dev |
| 11 | Manager phát hành chuyến; shipper nhận assignment do hệ thống phân, báo sự cố khi không thực hiện được (MF03-BR16, AF11) | _(xem cột API)_ | — | _chưa xác định_ | Operations | — | ✅ dev (`/admin/fulfillment/delivery-trips`, `POST .../:tripId/actions`) |
| 12 | **FULFI-010**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/dispatch` | Ghi xuất/nhận kiện, nhận lại và báo ngoại lệ. `STAFF_RECEIVE` chỉ ghi lần quét (kiện giữ `READY_FOR_PICKUP`, quét lặp 409); `START_TRIP` cần mọi kiện đã quét rồi chuyển cả lô sang `OUT_FOR_DELIVERY` | `DELIVERY_DISPATCH`, `DELIVERY_UPDATE` | **Ghi:** fulfillment.deliveries, fulfillment.fulfillment_events | Operations | — | ✅ dev |
| 13 | Ngoại lệ khi xuất hàng: thiếu nhẫn, sai niêm phong, hư hỏng (MF03-AF12) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** fulfillment.deliveries, after_sales.chain_of_custody_events | Operations | — | ✅ dev (FULFI-010, backlog 3.2) |

### MF03-S06 · Xác minh người nhận

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14 | **FULFI-002**<br>GET `/fulfillment/handover-sessions`<br>`/:sessionId` | Khách xem phiên nhận hàng và mã QR | CUSTOMER<br>`ORDER_READ_OWN` | **Đọc:** fulfillment.handover_sessions, production.work_order_steps | Operations | — | ✅ dev |
| 15 | **FULFI-003**<br>POST `/fulfillment/handover-sessions`<br>`/:sessionId/verify` | Nhân viên quét QR xác minh người nhận | STORE_STAFF<br>`PICKUP_HANDOVER` | **Ghi:** fulfillment.handover_sessions<br>**Đọc:** production.work_order_steps | Operations | Hiện chỉ có QR | ✅ dev |
| 16 | Cấp lại QR qua email đã xác minh (OTP hoặc magic link), thu hồi QR cũ; bàn giao vẫn phải quét QR (MF03-AF08, BR12) | _(xem cột API)_ | — | _chưa xác định_ | Operations | → email | ✅ dev (`POST /orders/:orderId/handover/qr-reissue/challenge`, `.../qr-reissue`) |
| 17 | **FULFI-011**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/recipient-verify` | Xác minh người nhận khi giao | — | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ✅ dev |

### MF03-S07/S08 · Bàn giao đủ đơn, hoàn tất đơn

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 18 | **FULFI-004**<br>POST `/fulfillment/handover-sessions`<br>`/:sessionId/complete` | Ghi nhận bàn giao đủ đơn, hoàn tất đơn | STORE_STAFF<br>`PICKUP_HANDOVER` | **Ghi:** fulfillment.handover_sessions, fulfillment.handover_records<br>**Đọc:** production.work_order_steps | Operations | → Commerce `CompleteOrderAfterHandover` (Commerce kiểm tra lại qua Operations `GetFullOrderHandoverForRingItem`) | ✅ dev |
| 19 | **FULFI-005**<br>GET `/orders/:orderId/handover` | Khách xem tiến độ nhận hàng | CUSTOMER<br>`ORDER_READ_OWN` | **Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | — | ✅ dev |
| 20 | **FULFI-012**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/complete` | Giao thành công, hoàn tất đơn | — | _Dự kiến._ **Ghi:** fulfillment.deliveries, fulfillment.handover_records | Operations | → Commerce `CompleteOrderAfterHandover` (RPC đã có) | ✅ dev |
| 21 | **FULFI-013**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/failed` | Ghi giao thất bại | — | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ✅ dev |
| 22 | **FULFI-014**<br>POST `/admin/fulfillment/deliveries`<br>`/:deliveryId/redeliver` | Lên lịch giao lại | — | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ✅ dev |
| 23 | Mỗi lần giao hụt trả kiện về Store trong ngày; sau lượt giao hụt thực tế thứ 2 chuyển sang hẹn nhận tại Store (MF03-AF13, AF14) | _(xem cột API)_ | — | _chưa xác định_ | Operations | — | ✅ dev (backlog 3.8) |
| 24 | Ngoại lệ hư hỏng hoặc thiếu nhẫn trước bàn giao (MF03-AF15, BR20) | `FULFI-010`, `PRODU-026` | — | _Dự kiến._ **Ghi:** production.production_exceptions | Operations | Quay lại QC của MF02 | 🟡 Chờ nghiệm thu · PROCEED/REWORK đã thử local |
| 25 | Đổi địa chỉ hoặc người nhận sau khoá, chỉ trong TP.HCM (MF03-AF20) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ✅ dev (`POST /orders/:orderId/delivery-appointment/change-requests`, `POST /admin/orders/:orderId/delivery-change-requests/:requestId/decision`) |

### MF03-§5.1 · Đơn chưa thanh toán hoặc chưa đến nhận

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 26 | Nhắc ngày 3, 7, 14; mở hồ sơ cho Manager ngày 30 (MF03-BR21) | _(xem cột API)_ | Hệ thống | **Ghi:** fulfillment.fulfillment_events<br>**Đọc:** fulfillment.appointments | Operations | → Experience `EnqueueNotification` (`UNCLAIMED_REMINDER`, `UNCLAIMED_MANAGER_REVIEW`) | ✅ dev (nội bộ) |
| 27 | GET `/admin/orders/unclaimed-cases`<br>POST `/admin/orders/:orderId/unclaimed-case/decision` (MF03-AF06, BR23; AF19 dùng `cancel-requests`) | Manager xem case quá 30 ngày (mốc đã nhắc, quyết định gần nhất, `fullyPaid`) và quyết định `EXTEND` (≤30 ngày, nhắc trước 3 ngày), `FOLLOW_UP` hoặc `CANCEL` (chỉ All-NONE chưa trả đủ, khấu trừ ≤ số đã trả). Không tự hủy | MANAGER<br>`ORDER_MANAGE_OPERATIONS` | **Ghi:** fulfillment.fulfillment_events, ordering.order_cancellation_requests, ordering.orders<br>**Đọc:** fulfillment.handover_records | Operations | → Commerce `CancelUnclaimedOrder`, `GetOrderProductionContext`; → Experience `EnqueueNotification` (`UNCLAIMED_EXTENSION_REMINDER`) | ✅ dev |

### MF03-S09 · Kích hoạt bảo hành, gói bảo dưỡng, thẻ Memory

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 28 | Kích hoạt bảo hành và gói bảo dưỡng sau bàn giao, thử lại khi lỗi (MF03-BR25, BR37, AF26) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** after_sales.maintenance_plans | Operations | ← Commerce dòng gói trong báo giá cuối (chưa có RPC) | ✅ dev (nội bộ sau FULFI-004; thử lại AFTER-016) |
| 29 | Hệ thống tự kích hoạt thẻ Memory sau bàn giao, thử lại khi lỗi (MF03-BR33, AF18, AF23) | _(xem cột API)_ | — | _Dự kiến._ **Ghi:** memory.memory_cards | Experience | ← Operations sau bàn giao (chưa có RPC) | ✅ dev (nội bộ) |
| 30 | **MEMOR-003**<br>POST `/memory/cards/:cardId/activate` | Chủ thẻ kích hoạt thẻ Memory sau bàn giao | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards | Experience | Chủ thẻ tự bấm. → Operations `GetFullOrderHandoverForRingItem`, → Commerce `GetOrderById` | ✅ dev |

### MF03-S10 · Memory: PIN, nội dung, lời mời, truy cập, chia sẻ 3D (không chặn hoàn tất đơn)

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 31 | **MEMOR-001**<br>GET `/memory/cards` | Liệt kê thẻ Memory của tôi | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 32 | **MEMOR-002**<br>GET `/memory/cards/:cardId` | Xem chi tiết thẻ Memory | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 33 | Chặn đặt PIN và mời người nhận khi thẻ chưa kích hoạt (MF01-BR17) | _(xem cột API)_ | — | _Dự kiến._ **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 34 | **MEMOR-004**<br>POST `/memory/cards/:cardId/pin` | Đặt PIN lần đầu | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards | Experience | — | ✅ dev |
| 35 | **MEMOR-005**<br>PUT `/memory/cards/:cardId/pin` | Đổi PIN | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards | Experience | — | ✅ dev |
| 36 | **MEMOR-006**<br>POST `/memory/cards/:cardId/pin/reset` | Đặt lại PIN khi quên | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards | Experience | — | ✅ dev |
| 37 | **MEMOR-007**<br>GET `/memory/cards/:cardId/contents` | Xem nội dung ký ức của thẻ | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_cards<br>**Đọc:** memory.memory_contents | Experience | — | ✅ dev |
| 38 | **MEMOR-008**<br>PUT `/memory/cards/:cardId/contents` | Ghi đè toàn bộ nội dung ký ức | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.memory_contents<br>**Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 39 | **MEMOR-009**<br>POST `/memory/cards/:cardId/media`<br>`/initiate` | Lấy URL upload ảnh, video kỷ niệm | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** memory.memory_cards | Experience | → object storage | ✅ dev |
| 40 | **MEMOR-010**<br>POST `/memory/cards/:cardId/grants` | Mời người thân truy cập thẻ | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.access_grants<br>**Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 41 | **MEMOR-011**<br>GET `/memory/cards/:cardId/grants` | Xem danh sách người được mời | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** memory.memory_cards, memory.access_grants | Experience | — | ✅ dev |
| 42 | **MEMOR-012**<br>DELETE `/memory/cards/:cardId/grants`<br>`/:grantId` | Thu hồi quyền truy cập | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** memory.access_grants<br>**Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 43 | **MEMOR-013**<br>POST `/memory/invitations/redeem` | Người được mời đổi token lấy phiên xem | Public (không cần đăng nhập) | **Ghi:** memory.access_grants | Experience | — | ✅ dev |
| 44 | **MEMOR-014**<br>GET `/memory/access/:accessSessionId` | Xem nội dung ký ức qua phiên xem | Public (không cần đăng nhập) | **Ghi:** memory.access_grants, memory.memory_cards<br>**Đọc:** memory.memory_contents | Experience | Trang ký ức (FP) hoặc WebAR (SW) | ✅ dev |
| 45 | Ảnh nhận diện AR của nhẫn (`ar_target_asset_key`, MF03-BR36): Operations tạo `target.png` và `target.json` khi lập Work Order (worker 1.1.0 `ar/target`), ghi key vào thẻ qua `SetCardArTarget`. MEMOR-005 (chi tiết thẻ) và MEMOR-014 trả `arTarget { imageUrl, manifestUrl, expiresAt }` (URL ký 900 giây) | _(nội bộ; đọc qua MEMOR-005, MEMOR-014)_ | — | **Ghi:** memory.memory_cards | Experience, Operations | → Python worker `ar/target`; Experience → Operations `ArTargetService` | ✅ dev (release `main@c83291d`; cần worker 1.1.0 và bật `OPERATIONS_AR_TARGET_ENABLED`) |
| 46 | ~~**PLATF-011**<br>POST `/shares`~~ | Bỏ ở V3 | — | — | Experience | — | ❌ Bỏ ở V3 |
| 47 | ~~**PLATF-010**<br>GET `/shares/:shareToken`~~ | Bỏ ở V3 | — | — | Experience | — | ❌ Bỏ ở V3 |
| 48 | ~~DELETE `/shares/:shareLinkId`~~ | Bỏ ở V3 | — | — | Experience | — | ❌ Bỏ ở V3 |

## MF04 · Hậu mãi (WF-04)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| MF04-S01 | Gửi yêu cầu, bằng chứng | F-09, F-10 | after_sales.claims, claim_events; platform.evidence_assets |
| MF04-S02 | Hàng đợi, phân loại | F-09, F-10 | after_sales.claims, claim_events |
| MF04-S03 | Kiểm tra, Manager quyết định | F-09, F-10 | after_sales.claims, claim_events |
| MF04-S04 | Quyền lợi, gói bảo dưỡng, báo giá dịch vụ | F-09 | after_sales.maintenance_plans; ordering.quotes, payment_transactions |
| MF04-S05 | Tiếp nhận nhẫn, theo dõi người giữ | F-09, F-10 | after_sales.chain_of_custody_events |
| MF04-S06 | Sửa hoặc làm lại | F-09 | production.work_orders, production_attempts |
| MF04-S07 | QC hậu mãi, hoàn tiền | F-09, F-10 | production.qc_results; ordering.payment_transactions |
| MF04-S08 | Trả nhẫn sau hậu mãi | F-09 | fulfillment.handover_records |
| MF04-S09 | Đóng yêu cầu, lịch sử | F-09, F-10 | after_sales.claims, claim_events |

### MF04-S01 · Gửi yêu cầu, bằng chứng

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **AFTER-001**<br>POST `/claims` | Khách gửi yêu cầu hậu mãi | CUSTOMER<br>`CLAIM_SUBMIT_OWN` | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | → Commerce (ngữ cảnh đơn qua `CommerceOrderMilestonesClient`) | ✅ dev |
| 2 | **AFTER-002**<br>GET `/claims` | Khách liệt kê yêu cầu của mình | CUSTOMER<br>`CLAIM_SUBMIT_OWN` | **Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 3 | **AFTER-003**<br>GET `/claims/:claimId` | Xem chi tiết yêu cầu | CUSTOMER<br>`CLAIM_SUBMIT_OWN` | **Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 4 | **AFTER-004**<br>POST `/claims/:claimId/evidence` | Gửi thêm bằng chứng (ảnh, mô tả) | CUSTOMER<br>`CLAIM_SUBMIT_OWN` | **Ghi:** after_sales.claim_events<br>**Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 5 | **AFTER-019**<br>POST `/claims/:claimId/cancel` | Khách huỷ yêu cầu (`CANCELLED`, MF04 §5.3) | CUSTOMER, guest đã xác minh<br>`CLAIM_SUBMIT_OWN` | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** after_sales.chain_of_custody_events | Operations | — | ✅ dev |
| 5b | **AFTER-020**<br>POST `/admin/claims` | Nhân viên tạo yêu cầu hộ khách | STORE_STAFF<br>`CLAIM_CREATE_ON_BEHALF` | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | → Commerce (ngữ cảnh đơn) | ✅ dev |
| 5c | **AFTER-021**<br>POST `/claims/:claimId/evidence/uploads` | Khách xin URL tải ảnh bằng chứng | CUSTOMER, guest đã xác minh<br>`CLAIM_SUBMIT_OWN` | **Đọc:** after_sales.claims (ảnh lưu ở bucket Operations) | Operations | — | ✅ dev |

### MF04-S02 · Hàng đợi, phân loại

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6 | **AFTER-005**<br>GET `/admin/claims` | Nhân viên xem hàng đợi yêu cầu | STORE_STAFF: hàng chờ tiếp nhận<br>`CLAIM_INTAKE`<br>MANAGER: hàng chờ quyết định<br>`CLAIM_DECIDE` | **Đọc:** iam.users, iam.user_roles, iam.role_permissions, after_sales.claims | Operations | — | ✅ dev |
| 7 | **AFTER-007**<br>POST `/admin/claims/:claimId/triage` | Ghi gợi ý loại Claim, kiểm phiên bản bằng chứng | STORE_STAFF hoặc MANAGER<br>`CLAIM_INTAKE` hoặc `CLAIM_DECIDE` | **Ghi:** after_sales.claim_events, after_sales.claims<br>**Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | — | ✅ dev |

### MF04-S03 · Kiểm tra, Manager quyết định

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | Yêu cầu bổ sung thông tin, kiểm tra trực tiếp (`NEED_MORE_INFO`, `INSPECTION_REQUIRED`, MF04-AF02) | Manager yêu cầu bổ sung (`NEED_MORE_INFO`) hoặc kiểm tra trực tiếp (`INSPECTION_REQUIRED`) qua AFTER-008 | MANAGER<br>`CLAIM_DECIDE` | **Ghi:** after_sales.claims, after_sales.claim_events | Operations | — | ✅ dev (trong AFTER-008) |
| 9 | **AFTER-008**<br>POST `/admin/claims/:claimId/decisions` | Manager quyết định (một hợp đồng duy nhất, gửi `expectedDecisionVersion`): `REQUEST_MORE_INFO`, `REQUEST_INSPECTION`, `APPROVE_WARRANTY`, `APPROVE_PLAN_MAINTENANCE`, `APPROVE_PAID_MAINTENANCE`, `APPROVE_RETURN`, `APPROVE_SERVICE_REFUND`, `APPROVE_REWORK`, `APPROVE_REMAKE`, `APPROVE_SCRAP`, `REJECT`, `CONFIRM_PROPOSAL` | MANAGER<br>`CLAIM_DECIDE` | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** fulfillment.handover_records | Operations | — | ✅ dev |

### MF04-S04 · Quyền lợi, gói bảo dưỡng, báo giá dịch vụ

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | **AFTER-014**<br>GET `/claims/:claimId`<br>`/maintenance-eligibility` | Kiểm tra yêu cầu có được hưởng bảo hành, gói bảo dưỡng | CUSTOMER, guest đã xác minh<br>`CLAIM_SUBMIT_OWN` | **Đọc:** after_sales.claims, after_sales.maintenance_plans, fulfillment.handover_records | Operations | — | ✅ dev |
| 10b | **AFTER-022**<br>GET `/admin/claims/:claimId/eligibility` | Manager xem quyền lợi của yêu cầu | MANAGER<br>`CLAIM_DECIDE` | **Đọc:** after_sales.claims, after_sales.maintenance_plans, fulfillment.handover_records | Operations | — | ✅ dev |
| 11 | **AFTER-015**<br>GET `/admin/maintenance-plans` | Liệt kê gói bảo dưỡng | MANAGER<br>`CLAIM_DECIDE` | **Đọc:** after_sales.maintenance_plans | Operations | — | ✅ dev |
| 12 | **AFTER-016**<br>POST `/admin/maintenance-plans` | Tạo gói bảo dưỡng; phục hồi gói đã mua khi kích hoạt sau bàn giao bị lỗi | MANAGER<br>`CLAIM_DECIDE` | **Ghi:** after_sales.maintenance_plans | Operations | — | ✅ dev |
| 13 | POST `/admin/claims/:claimId/service-quotes` | Tạo hoặc sửa báo giá dịch vụ cho bảo dưỡng trả phí (`ISSUED`, MF04-BR14); có version, không tự hết hạn (R20) | STORE_STAFF, MANAGER<br>`CLAIM_SERVICE_QUOTE_MANAGE` | **Ghi:** ordering.quotes, ordering.quote_items | Commerce | ← Operations sau quyết định của Manager | ✅ dev |
| 14 | **ORDER-024**<br>GET `/claims/:claimId/quotes` | Khách xem báo giá dịch vụ của yêu cầu | User đã đăng nhập, chỉ dữ liệu của mình | **Đọc:** ordering.quotes | Commerce | → Operations `AuthorizeClaimQuoteAccess` | ✅ dev |
| 15 | **ORDER-025**<br>POST `/claims/:claimId/quotes/:quoteId`<br>`/accept` | Khách chấp nhận báo giá dịch vụ | User đã đăng nhập, chỉ dữ liệu của mình | **Ghi:** ordering.quotes | Commerce | → Operations `AuthorizeClaimQuoteAccess` | ✅ dev |
| 16 | POST `/claims/:claimId/quotes/:quoteId/decline` | Khách từ chối báo giá dịch vụ (`SERVICE_DECLINED`, MF04-AF05): không thu tiền, trả nhẫn và đóng Claim (R21) | User đã đăng nhập hoặc khách đã xác minh, chỉ Claim của mình | **Ghi:** ordering.quotes | Commerce | → Operations cập nhật yêu cầu | ✅ dev |
| 17 | **ORDER-026**<br>POST `/claims/:claimId/payments` | Tạo hoặc dùng lại link PayOS cho Service Quote theo `expectedQuoteId`, trả `amountDue`, quote cũ trả 409 | Chủ Claim đã đăng nhập hoặc guest đã xác minh | **Ghi:** ordering.payment_transactions<br>**Đọc:** ordering.quotes, ordering.quote_items, ordering.payment_transactions | Commerce | → Operations `AuthorizeClaimQuoteAccess`, `GetClaimExecutionContext`; → PayOS | ✅ dev · route gốc; 🟡 DuyPQ · kiểm phiên bản và số tiền còn thiếu |

### MF04-S05 · Tiếp nhận nhẫn, theo dõi người giữ

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 18 | **AFTER-006**<br>POST `/admin/claims/:claimId/intake` | Tiếp nhận nhẫn của khách tại cửa hàng (một hợp đồng duy nhất, JSON): `purpose` `INSPECTION`, `SERVICE`, `RETURN`, `STONE_CONSENT`, `ringItemId`, `conditionNote`, `location`, 1 đến 5 `uploadIds` (ảnh xin URL ở dòng 18b, PUT lên storage rồi gửi id; `RETURN` bắt buộc sau `APPROVE_RETURN`, rồi chờ AFTER-023) | STORE_STAFF<br>`CLAIM_INTAKE` | **Ghi:** after_sales.chain_of_custody_events, after_sales.claim_events<br>**Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 18b | **AFTER-006**<br>POST `/admin/claims/:claimId/evidence/uploads` | Nhân viên xin URL tải ảnh tiếp nhận (cùng cách làm AFTER-021; jpeg, png, webp tối đa 10 MB, thêm pdf cho chứng từ đồng ý thay đá) | STORE_STAFF<br>`CLAIM_INTAKE` | **Đọc:** after_sales.claims (ảnh lưu ở bucket Operations) | Operations | — | ✅ dev |
| 19 | **AFTER-009**<br>POST `/admin/claims/:claimId`<br>`/custody-events` | Ghi nhẫn chuyển giữa Store và thợ (một hợp đồng duy nhất): `action` `TO_JEWELER` (cần `holderId`), `TO_STORE`, `RETAIN_RETURN`, kèm `expectedCustodyEventId`, `conditionNote`, `location` | STORE_STAFF<br>`CLAIM_INTAKE` | **Ghi:** after_sales.chain_of_custody_events, after_sales.claim_events<br>**Đọc:** after_sales.claims, production.work_orders, production.work_order_assignments | Operations | — | ✅ dev |

### MF04-S06 · Sửa hoặc làm lại

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 20 | **AFTER-010**<br>POST `/admin/claims/:claimId/work-orders` | Tạo lệnh sửa gắn với yêu cầu bảo hành (không cấp vật tư, không đổi đơn gốc); thợ dùng route PRODU hiện có | MANAGER<br>`CLAIM_DECIDE` | **Ghi:** production.production_attempts, production.work_orders, production.work_order_steps, after_sales.claim_events<br>**Đọc:** after_sales.claims, after_sales.chain_of_custody_events, production.production_routes, production.production_packages | Operations | Nội bộ Operations (after-sales → production) | ✅ dev |

### MF04-S07 · QC hậu mãi, hoàn tiền

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 21 | **AFTER-011**<br>POST `/admin/claims/:claimId/qc` | QC hậu mãi sau khi sửa: PASS chuyển Claim sang `READY_FOR_RETURN`; FAIL về `DECISION_PENDING` để Manager chọn REWORK/REMAKE | MANAGER<br>`FINAL_QC` | **Ghi:** production.qc_results, production.production_attempts, production.work_orders, production.work_order_steps, after_sales.claims, after_sales.claim_events<br>**Đọc:** production.work_order_assignments | Operations (production/final-qc) | — | ✅ dev |
| 21b | **AFTER-023**<br>POST `/admin/claims/:claimId/refund-authorization` | Manager cho phép hoàn tiền sau khi nhận nhẫn trả về | MANAGER<br>`CLAIM_DECIDE` | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** after_sales.chain_of_custody_events | Operations | — | ✅ dev |
| 22 | **ORDER-023**<br>POST `/admin/payments/:transactionId`<br>`/refund-requests` | Tạo yêu cầu hoàn tiền | STORE_STAFF, MANAGER<br>`ORDER_MANAGE_OPERATIONS` | **Ghi:** ordering.payment_transactions, ordering.payment_item_allocations<br>**Đọc:** ordering.orders, ordering.final_confirmations, ordering.ring_items, ordering.quote_items | Commerce | → Operations `GetReturnReceiptForRefund` | ✅ dev |

### MF04-S08 · Trả nhẫn sau hậu mãi

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 23 | **AFTER-024**<br>POST `/admin/claims/:claimId/handback-sessions` | Tạo phiên trả nhẫn có QR; khách đọc, nhân viên verify và hoàn tất bằng FULFI-002/003/004 (nhận phiên `AFTER_SALES_RETURN`, không gọi Commerce) | STORE_STAFF<br>`PICKUP_HANDOVER`; khách chủ yêu cầu `ORDER_READ_OWN` | **Ghi:** fulfillment.handover_sessions, fulfillment.handover_records, after_sales.chain_of_custody_events, after_sales.claim_events<br>**Đọc:** after_sales.claims | Operations | — | ✅ dev |

### MF04-S09 · Đóng yêu cầu, lịch sử

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 23b | **AFTER-025**<br>GET `/claims/:claimId/handback-session` | Khách (hoặc guest đã xác minh) chủ yêu cầu đọc phiên trả nhẫn đang hoạt động để lấy QR | CUSTOMER, guest đã xác minh<br>`CLAIM_SUBMIT_OWN` | **Đọc:** after_sales.claims, after_sales.chain_of_custody_events, fulfillment.handover_sessions | Operations | — | ✅ dev |
| 24 | **AFTER-012**<br>POST `/admin/claims/:claimId/close` | Đóng yêu cầu (bảo hành: QC PASS, biên bản trả nhẫn; đổi trả: đã cho phép hoàn tiền và có mã chuyển khoản). Nhánh có quyết định theo phiên bản giữ kiểm tra Commerce và quyền lợi gói của DuyPQ | MANAGER<br>`CLAIM_DECIDE` | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** production.qc_results, fulfillment.handover_records, after_sales.chain_of_custody_events | Operations | — | ✅ dev |
| 25 | **AFTER-013**<br>GET `/admin/claims/:claimId/timeline` | Xem lịch sử xử lý yêu cầu (sự kiện, người giữ nhẫn, lệnh sửa, QC, biên bản trả nhẫn) | STORE_STAFF, MANAGER<br>`CLAIM_INTAKE` hoặc `CLAIM_DECIDE` | **Đọc:** after_sales.claims, after_sales.claim_events, after_sales.chain_of_custody_events, production.work_orders, production.production_attempts, production.qc_results, fulfillment.handover_records | Operations | — | ✅ dev |
| 26 | Job SLA 15 phút (`SLA_OVERDUE`, MF04-BR29, BR30)<br>POST `/admin/claims/:claimId/sla/:milestone/pause`, `/resume`<br>GET/POST/DELETE `/admin/after-sales/holidays` | Tính hạn TRIAGE/DECISION/INSPECTION/QUOTE/COMPLETION theo ngày làm việc (thứ 2–thứ 7, trừ ngày lễ), gắn cờ quá hạn, email Claim Owner rồi hộp thư Manager; Manager tạm dừng/tiếp tục có lý do và quản lý ngày lễ. `sla` trả trong AFTER-013, lọc `slaOverdue` ở AFTER-005 | MANAGER<br>`CLAIM_DECIDE` (job: hệ thống) | **Ghi:** after_sales.claim_sla_milestones†, after_sales.business_holidays†, after_sales.claim_events<br>**Đọc:** after_sales.claims | Operations | → IAM `GetUserById`; → Commerce `GetClaimFinanceStatus`; → Experience `EnqueueNotification` (`CLAIM_SLA_OVERDUE`) | ✅ dev |

## Hỗ trợ chung (không thuộc một bước MF)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| F-11 | Quản lý tri thức cho LightRAG | F-11, F-13 | platform.lightrag_knowledge_documents |
| F-13 | Audit (quyền dữ liệu cá nhân: khách liên hệ cửa hàng, không có API) | F-13 | platform.audit_events |
| Thông báo | Email hoặc thông báo trong app cho khách | F-06, F-07, F-08 | platform.notifications |
| Quản trị | Catalog, giá, kho, đơn | — | catalog.*, pricing.*, inventory.*, ordering.orders |

### F-11 · Quản lý tri thức cho LightRAG

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **KNOW-001**<br>POST `/admin/knowledge/documents/uploads` | Lấy URL upload tài liệu tri thức | MANAGER<br>`KNOWLEDGE_MANAGE` | không đụng DB (chỉ presign object storage) | Experience | → object storage | ✅ dev |
| 2 | **KNOW-002**<br>POST `/admin/knowledge/documents` | Tạo tài liệu tri thức (nháp) | MANAGER<br>`KNOWLEDGE_MANAGE` | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG `/v1/documents/index` | ✅ dev |
| 3 | **KNOW-003**<br>GET `/admin/knowledge/documents` | Liệt kê tài liệu tri thức | MANAGER<br>`KNOWLEDGE_MANAGE` | **Đọc:** platform.lightrag_knowledge_documents | Experience | — | ✅ dev |
| 4 | **KNOW-004**<br>GET `/admin/knowledge/documents`<br>`/:documentId` | Xem một tài liệu tri thức | MANAGER<br>`KNOWLEDGE_MANAGE` | **Đọc:** platform.lightrag_knowledge_documents | Experience | — | ✅ dev |
| 5 | **KNOW-005**<br>POST `/admin/knowledge/documents`<br>`/:documentId/activate` | Duyệt và đưa tài liệu vào LightRAG | MANAGER<br>`KNOWLEDGE_MANAGE` | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG | ✅ dev |
| 6 | **KNOW-006**<br>POST `/admin/knowledge/documents`<br>`/:documentId/deactivate` | Gỡ tài liệu khỏi LightRAG | MANAGER<br>`KNOWLEDGE_MANAGE` | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG (xoá index) | ✅ dev |
| 7 | **KNOW-007**<br>POST `/admin/knowledge/documents`<br>`/:documentId/reindex` | Đánh index lại tài liệu | MANAGER<br>`KNOWLEDGE_MANAGE` | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG | ✅ dev |

### F-13 · Audit, quyền dữ liệu cá nhân

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | **PLATF-017**<br>GET `/admin/audit-logs` | Tra cứu nhật ký kiểm toán, gồm cả lịch sử cài đặt (`entityType=settings&field=<key>`) | ADMIN<br>`audit.read` | **Đọc:** platform.audit_events | Experience | — | 🟡 Chờ nghiệm thu |
| 9 | **PLATF-018**<br>Queue `platform-audit` | Các service gửi sự kiện kiểm toán, Experience ghi | Hệ thống | **Ghi:** platform.audit_events | Experience | IAM → Experience (service khác thêm ở bước của mình) | 🟡 Chờ nghiệm thu (nội bộ) |
| 10 | ~~**AFTER-017**<br>POST `/data-rights/requests`~~ | Bỏ ở V3: khách liên hệ cửa hàng, Admin chuyển tài khoản sang `INACTIVE` | — | — | Experience | — | ❌ Bỏ ở V3 |
| 11 | ~~**AFTER-018**<br>GET `/admin/data-rights/requests`<br>GET `/admin/data-rights/requests/:caseId`<br>POST `/admin/data-rights/requests/:caseId/decisions`~~ | Bỏ ở V3 | — | — | Experience | — | ❌ Bỏ ở V3 |

### Thông báo · Email hoặc thông báo trong app cho khách

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12 | Gửi thông báo: đơn sẵn sàng, nhắc nhận hàng, hoá đơn, yêu cầu hậu mãi (MF03-AF17, BR21) | _(xem cột API)_ | — | **Ghi:** platform.notifications | Experience | Commerce, Operations → Experience `EnqueueNotification` (gửi cho một user hoặc mọi user của một vai trò) | 🟡 Chờ nghiệm thu (`EnqueueNotification`; `GET /notifications`, `PATCH /notifications/:id/read`) |

### Quản trị · Catalog, giá, kho, đơn

| # | API | Làm gì | Role | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13 | **CATAL-005..008**<br>Mẫu nhẫn: tạo, sửa, công bố, ngừng | Quản trị vòng đời mẫu nhẫn | MANAGER<br>`CATALOG_TEMPLATE_MANAGE` | **Ghi:** catalog.ring_templates, catalog.template_variants, catalog.gemstone_slots | Commerce | — | ✅ dev |
| 14 | **CATAL-010, 011, 013, 014, 017, 018, 020**<br>Chất liệu, biến thể, đá, tương thích, chính sách size | Quản trị dữ liệu catalog | MANAGER<br>`CATALOG_OPTION_MANAGE`, `CATALOG_VARIANT_MANAGE` | **Ghi:** catalog.materials, catalog.template_variants, catalog.gemstone_options, catalog.template_compatibilities | Commerce | — | ✅ dev |
| 15 | **PRICI-002..010**<br>Bảng giá, phiên bản giá, quy tắc giá | Quản trị giá | MANAGER<br>`PRICING_MANAGE` | **Ghi:** pricing.price_items, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 16 | **INVEN-001..004, 006, 012, 013**<br>Phôi, lô đá, đá kiểm định, lịch sử, điều chỉnh kho | Quản trị kho | MANAGER<br>`INVENTORY_MANAGE` | **Ghi:** inventory.stock_lots, inventory.certified_gemstones, inventory.inventory_movements | Commerce | — | ✅ dev |
| 17 | **ORDER-006**<br>GET `/admin/orders` | Nhân viên liệt kê đơn | STORE_STAFF, MANAGER<br>`ORDER_READ_OPERATIONS` | **Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 18 | GET `/admin/orders/:orderId` | Nhân viên xem chi tiết đơn | STORE_STAFF, MANAGER<br>`ORDER_READ_OPERATIONS` | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 19 | ~~PATCH `/admin/orders/:orderId/status`~~ | **Đã bỏ (2026-12-11, Kiệt duyệt):** đổi trạng thái tay đi tắt qua quy trình huỷ/hoàn tiền/nhả đá. Huỷ: `POST /orders/:orderId/cancel` (chưa trả) hoặc cancel-requests (đã trả). | — | — | — | — | Removed |

## Route bổ sung chưa có mã API (cập nhật 09/12, R55–R57 mới)

Các route sau có trên `dev` nhưng chưa được cấp mã API trong bảng theo bước. Quyền lấy từ `@RequirePermissions`; "service" là quyền hoặc chủ sở hữu được kiểm trong service. Cột Nhánh để script đối chiếu đọc được.

| # | API | Làm gì | Quyền | Backlog | Nhánh |
| --- | --- | --- | --- | --- | --- |
| R1 | PUT `/orders/:orderId/pickup-appointment` | Khách đặt hoặc đổi ngày nhận tại Store | `FULFILLMENT_PREFERENCE_UPDATE_OWN` | 3.1, 3.5 | ✅ dev |
| R2 | PUT `/admin/orders/:orderId/pickup-appointment` | Nhân viên đặt lịch nhận hộ khách | service | 3.1 | ✅ dev |
| R3 | PUT `/orders/:orderId/delivery-appointment` | Đặt hoặc đổi ngày giao nhà, kèm vị trí đã ghim (nhận guest đã xác minh) | `FULFILLMENT_PREFERENCE_UPDATE_OWN` | 3.1 | ✅ dev |
| R4 | POST `/orders/:orderId/delivery-appointment/change-requests` | Xin đổi địa chỉ hoặc người nhận sau khoá (TP.HCM) | `FULFILLMENT_PREFERENCE_UPDATE_OWN`, `DELIVERY_REASSIGN` | 3.1 | ✅ dev |
| R5 | POST `/admin/orders/:orderId/delivery-change-requests/:requestId/decision` | Duyệt yêu cầu đổi địa chỉ, người nhận | service | 3.1 | ✅ dev |
| R6 | GET `/admin/fulfillment/delivery-trips` | Danh sách chuyến giao, tối đa 31 ngày | `DELIVERY_ASSIGN` | 3.2, 3.3 | ✅ dev |
| R7 | POST `/admin/fulfillment/delivery-trips` | Tạo hoặc chỉnh sức chứa chuyến nháp | `DELIVERY_ASSIGN` | 3.2, 3.3 | ✅ dev |
| R8 | POST `/admin/fulfillment/delivery-trips/:tripId/actions` | Quản lý chuyến: gửi khung giờ, phát hành, sự cố | `DELIVERY_ASSIGN`, `DELIVERY_DISPATCH`, `DELIVERY_REASSIGN` | 3.2, 3.3 | ✅ dev |
| R9 | POST `/fulfillment/delivery-trips/:tripId/actions` | Shipper bắt đầu chuyến, báo trễ, báo sự cố | `DELIVERY_ASSIGN` | 3.4 | ✅ dev |
| R10 | POST `/admin/orders/:orderId/delivery-follow-ups` | Xử lý đơn chưa nhận hoặc giao hụt | service | 3.8 | ✅ dev |
| R11 | POST `/orders/:orderId/handover/qr-reissue/challenge` | Gửi OTP để cấp lại QR nhận hàng | `ORDER_READ_OWN` | 3.5 | ✅ dev |
| R12 | POST `/orders/:orderId/handover/qr-reissue` | Cấp lại QR sau OTP, thu hồi QR cũ | `ORDER_READ_OWN` | 3.5 | ✅ dev |
| R13 | POST `/orders/:orderId/cancel-requests` | Khách gửi yêu cầu huỷ sau khoá (không còn là alias huỷ ngay) | service | 3.10 | ✅ dev |
| R14 | POST `/admin/orders/:orderId/cancel-requests/:requestId/decision` | Manager duyệt hoặc từ chối yêu cầu huỷ | `ORDER_MANAGE_OPERATIONS` | 3.10 | ✅ dev |
| R15 | GET `/admin/payments` | Bảng giao dịch cho staff, lọc theo đơn hoặc Claim | `ORDER_READ_OPERATIONS`, `ORDER_MANAGE_OPERATIONS`, `CLAIM_DECIDE` | 4.13 | ✅ dev |
| R16 | POST `/admin/payments/:refundTransactionId/settlement-evidence` | Staff ghi chứng từ hoàn tiền | `ORDER_MANAGE_OPERATIONS` | 3.10, 4.12 | ✅ dev |
| R17 | POST `/admin/payments/:refundTransactionId/confirm-settlement` | Người khác người ghi xác nhận hoàn tiền | `ORDER_MANAGE_OPERATIONS` | 3.10, 4.12 | ✅ dev |
| NR06b | GET `/admin/payments/:transactionId/refund-limit?claimId=…` | Đọc trần hoàn hiện tại theo biên nhận trả nhẫn của Claim | `ORDER_MANAGE_OPERATIONS` | MF04-BR19 | ✅ dev (release 08/12) |
| R18 | GET `/admin/production/attempts/:attemptId/qc` | Lịch sử Final QC và bằng chứng theo attempt; nhẫn FP/SW kèm `engraving` và `laserExecution` | `FINAL_QC` | 1.13 | ✅ dev |
| R19 | POST `/admin/production/attempts/:attemptId/qc/evidence/uploads` | Ký URL tải 1–5 ảnh bằng chứng Final QC | `FINAL_QC` | 1.13 | ✅ dev |
| R20 | POST `/admin/claims/:claimId/service-quotes` | Phát hành hoặc sửa báo giá dịch vụ cho Claim | `CLAIM_SERVICE_QUOTE_MANAGE` (STORE_STAFF, MANAGER) | 4.7 | ✅ dev |
| R21 | POST `/claims/:claimId/quotes/:quoteId/decline` | Khách từ chối báo giá dịch vụ (nhận guest) | chủ Claim | 4.7 | ✅ dev |
| R22 | POST `/cart/claim-guest` | Gộp draft guest vào giỏ tài khoản sau đăng nhập (`X-Guest-Session`) | service | 2.1 | ✅ dev |
| R23 | POST `/design/drafts/design-code/preview` | Xem trước Design Code và giá hiện hành | service | 2.8 | ✅ dev |
| R24 | POST `/design/drafts/design-code/redeem` | Nhận Design Code: chép thiết kế vào giỏ | service | 2.8 | ✅ dev |
| R25 | GET `/notifications` | Thông báo trong app **của shipper** (PLATF-012) | service | 3.4 | ✅ dev |
| R26 | PATCH `/notifications/:notificationId/read` | Shipper đánh dấu đã đọc (PLATF-013) | service | 3.4 | ✅ dev |
| R27 | POST `/orders/:orderId/quotes/confirm` | Alias của ORDER-014 (nhận guest) | như ORDER-014 | 0.11 | ✅ dev |
| R28 | POST `/orders/:orderId/quotes/:quoteId/reject` | ORDER-015 Part B: khách từ chối báo giá cuối | như ORDER-015 | — | ✅ dev |
| R29 | GET `/delivery-areas/wards` | Danh sách 168 phường TP.HCM (kèm dòng ghi nguồn VietMap), cache 24 giờ. Mọi phường đều hiện; BE kiểm vùng giao khi ghim hoặc đặt lịch | công khai | G09.1b | ✅ dev |
| R30 | GET `/delivery-addresses/suggestions` | Gợi ý địa chỉ (VietMap v4) theo phường đã chọn; 30 lượt/phút/IP; 503 `ADDRESS_LOOKUP_UNAVAILABLE` khi VietMap lỗi hoặc hết quota | service (phiên guest hoặc đăng nhập) | G09.1b | ✅ dev |
| R31 | GET `/delivery-addresses/places/:refId` | Tọa độ của gợi ý đã chọn, kèm `inServiceArea` (≤ 30 km đường bộ, ≤ 500 m tới đường) | như R30 | G09.1b | ✅ dev |
| R32 | GET `/delivery-addresses/reverse` | Địa chỉ và phường của điểm ghim, kèm `inServiceArea`; chỉ gọi khi thả ghim | như R30 | G09.1b | ✅ dev |
| R33 | POST `/orders/:orderId/delivery-appointment/window-response` | Khách phản hồi khung giờ giao dự kiến (`OK` hoặc `NOT_AVAILABLE`) trước 20:00 D-1; không phản hồi coi như đồng ý; nhận guest đã xác minh | `FULFILLMENT_PREFERENCE_UPDATE_OWN` | G09.3b | ✅ dev |
| R34 | GET `/admin/orders/:orderId/delivery-change-requests` | Manager xem yêu cầu đổi địa chỉ hoặc người nhận: địa chỉ, ghim, người nhận, trạng thái, quyết định | `DELIVERY_REASSIGN` | G09.2 | ✅ dev |
| R35 | GET `/admin/fulfillment/handover-sessions/:sessionId` | Store đọc lại phiên nhận tại quầy (trạng thái, hạn, đã lưu biên bản chưa), không trả QR | `PICKUP_HANDOVER` | G10.1a | ✅ dev |
| R36 | GET `/admin/claims/:claimId/handback-session` | Staff đọc lại phiên trả nhẫn hậu mãi, không trả QR | `PICKUP_HANDOVER` | G11.2b | ✅ dev |
| R37 | GET `/admin/orders/:orderId/consents` | Staff xem consent còn hiệu lực của đơn và nhẫn được phép quét vân tay. Lưu ý: code đang ghi mã `PERSO-044`, trùng với `hello` của máy quét, cần cấp mã mới | `SOURCE_CAPTURE` | G04.2a | ✅ dev |
| R38 | GET `/admin/orders/:orderId/cancel-requests/:requestId` | Tiến độ yêu cầu huỷ sau khoá: bước, lý do, số tiền, lỗi gần nhất | role `MANAGER` + `ORDER_MANAGE_OPERATIONS` | G07 | ✅ dev |
| R39 | POST `/admin/production/work-orders/preview` | Xem trước Work Order: `routeVersion`, khoá sản xuất, vật tư hệ thống sẽ lấy; không ghi gì | `PRODUCTION_PLAN`, `INVENTORY_ALLOCATE` | G08.1a | ✅ dev |
| R40 | GET `/admin/catalog/templates` | Danh sách mẫu nhẫn ở mọi trạng thái | `CATALOG_TEMPLATE_MANAGE` | — | ✅ dev |
| R41 | GET `/admin/catalog/templates/:templateId` | Chi tiết mẫu ở mọi trạng thái, kèm toàn bộ biến thể | `CATALOG_TEMPLATE_MANAGE` | G08.4c1 | ✅ dev |
| R42 | POST `/admin/catalog/templates/:templateId/gallery/upload-urls` | Cấp URL ký để Portal upload 1–5 ảnh gallery (JPEG/PNG/WebP, tối đa 5 MB) | `CATALOG_TEMPLATE_MANAGE` | G08.4a | ✅ dev |
| R43 | PUT `/admin/catalog/templates/:templateId/gallery` | Thay cả danh sách ảnh gallery (thêm, xóa, sắp xếp, ảnh đại diện) kèm `expectedRevision` | `CATALOG_TEMPLATE_MANAGE` | G08.4a | ✅ dev |
| R44 | GET `/admin/claims/:claimId/work-order-options` | Tuyến sửa đủ điều kiện cho nhẫn của claim, kèm `version` và thợ phù hợp | `CLAIM_DECIDE` | AFTER-010 | ✅ dev |
| R45 | GET `/admin/claims/:claimId/quotes` | Staff xem các lần báo giá dịch vụ kèm trạng thái thanh toán | `CLAIM_SERVICE_QUOTE_MANAGE` | FE_RES F | ✅ dev |
| R46 | POST `/admin/claims/:claimId/service-quotes/preview` | Xem trước báo giá dịch vụ ISSUE/REVISE (dòng giá, tổng, cấn trừ, chênh lệch, `previewToken`), không ghi | `CLAIM_SERVICE_QUOTE_MANAGE` | SQ-01 | ✅ dev |
| R47 | GET `/admin/inventory/allocations` | Đọc allocation theo `orderId`/`ringItemId`/`status`, kèm `expiresAt` | `INVENTORY_ALLOCATE` | FE_RES F | ✅ dev |
| R48 | GET `/catalog/collections` | Danh sách bộ sưu tập đang có biến thể bán (Aurelia, Roseraie…) | Public | MOB-CAT-02 | ✅ dev |
| R49 | GET `/catalog/collections/:code` | Mẫu và `variantIds` đang bán của một bộ sưu tập; mã không tồn tại 404 | Public | MOB-CAT-02 | ✅ dev |
| R50 | POST `/auth/google/mobile/start` | Bắt đầu đăng nhập Google trên Android (PKCE S256), nhận `redirectUri` tùy chọn (`exp://…` cho Expo Go, `memora://auth` cho APK), trả `attemptId`, `authorizationUrl` | Public | AUTH-01 | ✅ dev |
| R51 | POST `/auth/google/mobile/exchange` | Đổi mã một lần từ App Link + `codeVerifier` lấy phiên | Public | AUTH-01 | ✅ dev |
| R52 | GET `/admin/fulfillment/handover-sessions?orderId=` | Staff tra các phiên QR bàn giao của đơn (trạng thái, hạn, `replaceable`), không trả mã QR | `PICKUP_HANDOVER` | MF03-03 | ✅ dev |
| R53 | GET `/fulfillment/delivery-trips/:tripId/dispatch-manifest` | Store xem kiện của chuyến kèm nhẫn trong kiện (mẫu, chất liệu, cỡ) để báo thiếu/hỏng đúng nhẫn; không có dữ liệu khách | `DELIVERY_DISPATCH` | MF03-01 | ✅ dev |
| R55 | GET `/claims/:claimId/payments` | Chủ claim xem các lần thanh toán phí dịch vụ (trạng thái, hạn, `checkoutUrl` khi còn chờ và chưa hết hạn); chỉ đọc | chủ claim (service) | WEB-MF04-01 | ✅ dev |
| R56 | GET `/admin/orders/:orderId/quotes/preview` | Commerce dựng sẵn `items[]` của Final Quote (dòng đá kèm `gemstone`), `maintenanceItems[]` và tổng tiền để Manager xem rồi gửi lại khi tạo quote | `ORDER_MANAGE_OPERATIONS` | MF02-Q2 | ✅ dev |
| R57 | GET `/admin/fulfillment/delivery-trips/:tripId/incidents/:incidentId/resolution-preview` | Xem trước kiện sẽ về Store và phiên QR sẽ thu hồi khi `RESOLVE_INCIDENT`, kèm `scopeToken` | `DELIVERY_ASSIGN` / `DELIVERY_DISPATCH` / `DELIVERY_REASSIGN` | MF03-D1 | ✅ dev |
| R54 | POST `/admin/orders/:orderId/production-lock/retry` | Manager thử tạo lại Production Lock ngay (sau khi nhập kho hoặc khi đã hết lượt tự thử lại); trả `status`, `attentionReason`, `stockShortages`. Lỗi `409 PRODUCTION_LOCK_NOT_APPLICABLE`, `PRODUCTION_LOCK_RETRY_IN_PROGRESS` | MANAGER, `ORDER_MANAGE_OPERATIONS` | allnone.png 09/12 | ✅ dev |

## Ràng buộc cần chú ý khi gọi API (07/12)

### Quy ước chung

- **Header guest** (D-P-17):
  - `X-Guest-Session` cho khách vãng lai ẩn danh (giỏ, AI, xác minh OTP).
  - `X-Guest-Access` cho guest **đã xác minh email**: đơn All-NONE, báo giá, thanh toán, Claim, đọc QR.
  - Guest không đặt được đơn FP/SW; đơn FP/SW bắt buộc tài khoản. Swagger của từng route ghi rõ nhận loại nào.
- **Chống ghi đè (optimistic concurrency):** route có trường `expected*` (xem bảng cuối mục). FE gửi giá trị đang hiển thị; lệch thì **409** và phải đọc lại rồi hỏi người dùng. Ví dụ:
  - `expectedQuoteId` khi thanh toán;
  - `expectedVersionId` khi lưu vị trí khắc;
  - `expectedCartId` khi abandon giỏ;
  - `expectedAssignment` khi giao thợ;
  - `expectedDecisionVersion` khi Manager quyết Claim;
  - `expectedRevision` cho nội dung Memory và chuyến giao.
- **Chống gửi trùng:**
  - Route có `requestId` dùng UUID v4 do FE sinh **một lần cho mỗi thao tác**; gửi lại đúng `requestId` và nội dung thì nhận lại kết quả cũ.
  - Cùng `requestId` mà khác nội dung thì 409 `REQUEST_ID_IN_USE`.
  - Riêng nhân bản draft dùng header `Idempotency-Key`.
- **Upload file:**
  - Luôn 3 bước: xin URL ký sẵn (300 giây) → PUT thẳng lên storage → gửi `uploadIds`/`evidenceIds` ở API nghiệp vụ.
  - Không gửi file qua Gateway.
  - Ảnh: jpeg/png/webp ≤ 10 MB, 1–5 file. Riêng route upload của nhân viên Claim nhận thêm PDF.
  - File chưa có trên storage thì 409 `UPLOAD_MISSING`; sai loại hoặc quá cỡ thì 400 `UPLOAD_INVALID`.
- **Đọc file:** BE chỉ trả URL ký sẵn (thường 300 giây; media Memory 900 giây), không trả object key. Response có ảnh hoặc dữ liệu nhạy cảm gửi `Cache-Control: no-store`; FE không cache hay log các URL này.
- **Lỗi nghiệp vụ:**
  - 409 kèm mã lý do trong `message`.
  - Một số mã kèm dữ liệu sau dấu `:`, ví dụ `OPEN_CLAIM_EXISTS:<claimId>`, `CLAIM_OBLIGATIONS_PENDING:QC_PASS,HANDBACK_RECORD`.
  - FE tách phần trước `:` làm mã lỗi.
  - 503 là service phía sau tạm lỗi, thử lại được.
- **Quyền:**
  - Portal ẩn hoặc hiện chức năng theo `GET /me/permissions`, không theo tên role. Gán quyền có thể đổi trong IAM mà không sửa code.
  - Tiền tố `/admin` nghĩa là "Portal nội bộ", không phải role ADMIN.
- **Múi giờ:** mọi mốc ngày (lịch hẹn, D-1, E+2, hạn bảo hành, kỳ gói) tính theo `Asia/Ho_Chi_Minh`.

### Theo main flow

**MF01 · Đặt nhẫn**
- Mỗi người chỉ có một giỏ `ACTIVE`. Abandon cần `expectedCartId`. Giỏ hết hạn không dùng lại.
- Nhẫn NONE không bật được Memory: giỏ, ORDER-001 và provision thẻ đều trả 400.
- ORDER-001:
  - chỉ nhận draft thuộc giỏ `ACTIVE` chưa hết hạn, chỉ convert draft được chọn;
  - `noticeVersion` phải trùng `privacyNoticeVersion` của `GET /personalization/policies/current` (hiện `v1`), lệch thì 409;
  - đơn All-NONE gửi `confirmFinalQuote: true` và `expectedTotal` (lấy từ `finalTotal` của validate-checkout): cùng transaction tạo đơn, hệ thống tự sinh Final Quote (phí giao 0đ, không hạn), ghi xác nhận khách và giữ chính thức đá chứng nhận; sau commit xin Production Lock. Không cần P1/P2; thanh toán 100% trước bàn giao. Tổng lệch `expectedTotal`: 409 `PRICE_CHANGED:<tổng mới>`, không tạo gì. Thiếu giá, hết phôi hoặc không giữ được đá: vẫn tạo đơn chờ Manager, `finalQuoteStatus: PENDING_MANAGER` + `finalQuoteReason`. Gửi lại cùng `requestId` trả cùng đơn/quote/xác nhận. Nếu Lock chưa tạo được, `status` còn `AWAITING_FINAL_CONFIRMATION`; gọi lại `POST /orders/{orderId}/final-confirmations` để thử lại.
- **P1 chỉ có hiệu lực 24 giờ.** Quá hạn thì đơn sang `EXPIRED_UNPAID` và trả đá đang giữ. Callback PayOS đến muộn chỉ ghi giao dịch.
- Consent phải `ACCEPTED` trước khi lưu vị trí khắc, khách duyệt, gửi duyệt và trong job xử lý. Version consent phải trùng `consentPolicyVersion`.
- PERSO-016 lưu vị trí khắc:
  - nên gửi `expectedVersionId`;
  - SoundWave gửi `segmentStartMs` (đoạn 3 giây) và `waveStyle` **theo từng nhẫn**;
  - lưu trên bản `CHANGES_REQUESTED` tự tạo version mới, nên FE đọc lại version hiện tại.
- Nguồn dùng chung (SHARED) bị khoá (409 `SOURCE_LOCKED_BY_RING`) khi có nhẫn đã qua `DRAFT`/`CHANGES_REQUESTED`. Muốn đổi đoạn thì dùng PERSO-016, không dùng PERSO-035.
- Mã gói bảo dưỡng là `POLISHING_3Y` (500.000đ/nhẫn, chỉ mua lúc đặt).

**MF02 · Duyệt, báo giá cuối, sản xuất**
- Manager duyệt **theo đúng version** (`expectedRingItemVersionId`).
  - PERSO-021 trả `preview.svgUrl` (300 giây) và cờ `matchesCustomerApproval`.
  - Đủ nhẫn được duyệt **và khách đã Confirm** mới tạo được Final Quote; không còn nháp, bản `SUBMITTED`/`IN_REVIEW`/`CHANGES_REQUESTED`.
- Final Quote **không tự hết hạn**; chỉ mất hiệu lực khi version thay đổi. Giá từng dòng được kiểm theo bảng giá.
- ORDER-014 bắt buộc `quoteId` của báo giá đang hiển thị. ORDER-016 (P1/P2/P3) bắt buộc `expectedQuoteId`; response có `amountDue`.
- P2 đã trả (hoặc `amountDue = 0`) với đơn FP/SW thì tự tạo Production Lock. Callback lặp chỉ tạo một Lock.
- Sửa thiết kế V1/V2 (09/12): mỗi nhẫn FP/SW có 1 lượt khách tự sửa; Manager yêu cầu sửa thì khách sửa lại không tốn lượt, không giới hạn vòng. Khách bắt buộc Confirm bản đã duyệt trước Final Quote. Bỏ luồng ticket PERSO-023/024/025.
- Giao thợ cần `expectedAssignment`.
- QC FAIL bắt buộc ghi chú và 1–5 ảnh (`evidenceIds`); REWORK cần `evidenceNote`.
- Huỷ sau Lock: khách gửi `POST /orders/:orderId/cancel-requests`; Manager quyết; khấu trừ chi phí có bằng chứng; hoàn tiền cần một người ghi chứng từ và **một người khác** xác nhận.

**MF03 · Thanh toán cuối, giao nhận, bàn giao**
- Nhận tại Store **phải có lịch hẹn** hiện hành. QR dùng một lần, gắn lịch hiện hành, hoàn tất trong **15 phút** sau khi quét. Đổi lịch hoặc cấp lại QR (qua OTP) thì QR cũ bị thu hồi.
- Giao nhà:
  - thứ 2–thứ 7, khung 9h–18h, sớm nhất E+2;
  - Manager phải **gửi khung giờ (`SEND_DELIVERY_WINDOW`) trước `PUBLISH`** chuyến;
  - giao hụt thì trả kiện về Store trong ngày; giao lại do lỗi khách thu 30.000đ qua PayOS;
  - kiểm tuyến cần OSRM trên server.
- Đơn chưa nhận: nhắc email ngày 3/7/14, ngày 30 báo Manager. Đơn không tự huỷ.
- Bàn giao xong thì tự ghi bảo hành 12 tháng theo nhẫn, kích hoạt gói đã mua và tự kích hoạt thẻ Memory đủ điều kiện. Kích hoạt gói lỗi thì thử lại bằng AFTER-016.
- Memory:
  - PIN và lời mời chỉ dùng khi thẻ `ACTIVE`;
  - mở khoá bằng body rồi dùng header `X-Memory-Unlock` (15 phút);
  - reset PIN cần OTP;
  - lời mời cần OTP của email được mời;
  - sửa nội dung cần `expectedRevision`.

**MF04 · Hậu mãi**
- **Gửi Claim:**
  - đơn `COMPLETED`, có biên bản bàn giao đủ đơn, đúng một nhẫn của đơn, người gửi là chủ đơn (hoặc guest đã OTP, hoặc nhân viên tạo hộ có ghi chú xác minh);
  - không chặn theo hạn bảo hành hay hạn đổi trả;
  - **mỗi nhẫn chỉ một Claim đang mở** (409 `OPEN_CLAIM_EXISTS:<claimId>`).
- Claim mới vào thẳng `DECISION_PENDING`, kèm gợi ý loại của hệ thống. `claimType` khách gửi chỉ là đề nghị.
- `NEED_MORE_INFO` là trạng thái riêng; khách thêm bằng chứng thì Claim về `DECISION_PENDING`. Khách huỷ được trước khi Manager chấp nhận hoặc từ chối. `REJECTED` và `CANCELLED` là trạng thái kết thúc.
- **Một contract duy nhất** cho AFTER-006/008/009:
  - quyết định dùng `expectedDecisionVersion`, `requestId` và các mã `REQUEST_MORE_INFO`, `REQUEST_INSPECTION`, `APPROVE_WARRANTY`, `APPROVE_PLAN_MAINTENANCE`, `APPROVE_PAID_MAINTENANCE`, `APPROVE_REWORK`, `APPROVE_REMAKE`, `APPROVE_RETURN`, `APPROVE_SCRAP`, `APPROVE_SERVICE_REFUND`, `REJECT` (dịch vụ cụ thể như `STANDARD_POLISHING`, `RESIZE`, `STONE_SETTING_REPAIR` đi kèm qua `serviceCode`);
  - một số quyết định cần **hai Manager**;
  - nhận nhẫn bắt buộc `uploadIds` (1–5), không gửi file.
- Bảo hành chỉ khi còn hạn **tại thời điểm gửi Claim** (12 tháng từ bàn giao). Đổi trả trong 7 ngày; sau 7 ngày chỉ khi đã duyệt bảo hành và Store đang giữ nhẫn.
- **Đổi trả có thứ tự cố định:** `APPROVE_RETURN` (`RETURN_APPROVED`) → nhận nhẫn `RETURN` (`RETURN_RECEIVED`, có ảnh) → AFTER-023 (`REFUND_AUTHORIZED`) → ORDER-023 tạo yêu cầu hoàn tiền → AFTER-012 đóng Claim kèm `refundTransactionRef`. ORDER-023 vẫn đọc được biên nhận sau khi Claim đã đóng.
- **Báo giá dịch vụ:**
  - STORE_STAFF hoặc MANAGER phát hành (`/admin/claims/:claimId/service-quotes`), có version, dòng giá nhập tay phải có mô tả, không tự hết hạn;
  - khách chấp nhận rồi trả 100% (`expectedQuoteId`) **trước khi** sửa; hoặc từ chối thì không thu tiền, trả nhẫn và đóng Claim.
- Gói `POLISHING_3Y`: 2 lượt mỗi kỳ 12 tháng tính từ kích hoạt, hết sau 3 năm. Lượt chỉ bị trừ khi Claim `CLOSED`.
- QC sau sửa: `POST /admin/claims/:claimId/qc` (`FINAL_QC`, người QC không được là người đã làm). FAIL thì Manager chọn REWORK hoặc REMAKE.
- Nhận và trả nhẫn hậu mãi **chỉ tại Store**, trả bằng QR (khách hoặc guest lấy QR qua `GET /claims/:claimId/handback-session`). Đóng Claim cần QC PASS, đã trả nhẫn và đã thanh toán đủ (nếu trả phí).

### Thay đổi hợp đồng ngày 27/12 · Platform V3 (nhánh `refactor/platform-v3-shared`, chưa release, kế hoạch [platform-v3-shared.md](../plans/active/platform-v3-shared.md))

Chỉ dùng với database mới `memora_v3`. Web, portal và mobile phải sửa trước khi dùng bản này.

- **Cài đặt:** `GET /admin/system-configurations` → `GET /admin/settings`; `PUT /admin/system-configurations/{key}` → `PUT /admin/settings/{key}` `{ value, expectedUpdatedAt? }`. 14 khoá mới của V3 thay 13 khoá cũ; `value` có thể là số, chuỗi, object hoặc mảng. Mỗi mục là `{ key, value, default, description, updatedAt?, updatedByUserId? }`. Lỗi: 404 `SETTING_NOT_FOUND`, 400 `SETTING_INVALID_VALUE`, 409 `SETTING_CHANGED`. Quyền đọc `setting.manage` hoặc `delivery.manage`, quyền sửa `setting.manage`.
- **Lịch sử cài đặt:** bỏ `GET /admin/system-configurations/{key}/history`. Dùng `GET /admin/audit-logs?entityType=settings&field={key}`.
- **Nhật ký:** mỗi dòng của `GET /admin/audit-logs` là `{ id, actorUserId?, action, entityType, entityId?, changes?, ipAddress?, createdAt }`; `changes` ghi `{ "tên": [trước, sau] }`. Lọc bằng `actorUserId, entityType, entityId, action, field, fromDate, toDate, page, limit`. Gateway không còn ghi mọi request sửa dữ liệu, chỉ ghi các việc quan trọng.
- **Thông báo:** bỏ `POST /notifications/read-all` (dùng `PATCH`), `DELETE /notifications/{id}`, `POST /notifications/devices`, `DELETE /notifications/devices/{installationId}`. Không còn push xuống điện thoại; còn trong app và email. Bỏ hai trường `referenceType`, `referenceId`: mở màn hình theo `actionPath`. SSE không còn sự kiện `notification.deleted`.
- **Gửi thử thông báo (mới):** `POST /admin/notifications/test` `{ notificationType }` (quyền `setting.manage`) → 201, gửi dữ liệu mẫu cho chính người gọi. Trả thêm `emailStatus` (`SENT`, `FAILED`, `NONE`) và `emailReason` (`APP_ONLY_TYPE`, `EMAIL_NOT_CONFIGURED`, `NO_VERIFIED_EMAIL`, hoặc mã lỗi của Resend).
- **Thêm email cho 7 loại:** `PAYMENT_SUCCEEDED`, `ORDER_CANCELLED`, `ORDER_CANCELLATION_APPROVED`, `ORDER_CANCELLATION_REJECTED`, `REFUND_PAID`, `FINAL_QUOTE_READY`, `DESIGN_CHANGES_REQUESTED`.
- **Cảnh báo cho Manager** gửi tới mọi tài khoản MANAGER đang hoạt động (trong app và email), không gửi vào một hộp thư chung nữa.
- **Tệp (mới):** `POST /assets/uploads` `{ assetType, fileName, mimeType, sizeBytes, isPrivate? }` → 201 `{ assetId, uploadUrl, method, headers, expiresAt }`; client `PUT` tệp thẳng lên `uploadUrl` với đúng `headers`, link sống 15 phút. `GET /assets/{assetId}/url` → `{ url, expiresAt, fileName, mimeType, sizeBytes }`, link sống 10 phút, cho tệp công khai hoặc tệp do chính mình tải lên. Lỗi: 404 `ASSET_NOT_FOUND`, 409 `ASSET_NOT_UPLOADED`, 503 `ASSET_STORAGE_UNAVAILABLE`.
- **Bỏ link chia sẻ:** `POST /shares`, `GET /shares/{shareToken}`, `DELETE /shares/{shareLinkId}`, `POST /design/drafts/{draftId}/share-links`, `DELETE /design/drafts/{draftId}/share-links/{linkId}`. Không còn cách cấp mã thiết kế mới; hai route `design-code/preview` và `design-code/redeem` giữ tới bước Design.
- **Bỏ yêu cầu quyền dữ liệu:** `POST /data-rights/requests` và ba route `/admin/data-rights/requests*`. Khách liên hệ cửa hàng, Admin chuyển tài khoản sang `INACTIVE`.
- **Mời xem Memory** không còn gửi email; chủ Memory tự gửi link mà API trả về.
- **Giờ chốt đặt lịch giao** mặc định 16:00 (trước là 15:00), theo `delivery_cutoff_time`.
- **Cần làm trước khi dùng:** Resend có template `memora-notification` đã publish, biến `TITLE`, `BODY`, `LINK_URL`. Experience cần `IAM_GRPC_URL`, `IAM_INTERNAL_GRPC_SECRET` và database `memora_v3`. Bỏ `API_GATEWAY_WEB_PUBLIC_BASE_URL`, `OPERATIONS_PICKUP_MANAGER_EMAIL`, `PUSH_ENABLED`, `FIREBASE_SERVICE_ACCOUNT_FILE`.

### Thay đổi hợp đồng ngày 27/12 · IAM V3 (nhánh `refactor/iam-v3-auth`, chưa release, kế hoạch [iam-v3-auth.md](../plans/active/iam-v3-auth.md))

Chỉ dùng với database mới `memora_v3`. Web, portal và mobile phải sửa trước khi dùng bản này.

- **Đăng ký:** `POST /auth/register` trả 202 `{ registrationId, expiresInSeconds }`, chưa tạo user. `POST /auth/register/confirm` và `POST /auth/register/resend` nhận `registrationId` thay cho email. Mã sai hoặc hết hạn → 400 `REGISTRATION_CODE_INVALID`. Khách đã xác minh SĐT gửi kèm `X-Guest-Access` thì giữ nguyên hồ sơ và id.
- **Số điện thoại:** chỉ Firebase phone token mới xác minh được số. `POST /guest/phone/verify` `{ firebaseIdToken, fullName? }` trả `outcome: GUEST_VERIFIED | ACCOUNT_EXISTS`. Mới `POST /me/phone/verify` `{ firebaseIdToken, mergeGuestData? }` trả `status: VERIFIED | CONSENT_REQUIRED`. `PATCH /me` chỉ còn `fullName`.
- **User object:** bỏ `authProvider`; thêm `accountType`, `emailVerified`, `phoneVerified`, `hasPassword`, `googleLinked`.
- **Đổi đường dẫn:** `POST /identities/guest/sessions` → `POST /guest/sessions`; `POST /identities/guest/verify/confirm` → `POST /guest/phone/verify`; `POST /auth/resend-verification` → `POST /auth/register/resend`.
- **Bỏ route:** `POST /identities/guest/verify/request`, `GET /identities/me`, `GET /identities/me/guest-orders`, `POST /identities/me/guest-orders/sync`, `POST /identities/link-account`, `GET /admin/users/{userId}/roles`, `GET /admin/users/{userId}/security-audit-events`. Không còn lỗi 409 `GUEST_ORDER_SYNC_REQUIRED`.
- **Admin:** gỡ role bằng `DELETE /admin/users/{userId}/roles/{roleCode}`. Trạng thái `DISABLED` đổi thành `INACTIVE`. Lọc nhân viên bằng `isStaff=true|false`, thêm `accountType` và `roleCode`. Mới `PATCH /admin/users/{userId}` `{ fullName?, email? }` (chỉ nhân viên). `POST /admin/users` và `POST /admin/users/{userId}/password/reset` nhận `password` tùy chọn; có gửi thì response không trả lại mật khẩu. Không dùng được trên tài khoản của chính mình (403 `CANNOT_MANAGE_OWN_ACCOUNT`, thay `CANNOT_RESET_OWN_PASSWORD`); chỉ ADMIN sửa hoặc khóa được ADMIN (403 `ADMIN_ROLE_REQUIRED`). Chi tiết: [iam/admin.md](iam/admin.md).
- **Phiên đăng nhập:** đăng xuất, đổi hoặc đặt lại mật khẩu, khóa tài khoản làm access token mất hiệu lực ngay (401), không đợi hết 15 phút. Token cấp trước bản này không dùng được nữa, người dùng đăng nhập lại một lần.
- **Mã quyền:** `GET /me/permissions` và các API phân quyền trả 24 mã V3 (`order.manage`…). Bảng đối chiếu: [iam-permission-matrix.md](../architecture/iam-permission-matrix.md). Cột Role trong checklist này vẫn ghi tên cũ cho tới khi từng domain chuyển.
- `GET /admin/audit-logs` cần `audit.read` (chỉ ADMIN).
- `POST /admin/payments/{refundTransactionId}/settlement-evidence` tạm thời không role nào gọi được: route đòi STORE_STAFF cùng quyền quản lý đơn, mà V3 chỉ cấp quyền đó cho MANAGER. Sẽ gộp vào `confirm-settlement` ở bước Commerce.

### Thay đổi hợp đồng từ 08/12 (xử lý FE_RES, kế hoạch `docs/plans/archive/fe-res-remediation.md`)

**Đợt A**
- Guest đã xác minh email (`X-Guest-Access`) gọi được: `POST/GET /orders`, `GET /orders/:orderId`, `GET /orders/:orderId/quotes`, `GET /orders/:orderId/quotes/:quoteId`, `POST /orders/:orderId/final-confirmations`, `POST /orders/:orderId/quotes/confirm`, `GET /orders/:orderId/final-confirmations`, `POST/GET /orders/:orderId/payments`, `GET /orders/:orderId/payments/:transactionId`, và hai route từ chối Final Quote (`POST /orders/:orderId/quotes/reject`, `POST /orders/:orderId/quotes/:quoteId/reject`). Chỉ đọc và thao tác trên đơn của chính guest; đơn người khác 404. Phiên guest chưa xác minh gọi route từ chối nhận 403.
- Bản nháp trong giỏ (`GET /cart`, `GET /design/drafts/:draftId` và các response mục giỏ) có thêm `updatedAt`; gửi lại giá trị này vào `expectedDrafts[].updatedAt` khi tạo đơn.
- `POST /claims/:claimId/payments`: nếu lần trước PayOS đã tạo link mà BE chưa lưu, gửi lại sẽ hủy link cũ và cấp link mới thay vì 409.
- `GET /orders/:orderId/handover`: thêm `rebookReason` (`OPERATIONAL` hoặc `CUSTOMER_REDELIVERY`); `redeliveryAmountDue` chỉ có khi `CUSTOMER_REDELIVERY`. Hẹn lại do sự cố vận hành không còn bị chặn ở bước đối soát tiền giao lại.
- `POST /orders/:orderId/handover/qr-reissue`: phiên đã được Store quét (`VERIFIED`, còn hạn) trả 409 `SESSION_ALREADY_VERIFIED` thay vì bị hủy.
- `POST /admin/fulfillment/delivery-trips/:tripId/actions` với `SEND_DELIVERY_WINDOW`: điểm có email khung giờ đã `FAILED` được gửi lại; điểm đã `SENT` hoặc đang chờ không gửi trùng.
- `PUT .../placement` và `POST .../submit-review` của cùng phiên bản nhẫn không còn chạy xen nhau (khóa theo phiên bản).

**Đợt B · All-NONE cọc P1 30%**
- `POST /orders` All-NONE tự chốt được: đơn sang `AWAITING_P1` (không còn khóa sản xuất ngay). Response có `nextPayment` (`DEPOSIT_P1`, 30% Final Quote, `expiresAt` = 24 giờ từ lúc khách xác nhận Final Quote), kể cả khi gửi lại cùng `requestId`.
- Nhánh `PENDING_MANAGER`: sau khi khách xác nhận Final Quote do Manager phát hành, đơn sang `AWAITING_P1`, hạn 24 giờ tính từ lúc xác nhận.
- P1 thành công → hệ thống tạo Production Lock (cơ chế thử lại như P2 của FP/SW) → `PRODUCTION_AUTHORIZED`. Quá hạn P1 → `EXPIRED_UNPAID`, nhả đá và phôi.
- `READY_FOR_HANDOVER`: All-NONE trả `FINAL_P3` (phần còn lại sau P1) chỉ qua PayOS; không còn `FULL_PAYMENT`.
- Route thu tiền mặt tại Store trả 409 `CASH_NOT_ALLOWED` cho đơn All-NONE (FP/SW vốn đã bị từ chối), nên route này hiện không còn trường hợp nào dùng được.
- `GET /orders/:orderId` stage gates: `DEPOSIT_P1` của All-NONE là `PENDING` hoặc `ACTIVE`, không còn `SKIPPED`.

**Đợt C · chống ghi đè (mọi trường gửi lên đều tùy chọn; không gửi thì như cũ)**
- `PATCH /orders/:orderId/items/:ringItemId/versions/current`: `expectedRevision`; `GET .../versions` và response PATCH có `revision`. Lệch: 409 `VERSION_CONTENT_CHANGED:<revision>`.
- Design Code: preview có `sourceRevision`; redeem nhận `expectedSourceRevision`. Lệch: 409 `DESIGN_CODE_CHANGED:<revision>`.
- `POST /admin/payments/:refundTransactionId/settlement-evidence`: đã có chứng từ thì phải gửi `expectedEvidenceRequestId` bằng `evidenceRequestId` hiện tại, nếu không 409 `EVIDENCE_EXISTS:<requestId>`; bản cũ lưu vào lịch sử.
- `PATCH /admin/catalog/materials/:materialId`: `expectedUpdatedAt`, 409 `MATERIAL_CHANGED:<iso>`; response chất liệu có `updatedAt`.
- `PUT /admin/catalog/compatibilities`: `expectedRevision`, 409 `COMPATIBILITY_CHANGED:<revision>`; `variantSlotOptions[].revision` trong cấu hình mẫu và `revision` trong response PUT.
- Biến thể: tạo trên mẫu `ARCHIVED` trả 409 `TEMPLATE_ARCHIVED`; tạo và sửa nhận `expectedTemplateUpdatedAt`, 409 `TEMPLATE_CHANGED:<iso>`. Sửa mẫu nay cập nhật `updatedAt`.
- `POST /admin/pricing/versions/:versionId/approve`: `expectedActiveVersionId` (UUID hoặc `NONE`), 409 `ACTIVE_PRICE_CHANGED:<id hoặc NONE>`. `POST /admin/pricing/rules/:ruleId/activate`: body tùy chọn `expectedActiveRuleId`, 409 `ACTIVE_RULE_CHANGED:<id hoặc NONE>`.
- `POST /admin/inventory/adjustments`: lô `BLOCKED` giữ nguyên trạng thái; `INACTIVE` chỉ mở lại khi còn hàng; `expectedStatus`, 409 `LOT_STATUS_CHANGED:<status>`.
- `POST /orders/:orderId/delivery-appointment/window-response`: `expectedAppointmentId`, 409 `APPOINTMENT_CHANGED:<id>`; `GET /orders/:orderId/handover` có `deliveryAppointment.timeWindow`.
- Work Order: preview có `planFingerprint`. Khi tạo lệnh gốc có `expectedPlanFingerprint`, Commerce đối chiếu fingerprint từ tập lô, số lượng và đá thực tế dưới khóa kho trước khi cấp phát. Nếu khác, trả 409 `PLAN_CHANGED:<fingerprint>` để Portal tải preview lại.
- `POST /admin/claims/:claimId/custody-events` (`TO_JEWELER`): `expectedWorkOrderId`, 409 `WORK_ORDER_CHANGED:<id>`.
- `PUT /memory/cards/:cardId/contents`: mỗi mục nhận `status` (`ACTIVE` hoặc `HIDDEN`, mặc định `ACTIVE`).
- Thẻ Memory trả `ACTIVATING` khi tác vụ sau bàn giao còn trong hàng đợi hoặc sẽ thử lại. `FAILED` là kết quả lỗi cuối đã được worker ghi. Sự kiện cũ thiếu kết quả có thể không có `activationState` suy ra.
- Duyệt thiết kế của Manager và thu lại vân tay: kiểm lại trạng thái trong khóa/giao dịch, không đổi hợp đồng.

**Đợt D · tính năng mới**
- Route mới `POST /admin/catalog/templates/:templateId/gallery/upload-urls` (quyền `CATALOG_TEMPLATE_MANAGE`): body `files[]` (1–5, `contentType` JPEG/PNG/WebP, `sizeBytes` ≤ 5 MB) → `assetKey`, `uploadUrl` (PUT, ký cả Content-Type và Content-Length), `expiresInSeconds`. Chưa cấu hình storage: 503 `CATALOG_STORAGE_UNAVAILABLE`.
- Route mới `PUT /admin/catalog/templates/:templateId/gallery`: gửi cả danh sách `images[]` (`id?`, `assetKey`, `sortOrder`, `isPrimary`) kèm `expectedRevision`; tối đa 5 ảnh, đúng một ảnh đại diện khi có ảnh; mẫu đang `ACTIVE` không được bỏ ảnh đại diện (409 `TEMPLATE_PRIMARY_IMAGE_REQUIRED`). Lệch: 409 `GALLERY_CHANGED:<revision>`.
- Mọi response mẫu có `galleryImages[]` (`id`, `url` CDN, `sortOrder`, `isPrimary`) và `galleryRevision`.
- `POST /admin/catalog/templates/:templateId/publish`: bắt buộc GLB không rỗng (409 `TEMPLATE_ASSET_REQUIRED`) và tải được, đúng một ảnh đại diện (409 `TEMPLATE_PRIMARY_IMAGE_REQUIRED`); body tùy chọn `expectedUpdatedAt` (409 `TEMPLATE_CHANGED:<iso>`). `PATCH` mẫu từ chối `glbAssetKey` rỗng.
- Route mới `GET /admin/claims/:claimId/work-order-options` (quyền `CLAIM_DECIDE`): tuyến sửa đủ điều kiện kèm `version` và thợ phù hợp; chưa tạo được lệnh sửa thì 409 cùng lý do với route tạo. `POST /admin/claims/:claimId/work-orders` nhận `expectedRouteVersion`, 409 `ROUTE_CHANGED:<version>`.
- `GET /admin/orders/:orderId/cancel-requests/:requestId`: thêm `suggestedCost`, `suggestedCostCurrency`, `suggestedCostItems[]`, `suggestedCostNote` (giá vốn phôi và đá đã xuất cho sản xuất, chưa gồm tiền công). Manager vẫn nhập `approvedCost`.
- `DELETE /admin/roles/:roleCode/permissions/:permissionCode`: không gỡ được `IAM_RBAC_MANAGE`, `IAM_USER_ROLE_ASSIGN` khỏi `ADMIN` (409 `ADMIN_PERMISSION_PROTECTED:<code>`). `POST /admin/roles/:roleCode/permissions`: không cấp `IAM_*`, `DATA_RIGHTS_PROCESS` cho `CUSTOMER` (409 `CUSTOMER_PERMISSION_FORBIDDEN:<code>`). Mọi lần cấp/gỡ ghi audit.

**Đợt E · liên kết Google qua BFF**
- `POST /auth/google/link` (bước mật khẩu): response thêm `state`. Ngoài cookie như cũ, IAM lưu `state` (băm) cùng PKCE trong Redis của IAM, hạn bằng hạn `state` hiện tại, dùng một lần.
- `GET /auth/google/callback`: không có cookie hoặc cookie không khớp thì dùng bản lưu ở IAM theo `state` trên query (chỉ cho luồng liên kết). Đăng nhập Google thông thường vẫn chỉ dùng cookie.

**Đợt F**
- `POST /admin/claims/:claimId/decisions`: **một Manager quyết định**, có hiệu lực ngay, không còn bước đề xuất chờ Manager thứ hai. `CONFIRM_PROPOSAL` chỉ còn để đóng đề xuất cũ đang chờ (Manager nào cũng xác nhận được, kể cả người đề xuất); quyết định khác khi đang có đề xuất cũ sẽ thay thế đề xuất đó. `currentProposal` trong timeline chỉ còn xuất hiện với đề xuất cũ.
- Route mới `GET /admin/claims/:claimId/quotes` (quyền `CLAIM_SERVICE_QUOTE_MANAGE`): các lần báo giá dịch vụ như khách thấy, kèm `payment { status: UNPAID|PENDING|PAID|REFUNDED, paidAmount, refundedAmount, pendingAmount }`.
- Route mới `GET /admin/inventory/allocations?orderId=&ringItemId=&status=&page=&limit=` (quyền `INVENTORY_ALLOCATE`, bắt buộc `orderId` hoặc `ringItemId`): allocation, loại (`STOCK_LOT` hoặc `CERTIFIED_GEMSTONE`), trạng thái, `expiresAt`.
- `GET /admin/fulfillment/deliveries`: thêm `windowNotice { status, sentAt }`, `windowResponse`, `rescheduledAfterNotice`.
- `GET /admin/payments`: `status` lọc theo trạng thái, `stages` nhận tham số lặp lại và `transactionType` phân biệt thanh toán với hoàn tiền. Phân trang và số tổng dùng cùng bộ lọc. `refundable` là số dư giao dịch và `refundableByRingItem[]` là số dư phân bổ theo nhẫn. Màn hoàn tiền theo Claim gọi `GET /admin/payments/:transactionId/refund-limit?claimId=…` trước khi nhập tiền. Commerce kiểm lại trần khi tạo hoàn.

### Thay đổi ngày 11/12 · Xoá 3 bảng cũ không còn dùng (nhánh `chore/drop-legacy-tables`, chưa release)

- Xoá `iam.security_audit_events` (migration IAM `20261211140000_iam_drop_security_audit_events`). Sự kiện bảo mật đã nằm ở `platform.audit_logs` từ B4, 123 dòng cũ đã backfill. Gỡ RPC IAM `ListUserSecurityAuditEvents`, script và lệnh `iam:security-audit:backfill`. Route `GET /admin/users/{userId}/security-audit-events` **không đổi** (vẫn đọc Experience).
- Xoá `fulfillment.operational_settings` và `fulfillment.operational_setting_changes` (migration Operations `20261211140000_drop_operational_settings`). Cấu hình đã chuyển sang `platform.system_configurations`.
- Không đổi HTTP API nào.
- **Cần làm trên server:** deploy code trước, rồi chạy 2 migration trên. Sao lưu DB trước khi chạy (xoá bảng không quay lại được nếu không có bản sao lưu).

### Thay đổi hợp đồng ngày 10/12 · Hộp thư thông báo và SSE (release `main@4cef299`, kế hoạch `docs/plans/archive/notification-realtime-push.md` phase 1–2)

- **Quyền:** các route `/notifications` không còn đòi `DELIVERY_ACCEPT`; mọi user đã đăng nhập (khách có tài khoản và nhân viên) đọc hộp thư của chính mình, thông báo của người khác trả 404. Khách vãng lai chưa có hộp thư.
- `GET /notifications?cursor=&limit=&status=unread|read` (limit 1–100, mặc định 20): `data[]` = `{ notificationId, notificationType, title, body, referenceType?, referenceId?, actionPath?, createdAt, readAt? }`, `meta { limit, unreadCount, nextCursor }`. `nextCursor = null` là hết trang. `page` và `unread=true` vẫn chạy một bản (deprecated; `page` trả thêm `page`, `total`, `totalPages`).
- `GET /notifications/unread-count` → `{ unreadCount }`. `GET /notifications/{notificationId}`.
- `PATCH /notifications/{id}/read`, `PATCH /notifications/{id}/unread`, `PATCH /notifications/read-all` → `{ markedCount }` (`POST /notifications/read-all` giữ một bản), `DELETE /notifications/{id}` (xoá mềm khỏi hộp thư).
- **SSE** `GET /notifications/stream` (Bearer qua fetch-based SSE như stream thanh toán). Sự kiện: `unread_count` ngay khi mở, `notification.created`, `notification.read`, `notification.unread`, `notification.read_all`, `notification.deleted`, `heartbeat` mỗi 25 giây, `resync` (gọi lại REST; gửi khi Redis nối lại), `close` với `reason` `TOKEN_INVALID` | `REVALIDATION_UNAVAILABLE` | `STREAM_LIMIT` | `SHUTDOWN`. Tối đa 5 stream mỗi user (mở thêm thì stream cũ nhất bị đóng). Token được IAM kiểm tra lại mỗi 5 phút. Gateway chưa có `QUEUE_REDIS_*` thì trả 503.
- Thông báo giữ 180 ngày (khoá `NOTIFICATION_RETENTION_DAYS`, 30–730).
- **Cần làm trên server:** migration Experience `20261210160000_platform_notification_inbox` (sau `20261210140000`), `QUEUE_REDIS_*` trong `gateway.env`.

### Thay đổi hợp đồng ngày 10/12 (khuya) · Plan C: app thợ, app shipper, ngày dự kiến claim (release `main@3f57c92`, kế hoạch `docs/plans/archive/mobile-jeweler-deliverer.md`)

- **Thợ** (quyền `PRODUCTION_STEP_EXECUTE`, chỉ lệnh của chính thợ):
  - Route mới:
    - `GET /production/work-orders/{workOrderId}/materials`: vật tư theo lần sản xuất, kèm các báo thiếu.
    - `GET /production/work-orders/history`: lịch sử 90 ngày, phân trang.
    - `GET /production/work-orders/{workOrderId}/history-detail`.
  - Chi tiết lệnh được giao thêm `originalPackage`, `claimContext`, `completedAt`, `qcRound`, `orderStatus` (`UNKNOWN` khi Commerce lỗi).
  - `incidents[]` trả cả sự cố đã xử lý, kèm `canContinue`.
- **Shipper** (quyền `DELIVERY_ACCEPT`):
  - Route mới `GET /fulfillment/deliveries/history?from&to&page&limit`, tối đa 30 ngày lùi.
  - Chi tiết đơn thêm `previousAttempt`, `nextDeliveryId`, `appointment`, `redeliveryFee` (`FREE`, `PAID` hoặc `UNPAID`), `returnReceipt`, `rings[]`, `fulfillmentModeChange` kèm `fulfillmentModeChangeStatus`, `area`/`piiHidden`.
  - Phiên QR thêm `verificationExpiresAt` và `canComplete`.
  - Dashboard: mỗi chuyến thêm `reconciliation` (`deliveredCount`, `returnedReceivedCount`, `pendingCount`, `closeReady`). Chuyến ngày trước còn mở được trả kèm với `overdue: true`.
- **Sửa logic:** CLOSE chuyến chỉ tính biên nhận Store nhận lại kiện của **đúng chuyến đó**.
- **Khách:** chi tiết claim thêm `estimatedCompletionDate` (YYYY-MM-DD, giờ VN, lấy từ `targetCompletionAt`). Giá trị là null khi chưa đặt hoặc claim đã kết thúc.
- **RPC mới:**
  - Commerce `ListProductionAttemptMaterials` (chỉ đọc).
  - Operations `GetAssignedWorkOrderMaterials`, `ListWorkOrderHistory`, `GetWorkOrderHistory`, `ListOwnDeliveryHistory`.
  - Các thay đổi proto khác chỉ thêm trường `optional`.
- **Không có migration.**

### Thay đổi hợp đồng ngày 10/12 (khuya) · Sửa theo chốt xung đột BA XB1, XB2, XB7, XC3 (release `main@bc72cb4`, kế hoạch `docs/plans/archive/ba-conflict-fixes-1210.md`)

- **XB1** Chi tiết đơn (khách `GET /orders/{orderId}` và admin) thêm `fulfillmentModeChange { originalMode, changedAt, reason } | null`; `reason` là `DELIVERY_ATTEMPTS_EXHAUSTED` hoặc `DELIVERY_DECLINES_EXHAUSTED`. Ghi một lần khi đơn giao nhà chuyển sang nhận tại Store.
- **XB2** Đóng claim đổi trả theo luồng cũ (claim không có quyết định) chưa chi đủ tiền hoàn → 409 `CLAIM_OBLIGATIONS_PENDING:REFUND_SETTLEMENT`. Luồng đóng theo quyết định không đổi. Chuyển tay chỉ tính đã chi sau khi người thứ hai xác nhận.
- **XB7** Hẹn nhận tại Store: danh sách ngày bỏ ngày lễ; đặt/đổi vào ngày lễ → 400 `PICKUP_DATE_NOT_AVAILABLE`. `POST /admin/after-sales/holidays` thêm `affectedPickupCount`, `affectedPickupOrderIds` (không huỷ lịch).
- **XC3** Giới hạn hoàn tiền claim đổi trả thêm `suggestedRefundAmount` và `breakdown { ringAmount, maintenancePlanAmount, maintenancePlanRefundable, maintenancePlanUsed }`: cộng giá gói khi gói chưa dùng/giữ lượt. Trần hoàn không đổi; Manager vẫn nhập số khác trong trần.
- **Cần làm trên server:** migration Commerce `20261210110000_order_fulfillment_mode_change`; deploy Operations cùng hoặc trước Commerce; đếm claim đổi trả cũ đang chờ đóng mà chưa chi tiền.

### Thay đổi hợp đồng ngày 10/12 (tối) · Khách đồng ý đồng bộ đơn guest (release `main@f5628cb`, kế hoạch `docs/plans/archive/iam-guest-order-sync.md`)

- Đăng nhập **không còn tự gắn** identity guest cùng email (thay D1). Tài khoản tự đăng ký có identity guest đã xác minh cùng email ở trạng thái chờ; tài khoản đã gắn từ 09/12 giữ nguyên.
- `GET /identities/me` thêm `guestOrderSync: { status: PENDING|NONE, orderCount? }`.
- Mới `GET /identities/me/guest-orders?page&limit`: `{id, orderNo, status, totalAmount, currency, ringCount, createdAt}`; không chờ → 409 `GUEST_ORDER_SYNC_NOT_PENDING`.
- Mới `POST /identities/me/guest-orders/sync` `{ requestId }` → `{customerIdentityId, userId, isPrimaryForUser, accountLinkedAt}`; không OTP; lặp cùng `requestId` → 200; không chờ hoặc `requestId` khác → 409. Request kế tiếp mang identity mới, không cần refresh token; FE nối lại SSE.
- Còn chờ: `POST /cart/items`, `POST /cart/claim-guest`, `POST /cart/validate-checkout`, `POST /orders` và mọi route cần identity khách → 409 `GUEST_ORDER_SYNC_REQUIRED`.
- Không migration.

### Thay đổi hợp đồng ngày 10/12 (tối) · Bản rà FE `BE_HANDOFF_OPEN_2026-12-10` (release `main@f5628cb`, kế hoạch `docs/plans/archive/fe-review-open-1210.md`)

- **01 `POST /orders`**: `expectedTotal` **bắt buộc cho mọi đơn** (= `finalTotal` của validate-checkout); lệch → 409 `PRICE_CHANGED:<total>`, không ghi gì.
- **02 `POST /cart/claim-guest`**: chuyển giỏ hiện có; gọi lặp cùng user trả kết quả đã lưu; user khác → 409 `CART_ALREADY_CLAIMED`; ghi draft giỏ guest đang chuyển → 409 `CART_CLAIM_IN_PROGRESS`, giỏ đã chuyển → 409 `CART_ALREADY_CLAIMED`.
- **03** huỷ trước Lock lưu `refundDestinationPaymentId`.
- **04** D-1: link `/orders/{orderId}/delivery?notice={noticeId}` trong email/hộp thư/push; `GET` lịch giao thêm `windowNoticeId`; `window-response` bắt buộc `expectedNoticeId` (409 `WINDOW_NOTICE_CHANGED:<id|NONE>`), response thêm `windowNoticeId`, `deliveryUnscheduled`, `declinesRemaining`, `homeDeliveryClosed`.
- **04b** `NOT_AVAILABLE` trước 20:00 D-1: tự gỡ khỏi chuyến (lịch `CANCELLED_BY_CUSTOMER`), không phí, không tính lượt thất bại, email `DELIVERY_DECLINED_REBOOK`; lần 2 → đóng giao nhà, chuyển nhận tại Store (đường B10, email `DELIVERY_DECLINE_PICKUP_READY`); đặt giao nhà sau đó → 409 `DELIVERY_DECLINE_LIMIT_REACHED`. **Phát hành chuyến chỉ sau 20:00 D-1** → trước đó 409 `TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE:<hạn>`.
- **05** unschedule thêm `expectedAppointmentId` (409 `APPOINTMENT_CHANGED:<id>`); **06** `GET /admin/fulfillment/deliveries` thêm `appointmentId`, `failureReason`, `attemptCounted`, `faultReviewed`, `requiresMemoraFaultConfirmation`.
- **07** mới `GET /admin/orders/{orderId}/pickup-exceptions?status=OPEN|ALL` (`PICKUP_HANDOVER`).
- **08** `GET /admin/production/attempts/{attemptId}/qc` đọc đúng QC và bằng chứng khắc của claim, thêm `claimId`.
- **09** `POST /admin/catalog/templates/{templateId}/glb` thêm `expectedPendingRevision` (bắt buộc khi có bản chờ; 409 `GLB_PENDING_CHANGED:<rev|NONE>`).
- **Cần làm trên server:** migration Commerce `20261210100000_cart_guest_claim_markers`, Operations `20261210180000_delivery_customer_decline`; deploy Experience cùng hoặc trước Operations.

### Thay đổi hợp đồng ngày 10/12 · Ngày hoàn tất dự kiến của claim (mốc SLA COMPLETION, trên `dev`, chưa release)

- AFTER-008 `POST /admin/claims/{claimId}/decisions`: thêm `targetCompletionAt` (ISO-8601 có múi giờ, sau hiện tại, tối đa 365 ngày). **Bắt buộc** với `APPROVE_WARRANTY`, `APPROVE_PLAN_MAINTENANCE`, `APPROVE_PAID_MAINTENANCE`, `APPROVE_REWORK`, `APPROVE_REMAKE`; gửi kèm quyết định khác thì 400. Lỗi: 400 `CLAIM_TARGET_COMPLETION_REQUIRED`, `CLAIM_TARGET_COMPLETION_INVALID`.
- Mới `PUT /admin/claims/{claimId}/target-completion` (`CLAIM_DECIDE`): `{ requestId, targetCompletionAt, reason }` → `{ claimId, targetCompletionAt, completion? }`. Lý do bắt buộc (1–500), ghi sự kiện `TARGET_COMPLETION_CHANGED`. Mốc COMPLETION chưa tạm dừng chuyển hạn ngay, bỏ cờ quá hạn nếu hạn mới ở tương lai. Lỗi: 409 `CLAIM_TARGET_COMPLETION_NOT_SET` (chưa có quyết định đặt ngày), `CLAIM_NOT_OPEN`, `SLA_MILESTONE_MET`, `REQUEST_ID_IN_USE`; 404 `CLAIM_NOT_FOUND`.
- Mốc COMPLETION (trong `sla.milestones`) xuất hiện sau lần quét SLA kế tiếp (tối đa 15 phút) kể từ quyết định; xong khi claim `READY_FOR_RETURN` hoặc `CLOSED`.
- **Cần làm trên server:** migration Operations `20261210170000_after_sales_claim_target_completion_events`.

### Thay đổi hợp đồng ngày 10/12 · Loại thông báo mới trong hộp thư (release `main@4cef299`, kế hoạch phase 5)

- 12 mã `notificationType` mới, chỉ vào hộp thư (và push khi bật), **không gửi email**: `PAYMENT_SUCCEEDED`, `ORDER_PAYMENT_EXPIRED`, `ORDER_CANCELLED`, `ORDER_CANCELLATION_APPROVED`, `ORDER_CANCELLATION_REJECTED`, `REFUND_PAID`, `DESIGN_APPROVED`, `DESIGN_CHANGES_REQUESTED`, `FINAL_QUOTE_READY`, `ORDER_IN_PRODUCTION` (gửi khách, `referenceType` `ORDER`, riêng hoàn tiền/thanh toán của claim là `CLAIM`, có `actionPath` tương đối); `WORK_ORDER_ASSIGNED`, `QC_REWORK_REQUIRED` (gửi thợ được giao, `referenceType` `WORK_ORDER`, không có `actionPath`).
- FE hiển thị theo `title`/`body` server trả; mã lạ thì vẫn hiện như thông báo chung.
- Chưa có: thông báo thanh toán thất bại và link thanh toán hết hạn (code chưa có chuyển trạng thái tương ứng). Không có thông báo hộp thư cho Manager (giữ email, N3).
- **Cần làm trên server:** `EXPERIENCE_GRPC_URL`, `EXPERIENCE_INTERNAL_GRPC_SECRET` trong `commerce.env` (không đặt thì Commerce bỏ qua các sự kiện của mình). Sự kiện của Operations dùng env Experience đã có.

### Thay đổi hợp đồng ngày 10/12 · Thiết bị push (FCM) và outbox thông báo (release `main@4cef299`, kế hoạch phase 3–4)

- `POST /notifications/devices` `{ installationId, fcmToken, platform: IOS|ANDROID, appVersion? }` → `200 { installationId, platform, appVersion?, registeredAt }`. Mọi user đã đăng nhập; chủ thiết bị lấy từ access token. Upsert theo `installationId` (token mới thay token cũ; máy đang thuộc tài khoản khác chuyển sang người gọi). Token không bao giờ được trả về. App gọi sau mỗi lần đăng nhập và khi FCM cấp token mới.
- `DELETE /notifications/devices/{installationId}` → `204`, gọi khi đăng xuất / đổi tài khoản. Máy không phải của người gọi hoặc không tồn tại: `404`. Lặp lại với chủ: `204`.
- Push chỉ gửi cho thông báo có trong hộp thư, khi server bật `PUSH_ENABLED` (mặc định tắt). Payload: `notification { title, body }` + `data { notificationId, type, referenceType?, referenceId? }`; app mở hộp thư qua REST.
- Tín hiệu SSE và email giờ đi qua outbox (cùng transaction với thay đổi): không đổi hợp đồng, độ trễ SSE thêm tối đa khoảng 1 giây khi instance khác ghi.
- **Cần làm trên server:** migration Experience `20261211100000_platform_notification_push_outbox` (sau `20261210160000`); `npm ci` (thêm `firebase-admin`); khi bật push: `PUSH_ENABLED=true` và `FIREBASE_SERVICE_ACCOUNT_FILE` trỏ tới file secret mount vào container.

### Thay đổi hợp đồng ngày 10/12 · Audit log thao tác người dùng (release `main@4cef299`, kế hoạch `docs/plans/archive/platform-audit-and-configurations.md` phần B)

- Gateway tự ghi audit mọi thao tác ghi (POST/PUT/PATCH/DELETE) đã qua xác thực, bất đồng bộ qua queue `platform-audit`; không ghi `/auth/*`, webhook PayOS, health, lỗi 401/403 do guard. Lưu route template (không lưu đường dẫn thật), body đã che khoá nhạy cảm, tối đa 4 KB. Không đổi response của route nào.
- PLATF-017 `GET /admin/audit-logs`: thêm lọc `entityId`, `actorCustomerIdentityId`; mỗi dòng thêm `actorCustomerIdentityId`, `ipAddress`, `userAgent`. Giữ 365 ngày (khoá `AUDIT_LOG_RETENTION_DAYS`, 90–1825).
- `GET /admin/users/{userId}/security-audit-events`: giữ quyền và dạng response, nay đọc từ `platform.audit_logs` (IAM ngừng ghi `iam.security_audit_events`).
- **Cần làm trên server:** migration Experience `20261210150000_platform_audit_log_indexes`; `QUEUE_REDIS_HOST/PORT/PASSWORD`, `QUEUE_REDIS_DB=2` trong `gateway.env` và `iam.env` (thiếu thì audit tắt, không lỗi); sau deploy chạy `npm run iam:security-audit:backfill -- --apply` một lần.

### Thay đổi hợp đồng ngày 10/12 · Template Digital Memory (release `main@4cef299`, kế hoạch `docs/plans/archive/memory-templates.md`)

- **Admin** (`MEMORY_TEMPLATE_MANAGE`, chỉ ADMIN; đăng nhập lại để có quyền): `GET/POST /admin/memory/templates`, `GET/PATCH/DELETE /admin/memory/templates/{templateId}`, `POST /admin/memory/templates/media/initiate` (jpeg/png/webp ≤ 10 MB). Template gồm `code`, `name`, `description`, `sortOrder`, `status`, `theme { primaryColor, backgroundColor, textColor, fontFamily, frameStyle }`, `sampleSections[]`, ảnh preview/nền. PATCH gửi `expectedUpdatedAt`. DELETE trả `DEACTIVATED` (có thẻ dùng) hoặc `DELETED`. Lỗi: `MEMORY_TEMPLATE_NOT_FOUND`, `MEMORY_TEMPLATE_CODE_EXISTS`, `MEMORY_TEMPLATE_STALE`, `MEMORY_TEMPLATE_INVALID`, `MEMORY_TEMPLATE_ASSET_NOT_UPLOADED`, `MEMORY_MEDIA_TYPE_NOT_ALLOWED`, `MEMORY_MEDIA_TYPE_MISMATCH`.
- **Khách** (`MEMORY_MANAGE_OWN`): `GET /memory/templates` (template `ACTIVE`, có `previewUrl`, `backgroundUrl`, `sampleSections` để điền sẵn khi thẻ trống); `PUT /memory/cards/{cardId}/template { templateId | null }` chỉ đổi giao diện, không đổi nội dung hay revision. Lỗi: `409 MEMORY_CARD_NOT_EDITABLE`, `404 MEMORY_TEMPLATE_NOT_FOUND`.
- Mọi đường đọc thẻ (danh sách, chi tiết, nội dung, người nhận web, thẻ được chia sẻ) trả thêm `template { id, code, name, theme, backgroundUrl } | null`.
- `PUT /memory/cards/{cardId}/contents`: tối đa 50 mục (`MEMORY_CONTENT_LIMIT_EXCEEDED`), `layoutJson` phải là JSON object ≤ 8 KB (`MEMORY_LAYOUT_INVALID`), file mới phải đúng loại mục (`MEMORY_MEDIA_TYPE_MISMATCH`). `media/initiate` chỉ nhận MIME ảnh/âm thanh/video trong danh sách (`MEMORY_MEDIA_TYPE_NOT_ALLOWED`).
- Migration: Experience `20261210120000_memory_templates`, IAM `20261210130000_iam_rbac_v1_6_memory_templates`.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Người nhận ký ức gắn thẻ vào tài khoản (kế hoạch `docs/plans/archive/memory-invitation-account-claim.md`)

- **`POST /memory/invitations/claim { invitationToken }`** (`MEMORY_MANAGE_OWN`): người nhận đã đăng nhập gắn lời mời vào tài khoản; email tài khoản phải trùng email được mời. Quyền chia sẻ chuyển `ACTIVE`. Lỗi: `403 INVITATION_EMAIL_MISMATCH`, `403 INVITATION_OWNER_CANNOT_CLAIM`, `409 INVITATION_ALREADY_CLAIMED`.
- **`POST /memory/shared-cards/{cardId}/unlock { pin }`** rồi **`GET /memory/shared-cards/{cardId}/contents`** với header `X-Memory-Unlock`: vẫn phải nhập PIN mới xem nội dung. Thiếu hoặc sai mã mở khoá `403 MEMORY_UNLOCK_REQUIRED`; không có quyền `404 MEMORY_SHARED_CARD_NOT_FOUND`.
- **`GET /memory/cards?includeShared=true`**: trả thêm thẻ được chia sẻ; mỗi thẻ có `accessRole` `OWNER` hoặc `SHARED`. Không gửi `includeShared` thì như cũ.
- Thẻ `SHARED` không trả thông tin chủ thẻ: `ownerEmail`, `ownerCustomerIdentityId` rỗng, `pinFailedAttempts` 0, không có `pinLockedUntil`.
- Không migration.

### Thay đổi hợp đồng ngày 09/12 (khuya) · M7 đọc lại sau thao tác ghi (kế hoạch `docs/plans/archive/mobile-recovery-readback.md`)

- **Mã lỗi thống nhất:** gửi lại cùng `requestId` (hoặc `authorizationId` của laser) mà dữ liệu khác trả `409 REQUEST_ID_IN_USE` cho: báo sự cố WO, ghi kết quả laser, quét kiện (`/dispatch`), trip action của shipper, xác minh QR, hoàn tất giao, giao hụt. Hoàn tất công đoạn trả `409 STEP_ALREADY_COMPLETED` hoặc `STEP_COMPLETION_PENDING`.
- **Gửi lại trả kết quả gốc:** quét kiện giữ `exceptionId`, `recoveryId`, `productionExceptionIds`; hoàn tất giao so cả `actualRecipientName`, `actualRecipientRelation`; trip action thêm `appliedAt` của lần ghi đầu.
- **`GET /fulfillment/deliveries/{deliveryId}`** (`DELIVERY_ACCEPT`, chỉ shipper đang được giao, ngoài phạm vi 404, `no-store`): `delivery`, `custody` (đã quét, lúc nào, tình trạng), `handoverSession` (`status` gồm `EXPIRED`, `verifiedAt`, `expiresAt`), `handover` (`handoverRecordId`, người nhận), `failure`, `appliedRequests[] { action, requestId, appliedAt }`. Dashboard stop thêm `scanned`, `sessionVerified`, `hasHandoverRecord`.
- **Chi tiết WO của thợ:** `steps[]` thêm `completedAt`, `result`, `note`, `completedByUserId` (chỉ khi là người gọi); bước laser thêm `laser { activeAuthorization?, executions[] }`.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Tech Lead Mobile (release `main@e14188c`, kế hoạch `docs/plans/archive/mobile-techlead-open-issues.md`)

- **D-R1, `GET /fulfillment/deliveries/assigned`:** đọc trong một snapshot, thêm `asOf`. Trip thêm `publishedAt`, `startedAt`, `closedAt`; stop thêm `orderId`, `attemptNo`, `status` (gồm điểm đã giao hoặc đã hoàn). Shipper không thấy chuyến DRAFT và delivery thuộc chuyến DRAFT. RPC mới `GetOwnDeliveryDashboard`.
- **J-R01–03, Work Order của Jeweler (list và detail):** thêm `workOrderNo`, `orderNo`, `templateName`, `materialName`, `personalizationPackage`, `workType` + `claimServiceCode`, `currentStep`, `progress`, `assignmentId`, `assignedAt`; `targetSize` theo ni Việt Nam. List và detail cùng phạm vi; ngoài phạm vi 404. Commerce `GetOrderProductionContext` thêm `order_number`.
- **C-12 / M8, QC Claim:** Claim có khắc lại (REMAKE hoặc RE_ENGRAVING trên nhẫn FP/SW) bắt buộc `checklist.engraving`; trượt vì khắc thì `APPROVE_REWORK` trả `409 FINAL_QC_ENGRAVING_REMAKE_ONLY`.
- **C-04, ORDER-008/009:** `memoryEnabled` và `isCurrent` luôn có trong danh sách version; Swagger sửa theo wire (`id`, `versionNo`, …). PATCH nhận đúng `memoryEnabled: false`; `targetSize` phải > 0. Đổi riêng `memoryEnabled` (FP/SW) được tới trước Final Confirmation, không tốn lượt V2, không đổi giá; sau đó `409 MEMORY_CHANGE_LOCKED`.
- **C-08:** `GET /orders/:orderId` thêm `productionWait { state, reasonCode }` khi đã trả đủ mà chưa có Lock. `returnUrl`/`cancelUrl` link PayOS nhận app scheme nằm trong `MOBILE_REDIRECT_URIS`, ngoài danh sách `400 PAYMENT_REDIRECT_URL_NOT_ALLOWED`. Khi release cần đổi `MOBILE_REDIRECT_URIS=exp://*,memora://*`.
- **D-R4, inbox:** `GET /notifications?unread=true`, `meta.unreadCount`, `POST /notifications/read-all`. Shipper nhận `DELIVERY_TRIP_PUBLISHED`, `DELIVERY_RESCHEDULED` (chuyến đã phát hành bị huỷ), `DELIVERY_ASSIGNMENT_REVOKED`.
- Không có migration.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Bản rà FE `F1FFB81` (kế hoạch `docs/plans/archive/fe-handoff-open-f1ffb81.md`)

- **MF02-CANCEL01:** `POST /admin/orders/:orderId/cancel-requests/:requestId/resume` (Manager, `ORDER_MANAGE_OPERATIONS`, không body) chạy tiếp yêu cầu huỷ đang `PROCESSING` bằng quyết định đã lưu; trạng thái khác `409 CANCELLATION_NOT_RESUMABLE`. `GET .../cancel-requests/:requestId` trả thêm `costEvidence`.
- **MF03-PICKUP01:** `POST /admin/orders/:orderId/pickup-exceptions` (quyền `PICKUP_HANDOVER`; JSON hoặc multipart `{ requestId, issueCode: RING_MISSING|RING_DAMAGED, ringItemIds[1-2], note }` kèm `file` ảnh tuỳ chọn, JPEG/PNG/WebP ≤ 3 MB) và `GET /admin/orders/:orderId/pickup-exceptions/:exceptionId` (`evidenceUrl` ký 5 phút). Thu hồi phiên/QR đang mở, chặn hoàn tất bàn giao, nhẫn đi Final QC phục hồi như sự cố xuất kho. Mã 409 chính: `PICKUP_ORDER_REQUIRED`, `ORDER_NOT_READY_FOR_HANDOVER`, `RING_EXCEPTION_ALREADY_OPEN`, `HANDOVER_ALREADY_COMPLETED`.
- **CAT-GLB01 (quyền `CATALOG_TEMPLATE_MANAGE`):** `POST /admin/catalog/templates/:id/glb/uploads` (URL ký, ≤ 25 MB), `POST .../glb` `{ assetKey, mapping?[] }` (kiểm file, mapping đề xuất; mẫu DRAFT áp dụng ngay), `GET .../glb/pending`, `POST .../glb/pending/apply` `{ expectedRevision?, mapping[] }` (mẫu ACTIVE). `mappingVersion` tăng mỗi lần áp dụng. **Phá vỡ:** PATCH mẫu không nhận `glbAssetKey` nữa; tạo mẫu không bắt buộc GLB nhưng publish thì bắt buộc.
- **DATA-01:** sau `APPROVE`, quyết định `START` chạy việc nền theo loại yêu cầu; phiếu tự sang `COMPLETED`, `FAILED` (START lại được) hoặc `REJECTED`. Response admin thêm `execution` (các bước) và `exportInfo` (không trả link). `COMPLETE` tay trả 409; `START` trả 503 khi chưa có queue. Xuất dữ liệu: ZIP gửi link ký 7 ngày qua email (`DATA_EXPORT_READY`), tối đa 200 MiB. Xoá ký ức: thẻ chuyển `ERASED`.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Primary customer identity khi đăng nhập (trên `dev` sau merge, chưa release, plan `docs/plans/archive/iam-primary-customer-identity.md`)

Không đổi route, DTO hay mã lỗi. Mỗi lần IAM cấp phiên (xác nhận OTP đăng ký, đăng nhập mật khẩu, đăng nhập Google web và mobile), tài khoản có role `CUSTOMER` chưa có primary identity được tự gắn hoặc tạo một primary identity trước khi trả phiên. Refresh token không đi qua bước này: phiên cũ phải đăng nhập lại.
- `GET /identities/me`: `primary` khác `null` ngay sau lần đăng nhập đầu tiên sau release. Staff thuần (không có `CUSTOMER`) vẫn `null`.
- `POST /identities/link-account`: route giữ nguyên nhưng trả `409 User already has a primary identity` với mọi khách đã đăng nhập ít nhất một lần. FE bỏ bước OTP liên kết sau đăng ký.
- Đơn vãng lai cũ: tài khoản tự đăng ký có identity vãng lai cùng email, đã xác minh, `ACTIVE`, chưa gắn thì identity tạo sớm nhất được gắn làm primary, nên các đơn của identity đó hiện trong `GET /orders`. Identity vãng lai khác cùng email không được gộp. Tài khoản do Admin tạo luôn có identity mới, không gắn đơn vãng lai.
- Lỗi khi gắn hoặc tạo không chặn đăng nhập; lần đăng nhập sau tự thử lại.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Quyết định Leader, Đợt A (release `main@4cef299`, kế hoạch `docs/plans/archive/business-decisions-1209.md`)

- **C1, staff chỉ đăng nhập bằng mật khẩu:** tài khoản có bất kỳ vai trò nhân viên nào đang hiệu lực (kể cả kiêm `CUSTOMER`) không đăng nhập hay liên kết được bằng Google. Liên kết cũ giữ nguyên nhưng không dùng được; `FORMER_STAFF` và khách dùng Google như trước.
  - Web `GET /auth/google/callback`: redirect `FRONTEND_AUTH_FAILURE_URL?error=STAFF_GOOGLE_LOGIN_FORBIDDEN` (hoặc `STAFF_GOOGLE_LINK_FORBIDDEN` khi đang hoàn tất liên kết). Chưa cấu hình URL đó thì trả 403 JSON cùng mã.
  - Mobile: callback redirect về app với `?error=STAFF_GOOGLE_LOGIN_FORBIDDEN`; `POST /auth/google/mobile/exchange` trả 403 cùng mã (chỉ sau khi code và PKCE đã khớp; các lỗi khác vẫn là 401 `MOBILE_LOGIN_INVALID`).
  - `POST /auth/google/link` (bắt đầu và xác nhận khác email): 403 `STAFF_GOOGLE_LINK_FORBIDDEN`.
- **C5, gói bảo dưỡng:** suất được giữ từ lúc Manager duyệt dùng gói tới khi claim `CLOSED` (đã dùng) hoặc được nhả (từ chối, huỷ, hoặc chuyển sang hướng không dùng gói: bảo hành, bảo dưỡng trả phí, đổi trả, hoàn tiền dịch vụ). QC trượt, cần thêm thông tin, kiểm định vẫn giữ suất.
  - AFTER-008 `POST /admin/claims/:claimId/decision`: duyệt gói khi đã hết suất trả `409 MAINTENANCE_PLAN_QUOTA_EXHAUSTED`. Hai Manager duyệt cùng lúc thì chỉ một người thành công.
  - AFTER-014/022 (xem trước điều kiện): không đổi tên trường, nhưng `currentPeriod.used` giờ gồm cả suất đang giữ; `limit` và độ dài kỳ lấy từ gói (không còn cố định 2 lượt / 12 tháng); không trả `currentPeriod` khi gói chưa hoạt động hoặc claim gửi ngoài thời hạn gói; `usableAtSubmission` bằng kết quả kiểm điều kiện khi duyệt.
- **B3, B8, cài đặt vận hành** (đã thay ngày 10/12/2026: route `/admin/operational-settings` bị gỡ, dùng `/admin/system-configurations` bên dưới):
  - `GET /admin/operational-settings` (quyền `DELIVERY_ASSIGN` hoặc `SYSTEM_SETTINGS_MANAGE`, `Cache-Control: private, no-store`): `[{ key, value, updatedAt, updatedByUserId? }]`, hai khoá `DELIVERY_BOOKABLE_CAPACITY_RATIO` (mặc định 0.85) và `REDELIVERY_FEE_VND` (mặc định 30000).
  - `PATCH /admin/operational-settings/:key` (quyền mới `SYSTEM_SETTINGS_MANAGE`, chỉ ADMIN): `{ requestId, value, expectedUpdatedAt }`. Lỗi: 400 `OPERATIONAL_SETTING_INVALID_VALUE` (tỷ lệ ngoài 0.5–1.0 hoặc quá 2 chữ số thập phân; phí không nguyên hoặc ngoài 0–500000), 409 `OPERATIONAL_SETTING_CONFLICT` (sai `expectedUpdatedAt`), 409 khi dùng lại `requestId` với dữ liệu khác.
  - Tỷ lệ mới áp cho lượt đặt sau khi đổi; lịch đã xác nhận không bị gỡ. Phí được chốt vào từng lần giao lại lúc mở. Commerce nhận mọi phí giao lại là số nguyên dương.
- **Cần làm trên server trước khi release:** migration Operations `20261209150000_operational_settings` và migration IAM `20261209150000_iam_rbac_v1_5_system_settings` (cấp quyền cho ADMIN).
- **Cấu hình hệ thống tập trung (10/12/2026, `docs/plans/archive/platform-audit-and-configurations.md` phần A):** 13 khoá ở Experience `platform.system_configurations` (thêm `NOTIFICATION_RETENTION_DAYS` khi merge hộp thư thông báo) (B3, B8, giờ chốt D-1, giữ chỗ/nhắc, cửa sổ đặt lịch, thông số tuyến, email Manager, hạn giữ audit log).
  - `GET /admin/system-configurations?group=` (quyền `DELIVERY_ASSIGN` hoặc `SYSTEM_SETTINGS_MANAGE`, `Cache-Control: private, no-store`): `[{ key, group, valueType, value, default, min?, max?, description, version, updatedAt?, updatedByUserId? }]`. `value` là số (`NUMBER`) hoặc chuỗi (`TIME` dạng `HH:mm`, `EMAIL`).
  - `PUT /admin/system-configurations/:key` (`SYSTEM_SETTINGS_MANAGE`): `{ value, expectedVersion, requestId }`. Lỗi: 400 `SYSTEM_CONFIGURATION_INVALID_VALUE` (sai kiểu, ngoài giới hạn, lệch bước, hoặc giờ nhắc không nhỏ hơn giờ giữ chỗ), 404 `SYSTEM_CONFIGURATION_NOT_FOUND`, 409 `SYSTEM_CONFIGURATION_CONFLICT` (sai `expectedVersion`), 409 `REQUEST_ID_IN_USE`.
  - `GET /admin/system-configurations/:key/history` (quyền như GET): các version, mới nhất trước (tối đa 100).
  - Đổi chỉ áp cho thao tác sau khi đổi; Operations nhận giá trị mới trong tối đa 60 giây.
  - **Cần làm trên server:** migration Experience `20261210140000_platform_system_configurations` trước khi deploy. Portal chuyển từ `/admin/operational-settings` sang route mới.
- **C2, huỷ đơn FP/SW trước Production Lock (Đợt C, WP9):** đơn có nhẫn FP/SW (cả đơn có NONE lẫn FP/SW) đã trả P1 và chưa có Lock: khách gửi yêu cầu huỷ qua route hiện có (kể cả khi đã từ chối ký consent), Manager duyệt qua `POST /admin/orders/:orderId/cancel-requests/:requestId/decision`. Luôn huỷ cả đơn.
  - Khấu trừ mặc định 0đ; nhập chi phí khác 0 thì bắt buộc minh chứng, tối đa bằng số đã thu (vượt thì `409 CANCELLATION_COST_EXCEEDS_COLLECTED`). Phần còn lại thành khoản hoàn chờ quyết toán như luồng sau Lock.
  - Mã 409 mới khi gửi yêu cầu: `CANCELLATION_P1_NOT_PAID` (chưa trả P1, dùng đường tự huỷ), `CANCELLATION_PRODUCTION_LOCKED` (đã có Lock), `CANCELLATION_NOT_ALLOWED` (trạng thái khác). Nếu Lock được tạo trước lúc Manager duyệt, yêu cầu quay về `REQUESTED` và trả 409.
  - Sau khi duyệt: nhả đá; Operations chặn tạo Lock, capture và upload mới; ảnh vân tay, âm thanh gốc và các file dẫn xuất bị xoá sau 30 ngày (job mỗi giờ, giữ audit). `CreateProductionLock` trả `ORDER_CANCELLATION_STARTED`.
  - Mô tả Swagger của `preP1Acknowledgement.p1NonrefundAcknowledged` đổi thành: huỷ trước khi khoá sản xuất cần Manager duyệt, hoàn P1 sau khi trừ chi phí thực tế (nếu có). Muốn FE gửi `noticeVersion` mới thì phải publish phiên bản policy mới trong Operations.
  - Cần migration Operations `20261209170000_order_source_purges` trước khi release.
- **B4, B11, ngày giao (Đợt B, WP4):** không giao Chủ nhật và ngày lễ (danh sách ngày lễ của SLA bảo hành), chỉ đặt trong 30 ngày tới (giờ Việt Nam).
  - Danh sách ngày đặt được bỏ ngày lễ và dừng ở ngày thứ 30. Đặt hoặc đổi lịch vào Chủ nhật, ngày lễ hay sau 30 ngày: `400 DELIVERY_DATE_NOT_AVAILABLE` (Chủ nhật trước đây là 409). E+2 và hạn D-1 vẫn trả 409 như cũ.
  - Tạo ngày lễ (`POST /admin/after-sales/holidays`) trả thêm `affectedDeliveryCount` và `affectedOrderIds` của các lịch giao nhà đã đặt vào ngày đó. Không tự huỷ lịch.
- **B10, lượt giao không tính (Đợt B, WP7):** mở giao lại sau lần hụt có lý do `SYSTEM_UNAVAILABLE` hoặc `PACKAGE_DAMAGED` phải gửi `confirmMemoraFault`.
  - `true`: lần hụt không tính lượt, phí 0đ; gửi kèm `customerAtFault: true` thì `400 MEMORA_FAULT_CUSTOMER_CONFLICT`. `false`: tính lượt, phí theo `customerAtFault`.
  - Thiếu trường với hai lý do trên: `400 MEMORA_FAULT_CONFIRMATION_REQUIRED`; gửi với lý do khác: `400 MEMORA_FAULT_NOT_APPLICABLE`.
  - Giới hạn 2 lượt tính theo số lần hụt có tính lượt. Nếu Manager bác lý do ở lần hụt có tính lượt thứ 2 thì không mở giao lại mà chuyển nhận tại Store ngay: response có `pickupFallback: true`.
  - Cần migration Operations `20261209160000_delivery_attempt_counted` trước khi release.
- **B2, giữ chỗ khi chưa trả đủ (Đợt B, WP5):** hạn giữ = min(lúc bắt đầu lượt chưa trả + 24 giờ, 15:00 D-1). Đổi ngày khi chưa trả không làm mới mốc 24 giờ; lịch bị nhả rồi đặt lại thì có lượt mới. Email `DELIVERY_HOLD_REMINDER` gửi một lần, 12 giờ trước hạn (không gửi nếu lúc đặt còn dưới 12 giờ; email xác nhận có biến `holdDeadline`). Hết hạn mà chưa trả đủ thì nhả lịch như cũ, đơn vào lại danh sách gọi.
- **B5, Manager gỡ lịch (WP6):** `POST /admin/fulfillment/orders/:orderId/delivery-unschedule` `{ requestId, reason }`, quyền `DELIVERY_REASSIGN`. Huỷ lịch giao nhà đang hợp lệ (cả khi đang giữ chỗ, chưa có lần giao) thành `CANCELLED_BY_STORE`, gỡ khỏi chuyến DRAFT, thu hồi QR, gửi email mời khách chọn lại miễn phí, giữ credit. Lỗi 409: `DELIVERY_NOT_SCHEDULED`, `DELIVERY_TRIP_RELEASED`, `DELIVERY_UNSCHEDULE_REQUEST_CONFLICT`.
- **B11, đồng hồ 30 ngày (WP8):** `GET /admin/fulfillment/deliveries/unbooked-overdue` và `POST /admin/fulfillment/deliveries/unbooked-overdue/:orderId/note` `{ requestId, note }` (quyền `DELIVERY_ASSIGN`). Đồng hồ cộng dồn thời gian đơn giao nhà không có lịch hợp lệ kể từ email QC đạt; quá 30 ngày thì gắn cờ và gửi một email cho Manager, lần chạy đầu gửi một email tổng hợp. Cả tính năng nằm sau cờ `OPERATIONS_UNBOOKED_CLOCK_ENABLED` (mặc định tắt). Danh sách gọi 16:30 nay gồm cả đơn bị nhả lịch.
  - Cần migration Operations `20261209200000_delivery_payment_hold`, `20261209210000_delivery_store_unschedule`, `20261209220000_delivery_booking_clocks`.
- **C3, hoàn tiền qua PayOS chi hộ (Đợt C, WP10):** hoàn về tài khoản đã thanh toán đơn (đọc từ PayOS), không nhận số tài khoản từ client.
  - Chọn tài khoản: `GET /orders/:orderId/refund-destinations` (khách, cả guest đã xác minh) và `GET /admin/payments/refund-destinations?orderId=` (`ORDER_MANAGE_OPERATIONS`). Yêu cầu huỷ của khách nhận `refundDestinationTransactionId`; staff tạo refund nhận `refundDestinationTransactionId` + `refundDestinationNote`. Bắt buộc khi đơn có từ 2 tài khoản trả (`400 REFUND_DESTINATION_REQUIRED`).
  - Manager (`@Roles('MANAGER')` + `ORDER_MANAGE_OPERATIONS`): `GET /admin/payments/:refundTransactionId/payout-preview`, `POST /admin/payments/:refundTransactionId/payouts` `{ requestId, lookupVerificationId? }`, `POST /admin/payments/payouts/:payoutId/refresh`. Mã 409 chính: `PAYOUT_DISABLED`, `PAYOUT_UNRESOLVED`, `ACCOUNT_NAME_MISMATCH`, `PAYOUT_BALANCE_INSUFFICIENT`, `REFUND_EXCEEDS_COLLECTED`; route chuyển tay trả `409 REFUND_PAYOUT_IN_PROGRESS:<status>` khi có lệnh chi đang chạy hoặc đã xong.
  - Lệnh chi lỗi thì refund quay về luồng chuyển tay. Worker đối soát 2 phút, dừng sau 7 ngày (gắn `attentionReason`).
  - Cờ `COMMERCE_PAYOS_PAYOUT_ENABLED` mặc định tắt; cần `PAYOS_PAYOUT_CLIENT_ID`, `PAYOS_PAYOUT_API_KEY`, `PAYOS_PAYOUT_CHECKSUM_KEY` (tuỳ chọn Casso hoặc VietQR để tra cứu tên). Cần migration Commerce `20261209150000_ordering_refund_payouts`.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Final QC cho nhẫn FP/SW (release `main@42c96a3`, kế hoạch `docs/plans/archive/final-qc-fp-sw.md`)

- **Phạm vi:** Final QC, REWORK, REMAKE và SCRAP nhận nhẫn NONE, FP và SW của đơn PICKUP lẫn DELIVERY. Mỗi nhẫn xét theo loại của nó. Đơn lên `READY_FOR_HANDOVER` khi mọi nhẫn hiện hành đã PASS. Phục hồi sau sự cố bàn giao giữ nguyên.
- **PRODU-023 `POST /admin/production/attempts/:attemptId/qc`:** thêm `checklist.engraving` (boolean).
  - Nhẫn FP/SW bắt buộc gửi; thiếu thì `400 FINAL_QC_ENGRAVING_REQUIRED`.
  - Nhẫn NONE và QC claim không được gửi; gửi thì `400 FINAL_QC_ENGRAVING_NOT_APPLICABLE`.
  - PASS khi mọi mục áp dụng là `true`, không cần ảnh. FAIL vẫn cần ghi chú và 1–5 ảnh.
- **PRODU-022 `GET /admin/production/qc/queue` và R18 `GET /admin/production/attempts/:attemptId/qc`:** nhẫn FP/SW trả thêm:
  - `engraving`: artwork đã khoá, cùng dạng `engraving` của chi tiết Work Order (`sourceType`, `placement`, `placementHash`, `mappingVersion`, `svgUrl` ký 300 giây). Không cache, không log URL.
  - `laserExecution`: `executionId`, `result`, `executedAt`, `measuredDepthMm`, `depthMeasurementMethod`, `expectedDepthMm`, `depthToleranceMm`, `machineCode`. Chỉ có khi bước khắc của lần làm hiện tại đã thành công.
  - Trong hàng đợi, hai trường này có ở `AWAITING_QC`, `AWAITING_DISPOSITION` và `REWORK_IN_PROGRESS`.
- **PRODU-024 `POST /admin/production/qc/:qcResultId/disposition`:**
  - Lần FAIL có `checklist.engraving = false` chỉ sửa được bằng REMAKE; chọn REWORK trả `409 FINAL_QC_ENGRAVING_REMAKE_ONLY`. REWORK vẫn không mở lại bước khắc.
  - REMAKE nhẫn FP/SW tạo Work Order mới có `LASER_ENGRAVE` từ đúng package đã khoá. BE kiểm lại checksum SVG và cấu hình laser; trả `409` nếu file khác, hoặc laser profile đã bị sửa hay hết hiệu lực từ lúc Lock (giống bước khắc lần đầu). Bước khắc mới cần uỷ quyền laser mới. Sau REMAKE, AR target được tạo lại.
  - SCRAP ghi xuất huỷ phôi và đá. Dữ liệu vân tay, sóng âm và artwork đã khoá giữ nguyên để làm mới.
- Proto chỉ thêm trường, không có migration.
- **Chưa làm:** QC claim chưa kiểm phần khắc. Chưa chạy E2E với DB.

### Thay đổi ngày 09/12 (đêm) · `BE_HANDOFF_LATEST` (release `main@c83291d`)

- **IAM-01, `GET /admin/users`:**
  - Thêm query `accountType`, lọc trước khi đếm tổng và phân trang, kết hợp được với `status` và `q`. Ba giá trị:
    - `STAFF`: tài khoản đang có vai trò nhân viên (bất kỳ vai trò nào khác `CUSTOMER`), kể cả khi bị khoá hoặc đồng thời là khách.
    - `FORMER_STAFF`: đã bị thu hồi mọi vai trò nhân viên.
    - `CUSTOMER`: chưa từng có vai trò nhân viên.
  - Mỗi dòng trả thêm `accountType` và `roleCodes[]` (các vai trò đang có hiệu lực, đã sắp xếp).
- **MF02-Q3, R56 (xem trước Final Quote):** sửa lỗi tên đá và số chứng thư bị lấy nhầm từ nhẫn khác khi hai nhẫn cùng mẫu dùng chung slot. Giờ BE tra theo cả nhẫn lẫn slot.

### Thay đổi ngày 09/12 (đêm) · Chấm khả năng quét AR và AR target (release `main@c83291d`, công tắc còn tắt, kế hoạch `docs/plans/archive/personalization-ar-scannability.md`)

- **Bật tắt:** chỉ chạy khi bật `OPERATIONS_AR_CHECK_ENABLED` và `OPERATIONS_AR_TARGET_ENABLED` (mặc định tắt), sau khi đã deploy worker Python 1.1.0. Khi tắt, mọi response giữ nguyên như cũ.
- **Placement của khách** (đọc và lưu thiết kế vân tay, sóng âm):
  - Thêm `arCheck { verdict, label?, passed?, total?, checkedAt? }`. `verdict` là một trong `TOT`, `DAT`, `YEU`, `KHONG_QUET_DUOC`, `PENDING`.
  - Thêm `arWarning { verdict, suggestion }` khi kết quả là `YEU` hoặc `KHONG_QUET_DUOC`. `suggestion` là `CHANGE_STYLE`, `CHOOSE_ANOTHER_SEGMENT`, `ENLARGE` hoặc `CHOOSE_ANOTHER_VERSION`.
  - Cảnh báo không chặn gửi duyệt. Lưu thiết kế không bao giờ lỗi vì bước chấm AR: worker chậm quá 5 giây thì kết quả là `PENDING`, và BE chấm lại khi khách gửi duyệt.
- **Hàng đợi và chi tiết duyệt thiết kế của Manager:** có cùng `arCheck` và `arWarning`.
- **Thẻ Memory** (MEMOR-005, kích hoạt thẻ, thẻ theo ring item, MEMOR-014): thêm `arTarget { imageUrl, manifestUrl, expiresAt }` khi nhẫn đã có AR target. Ký URL lỗi thì response không có trường này.
- **DB:** migration Operations `20261209130000_placement_ar_check` (4 cột cho phép null trong `personalization_placements`) đã chạy trên server ngày 09/12, sau khi sao lưu `memora-20261209-pre-ar-check.dump`.

### Thay đổi hợp đồng ngày 09/12 (tối muộn) · Bản rà FE `7054628` (release `main@84235d6`, kế hoạch `docs/plans/archive/fe-review-open-7054628.md`)

- **Thay đổi phá vỡ:**
  - **`POST /admin/production/routes`:** muốn thay tuyến đang active phải gửi `expectedActiveRouteId`. Không gửi trường này nghĩa là kỳ vọng chưa có tuyến active nào. Lệch thì trả `409 PRODUCTION_ROUTE_CHANGED`.
  - **`PUT /admin/production/jeweler-skills/:jewelerId`:** không gửi `expectedUpdatedAt` thì chỉ được tạo mới. Kỹ năng đã tồn tại thì trả `409 JEWELER_SKILL_CHANGED`. Có gửi thì chỉ ghi khi bản ghi còn đúng mốc đó.
  - **`revision` của ORDER-008/009 giờ tính cả lựa chọn đá,** nên giá trị cũ sẽ không còn khớp. Web phải đọc lại trước khi sửa. Lệch thì trả `409 VERSION_CONTENT_CHANGED:<revision>`.
- **`GET /admin/production/routes`:** thêm chế độ `?templateId=&routeCode=`, trả `{ routes }` gồm các tuyến ACTIVE. Chế độ `orderId` + `ringItemId` giữ nguyên. Trộn hai chế độ thì trả 400.
- **`GET /admin/orders/:orderId`:** mỗi nhẫn thêm `currentVersion { id, versionNo, status, revisionKind, submittedAt?, customerConfirmedAt? }` và `finalQuoteBlocker`. `finalQuoteBlocker` là null khi đủ điều kiện, ngược lại là một trong các mã `NO_CURRENT_VERSION`, `UNSUPPORTED_PERSONALIZATION_PACKAGE`, `VERSION_STATUS_NOT_READY`, `DESIGN_NOT_MANAGER_APPROVED`, `AWAITING_CUSTOMER_CONFIRMATION`.
- **R56, xem trước Final Quote:** Portal gửi lại `items[]` nguyên trạng khi tạo hoặc sửa quote. DTO chấp nhận trường `gemstone` rồi bỏ qua.
- **R57 và `RESOLVE_INCIDENT`:** lệnh nhận thêm `expectedScopeToken`. Danh sách kiện đã đổi thì trả `409 INCIDENT_SCOPE_CHANGED`.
- **`GET /admin/fulfillment/delivery-trips`:** mỗi kiện thêm `requeueEligibility { eligible, reason?, operationalReturnAt?, storeReceivedAt?, requiresNewDate }`.
- **Quyết định case khách không đến nhận:** nhận được đơn `DELIVERY` đang được Store giữ. Đơn giao chưa về Store trả `409 UNCLAIMED_CASE_NOT_STORE_HELD`.
- **Thanh toán phí dịch vụ:**
  - Khi thử lại mà PayOS xác nhận chưa từng tạo link, lần cũ bị đóng `FAILED` và tạo một link mới ngay trong request đó.
  - Khi chưa rõ trạng thái, giữ `PENDING` và trả 503.
  - R55 dùng để xem lại các lần thanh toán.

### Thay đổi ngày 09/12 (cuối ngày) · Cache API đọc catalog (release `main@4500c7f`, kế hoạch `docs/plans/archive/catalog-read-cache.md`)

- Không đổi route, request hay response (vẫn 331 thao tác).
- 11 GET catalog công khai đọc qua cache Redis riêng `memora-redis-cache`, TTL 10 phút:
  - `/catalog/templates`, `/catalog/templates/:templateId`
  - `.../3d-assets`, `.../configuration-options`, `.../variants`, `.../gemstone-slots`
  - `/catalog/materials`, `/catalog/gemstone-options`, `/catalog/resize-policies`
  - `/catalog/collections`, `/catalog/collections/:code`
- `inStock` vẫn tính mới mỗi lần gọi.
- Admin sửa catalog qua API thì lần đọc sau thấy ngay. Áp dụng cho mẫu, gallery, chất liệu, biến thể, đá, tương thích và chính sách nới cỡ.
- Sửa thẳng bằng SQL trên DB thì phải chờ tối đa 10 phút mới thấy.
- Cache lỗi thì Commerce đọc thẳng DB, API không trả lỗi.
- Cấu hình server cùng ngày:
  - `shareUrl` của link chia sẻ thiết kế dùng `https://memora.style/design/shared?code=…`. Trước đó mặc định là `https://memora.vn`.
  - URL ký của file cá nhân hoá (Operations) dùng `https://storage.memora.style`. Trước đó là `assets.memora.style`, domain này không có DNS.

### Thay đổi hợp đồng ngày 09/12 (khuya) · Kiểm tồn kho trước Production Lock (release `main@7054628`, kế hoạch `docs/plans/archive/lock-stock-check.md`)

- Trước khi tạo Lock (All-NONE sau P1, FP/SW sau P2 hoặc sau xác nhận), Commerce kiểm phôi và đá thường: lô trong kho trừ nhu cầu các đơn đã Lock chưa phân bổ vật tư (không tính đơn chưa trả tiền). Thiếu thì chưa Lock, đơn giữ trạng thái.
- Chi tiết đơn phía admin trả `attentionReason = STOCK_UNAVAILABLE` và `stockShortages [{ templateVariantId?, gemstoneOptionIds[] }]`; đơn chờ Lock sau xác nhận báo `blockedReason` mã `STOCK_UNAVAILABLE`.
- Đơn đã trả P1/P2 tự thử lại mỗi 30 phút trong 7 ngày; Manager thử ngay bằng R54. Không giữ hàng, phân bổ vẫn ở PRODU-012.

### Thay đổi hợp đồng ngày 09/12 (tối) · V1/V2 và tiền mặt (release `main@343bad6`, kế hoạch `docs/plans/archive/design-review-v1-v2.md`)

- Trạng thái version thêm `IN_REVIEW`, `WITHDRAWN`, `DISCARDED`; version có `revisionKind` (`INITIAL`, `CUSTOMER_EDIT`, `MANAGER_REQUESTED`), `submittedAt`, `customerConfirmedAt`, `parentVersionId`.
- Route mới: `POST /admin/design/reviews/:reviewId/start`, `POST` và `DELETE /orders/:orderId/items/:ringItemId/versions/draft`, `POST /orders/:orderId/items/:ringItemId/design-confirmation`. ORDER-008 trả `designEdit`.
- Đã gỡ: `POST /orders/:orderId/items/:ringItemId/change-requests`, `GET /admin/design/change-requests`, `POST /admin/design/change-requests/:changeRequestId/decide`.
- PERSO-022 nhận bản `IN_REVIEW`; Final Quote cần khách Confirm từng nhẫn FP/SW. Đơn đã qua giai đoạn thiết kế trước 09/12 được migration ghi sẵn Confirm.
- ORDER-009 nhận `gemstoneSelections` (đá thường cùng slot/nhóm) cho bản nháp.
- `POST /admin/orders/:orderId/payments/cash` trả `409 CASH_NOT_ALLOWED` cho mọi đơn.

### Thay đổi hợp đồng ngày 09/12 (release `main@88581ee`)

- **Tồn kho phôi và đá thường (luồng khách)** ([kế hoạch](../plans/archive/cart-stock-check.md)): số còn bán = lô `ACTIVE` (trong kho − đã giữ) − nhu cầu đơn đang mở chưa phân bổ vật tư; biến thể/đá chưa có lô coi là hết. DESIG-002 và DESIG-003 (khi đổi biến thể hoặc đá) trả `409 OUT_OF_STOCK:{"templateVariantId"?,"gemstoneOptionIds":[...]}`; `POST /cart/validate-checkout` thêm issue `OUT_OF_STOCK` (cặp nhẫn trừ dồn); ORDER-001 kiểm lại trong transaction, thiếu thì 409. Không giữ hàng. Thêm `inStock` (tùy chọn) ở biến thể (`GET /catalog/templates/:id/variants`, `configuration-options`), tùy chọn đá thường và từng item của `GET /cart`. Luồng nhân viên không đổi.
- **Đổi chất liệu item giỏ** (DESIG-003): body nhận `templateVariantId` (biến thể `ACTIVE` cùng mẫu). Đá/cỡ giữ lại hoặc gửi kèm không hợp với biến thể mới thì không lưu, trả `409 VARIANT_CHANGE_CONFLICT:{"templateVariantId","size":{"current","min","max"}?,"gemstoneSlots":[{"slotNumber","gemstoneOptionId"?,"reason":"NOT_COMPATIBLE"|"REQUIRED"}]?}`; biến thể không bán `404 TEMPLATE_VARIANT_NOT_AVAILABLE`, khác mẫu `400 TEMPLATE_VARIANT_NOT_IN_TEMPLATE`.
- **Quản trị sản xuất** (PRODU-004..010, 027, 028): `GET /admin/production/packages/:packageId`, `GET/POST /admin/production/laser-profiles`, `POST /admin/production/laser-profiles/:profileId/approve`, `POST /admin/production/routes` (tạo version `ACTIVE`, ngưng version cũ cùng mã), `GET /admin/production/dashboard`, `GET /admin/production/jeweler-skills`, `PUT /admin/production/jeweler-skills/:jewelerId` (upsert từng kỹ năng, `expectedUpdatedAt`). Lỗi: `LASER_PROFILE_NOT_DRAFT`, `LASER_PROFILE_CHANGED`, `LASER_PROFILE_CODE_CONFLICT`, `LASER_PROFILE_NOT_ACTIVE`, `PRODUCTION_ROUTE_INVALID`, `JEWELER_NOT_FOUND`, `JEWELER_SKILL_CHANGED`, `PRODUCTION_PACKAGE_NOT_FOUND`.
- **Đơn không đến nhận** (MF03 §5.1): xem dòng 27 của MF03-§5.1. Lỗi: `404 UNCLAIMED_CASE_NOT_FOUND`, `409 UNCLAIMED_CASE_NOT_OPEN`, `409 ORDER_FULLY_PAID`, `409 UNCLAIMED_REQUEST_ID_IN_USE`, `409 CANCELLATION_REQUEST_OPEN`. Gửi `requestId` để gửi lại an toàn.
- **SLA hậu mãi** (MF04 §5.3): `GET /admin/claims/:claimId/timeline` thêm `sla { milestones[], overdue, paused }`; `GET /admin/claims` nhận `slaOverdue=true` và trả `slaOverdue`. Lỗi: `SLA_MILESTONE_NOT_FOUND`, `SLA_ALREADY_PAUSED`, `SLA_NOT_PAUSED`, `SLA_MILESTONE_MET`, `HOLIDAY_EXISTS`, `HOLIDAY_NOT_FOUND`.
- **Báo giá hậu mãi** (SQ-01b): `previewToken` của R46 tính thêm credit đã trả, hoàn tiền, giao dịch đang chờ và trạng thái quote; khách trả tiền giữa lúc xem và lúc gửi thì `409 QUOTE_PREVIEW_CHANGED:<token>`.
- **Đá trên quote** (QUOTE-01): dòng `GEMSTONE` trả `gemstone { slotNumber?, slotNumbers?, gemstoneOptionId, optionName, certifiedGemstoneId?, certificateNumber? }`; `GET /orders/:orderId/items/:ringItemId/versions` trả đá theo slot kèm viên và chứng thư.
- **Quét thêm vân tay** (FP-03b): khóa theo phiên; yêu cầu đồng thời thứ hai nhận `ATTEMPT_PENDING`, gửi lại cùng `requestId` không phát thêm lệnh.
- **Tìm user** (IAM-01): `GET /admin/users?q=` (2–100 ký tự) khớp một phần email hoặc họ tên, lọc trước phân trang.
- **Giao nhận**: R52 tra phiên QR theo đơn (MF03-03), R53 manifest cho Store (MF03-01). D-3 vẫn chỉ là email nhắc (MF03-02), không có API xác nhận.

### Thay đổi hợp đồng ngày 08/12 · Customer Mobile (kế hoạch `docs/plans/archive/customer-mobile-handoff.md`)

- **Mảng rỗng:** Gateway nạp proto với `arrays: true`; mọi trường mảng rỗng trả `[]` thay vì thiếu trường (ví dụ `galleryImages`, `validationErrors`, `quotes`).
- `POST /catalog/configurations/validate` (CATAL-021): trả `201` cho cả hợp lệ và không hợp lệ, quyết định bằng `data.isValid`; Swagger đã sửa (trước ghi `200`/`422`).
- Bộ sưu tập (R48, R49): mã cố định `AURELIA`, `ROSERAIE`, `NOCTURNE`, `LUMIERE`; "đang bán" = biến thể, mẫu, chất liệu đều `ACTIVE`. Manager gán qua `PATCH /admin/catalog/variants/:variantId` với `collectionCodes` (mảng rỗng để xóa); biến thể trả `collectionCodes`.
- Ảnh và wavecode (PERSO-032/037, crop, accept, style, segment): đồng ý không còn `ACCEPTED` hoặc nguồn không còn gắn nhẫn thì `409` với `message: "CONSENT_REVOKED"`, không ký URL.
- Đăng nhập Google trên Android (R50, R51): `GET /auth/google?attemptId=` gắn lượt Mobile vào OAuth state; callback Mobile trả `302` về `${MOBILE_APP_LINK_BASE_URL}/auth/{attemptId}?code=` (mã dùng một lần, 60 giây) hoặc `?error=` (`ACCESS_DENIED`, `ACCOUNT_LOCKED`, `EMAIL_LINK_REQUIRED`…).
- **Redirect về scheme riêng** (09/12, release `main@8891509`, kế hoạch `docs/plans/archive/mobile-google-redirect-uri.md`):
  - R50 nhận `redirectUri` tùy chọn. App gửi `Linking.createURL('auth')`: Expo Go cho ra `exp://<IP>:8081/--/auth`, APK cho ra `memora://auth`.
  - Callback redirect về `{redirectUri}/{attemptId}?code=…` hoặc `?error=…`.
  - App mở `authorizationUrl` bằng `WebBrowser.openAuthSessionAsync(authorizationUrl, redirectUri)`, rồi gọi R51 với `attemptId`, `code`, `codeVerifier`.
  - `redirectUri` phải khớp env `MOBILE_REDIRECT_URIS`. Không khớp thì trả `400 MOBILE_REDIRECT_URI_NOT_ALLOWED`.
  - Không gửi `redirectUri` thì Gateway dùng `MOBILE_APP_LINK_BASE_URL`. Env này cũng không có thì trả `400 MOBILE_REDIRECT_URI_REQUIRED`. Exchange trả DTO phiên như đăng nhập Web và cookie `memora_refresh`, `memora_csrf`. Lỗi: `503` `message: "MOBILE_LOGIN_UNAVAILABLE"` khi chưa cấu hình App Link, `401` `message: "MOBILE_LOGIN_INVALID"` cho mã/verifier sai, hết hạn, đã dùng. Hiện chưa cấu hình `MOBILE_APP_LINK_BASE_URL` trên server nên các route này trả `503`.
- `GET /auth/google`: luôn gửi `prompt=select_account` (Web và Android), Google luôn hiện màn chọn tài khoản.

### Thay đổi hợp đồng ngày 08/12 · Review báo giá hậu mãi, vân tay, preview, sửa mẫu (kế hoạch `docs/plans/archive/fe-review-quotes-fingerprint.md`)

- Báo giá dịch vụ: xem trước qua R46 (dùng chung cách tính với lệnh ghi). `POST /admin/claims/:claimId/service-quotes` nhận `expectedPreviewToken`; bản tính đổi thì `409 QUOTE_PREVIEW_CHANGED:<token>`. Work Order của claim đang `IN_PROGRESS` thì REVISE và VOID trả `409 WORK_ORDER_IN_PROGRESS`. Swagger: R45 trả `data: { quotes: [...] }`; POST có schema `200` và các `409`.
- `GET /admin/claims/:claimId/timeline`: thêm `activeDecision` (`decisionEventId`, `decisionVersion`, `decisionCode`, `serviceCode`, `requestedSize`, `approvedAmount`, `decidedByUserId`, `decidedAt`).
- Thu vân tay: `next-attempt` và máy kết nối lại kiểm consent, đã rút thì hủy phiên và `409 CONSENT_REVOKED`; mẫu về sau khi rút bị từ chối. `POST /orders/:orderId/fingerprint/capture-sessions` và `POST /fingerprint/capture-sessions/:sessionId/next-attempt` nhận `requestId` (gửi lại không phát lệnh mới; khác dữ liệu `409 REQUEST_ID_IN_USE`). Phiên (PERSO-006, PERSO-043) có `pendingCommand { attemptNo, status: PUBLISHED hoặc SAMPLE_RECEIVED, issuedAt }`; quét thêm khi lượt trước chưa có mẫu `409 ATTEMPT_PENDING`.
- `GET/PUT /orders/:orderId/items/:ringItemId/placement`: thêm `preview { svgUrl (ký 300 giây), expiresInSeconds, ringItemVersionId, placementHash }` của hình đã lưu cho đúng phiên bản nhẫn; không có thì `previewUnavailableReason` (`CONSENT_REVOKED` hoặc `PREVIEW_NOT_READY`).
- `PATCH /admin/catalog/templates/:templateId`: nhận `expectedUpdatedAt`; mẫu đã đổi thì `409 TEMPLATE_CHANGED:<updatedAt>`.
- Thu vân tay theo cửa hàng: không áp dụng, hệ thống chỉ có một Store.

### Thay đổi hợp đồng từ 06/12 đến 07/12

**Bắt buộc (thiếu thì lỗi)**
- `POST /orders`: `sourcePlanMode` (`SHARED` hoặc `SEPARATE`) khi đơn có hai nhẫn cùng gói FP/SW, thiếu thì 400; `expectedTotal` khi gửi `confirmFinalQuote: true`.
- `POST /admin/claims/:claimId/decisions`: `expectedEvidenceRevision` cho mọi quyết định, kể cả `CONFIRM_PROPOSAL`.
- `PATCH /orders/:orderId/items/:ringItemId/versions/current`: bỏ `gemstoneSelections` (gửi lên bị 400); đổi đá sau khi đặt đơn đi qua yêu cầu đổi thiết kế.
- `POST /admin/pricing/rules`: `ruleType` chỉ nhận `RESIZE_FEE`, `DELIVERY_FEE`, `CANCELLATION_FEE`, `REDELIVERY_FEE`; `RESIZE_FEE` dùng `config` với `base_fee`, `fee_per_unit_delta`, kèm `templateVariantId` và `resizeDirection` (`UP` hoặc `DOWN`).
- Báo giá cuối: `deliveryAmount` bằng 0 hoặc bỏ trống.
- `GET /inventory/certified-gemstones/availability`: `limit` tối đa 100. `GET /admin/production/work-orders`: bỏ query `activeAssignmentId`.

**Hành vi đổi**
- `GET /orders/:orderId/production-lock` trả 200 `NOT_LOCKED` (kèm `blockedReason`, `blockedCode`) khi đơn đã xác nhận mà chưa khoá; các trường hợp khác vẫn 404.
- Quét kiện `STAFF_RECEIVE` trả `READY_FOR_PICKUP`; `START_TRIP` trả 409 nếu chưa quét đủ kiện.
- Từ chối hồ sơ hậu mãi khi Store đang giữ nhẫn: hồ sơ sang `READY_FOR_RETURN`, đóng `CLOSED` (`REJECTED_AFTER_HANDBACK`) sau khi trả nhẫn.
- Yêu cầu sửa thiết kế có thêm trạng thái `APPROVING`.
- Phát hành mẫu cần biến thể đang bán và file 3D truy cập được (409 `TEMPLATE_ASSET_UNAVAILABLE`); mẫu `ARCHIVED` không phát hành lại.
- Gỡ ADMIN cuối cùng: 409 `LAST_ACTIVE_ADMIN`; thêm 403 `ADMIN_ROLE_REQUIRED`, `CUSTOMER_ROLE_NOT_MANUAL`, `CANNOT_REVOKE_OWN_ROLE`.

**Trường tùy chọn mới**
- `requestId` (id bản ghi tạo ra bằng `requestId`): `POST /orders`, báo giá nháp, 3 API nhập kho, điều chỉnh kho, tạo Work Order, thu tiền mặt.
- `expected*` (lệch thì 409 kèm giá trị hiện tại): `expectedDrafts`, `expectedRevision` (báo giá), `expectedAmountDue`, `expectedQuantity`, `expectedUpdatedAt` (biến thể, chính sách chỉnh size), `expectedVersionId`, `expectedPlacementHash`, `expectedRedeliveryId` (UUID hoặc `none`), `expectedRouteVersion`, `expectedAssignmentId`, `expectedStatus`.
- `wardCode` khi tạo đơn và đổi địa chỉ (`district` không dùng nữa, vẫn nhận); `actualRecipientName`, `actualRecipientRelation` khi hoàn tất giao nhà.

**Trường mới trong kết quả**
- Báo giá: `revision`, `rejectionReason`, `rejectedAt`; báo giá dịch vụ: `paidAmount`, `carriedOverAmount`, `amountDue`, `pendingRefundAmount`.
- Giao nhận: `stops[].windowResponse`, `preview.unplanned[]`, `preview.computedAt`, `failedAt`, `returnedAt`, `returnReceiptId`, `deliveryProof`, `commandDelivered` (quét lượt tiếp).
- Khác: `currentProposal` (timeline hồ sơ), `variants[]` (chi tiết mẫu quản trị), `color`, `purityPercent` (chất liệu), `activationState` (thẻ Memory).
- Đặt đơn All-NONE: `finalQuoteId`, `finalConfirmationId`, `finalQuoteStatus`, `finalQuoteReason`; `validate-checkout` thêm `priceLines[]`, `deliveryAmount`, `finalTotal`, `autoFinalQuoteEligible`.

**Mã lỗi mới**
- 409: `PRICE_CHANGED`, `REQUEST_ID_IN_USE`, `DRAFT_CHANGED`, `QUOTE_REVISION_CHANGED`, `AMOUNT_DUE_CHANGED`, `VERSION_CHANGED`, `QUANTITY_CHANGED`, `VARIANT_CHANGED`, `PLACEMENT_CHANGED`, `ROUTE_CHANGED`, `REDELIVERY_CHANGED`, `ASSIGNMENT_CHANGED`, `STATUS_CHANGED`, `PRICE_VERSION_ALREADY_REVIEWED`, `CLAIM_EVIDENCE_CHANGED`, `CONSENT_NOT_ACCEPTED`, `WINDOW_RESPONSE_CLOSED`, `DELIVERY_WINDOW_NOT_SENT`, `DELIVERY_POINT_OFF_ROAD`, `DELIVERY_POINT_TOO_FAR`, `DELIVERY_WARD_NOT_SERVED`, `CASH_NOT_ALLOWED`, `PAYOS_PAYMENT_PENDING`.
- 400 `DELIVERY_IS_FREE`; 503 `ADDRESS_LOOKUP_UNAVAILABLE` (tra địa chỉ lỗi, khách chọn phường và gõ tay).

### Trường bắt buộc theo API

Sinh từ DTO trong code Gateway (06/12); phần đổi hợp đồng từ 07/12 đến 09/12 cập nhật tay theo các mục trên. Chỉ liệt kê route có trường hoặc header đặc biệt.

| Method | Route | Chống ghi đè | Chống gửi trùng | Upload | Header riêng | no-store |
| --- | --- | --- | --- | --- | --- | --- |
| PUT | `/admin/catalog/resize-policies` | `expectedUpdatedAt` | — | — | — | — |
| PATCH | `/admin/catalog/variants/:variantId` | `expectedUpdatedAt` | — | — | — | — |
| POST | `/admin/claims` | — | `requestId` | — | — | — |
| POST | `/admin/claims/:claimId/close` | `expectedDecisionVersion` | `requestId` | — | — | — |
| POST | `/admin/claims/:claimId/custody-events` | `expectedCustodyEventId` | — | — | — | — |
| POST | `/admin/claims/:claimId/decisions` | `expectedDecisionVersion`, `expectedEvidenceRevision` | `requestId` | — | — | — |
| GET | `/admin/claims/:claimId/eligibility` | — | — | — | — | có |
| POST | `/admin/claims/:claimId/evidence/uploads` | — | `requestId` | — | — | có |
| POST | `/admin/claims/:claimId/handback-sessions` | — | `requestId` | — | — | — |
| POST | `/admin/claims/:claimId/intake` | — | — | `uploadIds` | — | — |
| POST | `/admin/claims/:claimId/qc` | — | `requestId` | `evidenceIds` | — | — |
| POST | `/admin/claims/:claimId/refund-authorization` | — | `requestId` | — | — | — |
| POST | `/admin/claims/:claimId/service-quotes` | `expectedQuoteId` | `requestId` | — | — | — |
| GET | `/admin/claims/:claimId/timeline` | — | — | — | — | có |
| POST | `/admin/claims/:claimId/triage` | `expectedEvidenceRevision` | — | — | — | — |
| POST | `/admin/claims/:claimId/work-orders` | — | `requestId` | — | — | — |
| GET | `/admin/design/reviews/:reviewId` | — | — | — | — | có |
| POST | `/admin/design/reviews/:reviewId/decide` | `expectedRingItemVersionId` | — | — | — | — |
| POST | `/admin/design/reviews/:reviewId/start` | `expectedRingItemVersionId` | — | — | — | — |
| POST | `/admin/fulfillment/deliveries/:deliveryId/redeliver` | — | `requestId` | — | — | — |
| POST | `/admin/fulfillment/delivery-trips` | `expectedRevision` | `requestId` | — | — | — |
| POST | `/admin/fulfillment/delivery-trips/:tripId/actions` | `expectedRevision` | `requestId` | — | — | — |
| POST | `/admin/fulfillment/handover-sessions` | `expectedSessionId` | — | — | — | — |
| POST | `/admin/inventory/adjustments` | `expectedQuantity` | `requestId` | — | — | — |
| POST | `/admin/inventory/allocations/:allocationId/extend-reservation` | `expectedExpiresAt` | — | — | — | — |
| POST | `/admin/inventory/certified-gemstones` | — | `requestId` | — | — | — |
| POST | `/admin/inventory/gemstone-batches/receipts` | — | `requestId` | — | — | — |
| POST | `/admin/inventory/ring-blanks/receipts` | — | `requestId` | — | — | — |
| POST | `/admin/knowledge/documents` | — | — | — | — | có |
| GET | `/admin/knowledge/documents/:documentId` | — | — | — | — | có |
| POST | `/admin/knowledge/documents/uploads` | — | — | — | — | có |
| POST | `/admin/orders/:orderId/delivery-change-requests/:requestId/decision` | `expectedAppointmentId` | — | — | — | — |
| POST | `/admin/orders/:orderId/delivery-follow-ups` | — | `requestId` | — | — | — |
| POST | `/admin/orders/:orderId/payments/cash` | — | `requestId` | — | — | — |
| PUT | `/admin/orders/:orderId/pickup-appointment` | `expectedAppointmentId` | — | — | — | — |
| POST | `/admin/orders/:orderId/quotes` | — | `requestId` | — | — | — |
| PATCH | `/admin/orders/:orderId/quotes/:quoteId` | `expectedRevision` | — | — | — | — |
| POST | `/admin/orders/:orderId/quotes/:quoteId/publish` | `expectedRevision` | — | — | — | — |
| POST | `/admin/orders/:orderId/unclaimed-case/decision` | — | `requestId` | — | — | — |
| POST | `/admin/payments/:refundTransactionId/confirm-settlement` | `expectedEvidenceRequestId` | — | — | — | — |
| POST | `/admin/payments/:refundTransactionId/settlement-evidence` | — | `requestId` | — | — | — |
| GET | `/admin/production/attempts/:attemptId/qc` | — | — | — | — | có |
| POST | `/admin/production/attempts/:attemptId/qc` | — | — | `evidenceIds` | — | — |
| POST | `/admin/production/attempts/:attemptId/qc/evidence/uploads` | — | — | — | — | có |
| POST | `/admin/production/exceptions/:exceptionId/resolve` | — | `requestId` | — | — | — |
| PUT | `/admin/production/jeweler-skills/:jewelerId` | `expectedUpdatedAt` | — | — | — | — |
| POST | `/admin/production/laser-profiles/:profileId/approve` | `expectedUpdatedAt` | — | — | — | — |
| POST | `/admin/production/work-orders` | `expectedRouteVersion` | `requestId` | — | — | — |
| POST | `/admin/production/work-orders/:workOrderId/assignments` | `expectedAssignment` | — | — | — | — |
| DELETE | `/admin/users/:userId/roles/:roleCode` | — | — | — | — | — |
| PATCH | `/admin/users/:userId/status` | `expectedStatus` | — | — | — | — |
| POST | `/admin/users` | — | — | — | — | có |
| POST | `/admin/users/:userId/password/reset` | — | — | — | — | có |
| POST | `/ai/conversations/claim-guest` | — | — | — | `x-guest-session` | — |
| GET | `/cart` | — | — | — | — | — |
| POST | `/cart/abandon` | `expectedCartId` | — | — | — | — |
| POST | `/cart/claim-guest` | — | — | — | `x-guest-session` | — |
| POST | `/cart/items` | — | — | — | — | — |
| DELETE | `/cart/items/:draftId` | — | — | — | — | — |
| PATCH | `/cart/items/:draftId` | — | — | — | — | — |
| POST | `/cart/validate-checkout` | — | — | — | — | — |
| POST | `/claims` | — | `requestId` | — | — | — |
| GET | `/claims/:claimId` | — | — | — | — | có |
| POST | `/claims/:claimId/cancel` | — | `requestId` | — | — | — |
| POST | `/claims/:claimId/evidence` | — | `requestId` | `uploadIds` | — | — |
| POST | `/claims/:claimId/evidence/uploads` | — | `requestId` | — | — | có |
| GET | `/claims/:claimId/handback-session` | — | — | — | — | có |
| GET | `/claims/:claimId/maintenance-eligibility` | — | — | — | — | có |
| POST | `/claims/:claimId/payments` | `expectedQuoteId`, `expectedAmountDue` | — | — | — | — |
| GET | `/claims/:claimId/quotes` | — | — | — | — | — |
| POST | `/claims/:claimId/quotes/:quoteId/accept` | — | — | — | — | — |
| POST | `/claims/:claimId/quotes/:quoteId/decline` | — | — | — | — | — |
| GET | `/design/drafts/:draftId` | — | — | — | — | — |
| POST | `/design/drafts/:draftId/duplicate` | — | — | — | `idempotency-key` | — |
| POST | `/design/drafts/design-code/preview` | — | — | — | — | — |
| POST | `/design/drafts/design-code/redeem` | — | — | — | — | — |
| GET | `/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image` | — | — | — | — | có |
| POST | `/fulfillment/deliveries/:deliveryId/complete` | — | `requestId` | — | — | — |
| POST | `/fulfillment/deliveries/:deliveryId/dispatch` | `expectedRevision` | `requestId` | — | — | — |
| POST | `/fulfillment/deliveries/:deliveryId/failed` | — | `requestId` | — | — | — |
| POST | `/fulfillment/deliveries/:deliveryId/recipient-verify` | — | `requestId` | — | — | có |
| GET | `/fulfillment/deliveries/assigned` | — | — | — | — | có |
| POST | `/fulfillment/delivery-trips/:tripId/actions` | `expectedRevision` | `requestId` | — | — | — |
| GET | `/fulfillment/handover-sessions/:sessionId` | — | — | — | — | có |
| POST | `/fulfillment/handover-sessions/:sessionId/complete` | — | — | — | — | — |
| POST | `/guest/phone/verify` | — | — | — | `x-guest-session` | — |
| GET | `/memory/access/:accessSessionId` | — | — | — | `x-memory-unlock` | có |
| POST | `/memory/access/:accessSessionId/unlock` | — | — | — | — | có |
| GET | `/memory/cards/:cardId/contents` | — | — | — | `x-memory-unlock` | có |
| PUT | `/memory/cards/:cardId/contents` | `expectedRevision` | — | — | — | — |
| POST | `/memory/cards/:cardId/contents/unlock` | — | — | — | — | có |
| POST | `/memory/cards/:cardId/pin/reset` | — | — | — | — | có |
| POST | `/memory/cards/:cardId/pin/reset/challenge` | — | — | — | — | có |
| POST | `/memory/invitations/challenge` | — | — | — | — | có |
| POST | `/memory/invitations/redeem` | — | — | — | — | có |
| GET | `/notifications` | — | — | — | — | có |
| POST | `/orders` | `expectedDrafts`, `expectedTotal` (khi `confirmFinalQuote`) | `requestId` | — | — | — |
| POST | `/orders/:orderId/cancel` | — | — | — | — | — |
| PUT | `/orders/:orderId/delivery-appointment` | `expectedAppointmentId`, `expectedRedeliveryId` | `requestId` | — | — | — |
| POST | `/orders/:orderId/delivery-appointment/change-requests` | `expectedAppointmentId` | `requestId` | — | — | — |
| POST | `/orders/:orderId/delivery-appointment/window-response` | — | `requestId` | — | — | — |
| POST | `/orders/:orderId/final-confirmations` | `quoteId (bắt buộc)` | — | — | — | — |
| POST | `/orders/:orderId/handover/qr-reissue` | `expectedSessionId` | `requestId` | — | — | có |
| POST | `/orders/:orderId/handover/qr-reissue/challenge` | `expectedSessionId` | — | — | — | có |
| GET | `/orders/:orderId/invoice` | — | — | — | — | có |
| POST | `/orders/:orderId/items/:ringItemId/design-confirmation` | `expectedVersionId` | — | — | — | — |
| PUT | `/orders/:orderId/items/:ringItemId/placement` | `expectedVersionId` | — | — | — | — |
| POST | `/orders/:orderId/items/:ringItemId/submit-review` | `expectedPlacementHash` | — | — | — | — |
| PATCH | `/orders/:orderId/items/:ringItemId/versions/current` | `expectedVersionId` | — | — | — | — |
| POST | `/orders/:orderId/items/:ringItemId/versions/draft` | `expectedVersionId` | — | — | — | — |
| DELETE | `/orders/:orderId/items/:ringItemId/versions/draft` | `expectedDraftVersionId` (query) | — | — | — | — |
| POST | `/orders/:orderId/payments` | `expectedQuoteId`, `expectedAmountDue` | — | — | — | — |
| GET | `/orders/:orderId/payments/:transactionId/receipt` | — | — | — | — | có |
| PUT | `/orders/:orderId/pickup-appointment` | `expectedAppointmentId` | — | — | — | — |
| GET | `/orders/:orderId/production-lock` | — | — | — | — | — |
| POST | `/orders/:orderId/soundwave/uploads/initiate` | — | — | — | — | có |
| GET | `/personalization-sources/:sourceId/artwork` | — | — | — | — | có |
| POST | `/personalization-sources/:sourceId/artwork/accept` | — | — | — | — | có |
| POST | `/personalization-sources/:sourceId/artwork/crops` | — | — | — | — | có |
| POST | `/personalization-sources/:sourceId/segment` | — | — | — | — | có |
| GET | `/personalization-sources/:sourceId/wavecode` | — | — | — | — | có |
| POST | `/personalization-sources/:sourceId/wavecode/accept` | — | — | — | — | có |
| POST | `/personalization-sources/:sourceId/wavecode/style` | — | — | — | — | có |
| GET | `/production/work-orders/:workOrderId` | — | — | — | — | có |
| POST | `/production/work-orders/:workOrderId/exceptions` | — | `requestId` | — | — | — |
| POST | `/production/work-orders/:workOrderId/laser/authorize` | — | — | — | — | có |

## Contract giữa các service

| Bên gọi → bên nhận | RPC hoặc kênh | Dùng cho | Nhánh |
| --- | --- | --- | --- |
| Operations → Commerce | `GetOrderPersonalizationContext` | PERSO-001..003, 005, 009..011, 020, 041..043 | ✅ dev |
| Operations → Commerce | `GetTemplateEngravingSpec` | PERSO-015..017 | ✅ dev |
| Operations → Commerce | `ListRingItemVersions`, `ApplyRingItemReviewTransition` | PERSO-015, 016, 018, 019 (lưu vị trí khắc, khách duyệt, gửi duyệt) | ✅ dev |
| Operations → Commerce | `CreateRingItemVersionFromCurrent` | PERSO-016 khi lưu bản `CHANGES_REQUESTED` (`revisionKind = MANAGER_REQUESTED`) | ✅ dev |
| Operations → Commerce | `ApplyRingItemReviewTransition` | PERSO-022 Manager quyết định, PERSO-022A Start Review (`START_REVIEW`, cập nhật có điều kiện để loại trừ khách rút bản) | ✅ dev |
| Experience → Commerce | `ListMaterials`, `ListGemstoneOptions`, `SearchTemplatesForAdvice` | AI-002 | ✅ dev |
| Gateway → Experience | `ProvisionMemoryCard`, `GetCardByRingItemId` | ORDER-001, ORDER-007 | ✅ dev |
| Commerce → Operations | `CreateProductionLock` | PRODU-002 sau khi đủ điều kiện thanh toán; đơn All-NONE sau khi khách xác nhận Final Quote ở checkout | ✅ dev |
| Operations → Commerce | `GetOrderProductionContext`, `MarkOrderProductionStarted`, `MarkOrderReadyForHandover` | PRODU-012, 017, 023 | ✅ dev |
| Commerce → Operations | `GetWorkOrderStartProof`, `GetOrderFinalQcProof` | Commerce kiểm tra lại khi Operations báo bắt đầu sản xuất, QC đạt | ✅ dev |
| Operations → Commerce | `AllocateProductionMaterials`, `ConsumeProductionMaterials`, `WriteOffProductionMaterials` | PRODU-012, 019, 024 | ✅ dev |
| Operations → IAM | `GetUserAuthorization` | PRODU-012, 016 (thợ), FULFI-008 (nhân viên giao) | ✅ dev |
| Operations → Commerce | `GetPickupOrderContext`, `GetOrderDeliveryContext`, `CompleteOrderAfterHandover` | FULFI-001, 004, 006 | ✅ dev |
| Commerce → Operations | `GetFullOrderHandoverForRingItem` | Commerce kiểm tra bàn giao trước khi hoàn tất đơn | ✅ dev |
| Experience → Operations, Experience → Commerce | `GetFullOrderHandoverForRingItem`, `GetOrderById` | MEMOR-003 | ✅ dev |
| Commerce → Operations | `AuthorizeClaimQuoteAccess` | ORDER-024..026 | ✅ dev |
| Commerce → Operations | `GetReturnReceiptForRefund` | ORDER-023 (hoàn tiền trả hàng) | ✅ dev |
| Operations → Commerce | ngữ cảnh đơn cho yêu cầu hậu mãi | AFTER-001 | ✅ dev |
| Operations ← Commerce | dòng gói bảo dưỡng trong báo giá cuối | Kích hoạt gói sau bàn giao (MF03-S09) | ✅ dev |
| Operations (after-sales → production) | lệnh sản xuất gắn yêu cầu | AFTER-010 | ✅ dev |
| Experience → Commerce | `GetMemoryContentEligibility`: nhẫn FP/SW bật Memory và P1 trước khi sửa nội dung | MEMOR-008, 009 (chốt 2026-12-04) | ✅ dev |
| Operations → Experience | tự kích hoạt thẻ Memory sau bàn giao | MF03-S09 | ✅ dev |
| Commerce → Operations | dừng lệnh sản xuất khi Manager duyệt huỷ sau khoá | MF02-AF15 | ✅ dev |
| Operations → Commerce | tạo báo giá dịch vụ, báo khách từ chối | MF04-S04 | ✅ dev |
| Các service → Experience | `EnqueueNotification` (gửi email) | MF03 nhắc nhận hàng, hoá đơn; MF04 | ✅ dev (QC đạt, hoá đơn, nhắc nhận hàng, nhắc Claim) |
| Operations → Python worker | HTTP, qua BullMQ | PERSO-008, 010, 013, 035, 038, 040 | ✅ dev |
| Experience → LightRAG | HTTP `/v1/analyze`, `/v1/query`, `/v1/documents/index` | AI-002, KNOW-002, 005..007 | ✅ dev |
| Commerce ↔ PayOS | link thanh toán, webhook, đối soát | ORDER-016, 019, 020, 026 | ✅ dev |
| ESP32 → Operations | MQTT | PERSO-007 | ✅ dev |
| Gateway → Operations | `DeliveryAreaService`: `ListDeliveryWards`, `SuggestDeliveryAddresses`, `GetDeliveryPlace`, `ReverseDeliveryAddress` | R29..R32 (địa chỉ giao, vùng giao) | ✅ dev |
| Operations → VietMap | HTTP `autocomplete/v4`, `place/v4`, `reverse/v4` (key chỉ ở server, chỉ dùng cho học tập) | R30..R32 | ✅ dev |
| Operations → OSRM | HTTP `table/v1/driving` | Kiểm vùng giao (≤ 30 km đường bộ, ≤ 500 m tới đường), xếp tuyến D-2, ETA | ✅ dev |
| Operations → Commerce | `CancelUnclaimedOrder` | Hủy đơn không đến nhận (MF03 §5.1), dùng chung đường duyệt hủy sau Lock | ✅ dev |
| Operations → Commerce | `ListMaterials`, `GetAdminTemplateById`, `ListTemplateVariants` | PRODU-006 (vật liệu của laser profile), PRODU-009 (mẫu và biến thể của route) | ✅ dev |
| Operations → IAM | `GetUserById` | Email Claim Owner khi SLA quá hạn (MF04 §5.3) | ✅ dev |
| Operations → Commerce | `GetClaimFinanceStatus` | Mốc SLA báo giá dịch vụ (MF04 §5.3) | ✅ dev |
| Operations → Commerce | `GetOrderProductionContext` | R53 manifest cho Store (mẫu, chất liệu, cỡ của nhẫn trong kiện) | ✅ dev |


## Tiến độ đã có trên DuyPQ

_Lịch sử: nhánh `DuyPQ` đã hợp nhất vào `dev` và đã release `main@35acbb9`. Trạng thái hiện tại xem bảng theo từng bước ở trên._

Mốc đối chiếu `DuyPQ@ea2993a` và `dev@bba9608`. Các dòng **🟡 DuyPQ** có code trên nhánh DuyPQ. Bản hợp nhất đã kiểm thử local và còn chờ nghiệm thu staging. Các mục **✅ dev** giữ trạng thái trên dev. Kết quả local từng nhánh được ghi trong [plan tổng](../plans/archive/mf01-mf03-completion.md) và lịch sử commit của `DuyPQ`.

| Flow | Tiến độ trên DuyPQ | Việc còn mở |
| --- | --- | --- |
| MF01 | Giỏ duy nhất, checkout đúng giỏ, nhân bản theo khóa, gộp giỏ guest, Design Code, estimate/option theo slot và timeline có nguồn. `b75365c`, `ab9eb99`. | Nghiệm thu Web/Mobile và dọn mẫu QA trên production. |
| MF02 | Kiểm notice version, xử lý báo giá cũ khi đổi thiết kế, kiểm giá Final Quote, P2 → Lock cho FP/SW, đọc Lock, route/thợ, cấp vật tư, QC và gia hạn đá. `75d11ab`, `349e460`, `b75365c`, `8a4db7f`. | Nghiệm thu cấu hình và kho ảnh thật. |
| MF03 | Nhận tại Store cho FP/SW và guest với lịch, QR và retry theo proof. Hủy sau Lock có yêu cầu và quyết định riêng. Ghi bảo hành và cấp gói từ proof bàn giao Store. `528b9e1`, `174dbba`. | Hoàn tiền hủy đơn theo 1A đã nối chung đường chứng từ. Giao nhà và các thông báo giao nhà thuộc Phase 6. |
| MF04 | DuyPQ có duyệt dùng gói hoặc trả phí, Service Quote, PayOS, nhận và giữ nhẫn, Work Order, QC, trả QR, đóng, nhắc và hoàn tiền có chứng từ. `ea2993a`. | Đã giữ luồng tiếp nhận mới của dev. ORDER-026 đã kiểm phiên bản và trả tiền còn thiếu. Làm lại nhẫn có đá chứng nhận dùng quy trình 2A. Còn nghiệm thu staging và áp grant IAM, seed giá dịch vụ. |

### Phase 4–5 · Phần hoàn thiện trên DuyPQ

| API | Tiến độ hiện tại |
| --- | --- |
| `ORDER-026 POST /claims/:claimId/payments` | Request nhận `expectedQuoteId`. Trả 409 khi quote đã đổi, response trả `amountDue` theo phần còn thiếu. |
| `POST /admin/payments/:refundTransactionId/settlement-evidence` và `/confirm-settlement` | 1A áp dụng cả cho yêu cầu hủy sau Production Lock. Staff nộp chứng từ, Manager khác người nộp xác nhận. Sau khi xác nhận đủ tiền, Commerce kết thúc đơn và yêu cầu hủy. |
| `AFTER-006`, `AFTER-008`, `PRODU-012` | 2A ghi chứng từ đồng ý khi thay mã chứng thư, duyệt đúng phiên bản qua hai Manager, rồi cấp đúng đá cho Work Order. Timeline duyệt hậu mãi có URL chứng từ riêng tư. Giữ dấu vết viên gốc và viên mới. |

Kiểm thử PostgreSQL tạm đã xác nhận báo giá cũ bị chặn, đóng đơn sau khi xác nhận hoàn tiền, và cả hai nhánh dùng lại/thay đá qua Work Order, QC, bàn giao QR. Triển khai dùng route, RPC và schema hiện có. Hợp đồng mới cần đồng bộ với Web/Mobile khi nghiệm thu staging.

## Còn thiếu hoặc chờ nghiệm thu (09/12, sau release `main@84235d6`)

**Lỗi luồng chính đang sửa (09/12):**

- **Đơn có nhẫn FP/SW không ghi được Final QC: đã sửa, release `main@42c96a3`.** Operations `getLockedOrder` chỉ nhận đơn All-NONE, nên đơn FP/SW không lên `READY_FOR_HANDOVER` và không bàn giao được. Bước nhận tại Store và hoàn tất đơn đã mở cho FP/SW từ ngày 05–06/12, nhưng bỏ sót Final QC.
  - Bản sửa: mục kiểm `engraving`; lỗi khắc chỉ làm mới, khắc lại từ artwork đã khoá; cho phép huỷ nhẫn FP/SW; mở đường FAIL cho cả đơn giao hàng; đơn có cả nhẫn NONE lẫn FP/SW thì xét từng nhẫn. Hợp đồng: mục "Final QC cho nhẫn FP/SW" ở phần thay đổi ngày 09/12 (khuya).
  - Kế hoạch: `docs/plans/archive/final-qc-fp-sw.md`.
  - Còn lại: QC claim chưa kiểm khắc; chưa chạy E2E với DB.

**Chưa có API** (các dòng ❌ trong bảng theo bước):

- Không còn. MF03-BR36 (ảnh nhận diện AR) đã có trên `dev` ngày 09/12: BE tự sinh ảnh từ artwork đã khoá của nhẫn bằng worker 1.1.0. Kế hoạch ở `docs/plans/archive/personalization-ar-scannability.md`; chưa release và chưa bật.

**BE còn có thể làm** (chưa có dòng ❌ riêng trong bảng):

- Job tự thử lại Lock cho đơn FP/SW chờ Lock sau xác nhận khi thiếu hàng (hiện chỉ có R54).
- Hạn mức sửa cho nhẫn NONE: Product chưa chốt.
- Kế hoạch kiểm thử tự động 80 API Commerce (`docs/plans/archive/commerce-80-api-automation-test.md`): chưa duyệt.
- Link trong email gửi Manager sai đường dẫn. Áp dụng cho email `UNCLAIMED_MANAGER_REVIEW` và email chuyển cấp SLA. Link ghép `/admin/orders/…` vào domain web khách (`EXPERIENCE_NOTIFICATION_WEB_BASE_URL`), mà route này không có trên web lẫn Portal. Cần trỏ sang route Portal.

**FE/Portal cần cập nhật theo release `main@343bad6` và `main@7054628`** (thay đổi phá vỡ, xem các khối "Thay đổi hợp đồng ngày 09/12"):

- Gỡ PERSO-023/024/025 (ticket yêu cầu sửa); khách mở bản sửa bằng `POST /orders/:orderId/items/:ringItemId/versions/draft`, bỏ nháp bằng `DELETE .../versions/draft`.
- Final Quote chỉ tạo được khi khách đã Confirm từng nhẫn FP/SW (`POST .../design-confirmation`); Customer Web/Mobile cần nút Confirm và hiện nút theo `designEdit` của ORDER-008.
- Portal Manager thêm nút Start Review (`POST /admin/design/reviews/:reviewId/start`) và hiển thị `versionStatus`/`versionNo`/`revisionKind` trong hàng đợi.
- Store không còn thu tiền mặt (`409 CASH_NOT_ALLOWED`); mọi khoản qua PayOS.
- Portal Manager hiển thị `attentionReason = STOCK_UNAVAILABLE` cùng `stockShortages` ở chi tiết đơn và nút thử lại Lock (R54 `POST /admin/orders/:orderId/production-lock/retry`).
- **Theo bản rà FE `7054628`** (release `main@84235d6`):
  - Gửi `expectedActiveRouteId` khi thay tuyến sản xuất.
  - Gửi `expectedUpdatedAt` khi sửa kỹ năng thợ.
  - Đọc lại `revision` trước khi sửa bản nháp.
  - Dùng R56 để lập Final Quote, R57 và `expectedScopeToken` để xử lý sự cố chuyến, `requeueEligibility` để lập lịch lại, R55 cho thanh toán phí dịch vụ.
  - Phản hồi từng mục nằm trong file `Downloads/fix/BE_REVIEW_OPEN_7054628_2026-12-09.md`, ở hai cột mới và mục 4.
- File phản hồi FE: `Downloads/fix/BE_HANDOFF_OPEN_2026-12-09.md` (cột "Đã xử lý (09/12)", "BE xử lý thế nào" và mục 5 "Phản hồi BE" tổng hợp ba bản release, thay đổi phá vỡ, hợp đồng mới).

**Đã có API, chờ nghiệm thu bằng thao tác thật:**

- **MF03**: ngoại lệ hư hỏng hoặc thiếu nhẫn trước bàn giao (MF03-AF15, BR20), 🟡 trong bảng.
- **MF04**: ORDER-026, phần kiểm phiên bản và số tiền còn thiếu (ghi chú 🟡 DuyPQ trong ô Nhánh); khôi phục link PayOS bị mất đã sửa ở FE_RES đợt A.
- **Thanh toán All-NONE P1/P3 qua PayOS** (FE_RES đợt B): chưa chạy với giao dịch PayOS thật, webhook thật và job hết hạn P1 trên dữ liệu thật.
- **Báo giá hậu mãi** (SQ-01..04): xem trước, phát hành, sửa, chặn khi Work Order đang làm trên một claim thật.
- **Thu vân tay** (FP-02, FP-03): rút consent giữa phiên, gửi lại `requestId`, `ATTEMPT_PENDING` với máy quét thật. `pendingCommand.status = DELIVERED` chưa dùng vì máy chưa gửi xác nhận nhận lệnh.
- **Preview hình khắc** (PV-01) trên đơn có placement thật.
- **V1/V2** (release `main@343bad6`): mở/bỏ nháp, rút bản đang chờ, Start Review tranh chấp với khách rút bản, lặp vòng Request Changes, Confirm trước Final Quote, đổi đá thường trong nháp; migration `20261209100000_ring_item_design_revisions` đã chạy trên server.
- **Kiểm tồn kho trước Lock** (release `main@7054628`): đơn thiếu phôi/đá lúc Lock (All-NONE sau P1, FP/SW sau P2), hai đơn đã trả tranh lô cuối, tự thử lại 30 phút, R54 sau khi nhập kho.
- **Cache catalog** (release `main@4500c7f`): đã kiểm trên server. Commerce log `Cache Redis connected namespace=catalog db=0`; gọi catalog lặp lại thì `keyspace_hits` tăng. Còn hai việc phải kiểm bằng thao tác thật: admin sửa mẫu hoặc biến thể thì khách thấy ngay; tắt `memora-redis-cache` thì catalog vẫn trả bình thường.
- **Bản rà FE `7054628`** (release `main@84235d6`):
  - Hai Manager cùng sửa một kỹ năng thợ, và cùng thay một tuyến.
  - Hai tab cùng đổi đá cho một slot.
  - R56 khớp với lệnh tạo quote, trên đơn có đá thường đổi ở V2 và viên kiểm định.
  - R57 trên sự cố một kiện và sự cố cấp chuyến.
  - `requeueEligibility` cho kiện hoàn vì lỗi vận hành và kiện giao hụt do khách.
  - **Mã `101` của PayOS** ("link không tồn tại") phải thử trên sandbox. Nếu sai mã, BE coi là "chưa rõ" và trả 503, không tạo link trùng.
- **Release chiều 09/12** (`main@88581ee`): luồng PRODU (profile → duyệt → route → kỹ năng → tạo và giao lệnh), tồn kho và đổi chất liệu giỏ, đơn không đến nhận (gia hạn, hủy), job SLA với claim thật, tìm user, R52, R53, đá trên quote.

**Giới hạn đã chấp nhận (09/12):**

- **V1/V2**: khác tài liệu 07/12, V2 không đạt không thành ngoại lệ mà khách sửa tiếp (V3, V4…) không tốn lượt. Sửa đá trong nháp không kiểm tồn kho. Hạn mức sửa riêng cho nhẫn NONE chưa chốt.
- **Thanh toán**: tạm tắt tiền mặt tại Store cho mọi đơn (chỉ PayOS); phí hủy sau Lock theo chi phí thực tế (G07) và hạn P1 All-NONE 24 giờ giữ theo BE 08/12, khác bản 07/12.
- **Đơn không đến nhận**: chỉ hủy được đơn All-NONE chưa trả đủ, theo luật hủy sau Lock hiện có. Đơn FP/SW và đơn đã trả đủ chỉ gia hạn hoặc liên hệ.
- **SLA hậu mãi**: mốc QUOTE ghi "đã xong" theo lúc job thấy quote (trễ tối đa 15 phút); mốc COMPLETION theo `targetCompletionAt` Manager nhập khi duyệt (sửa 10/12); claim gửi Chủ nhật thì hạn triage là hết thứ Hai; email "mọi Manager" gửi một hộp thư cấu hình vì IAM chưa có RPC lọc user theo role; thời điểm đã gửi email chuyển cấp chưa trả trong response.
- **Tồn kho**: chỉ kiểm tra, không giữ hàng; hai đơn đặt cùng lúc vẫn có thể lấy món cuối. Từ 09/12 khuya, trước khi Lock kiểm lại và ưu tiên đơn đã Lock; đơn FP/SW chờ Lock sau xác nhận không có job tự thử lại (Manager dùng R54).
- **Báo giá hậu mãi**: kiểm Work Order `IN_PROGRESS` là gọi chéo service ngay trước khi ghi, còn khoảng hở rất ngắn.
- **Giao nhận**: D-3 chỉ là email nhắc, không có API xác nhận người nhận (FE MF03-02).

**Đã có API, chờ cấu hình hoặc dữ liệu** (các đợt còn lại ở [lộ trình](../plans/active/remaining-work-roadmap.md): AR soundwave, dữ liệu, nghiệm thu, dọn backlog):

- **Đăng nhập Google trên Android** (R50, R51):
  - Server đã có `MOBILE_REDIRECT_URIS` (09/12). R50 với `exp://…` trả 201, và `authorizationUrl` chuyển sang Google.
  - Còn chờ Mobile thử đăng nhập đủ vòng trên máy thật.
  - Xoá `exp://*` khi APK đã ổn.
- **Bộ sưu tập Nocturne, Lumière** (R48, R49): chờ Product gán biến thể qua `PATCH /admin/catalog/variants/:variantId`.
- **Dữ liệu nghiệm thu Customer Mobile**: kế hoạch ở `docs/plans/archive/mobile-acceptance-fixtures.md`, tạo ngay trước buổi nghiệm thu.
- **Dữ liệu sản xuất** (PRODU): chưa có laser profile, route, kỹ năng thợ trên server; Manager nhập qua các API PRODU trước khi lập lệnh.
- **Dữ liệu mẫu cho FE** (09/12, `server-scripts/fe-display-seed/`, có `rollback.sql`):
  - Sản xuất: 12 laser profile `SEED_*`, 10 tuyến `SEED_STD`/`SEED_ENGRAVE`, 6 kỹ năng thợ.
  - Catalog: Aurelia có đá tương thích; thêm giá `PLAN_POLISHING_3Y`; gán bộ sưu tập Nocturne và Lumière.
  - Đơn mẫu: 5 đơn của khách `c***@memora.vn`, gồm A (đang sản xuất), E (chờ QC), B (chờ nhận tại Store), C (chuyến giao hôm nay), D (đã bàn giao, thẻ Memory ACTIVE, có claim).
  - Lưu ý:
    - File ảnh và PDF của dữ liệu mẫu không có trên storage.
    - Không chọn tuyến, profile hay kỹ năng `SEED_` khi lập lệnh cho đơn thật.
    - Phải xoá dữ liệu mẫu trước khi nhận khách thật.
- **Chủ đơn cũ đã sửa** (09/12, `server-scripts/owner-identity-fix/`): 79 dòng của 28 đơn cũ đang lưu user id được đổi sang customer identity id, nên khách thấy lại đơn của mình. Lỗi này có từ trước commit `41ea5d9`.
- **Tồn kho**: server đang dùng lô mẫu `[SEED-SAMPLE]` (20 phôi mỗi biến thể, 100 viên mỗi tùy chọn đá thiếu); cần thay bằng số thật. Từ `main@7054628` thiếu lô thì đơn không được Lock, nên số tồn phải đúng trước khi nhận đơn thật. Script rollback ở `server-scripts/stock-seed/`.
- **Đá và gói trên catalog** (FE CAT-DATA-01): Aurelia chưa gán đá tương thích; `POLISHING_3Y` của Bar / Yellow Gold 18K chưa có giá.
- **Email Manager**: `operations.env` trên server đã có dòng `OPERATIONS_PICKUP_MANAGER_EMAIL=` (09/12) nhưng còn trống. Bản V3 bỏ biến này và báo cho mọi tài khoản MANAGER. Ở bản đang chạy, khi trống, email case đơn không đến nhận ngày 30 và email chuyển cấp SLA cho Manager không được gửi. Cần điền hộp thư Manager.
- **URL localhost trong cấu hình server**: theo cấu hình hiện tại, các URL sau trỏ `http://localhost:5176`:
  - link trong email thông báo (`EXPERIENCE_NOTIFICATION_WEB_BASE_URL`)
  - URL sau đăng nhập Google (`FRONTEND_AUTH_SUCCESS_URL`, `FRONTEND_AUTH_FAILURE_URL`)
  - CORS của Gateway

  Gateway và IAM chạy `NODE_ENV=development`. Cần đổi sang domain thật khi FE chạy production.

## Ghi chú

- **AFTER-011 (06/12):** `POST /admin/claims/:claimId/qc` chỉ còn một bản: `ClaimQcController` trong `production/final-qc` (Duy, RPC `RecordFinalQc` với `claimId`; FAIL đưa Claim về `DECISION_PENDING` để Manager chọn REWORK/REMAKE). Bản after-sales cũ (RPC `RecordClaimQc`) đã xoá vì trùng route.
- PERSO-020..022 (Manager duyệt thiết kế) đã làm, merge `dev` 05/12/2026. PERSO-023..025 (ticket yêu cầu sửa) đã gỡ 09/12, thay bằng luồng V1/V2 (mở/bỏ nháp, Confirm, Start Review). Bảng `change_requests` vẫn giữ dữ liệu cũ.
- Thẻ Memory được tạo `PENDING` lúc tạo đơn (Gateway gọi Experience). Khách thiết kế nội dung ở MF01-S07h; kích hoạt, PIN, lời mời chỉ sau bàn giao (MF01-BR17, MF03-BR33). Kích hoạt kiểm tra bàn giao; đặt PIN, đổi PIN và gửi lời mời yêu cầu thẻ `ACTIVE` (xem mục Ràng buộc).
- Nội dung Memory (chốt 2026-12-04, MF01-BR19): không bắt buộc khi khách gửi duyệt thiết kế, nên không cần Operations kiểm nội dung Memory; chỉ sửa được sau P1 thành công.
- Dòng có mã `—` là bước requirement yêu cầu nhưng chưa có mã API trong plan. Khi duyệt, cần cấp mã mới hoặc gộp vào API có sẵn.
- DuyPQ `ea2993a` có hai người duyệt các quyết định hoàn tiền, làm lại và scrap theo phạm vi Phase 5B, cùng cơ chế tính lượt gói tại AFTER-012. Chờ nghiệm thu trên bản đã hợp nhất.
- `dev` có vài bảng ngoài 74 bảng BM04 (dấu †, ví dụ `sales_document_jobs`, bằng chứng hậu mãi). Cần cập nhật BM04 cho khớp.
- Ba route phụ gọi chung RPC với API đã có, nên không có dòng riêng: `POST /orders/:orderId/quotes/confirm` (như ORDER-014), `POST /orders/:orderId/quotes/:quoteId/reject` (như ORDER-015 Part B), `POST /orders/:orderId/cancel-requests` (như ORDER-005, chưa phải luồng huỷ sau khoá MF02-AF15).
- Checklist chỉ gồm API của main flow. Các API đăng nhập, tài khoản, quản trị user, role, permission (IAM) và quản trị catalog, giá, kho (CATAL-005..008, 010, 011, 013, 014, 017, 018, 020; PRICI-002..010; INVEN-001..004, 006, 012, 013) có trên `dev` nhưng không liệt kê ở đây.
- PRODU-003 và PRODU-011 không có route riêng: gói sản xuất và lần sản xuất được tạo cùng lệnh sản xuất (PRODU-012).

## Tiến độ Phase 6–7 trên DuyPQ

_Lịch sử: đã hợp nhất vào `dev` và release `main@35acbb9`._

- **6.1 · Chuyến và manifest.** Có đề xuất D-2 khi Manager đọc danh sách, `SET_MANIFEST` tự xếp đơn đủ điều kiện và sinh mã kiện, `PUBLISH`, `CANCEL`, `CLOSE` và lịch 7 ngày trong FULFI-009. Chuyến vận hành qua `START_TRIP/REPORT_INCIDENT` và FULFI-010 với `STORE_RELEASE`, `STAFF_RECEIVE`, `STORE_RETURN_RECEIVE`.
- **6.2 · Đặt lịch giao.** `PUT /orders/{orderId}/delivery-appointment` nhận ngày và tọa độ đã ghim. `FULFI-005` trả lịch, ngày khả dụng và kết quả duyệt thay đổi. Có email mời sau QC, giữ lịch, nhắc D-3 và khung giờ D-1, cùng bộ lọc/ghi kết quả cuộc gọi Staff. Operations kiểm E+2, sức chứa, OSRM và giữ chỗ khi chưa kiểm được PayOS. Khi xác minh thiếu tiền đúng hạn, hệ thống thông báo và nhả chỗ. `FULFI-006` yêu cầu lịch có kết quả đủ tiền đúng hạn.
- **6.3 · Hoàn tất giao nhà.** Phát hành kiểm OSRM, cấp QR đầu tiên và báo app (PLATF-012/013). Chủ đơn đọc mã hoặc cấp lại qua OTP. FULFI-011/012 ghi proof một lần và Commerce cập nhật `COMPLETED`. FULFI-013 ghi giao hụt, FULFI-014 duyệt giao lại, ORDER-016 thu phí qua PayOS theo đúng `deliveryId`. Hai lượt hụt thực tế sau khi Store nhận đủ kiện chuyển sang Pickup.
- **7 · Memory.** Pickup ghi việc kích hoạt Memory theo nhẫn sau khi có proof, Experience chờ Order `COMPLETED`. Reset PIN và nhận lời mời có thao tác xin OTP. MEMOR-007/014 đọc bằng `X-Memory-Unlock` sau POST mở khóa, giữ luồng đọc thẻ không PIN theo quyền. MEMOR-008 trả `revision` khi đọc và so `expectedRevision` khi cập nhật; MEMOR-008/009 kiểm đúng nhẫn FP/SW bật Memory và P1 tại Commerce. Media tải xuống ký 15 phút, revoke quản lý quyền ở lần đọc tiếp theo.
- Phase 7 đã nối sự kiện kích hoạt vào biên bản giao nhà. Còn xác minh trên staging với email OTP, Redis, kho media và FE/Mobile.

### Giao nhận và đối soát theo đợt 9.11 trên DuyPQ

| Luồng | API / RPC | Tiến độ |
| --- | --- | --- |
| MF03-S05–S08, AF12/AF13 | API hành động chuyến, FULFI-010, FULFI-009 | Có gửi khung D−1, báo sự cố, hoàn kiện, xếp lại cùng lượt và ETA. Đã thử local, chờ staging. |
| MF03-AF15, BR20 | FULFI-010 → PRODU-026 → PRODU-022/023, FULFI-005 | Có hồ sơ theo nhẫn đúng phiên bản, `PROCEED` và `REWORK`. `BeginHandoverRecovery` và `MarkOrderReadyForHandover` xác minh đúng lượt. Đã thử local ca hai nhẫn. |
| MF04 đổi trả | AFTER-023, AFTER-012, ORDER-023 và `GetReturnReceiptForRefund` | Cho Commerce đọc proof hậu mãi đủ điều kiện sau khi Claim đóng. Đã thử local, chờ đối soát xuyên luồng. |
| MF04 bảo dưỡng, MF01 catalog QA | ORDER-024–028, CATAL-001/008 | Chờ nghiệm thu bảo dưỡng cùng Operations và chạy archive đúng ID QA trên staging. |
