# Checklist API theo main flow (MF01–MF04)

Cập nhật: 2026-12-03. Trạng thái đối chiếu route thật trong Gateway trên `origin/dev` (`d36dd59`), sau khi đã merge `DuyPQ` và nhánh `feat/personalization-usb-capture-bridge`.

Nguồn: [MF01](../requirements/MF01.md) · [MF02](../requirements/MF02.md) · [MF03](../requirements/MF03.md) · [MF04](../requirements/MF04.md) (mục 4.2 và 8.4), [BM04 Review 2](../requirements/MEMORA_BM04_Review2_Commitment.md) (F-01..F-13), [BM04 74 bảng](../../db/MEMORA_BM04_PostgreSQL_74_tables.sql), các plan trong [docs/plans](../plans/).

**Cách đọc**

- Bảng của từng MF đi theo thứ tự bước trong mục 4.2 của MF đó.
- **Service** là service sở hữu nghiệp vụ và dữ liệu (Commerce, Operations, Experience, IAM). Gateway chỉ nhận HTTP rồi gọi gRPC sang service này.
- **Gọi sang service khác** là contract mà API cần ngoài service sở hữu: gRPC giữa các service, hoặc hệ thống ngoài (PayOS, Python worker, LightRAG, ESP32, object storage). Mọi route đều qua IAM để xác thực, nên cột này không ghi lại.
- **Nhánh** lấy `dev` làm chuẩn:
  - ✅ dev: đã có trên `dev`.
  - ❌ Chưa có: chưa có trên `dev`.
  - (nội bộ): chạy qua gRPC, MQTT hoặc queue, không có route HTTP.
- Bảng API của mỗi MF chia theo bước. Ô **API** ghi mã API (in đậm) rồi method và đường dẫn. Dòng không có mã là bước requirement chưa có mã API.
- Một API dùng ở nhiều bước (ví dụ ORDER-016 cho P1, P2, P3) được ghi lại ở mỗi bước.
- **Làm gì**: việc API làm, tóm tắt từ Swagger và plan.
- **Bảng truy vấn**: bảng PostgreSQL mà API thật sự đọc hoặc ghi.
  - Lấy bằng phân tích tĩnh code: route Gateway → RPC → use case, repository → model Prisma hoặc SQL raw. Lấy code `dev`.
  - **Ghi** gồm insert, update, delete. Một số API GET cũng ghi, vì đọc phiên hoặc thẻ sẽ chuyển bản ghi quá hạn sang hết hạn (lazy expiry).
  - Có cả bảng của service khác khi Gateway gọi thẳng service đó, ví dụ ORDER-001 ghi `memory.memory_cards` qua Experience.
  - Bảng có dấu † không thuộc 74 bảng BM04.
  - _Dự kiến._ là bảng suy từ BM04 cho API chưa làm, cần xác nhận khi lập plan.

Khi một API được merge vào `dev`, sửa ô **Nhánh** của dòng đó. Khi thêm mã API mới, thêm dòng vào đúng bước.

## Tổng quan

| Main flow | Dòng API | ✅ dev | ❌ Chưa có |
| --- | --- | --- | --- |
| MF01 | 97 | 90 | 7 |
| MF02 | 52 | 32 | 20 |
| MF03 | 49 | 30 | 19 |
| MF04 | 26 | 10 | 16 |
| Hỗ trợ chung | 19 | 16 | 3 |

## MF01 · Cấu hình và đặt nhẫn (WF-01)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| MF01-S01 | Xem catalog, tư vấn AI | F-01, F-11 | catalog.ring_templates, template_variants, materials, gemstone_options, gemstone_slots; platform.ai_conversations, ai_messages, lightrag_knowledge_documents |
| MF01-S02 | Cấu hình nhẫn, xem 3D | F-01 | catalog.*, inventory.certified_gemstones |
| MF01-S03 | Ước tính giá, giỏ hàng, chia sẻ, chọn gói bảo dưỡng | F-01, F-03 | pricing.price_items, price_versions, pricing_rules; design.carts, ring_design_drafts, design_codes; platform.share_links |
| MF01-S04 | Checkout, xác minh danh tính | F-03, F-02 | iam.customer_identities; design.carts |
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

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **CATAL-001**<br>GET `/catalog/templates` | Liệt kê mẫu nhẫn đang bán, có lọc | **Đọc:** catalog.ring_templates | Commerce | — | ✅ dev |
| 2 | **CATAL-002**<br>GET `/catalog/templates/:templateId` | Xem chi tiết một mẫu nhẫn | **Đọc:** catalog.ring_templates | Commerce | — | ✅ dev |
| 3 | **CATAL-012**<br>GET `/catalog/templates/:templateId`<br>`/variants` | Liệt kê biến thể (chất liệu, size) của mẫu | **Đọc:** catalog.template_variants | Commerce | — | ✅ dev |
| 4 | **CATAL-009**<br>GET `/catalog/materials` | Liệt kê chất liệu kim loại | **Đọc:** catalog.materials | Commerce | — | ✅ dev |
| 5 | **CATAL-015**<br>GET `/catalog/gemstone-options` | Liệt kê loại đá có thể chọn | **Đọc:** catalog.gemstone_options | Commerce | — | ✅ dev |
| 6 | **CATAL-016**<br>GET `/catalog/templates/:templateId`<br>`/gemstone-slots` | Liệt kê vị trí gắn đá của mẫu | **Đọc:** catalog.gemstone_slots | Commerce | — | ✅ dev |
| 7 | **CATAL-019**<br>GET `/catalog/resize-policies` | Xem chính sách đổi size theo biến thể | **Đọc:** catalog.template_variants | Commerce | — | ✅ dev |
| 8 | **AI-001**<br>POST `/ai/conversations` | Mở cuộc trò chuyện tư vấn AI (khách hoặc user) | **Ghi:** platform.ai_conversations | Experience | Gateway → IAM `ValidateGuestSession` (khách) | ✅ dev |
| 9 | **AI-002**<br>POST `/ai/conversations/:conversationId`<br>`/messages` | Gửi tin nhắn, AI trả lời kèm gợi ý mẫu nhẫn | **Ghi:** platform.ai_conversations, platform.ai_messages | Experience | → Commerce `ListMaterials`, `ListGemstoneOptions`, `SearchTemplatesForAdvice`; → LightRAG `/v1/analyze`, `/v1/query` | ✅ dev |
| 10 | **AI-003**<br>GET `/ai/conversations/:conversationId`<br>`/messages` | Xem lịch sử tin nhắn của cuộc trò chuyện | **Đọc:** platform.ai_conversations, platform.ai_messages | Experience | — | ✅ dev |
| 11 | **AI-004**<br>GET `/ai/conversations` | Liệt kê cuộc trò chuyện của tôi | **Đọc:** platform.ai_conversations | Experience | — | ✅ dev |
| 12 | **AI-005**<br>POST `/ai/conversations/claim-guest` | Chuyển cuộc trò chuyện lúc là khách sang tài khoản | **Ghi:** platform.ai_conversations | Experience | Gateway → IAM `ValidateGuestSession` | ✅ dev |

### MF01-S02 · Cấu hình nhẫn, xem 3D

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 13 | **CATAL-003**<br>GET `/catalog/templates/:templateId`<br>`/configuration-options` | Lấy toàn bộ tuỳ chọn cấu hình cho trình 3D | **Đọc:** catalog.ring_templates, catalog.materials, catalog.template_variants, catalog.gemstone_slots | Commerce | — | ✅ dev |
| 14 | **CATAL-004**<br>GET `/catalog/templates/:templateId`<br>`/3d-assets` | Lấy file 3D và vị trí đá của mẫu | **Đọc:** catalog.ring_templates, catalog.gemstone_slots | Commerce | — | ✅ dev |
| 15 | **INVEN-005**<br>GET `/inventory/certified-gemstones`<br>`/availability` | Kiểm tra đá kiểm định còn hàng | **Đọc:** inventory.certified_gemstones | Commerce | — | ✅ dev |
| 16 | **CATAL-021**<br>POST `/catalog/configurations/validate` | Kiểm tra cấu hình nhẫn hợp lệ trước khi vào giỏ | **Đọc:** catalog.ring_templates, catalog.template_variants, catalog.gemstone_slots, catalog.template_compatibilities | Commerce | — | ✅ dev |

### MF01-S03 · Ước tính giá, giỏ hàng, chia sẻ, chọn gói bảo dưỡng

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 17 | **PRICI-001**<br>POST `/pricing/estimates` | Ước tính giá theo cấu hình đang chọn | **Đọc:** catalog.template_variants, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 18 | **DESIG-001**<br>GET `/cart` | Lấy giỏ hàng đang mở và các thiết kế trong giỏ | **Ghi:** design.carts | Commerce | Gateway → IAM `ValidateGuestSession` (khách) | ✅ dev |
| 19 | **DESIG-002**<br>POST `/cart/items` | Thêm thiết kế nhẫn vào giỏ, chốt giá tạm | **Ghi:** design.carts, design.ring_design_drafts<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules | Commerce | Payload có gói bảo dưỡng (price item `MAINTENANCE_PLAN`) và `memoryEnabled` | ✅ dev |
| 20 | **DESIG-003**<br>PATCH `/cart/items/:draftId` | Sửa tuỳ chọn của thiết kế trong giỏ | **Ghi:** design.ring_design_drafts<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules, design.carts | Commerce | Đổi gói bảo dưỡng, `memoryEnabled` | ✅ dev |
| 21 | Chặn bật Memory cho nhẫn NONE (MF01-BR17) | _(xem cột API)_ | _Dự kiến._ **Đọc:** design.ring_design_drafts | Commerce | — | ❌ Chưa có |
| 22 | **DESIG-004**<br>DELETE `/cart/items/:draftId` | Xoá thiết kế khỏi giỏ | **Ghi:** design.ring_design_drafts<br>**Đọc:** design.carts | Commerce | — | ✅ dev |
| 23 | **DESIG-006**<br>POST `/cart/abandon` | Bỏ giỏ hàng hiện tại | **Ghi:** design.carts | Commerce | — | ✅ dev |
| 24 | **DESIG-007**<br>GET `/design/drafts/:draftId` | Xem chi tiết một bản thiết kế | **Đọc:** design.ring_design_drafts | Commerce | — | ✅ dev |
| 25 | **DESIG-008**<br>POST `/design/drafts/:draftId/duplicate` | Nhân bản thiết kế vào giỏ đang mở | **Ghi:** design.ring_design_drafts, design.carts<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 26 | **DESIG-009**<br>POST `/design/drafts/:draftId`<br>`/share-links` | Tạo mã và link chia sẻ thiết kế | **Ghi:** design.design_codes<br>**Đọc:** design.ring_design_drafts | Commerce | Sinh mã và link chia sẻ (bảng `design_codes`) | ✅ dev |
| 27 | **DESIG-010**<br>DELETE `/design/drafts/:draftId`<br>`/share-links/:linkId` | Thu hồi link chia sẻ thiết kế | **Ghi:** design.design_codes<br>**Đọc:** design.ring_design_drafts | Commerce | — | ✅ dev |
| 28 | Mở link chia sẻ để xem chỉ đọc (MF01-BR23) | _(xem cột API)_ | _Dự kiến._ **Đọc:** design.design_codes, design.ring_design_drafts | Commerce | — | ❌ Chưa có |
| 29 | Nhập Design Code để chép thiết kế vào giỏ trên thiết bị khác (MF01-AF15, BR29, BR30) | _(xem cột API)_ | _Dự kiến._ **Ghi:** design.ring_design_drafts, design.carts<br>**Đọc:** design.design_codes | Commerce | — | ❌ Chưa có |

### MF01-S04 · Checkout, xác minh danh tính

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 30 | **IAM-024**<br>POST `/identities/guest/sessions` | Tạo phiên khách vãng lai ẩn danh | Redis (phiên khách) | IAM | — | ✅ dev |
| 31 | **IAM-011**<br>POST `/identities/guest/verify/request` | Gửi mã xác minh email cho khách | Redis (mã xác minh) + gửi email | IAM | — | ✅ dev |
| 32 | **IAM-012**<br>POST `/identities/guest/verify/confirm` | Xác nhận mã email, tạo danh tính khách | **Ghi:** iam.customer_identities | IAM | — | ✅ dev |
| 33 | **IAM-014**<br>POST `/identities/link-account` | Gắn danh tính khách đã xác minh vào tài khoản | **Ghi:** iam.customer_identities, iam.security_audit_events†<br>**Đọc:** iam.users, iam.user_roles, iam.role_permissions | IAM | — | ✅ dev |
| 34 | Gộp giỏ khách vào giỏ tài khoản sau khi đăng nhập (MF01-AF01, BR31) | _(xem cột API)_ | _Dự kiến._ **Ghi:** design.carts, design.ring_design_drafts | Commerce | Gateway → IAM `ValidateGuestSession` | ❌ Chưa có |
| 35 | **DESIG-005**<br>POST `/cart/validate-checkout` | Kiểm tra giỏ đủ điều kiện checkout (giá, tồn, cấu hình) | **Đọc:** design.carts, catalog.template_variants, catalog.template_compatibilities, inventory.certified_gemstones, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 36 | **PERSO-004**<br>Source plan SHARED/SEPARATE | Chọn dùng chung hay tách nguồn FP/SW cho 2 nhẫn, gửi kèm lúc tạo đơn | **Ghi:** ordering.orders | Commerce | Nằm trong payload ORDER-001 (`sourcePlanMode`), không có route riêng | ✅ dev |
| 37 | Xác nhận thông báo privacy trước P1 | Lưu xác nhận đã đọc thông báo quyền riêng tư, gửi kèm lúc tạo đơn | **Ghi:** ordering.orders | Commerce | Nằm trong payload ORDER-001 (`PreP1Acknowledgement`) | ✅ dev |

### MF01-S05 · Tạo đơn, báo giá tạm

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 38 | **ORDER-001**<br>POST `/orders` | Tạo đơn từ thiết kế trong giỏ, sinh báo giá tạm, tạo thẻ Memory | **Ghi:** design.ring_design_drafts, inventory.certified_gemstones, ordering.orders, ordering.quotes, ordering.ring_items, ordering.ring_item_versions, ordering.ring_item_version_gemstones, ordering.quote_items, inventory.allocations, inventory.inventory_movements, memory.memory_cards<br>**Đọc:** catalog.template_variants, catalog.template_compatibilities, pricing.price_versions, pricing.pricing_rules | Commerce | Gateway → Experience `ProvisionMemoryCard` (khi `memory_enabled`) | ✅ dev |
| 39 | **ORDER-002**<br>GET `/orders` | Liệt kê đơn của khách | **Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 40 | **ORDER-003**<br>GET `/orders/:orderId` | Xem chi tiết đơn | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 41 | **ORDER-004**<br>GET `/orders/:orderId/timeline` | Xem mốc trạng thái và các cổng sản xuất của đơn | **Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 42 | **ORDER-007**<br>GET `/orders/:orderId/items/:ringItemId` | Xem chi tiết một nhẫn trong đơn, kèm thẻ Memory | **Ghi:** memory.memory_cards<br>**Đọc:** ordering.orders, ordering.ring_items, inventory.inventory_movements, ordering.final_confirmations, ordering.payment_transactions | Commerce | Gateway → Experience `GetCardByRingItemId` | ✅ dev |
| 43 | **ORDER-010**<br>GET `/orders/:orderId/quotes` | Liệt kê báo giá của đơn | **Đọc:** ordering.orders, ordering.quotes | Commerce | — | ✅ dev |
| 44 | **ORDER-005**<br>POST `/orders/:orderId/cancel` | Khách huỷ đơn trước sản xuất, trả đá đang giữ | **Ghi:** ordering.orders, inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements, inventory.stock_lots<br>**Đọc:** ordering.payment_transactions, ordering.ring_items | Commerce | — | ✅ dev |

### MF01-S06 · Thanh toán cọc P1 (chỉ đơn có FP/SW)

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 45 | **ORDER-016**<br>POST `/orders/:orderId/payments` | Tạo link thanh toán PayOS cho đợt P1, P2 hoặc P3 | **Ghi:** ordering.payment_transactions, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_item_version_gemstones | Commerce | → PayOS (tạo link) | ✅ dev |
| 46 | **ORDER-019**<br>POST `/payments/payos/webhook` | Nhận kết quả thanh toán từ PayOS, cập nhật giao dịch và đơn | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | ← PayOS | ✅ dev |
| 47 | **ORDER-017**<br>GET `/orders/:orderId/payments` | Liệt kê giao dịch thanh toán của đơn | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 48 | **ORDER-018**<br>GET `/orders/:orderId/payments`<br>`/:transactionId` | Xem chi tiết một giao dịch | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 49 | SSE /orders/:orderId/payments/stream | Đẩy trạng thái thanh toán realtime cho FE | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 50 | P1 quá 24 giờ chuyển `EXPIRED_UNPAID`, trả đá đang giữ (MF01-AF05, AF13) | _(xem cột API)_ | _Dự kiến._ **Ghi:** ordering.orders, inventory.allocations | Commerce | Job nội bộ. Code chỉ đọc trạng thái này, chưa có job chuyển | ❌ Chưa có (nội bộ) |

### MF01-S07a · Consent

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 51 | **PERSO-001**<br>POST `/orders/:orderId/consents` | Khách đồng ý xử lý vân tay hoặc giọng nói cho 1–2 nhẫn | **Ghi:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 52 | **PERSO-002**<br>GET `/orders/:orderId/consents` | Liệt kê consent của khách trong đơn | **Đọc:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 53 | **PERSO-003**<br>POST `/orders/:orderId/consents`<br>`/:consentId/revoke` | Rút lại consent | **Ghi:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |

### MF01-S07b · Lấy vân tay tại cửa hàng (FP)

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 54 | **PERSO-047**<br>GET `/fingerprint/capture-devices` | Liệt kê máy lấy vân tay: online/offline, MQTT/USB, phiên đang mở | **Ghi:** personalization.capture_sessions, personalization.capture_attempts<br>**Đọc:** personalization.capture_device_presence† | Operations | ← ESP32 MQTT `status` (retained, Last Will) | ✅ dev |
| 55 | **PERSO-005**<br>POST `/orders/:orderId/fingerprint`<br>`/capture-sessions` | Nhân viên mở phiên lấy vân tay trên máy, gửi lệnh start | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages†<br>**Đọc:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 56 | **PERSO-043**<br>GET `/orders/:orderId/fingerprint`<br>`/capture-sessions` | Liệt kê phiên lấy vân tay của đơn | **Ghi:** personalization.capture_sessions, personalization.capture_attempts | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 57 | **PERSO-006**<br>GET `/fingerprint/capture-sessions`<br>`/:sessionId` | Xem phiên lấy vân tay và các lượt quét | **Ghi:** personalization.capture_sessions, personalization.capture_attempts | Operations | — | ✅ dev |
| 58 | **PERSO-007**<br>MQTT `memora/capture/{deviceCode}/attempts` | Máy gửi ảnh vân tay mỗi lượt quét, lưu ảnh và trả kết quả | **Ghi:** personalization.capture_attempts, personalization.capture_sessions | Operations | ↔ ESP32/AS608 (MQTT) | ✅ dev (nội bộ) |
| 59 | **PERSO-044**<br>POST `/fingerprint/capture-devices`<br>`/:deviceCode/hello` | Trình duyệt báo máy USB vừa kết nối, gửi lại lệnh start nếu có phiên | **Ghi:** personalization.capture_device_presence†, personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | ↔ ESP32 qua USB (trình duyệt làm cầu) | ✅ dev |
| 60 | **PERSO-045**<br>POST `/fingerprint/capture-devices`<br>`/:deviceCode/attempts` | Trình duyệt chuyển lượt quét từ máy USB lên | **Ghi:** personalization.capture_device_presence†, personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | ↔ ESP32 qua USB (trình duyệt làm cầu) | ✅ dev |
| 61 | **PERSO-046**<br>GET `/fingerprint/capture-devices`<br>`/:deviceCode/messages` | Trình duyệt long-poll lệnh và kết quả để ghi xuống máy USB | **Ghi:** personalization.capture_device_presence†<br>**Đọc:** personalization.capture_device_messages† | Operations | ↔ ESP32 qua USB (trình duyệt làm cầu) | ✅ dev |
| 62 | **PERSO-026**<br>GET `/fingerprint/capture-sessions`<br>`/:sessionId/attempts/:attemptNo/image` | Lấy URL ảnh của một lượt quét để nhân viên xem | **Ghi:** personalization.capture_sessions, personalization.capture_attempts | Operations | — | ✅ dev |
| 63 | **PERSO-027**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/attempts/:attemptNo/reject` | Nhân viên loại một lượt quét | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | — | ✅ dev |
| 64 | **PERSO-028**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/next-attempt` | Yêu cầu máy quét thêm lượt | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | — | ✅ dev |
| 65 | **PERSO-029**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/close` | Đóng phiên không chọn ảnh nào | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.capture_device_messages† | Operations | — | ✅ dev |
| 66 | **PERSO-008**<br>POST `/fingerprint/capture-sessions`<br>`/:sessionId/complete` | Chọn một lượt quét, tạo nguồn vân tay, gắn vào nhẫn, đưa vào hàng xử lý | **Ghi:** personalization.capture_sessions, personalization.capture_attempts, personalization.consents, personalization.source_bindings, personalization.personalization_sources, personalization.capture_device_messages†<br>**Đọc:** personalization.consent_ring_items | Operations | → Python worker (BullMQ) | ✅ dev |

### MF01-S07c · Tải hoặc ghi âm soundwave (SW)

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 67 | **PERSO-009**<br>POST `/orders/:orderId/soundwave/uploads`<br>`/initiate` | Khách bắt đầu tải file ghi âm, nhận URL upload | **Ghi:** personalization.personalization_sources<br>**Đọc:** personalization.consents | Operations | → Commerce `GetOrderPersonalizationContext`; → object storage | ✅ dev |
| 68 | **PERSO-010**<br>POST `/orders/:orderId/soundwave/uploads`<br>`/complete` | Khách báo tải xong, kiểm tra file, gắn vào nhẫn, đưa vào hàng xử lý | **Ghi:** personalization.personalization_sources, personalization.consents, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext`; → Python worker (BullMQ) | ✅ dev |

### MF01-S07d · Xử lý nguồn qua Python, chạy lại, lấy lại

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 69 | **PERSO-011**<br>GET `/orders/:orderId`<br>`/personalization-sources` | Khách xem nguồn FP/SW của đơn | **Đọc:** personalization.personalization_sources | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 70 | **PERSO-012**<br>GET `/personalization-sources/:sourceId`<br>`/processing` | Xem trạng thái xử lý của nguồn | **Đọc:** personalization.personalization_sources | Operations | — | ✅ dev |
| 71 | **PERSO-013**<br>BullMQ job xử lý nguồn | Gửi nguồn sang Python worker, lưu kết quả (artwork, wavecode) | **Ghi:** personalization.personalization_sources<br>**Đọc:** personalization.source_bindings | Operations | → Python worker (HTTP) | ✅ dev (nội bộ) |
| 72 | **PERSO-014**<br>Gắn nguồn vào nhẫn | Tự gắn nguồn vào nhẫn khi nhận nguồn (PERSO-008, 010) | **Ghi:** personalization.source_bindings | Operations | Tự động khi nhận nguồn (D-P-18), không có route | ✅ dev (nội bộ) |
| 73 | **PERSO-040**<br>POST `/personalization-sources/:sourceId`<br>`/processing/retry` | Chạy lại xử lý cho nguồn vân tay bị lỗi | **Ghi:** personalization.personalization_sources<br>**Đọc:** personalization.consents, personalization.capture_sessions | Operations | → Python worker (BullMQ) | ✅ dev |
| 74 | **PERSO-041**<br>POST `/admin/personalization-sources`<br>`/:sourceId/recapture` | Manager cho phép lấy lại vân tay, bỏ nguồn cũ | **Ghi:** personalization.personalization_sources, personalization.source_bindings | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |
| 75 | **PERSO-042**<br>GET `/admin/orders/:orderId`<br>`/personalization-sources` | Nhân viên xem nguồn FP/SW của đơn để duyệt | **Đọc:** personalization.personalization_sources | Operations | → Commerce `GetOrderPersonalizationContext` | ✅ dev |

### MF01-S07e · SW: chọn đoạn 3 giây, kiểu sóng

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 76 | **PERSO-031**<br>GET `/personalization/soundwave/styles` | Liệt kê kiểu hiển thị sóng âm (cố định trong code) | không đụng DB (danh sách cố định) | Operations | — | ✅ dev |
| 77 | **PERSO-032**<br>GET `/personalization-sources/:sourceId`<br>`/wavecode` | Xem nguồn sóng âm: đoạn 3 giây, các kiểu đã sinh | **Đọc:** personalization.personalization_sources | Operations | — | ✅ dev |
| 78 | **PERSO-033**<br>POST `/personalization-sources/:sourceId`<br>`/wavecode/style` | Đổi kiểu sóng âm đang chọn | **Ghi:** personalization.personalization_sources | Operations | — | ✅ dev |
| 79 | **PERSO-034**<br>POST `/personalization-sources/:sourceId`<br>`/wavecode/accept` | Chốt một kiểu sóng âm, xoá các kiểu khác | **Ghi:** personalization.personalization_sources | Operations | — | ✅ dev |
| 80 | **PERSO-035**<br>POST `/personalization-sources/:sourceId`<br>`/segment` | Chọn lại đoạn 3 giây, xử lý lại | **Ghi:** personalization.personalization_sources | Operations | → Python worker (BullMQ) | ✅ dev |

### MF01-S07f · FP: khung, cắt, chốt artwork

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 81 | **PERSO-036**<br>GET `/personalization/fingerprint`<br>`/frames` | Liệt kê khung vân tay (cố định trong code) | không đụng DB (danh sách cố định) | Operations | — | ✅ dev |
| 82 | **PERSO-037**<br>GET `/personalization-sources/:sourceId`<br>`/artwork` | Xem các phiên bản artwork vân tay | **Đọc:** personalization.personalization_sources | Operations | — | ✅ dev |
| 83 | **PERSO-038**<br>POST `/personalization-sources/:sourceId`<br>`/artwork/crops` | Tạo phiên bản artwork mới bằng khung và vùng cắt | **Ghi:** personalization.personalization_sources | Operations | → Python worker (render crop) | ✅ dev |
| 84 | **PERSO-039**<br>POST `/personalization-sources/:sourceId`<br>`/artwork/accept` | Chốt một phiên bản artwork | **Ghi:** personalization.personalization_sources | Operations | — | ✅ dev |

### MF01-S07g · FP: vị trí, tỉ lệ, góc khắc

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 85 | **PERSO-015**<br>GET `/orders/:orderId/items/:ringItemId`<br>`/placement` | Xem vị trí khắc và giới hạn của nhẫn | **Đọc:** personalization.source_bindings, personalization.personalization_placements | Operations | → Commerce `GetTemplateEngravingSpec`, `ListRingItemVersions` | ✅ dev |
| 86 | **PERSO-016**<br>PUT `/orders/:orderId/items/:ringItemId`<br>`/placement` | Lưu vị trí, tỉ lệ, góc khắc | **Ghi:** personalization.personalization_placements<br>**Đọc:** personalization.source_bindings | Operations | → Commerce `GetTemplateEngravingSpec`, `ListRingItemVersions` | ✅ dev |
| 87 | **PERSO-017**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/placement/validate` | Kiểm tra vị trí khắc, không lưu | **Đọc:** personalization.source_bindings | Operations | → Commerce `GetTemplateEngravingSpec` | ✅ dev |

### MF01-S07h · Thiết kế ký ức (tuỳ chọn, chỉ FP/SW bật Memory). Không kích hoạt, không PIN, không cấp quyền

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 88 | **MEMOR-002**<br>GET `/memory/cards/:cardId` | Xem chi tiết thẻ Memory | **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 89 | **MEMOR-007**<br>GET `/memory/cards/:cardId/contents` | Xem nội dung ký ức của thẻ | **Ghi:** memory.memory_cards<br>**Đọc:** memory.memory_contents | Experience | — | ✅ dev |
| 90 | **MEMOR-008**<br>PUT `/memory/cards/:cardId/contents` | Ghi đè toàn bộ nội dung ký ức | **Ghi:** memory.memory_contents<br>**Đọc:** memory.memory_cards | Experience | Sửa được khi thẻ `PENDING` | ✅ dev |
| 91 | **MEMOR-009**<br>POST `/memory/cards/:cardId/media`<br>`/initiate` | Lấy URL upload ảnh, video kỷ niệm | **Đọc:** memory.memory_cards | Experience | → object storage | ✅ dev |
| 92 | Chỉ cho sửa thẻ của nhẫn FP/SW, sau P1 (chờ quyết định) | _(xem cột API)_ | _Dự kiến._ **Đọc:** memory.memory_cards | Experience | → Commerce ngữ cảnh đơn (chưa có RPC) | ❌ Chưa có |

### MF01-S08 · Khách duyệt, gửi duyệt

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 93 | **ORDER-008**<br>GET `/orders/:orderId/items/:ringItemId`<br>`/versions` | Liệt kê các phiên bản thiết kế của nhẫn | **Đọc:** ordering.orders, ordering.ring_items, ordering.ring_item_versions | Commerce | — | ✅ dev |
| 94 | **ORDER-009**<br>PATCH `/orders/:orderId/items/:ringItemId`<br>`/versions/current` | Khách sửa thông số phiên bản hiện tại | **Ghi:** ordering.ring_item_versions<br>**Đọc:** ordering.orders, ordering.ring_items | Commerce | Tắt `memoryEnabled` không huỷ thẻ đã tạo | ✅ dev |
| 95 | Nội dung Memory hợp lệ trước khi khách duyệt (MF01-BR19, chờ quyết định) | _(xem cột API)_ | _Dự kiến._ **Đọc:** memory.memory_contents | Operations | → Experience (chưa có RPC) | ❌ Chưa có |
| 96 | **PERSO-018**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/customer-approvals` | Khách duyệt thiết kế (vị trí khắc và artwork) | **Ghi:** personalization.design_reviews<br>**Đọc:** personalization.personalization_placements, personalization.source_bindings | Operations | → Commerce `ListRingItemVersions`, `TransitionRingItemVersionStatus` | ✅ dev |
| 97 | **PERSO-019**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/submit-review` | Gửi thiết kế đã duyệt cho Manager xem | **Đọc:** personalization.personalization_placements, personalization.design_reviews | Operations | → Commerce `TransitionRingItemVersionStatus` | ✅ dev |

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

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **PERSO-020**<br>GET `/admin/design/reviews` | Manager xem hàng đợi duyệt thiết kế | _Dự kiến._ **Đọc:** personalization.design_reviews | Operations | → Commerce `GetOrderPersonalizationContext` | ❌ Chưa có |
| 2 | **PERSO-021**<br>GET `/admin/design/reviews/:reviewId` | Xem chi tiết một yêu cầu duyệt | _Dự kiến._ **Đọc:** personalization.design_reviews, personalization.personalization_placements | Operations | — | ❌ Chưa có |
| 3 | **PERSO-022**<br>POST `/admin/design/reviews/:reviewId`<br>`/decide` | Manager duyệt hoặc yêu cầu sửa thiết kế | _Dự kiến._ **Ghi:** personalization.design_reviews | Operations | → Commerce `ApplyRingItemReviewTransition` | ❌ Chưa có |
| 4 | **PERSO-023**<br>POST `/orders/:orderId/items/:ringItemId`<br>`/change-requests` | Khách gửi yêu cầu sửa thiết kế | _Dự kiến._ **Ghi:** personalization.change_requests | Operations | → Commerce `CreateRingItemVersionFromCurrent` | ❌ Chưa có |
| 5 | **PERSO-024**<br>GET `/admin/design/change-requests` | Manager xem yêu cầu sửa | _Dự kiến._ **Đọc:** personalization.change_requests | Operations | — | ❌ Chưa có |
| 6 | **PERSO-025**<br>POST `/admin/design/change-requests`<br>`/:changeRequestId/decide` | Manager duyệt yêu cầu sửa, tạo phiên bản mới | _Dự kiến._ **Ghi:** personalization.change_requests | Operations | → Commerce `CreateRingItemVersionFromCurrent` | ❌ Chưa có |

### MF02-S02/S03 · Đủ điều kiện thiết kế, tạo báo giá cuối

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | **ORDER-011**<br>POST `/admin/orders/:orderId/quotes` | Nhân viên tạo báo giá cuối (nháp) | **Ghi:** ordering.quotes<br>**Đọc:** ordering.orders, ordering.ring_items, ordering.ring_item_versions | Commerce | — (gate: mọi version `MANAGER_APPROVED` hoặc `REVIEW_NOT_REQUIRED`) | ✅ dev |
| 8 | **ORDER-012**<br>PATCH `/admin/orders/:orderId/quotes`<br>`/:quoteId` | Sửa báo giá cuối khi còn nháp | **Ghi:** ordering.quotes, ordering.quote_items<br>**Đọc:** ordering.orders, ordering.ring_items, ordering.ring_item_versions | Commerce | — | ✅ dev |
| 9 | **ORDER-013**<br>POST `/admin/orders/:orderId/quotes`<br>`/:quoteId/publish` | Gửi báo giá cuối cho khách | **Ghi:** ordering.quotes, ordering.orders<br>**Đọc:** ordering.ring_items, ordering.ring_item_versions, ordering.quote_items | Commerce | — | ✅ dev |
| 10 | **ORDER-013**<br>GET `/orders/:orderId/quotes/:quoteId` | Khách xem một báo giá | **Đọc:** ordering.orders, ordering.quotes | Commerce | — | ✅ dev |

### MF02-S04 · Khách xác nhận cuối

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 11 | **ORDER-014**<br>POST `/orders/:orderId`<br>`/final-confirmations` | Khách xác nhận báo giá cuối | **Ghi:** ordering.orders, ordering.quotes, ordering.final_confirmations, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.ring_items, ordering.ring_item_versions, ordering.quote_items, ordering.ring_item_version_gemstones | Commerce | — | ✅ dev |
| 12 | **ORDER-015**<br>GET `/orders/:orderId`<br>`/final-confirmations` | Xem các lần xác nhận cuối | **Đọc:** ordering.orders, ordering.final_confirmations | Commerce | — | ✅ dev |
| 13 | **ORDER-015**<br>POST `/orders/:orderId/quotes/reject` | Khách từ chối báo giá cuối | **Ghi:** ordering.orders, ordering.quotes<br>**Đọc:** ordering.ring_items, ordering.ring_item_versions | Commerce | — | ✅ dev |

### MF02-S05 · Thanh toán P2, giữ đá kiểm định

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 14 | **ORDER-016**<br>POST `/orders/:orderId/payments` | Tạo link thanh toán PayOS cho đợt P1, P2 hoặc P3 | **Ghi:** ordering.payment_transactions, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_item_version_gemstones | Commerce | → PayOS | ✅ dev |
| 15 | **ORDER-019**<br>POST `/payments/payos/webhook` | Nhận kết quả thanh toán từ PayOS, cập nhật giao dịch và đơn | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | ← PayOS | ✅ dev |
| 16 | **ORDER-020**<br>POST `/admin/payments/:transactionId`<br>`/reconcile` | Đối soát lại giao dịch với PayOS | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | → PayOS | ✅ dev |
| 17 | **INVEN-007**<br>POST `/admin/inventory/allocations/hold` | Giữ phôi hoặc đá kiểm định cho đơn | **Ghi:** inventory.stock_lots, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_items | Commerce | — | ✅ dev |
| 18 | **INVEN-008**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/reserve` | Chuyển phần giữ sang đặt chỗ chắc chắn | **Ghi:** inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements<br>**Đọc:** inventory.stock_lots | Commerce | — | ✅ dev |
| 19 | **INVEN-011**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/release` | Trả phần giữ về kho | **Ghi:** inventory.allocations, inventory.certified_gemstones, inventory.stock_lots, inventory.inventory_movements | Commerce | — | ✅ dev |
| 20 | Gia hạn giữ đá kiểm định: 7 ngày, khách trễ tối đa 14 ngày (MF02-BR14, AF06) | _(xem cột API)_ | _Dự kiến._ **Ghi:** inventory.allocations | Commerce | — | ❌ Chưa có |

### MF02-AF14/AF15 · Huỷ đơn trước và sau khoá sản xuất

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 21 | **ORDER-005**<br>POST `/orders/:orderId/cancel` | Khách huỷ đơn trước sản xuất, trả đá đang giữ | **Ghi:** ordering.orders, inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements, inventory.stock_lots<br>**Đọc:** ordering.payment_transactions, ordering.ring_items | Commerce | Chỉ huỷ được trước sản xuất | ✅ dev |
| 22 | Gửi yêu cầu huỷ sau khoá, Manager duyệt hoặc từ chối (MF02-AF15, BR24) | _(xem cột API)_ | _Dự kiến._ **Ghi:** ordering.orders<br>**Đọc:** production.design_locks | Commerce | → Operations dừng lệnh sản xuất, xử lý vật tư (chưa có RPC) | ❌ Chưa có |

### MF02-S06 · Khoá sản xuất (Design Lock)

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 23 | **PRODU-002**<br>gRPC `CreateProductionLock` | Commerce gọi khi đơn đủ điều kiện, khoá thiết kế để sản xuất | **Ghi:** production.design_locks<br>**Đọc:** production.production_packages | Operations | Commerce → Operations, sau khi đủ điều kiện thanh toán | ✅ dev (nội bộ) |
| 24 | **PRODU-001**<br>GET `/orders/:orderId/production-lock` | Xem khoá sản xuất của đơn | _Dự kiến._ **Đọc:** production.design_locks, production.design_lock_items | Operations | — | ❌ Chưa có |

### MF02-S07 · Lập kế hoạch, phân bổ vật tư, tạo lệnh, giao thợ

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 25 | **PRODU-003**<br>Tạo gói sản xuất | Gói thông tin sản xuất của nhẫn, tạo cùng lệnh sản xuất | **Ghi:** production.production_packages | Operations | Tạo kèm khi tạo lệnh (PRODU-012) | ✅ dev (nội bộ) |
| 26 | **PRODU-004**<br>GET `/admin/production/packages`<br>`/:packageId` | Xem gói sản xuất | _Dự kiến._ **Đọc:** production.production_packages | Operations | — | ❌ Chưa có |
| 27 | **PRODU-005**<br>GET `/admin/production/laser-profiles` | Liệt kê thông số laser | _Dự kiến._ **Đọc:** production.laser_process_profiles | Operations | — | ❌ Chưa có |
| 28 | **PRODU-006**<br>POST `/admin/production/laser-profiles` | Tạo thông số laser | _Dự kiến._ **Ghi:** production.laser_process_profiles | Operations | — | ❌ Chưa có |
| 29 | **PRODU-007**<br>POST `/admin/production/laser-profiles`<br>`/:profileId/approve` | Duyệt thông số laser | _Dự kiến._ **Ghi:** production.laser_process_profiles | Operations | — | ❌ Chưa có |
| 30 | **PRODU-008**<br>GET `/admin/production/routes` | Liệt kê quy trình sản xuất | _Dự kiến._ **Đọc:** production.production_routes | Operations | — | ❌ Chưa có |
| 31 | **PRODU-009**<br>POST `/admin/production/routes` | Tạo quy trình sản xuất | _Dự kiến._ **Ghi:** production.production_routes | Operations | — | ❌ Chưa có |
| 32 | **PRODU-011**<br>Tạo lần sản xuất (attempt) | Lần sản xuất của nhẫn, tạo cùng lệnh sản xuất | **Ghi:** production.production_attempts | Operations | Tạo kèm khi tạo lệnh (PRODU-012) | ✅ dev (nội bộ) |
| 33 | **PRODU-012**<br>POST `/admin/production/work-orders` | Tạo lệnh sản xuất, gói và lần sản xuất, phân bổ vật tư | **Ghi:** production.work_orders, production.production_packages, production.production_attempts, production.production_exceptions<br>**Đọc:** production.design_locks, production.production_routes, production.qc_results | Operations | → Commerce `GetOrderProductionContext`, `AllocateProductionMaterials`; → IAM `GetUserAuthorization` | ✅ dev |
| 34 | **PRODU-013**<br>GET `/admin/production/work-orders` | Manager liệt kê lệnh sản xuất | **Đọc:** production.work_orders | Operations | — | ✅ dev |
| 35 | **PRODU-016**<br>POST `/admin/production/work-orders`<br>`/:workOrderId/assignments` | Giao lệnh cho thợ đủ kỹ năng | **Ghi:** production.work_orders, production.work_order_assignments<br>**Đọc:** production.jeweler_skills | Operations | → IAM `GetUserAuthorization` | ✅ dev |
| 36 | **PRODU-027**<br>GET `/admin/production/jeweler-skills` | Xem kỹ năng của thợ | _Dự kiến._ **Đọc:** production.jeweler_skills | Operations | — | ❌ Chưa có |
| 37 | **PRODU-028**<br>PUT `/admin/production/jeweler-skills`<br>`/:jewelerId` | Cập nhật kỹ năng của thợ | _Dự kiến._ **Ghi:** production.jeweler_skills | Operations | — | ❌ Chưa có |
| 38 | **PRODU-010**<br>GET `/admin/production/dashboard` | Bảng tổng quan sản xuất | _Dự kiến._ **Đọc:** production.work_orders, production.production_attempts, production.qc_results | Operations | — | ❌ Chưa có |
| 39 | **INVEN-009**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/allocate` | Gán vật tư cho lần sản xuất | **Ghi:** inventory.allocations, inventory.certified_gemstones<br>**Đọc:** inventory.stock_lots | Commerce | — | ✅ dev |

### MF02-S08 · Thợ thực hiện, laser, sự cố

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 40 | **PRODU-014**<br>GET `/production/work-orders/assigned` | Thợ xem lệnh được giao | **Đọc:** production.work_orders | Operations | — | ✅ dev |
| 41 | **PRODU-015**<br>GET `/production/work-orders`<br>`/:workOrderId` | Thợ xem chi tiết lệnh | **Đọc:** iam.users, iam.user_roles, iam.role_permissions, production.work_orders | Operations | — | ✅ dev |
| 42 | **PRODU-017**<br>POST `/production/work-orders`<br>`/:workOrderId/start` | Thợ bắt đầu lệnh, báo Commerce đơn vào sản xuất | **Ghi:** production.work_orders, production.production_attempts<br>**Đọc:** production.jeweler_skills | Operations | → Commerce `MarkOrderProductionStarted` (Commerce kiểm tra lại qua Operations `GetWorkOrderStartProof`) | ✅ dev |
| 43 | **PRODU-018**<br>POST `/production/work-orders`<br>`/:workOrderId/steps/:stepId/complete` | Thợ hoàn tất một bước | **Ghi:** production.work_order_steps<br>**Đọc:** production.production_exceptions, production.jeweler_skills, production.work_orders | Operations | — | ✅ dev |
| 44 | **PRODU-019**<br>POST `/production/work-orders`<br>`/:workOrderId/complete` | Thợ hoàn tất lệnh, tiêu hao vật tư | **Ghi:** production.production_attempts, production.work_orders<br>**Đọc:** production.production_exceptions | Operations | → Commerce `ConsumeProductionMaterials` | ✅ dev |
| 45 | **PRODU-020**<br>POST `/production/work-orders`<br>`/:workOrderId/laser/authorize` | Cho phép chạy laser khắc | _Dự kiến._ **Ghi:** production.laser_executions<br>**Đọc:** production.laser_process_profiles | Operations | — | ❌ Chưa có |
| 46 | **PRODU-021**<br>POST `/production/work-orders`<br>`/:workOrderId/laser/executions` | Ghi lại một lần chạy laser | _Dự kiến._ **Ghi:** production.laser_executions | Operations | — | ❌ Chưa có |
| 47 | **PRODU-025**<br>POST `/production/work-orders`<br>`/:workOrderId/exceptions` | Thợ báo sự cố trong sản xuất | **Ghi:** production.production_exceptions<br>**Đọc:** production.work_orders | Operations | — | ✅ dev |
| 48 | **PRODU-026**<br>POST `/admin/production/exceptions`<br>`/:exceptionId/resolve` | Manager xử lý sự cố: làm tiếp hoặc làm lại | **Ghi:** production.production_exceptions, production.work_orders, production.production_attempts<br>**Đọc:** production.qc_results, production.work_order_assignments, production.work_order_steps, production.production_packages | Operations | — | ✅ dev |
| 49 | **INVEN-010**<br>POST `/admin/inventory/allocations`<br>`/:allocationId/consume` | Tiêu hao vật tư đã gán, ghi biến động kho | **Ghi:** inventory.allocations, inventory.certified_gemstones, inventory.stock_lots, inventory.inventory_movements | Commerce | — | ✅ dev |

### MF02-S09/S10 · QC cuối, làm lại, đơn sẵn sàng bàn giao

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 50 | **PRODU-022**<br>GET `/admin/production/qc/queue` | Hàng đợi QC cuối | **Đọc:** production.production_attempts, production.qc_results, production.work_orders, production.production_packages, production.production_exceptions, production.design_locks, production.design_lock_items, production.work_order_steps | Operations | — | ✅ dev |
| 51 | **PRODU-023**<br>POST `/admin/production/attempts`<br>`/:attemptId/qc` | Ghi kết quả QC cuối (không sửa được) | **Ghi:** production.production_attempts, production.qc_results<br>**Đọc:** production.work_order_assignments, production.work_order_steps | Operations | → Commerce `MarkOrderReadyForHandover` (Commerce kiểm tra lại qua Operations `GetOrderFinalQcProof`) | ✅ dev |
| 52 | **PRODU-024**<br>POST `/admin/production/qc/:qcResultId`<br>`/disposition` | Quyết định sửa, làm lại hoặc huỷ sau QC trượt | **Ghi:** production.qc_results, production.production_attempts, production.production_exceptions, production.work_orders<br>**Đọc:** production.work_order_steps, production.production_packages | Operations | → Commerce `WriteOffProductionMaterials` | ✅ dev |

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

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **ORDER-016**<br>POST `/orders/:orderId/payments` | Tạo link thanh toán PayOS cho đợt P1, P2 hoặc P3 | **Ghi:** ordering.payment_transactions, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements<br>**Đọc:** ordering.orders, ordering.ring_item_version_gemstones | Commerce | → PayOS (P3 hoặc 100% với All-NONE) | ✅ dev |
| 2 | **ORDER-019**<br>POST `/payments/payos/webhook` | Nhận kết quả thanh toán từ PayOS, cập nhật giao dịch và đơn | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | ← PayOS | ✅ dev |
| 3 | Thu tiền mặt tại cửa hàng (All-NONE nhận tại cửa hàng) | _(xem cột API)_ | _Dự kiến._ **Ghi:** ordering.payment_transactions, ordering.payment_item_allocations | Commerce | — | ❌ Chưa có |

### MF03-S04 · Hoá đơn, biên lai PDF

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | **ORDER-021**<br>GET `/orders/:orderId/payments`<br>`/:transactionId/receipt` | Lấy biên lai của giao dịch | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 5 | **ORDER-022**<br>GET `/orders/:orderId/invoice` | Lấy hoá đơn hoặc tóm tắt đơn | **Đọc:** ordering.orders, ordering.sales_document_jobs† | Commerce | — | ✅ dev |

### MF03-S05 · Chuẩn bị nhận hàng hoặc giao hàng

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 6 | **FULFI-001**<br>POST `/admin/fulfillment`<br>`/handover-sessions` | Mở phiên nhận hàng tại cửa hàng | **Ghi:** fulfillment.handover_sessions<br>**Đọc:** production.work_order_steps, fulfillment.handover_records | Operations | → Commerce `GetPickupOrderContext` | ✅ dev |
| 7 | **FULFI-006**<br>POST `/admin/fulfillment/deliveries` | Tạo nhiệm vụ giao hàng | **Ghi:** fulfillment.deliveries | Operations | → Commerce `GetOrderDeliveryContext` | ✅ dev |
| 8 | **FULFI-007**<br>GET `/admin/fulfillment/deliveries` | Manager liệt kê nhiệm vụ giao | **Đọc:** fulfillment.deliveries | Operations | — | ✅ dev |
| 9 | **FULFI-008**<br>POST `/admin/fulfillment/deliveries`<br>`/:deliveryId/assign` | Giao nhiệm vụ cho nhân viên giao nhận | **Ghi:** fulfillment.deliveries | Operations | → IAM `GetUserAuthorization` | ✅ dev |
| 10 | **FULFI-009**<br>GET `/fulfillment/deliveries/assigned` | Nhân viên giao xem nhiệm vụ của mình | **Đọc:** fulfillment.deliveries | Operations | — | ✅ dev |
| 11 | Nhân viên giao nhận nhận hoặc từ chối nhiệm vụ (MF03-BR16, AF11) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ❌ Chưa có |
| 12 | **FULFI-010**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/dispatch` | Xuất hàng đi giao | _Dự kiến._ **Ghi:** fulfillment.deliveries, after_sales.chain_of_custody_events | Operations | — | ❌ Chưa có |
| 13 | Ngoại lệ khi xuất hàng: thiếu nhẫn, sai niêm phong, hư hỏng (MF03-AF12) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.deliveries, after_sales.chain_of_custody_events | Operations | — | ❌ Chưa có |

### MF03-S06 · Xác minh người nhận

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 14 | **FULFI-002**<br>GET `/fulfillment/handover-sessions`<br>`/:sessionId` | Khách xem phiên nhận hàng và mã QR | **Đọc:** fulfillment.handover_sessions, production.work_order_steps | Operations | — | ✅ dev |
| 15 | **FULFI-003**<br>POST `/fulfillment/handover-sessions`<br>`/:sessionId/verify` | Nhân viên quét QR xác minh người nhận | **Ghi:** fulfillment.handover_sessions<br>**Đọc:** production.work_order_steps | Operations | Hiện chỉ có QR | ✅ dev |
| 16 | Xác minh dự phòng qua OTP email hoặc magic link (MF03-AF08, BR12) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.handover_sessions | Operations | → email | ❌ Chưa có |
| 17 | Manager cho phép bỏ qua xác minh, có lý do (`HANDOVER_OVERRIDE`, MF03-AF09) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.handover_sessions, platform.audit_logs | Operations | — | ❌ Chưa có |
| 18 | **FULFI-011**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/recipient-verify` | Xác minh người nhận khi giao | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ❌ Chưa có |

### MF03-S07/S08 · Bàn giao đủ đơn, hoàn tất đơn

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 19 | **FULFI-004**<br>POST `/fulfillment/handover-sessions`<br>`/:sessionId/complete` | Ghi nhận bàn giao đủ đơn, hoàn tất đơn | **Ghi:** fulfillment.handover_sessions, fulfillment.handover_records<br>**Đọc:** production.work_order_steps | Operations | → Commerce `CompleteOrderAfterHandover` (Commerce kiểm tra lại qua Operations `GetFullOrderHandoverForRingItem`) | ✅ dev |
| 20 | **FULFI-005**<br>GET `/orders/:orderId/handover` | Khách xem tiến độ nhận hàng | **Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | — | ✅ dev |
| 21 | **FULFI-012**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/complete` | Giao thành công, hoàn tất đơn | _Dự kiến._ **Ghi:** fulfillment.deliveries, fulfillment.handover_records | Operations | → Commerce `CompleteOrderAfterHandover` (RPC đã có) | ❌ Chưa có |
| 22 | **FULFI-013**<br>POST `/fulfillment/deliveries`<br>`/:deliveryId/failed` | Ghi giao thất bại | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ❌ Chưa có |
| 23 | **FULFI-014**<br>POST `/admin/fulfillment/deliveries`<br>`/:deliveryId/redeliver` | Lên lịch giao lại | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ❌ Chưa có |
| 24 | Trả hàng về cửa hàng sau 2 lần giao thất bại, chờ khách đến nhận (MF03-AF14) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.deliveries, fulfillment.handover_sessions | Operations | — | ❌ Chưa có |
| 25 | Ngoại lệ hư hỏng hoặc thiếu nhẫn trước bàn giao (MF03-AF15, BR20) | _(xem cột API)_ | _Dự kiến._ **Ghi:** production.production_exceptions | Operations | Quay lại QC của MF02 | ❌ Chưa có |
| 26 | Đổi địa chỉ hoặc người nhận sau khoá, chỉ trong TP.HCM (MF03-AF20) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.deliveries | Operations | — | ❌ Chưa có |

### MF03-§5.1 · Đơn chưa thanh toán hoặc chưa đến nhận

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 27 | Nhắc ngày 3, 7, 14; mở hồ sơ cho Manager ngày 30 (MF03-BR21) | _(xem cột API)_ | _Dự kiến._ **Ghi:** platform.notifications<br>**Đọc:** ordering.orders | Commerce | Gửi thông báo (chưa có) | ❌ Chưa có (nội bộ) |
| 28 | Manager gia hạn hoặc duyệt huỷ đơn chưa nhận (MF03-AF06, AF19, BR23) | _(xem cột API)_ | _Dự kiến._ **Ghi:** ordering.orders | Commerce | — | ❌ Chưa có |

### MF03-S09 · Kích hoạt bảo hành, gói bảo dưỡng, thẻ Memory

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 29 | Kích hoạt bảo hành và gói bảo dưỡng sau bàn giao, thử lại khi lỗi (MF03-BR25, BR37, AF26) | _(xem cột API)_ | _Dự kiến._ **Ghi:** after_sales.maintenance_plans | Operations | ← Commerce dòng gói trong báo giá cuối (chưa có RPC) | ❌ Chưa có (nội bộ) |
| 30 | Hệ thống tự kích hoạt thẻ Memory sau bàn giao, thử lại khi lỗi (MF03-BR33, AF18, AF23) | _(xem cột API)_ | _Dự kiến._ **Ghi:** memory.memory_cards | Experience | ← Operations sau bàn giao (chưa có RPC) | ❌ Chưa có (nội bộ) |
| 31 | **MEMOR-003**<br>POST `/memory/cards/:cardId/activate` | Chủ thẻ kích hoạt thẻ Memory sau bàn giao | **Ghi:** memory.memory_cards | Experience | Chủ thẻ tự bấm. → Operations `GetFullOrderHandoverForRingItem`, → Commerce `GetOrderById` | ✅ dev |

### MF03-S10 · Memory: PIN, nội dung, lời mời, truy cập, chia sẻ 3D (không chặn hoàn tất đơn)

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 32 | **MEMOR-001**<br>GET `/memory/cards` | Liệt kê thẻ Memory của tôi | **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 33 | **MEMOR-002**<br>GET `/memory/cards/:cardId` | Xem chi tiết thẻ Memory | **Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 34 | Chặn đặt PIN và mời người nhận khi thẻ chưa kích hoạt (MF01-BR17) | _(xem cột API)_ | _Dự kiến._ **Đọc:** memory.memory_cards | Experience | — | ❌ Chưa có |
| 35 | **MEMOR-004**<br>POST `/memory/cards/:cardId/pin` | Đặt PIN lần đầu | **Ghi:** memory.memory_cards | Experience | — | ✅ dev |
| 36 | **MEMOR-005**<br>PUT `/memory/cards/:cardId/pin` | Đổi PIN | **Ghi:** memory.memory_cards | Experience | — | ✅ dev |
| 37 | **MEMOR-006**<br>POST `/memory/cards/:cardId/pin/reset` | Đặt lại PIN khi quên | **Ghi:** memory.memory_cards | Experience | — | ✅ dev |
| 38 | **MEMOR-007**<br>GET `/memory/cards/:cardId/contents` | Xem nội dung ký ức của thẻ | **Ghi:** memory.memory_cards<br>**Đọc:** memory.memory_contents | Experience | — | ✅ dev |
| 39 | **MEMOR-008**<br>PUT `/memory/cards/:cardId/contents` | Ghi đè toàn bộ nội dung ký ức | **Ghi:** memory.memory_contents<br>**Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 40 | **MEMOR-009**<br>POST `/memory/cards/:cardId/media`<br>`/initiate` | Lấy URL upload ảnh, video kỷ niệm | **Đọc:** memory.memory_cards | Experience | → object storage | ✅ dev |
| 41 | **MEMOR-010**<br>POST `/memory/cards/:cardId/grants` | Mời người thân truy cập thẻ | **Ghi:** memory.access_grants<br>**Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 42 | **MEMOR-011**<br>GET `/memory/cards/:cardId/grants` | Xem danh sách người được mời | **Đọc:** memory.memory_cards, memory.access_grants | Experience | — | ✅ dev |
| 43 | **MEMOR-012**<br>DELETE `/memory/cards/:cardId/grants`<br>`/:grantId` | Thu hồi quyền truy cập | **Ghi:** memory.access_grants<br>**Đọc:** memory.memory_cards | Experience | — | ✅ dev |
| 44 | **MEMOR-013**<br>POST `/memory/invitations/redeem` | Người được mời đổi token lấy phiên xem | **Ghi:** memory.access_grants | Experience | — | ✅ dev |
| 45 | **MEMOR-014**<br>GET `/memory/access/:accessSessionId` | Xem nội dung ký ức qua phiên xem | **Ghi:** memory.access_grants, memory.memory_cards<br>**Đọc:** memory.memory_contents | Experience | Trang ký ức (FP) hoặc WebAR (SW) | ✅ dev |
| 46 | Lưu ảnh nhận diện AR cho soundwave (`ar_target_asset_key`, MF03-BR36) | _(xem cột API)_ | _Dự kiến._ **Ghi:** memory.memory_cards | Experience | — | ❌ Chưa có |
| 47 | **PLATF-011**<br>POST `/shares` | Tạo link chia sẻ xem trước 3D | **Ghi:** platform.share_links | Experience | — | ✅ dev |
| 48 | **PLATF-010**<br>GET `/shares/:shareToken` | Xem bản 3D công khai qua link chia sẻ | **Ghi:** platform.share_links | Experience | — | ✅ dev |
| 49 | DELETE `/shares/:shareLinkId` | Thu hồi link chia sẻ 3D | **Ghi:** platform.share_links | Experience | — | ✅ dev |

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

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **AFTER-001**<br>POST `/claims` | Khách gửi yêu cầu hậu mãi | **Ghi:** after_sales.claims, after_sales.claim_events<br>**Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | → Commerce (ngữ cảnh đơn qua `CommerceOrderMilestonesClient`) | ✅ dev |
| 2 | **AFTER-002**<br>GET `/claims` | Khách liệt kê yêu cầu của mình | **Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 3 | **AFTER-003**<br>GET `/claims/:claimId` | Xem chi tiết yêu cầu | **Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 4 | **AFTER-004**<br>POST `/claims/:claimId/evidence` | Gửi thêm bằng chứng (ảnh, mô tả) | **Ghi:** after_sales.claim_events<br>**Đọc:** after_sales.claims | Operations | — | ✅ dev |
| 5 | Huỷ yêu cầu (`CANCELLED`, MF04 §5.3) | _(xem cột API)_ | _Dự kiến._ **Ghi:** after_sales.claims, after_sales.claim_events | Operations | — | ❌ Chưa có |

### MF04-S02 · Hàng đợi, phân loại

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 6 | **AFTER-005**<br>GET `/admin/claims` | Nhân viên xem hàng đợi yêu cầu | **Đọc:** iam.users, iam.user_roles, iam.role_permissions, after_sales.claims | Operations | — | ✅ dev |
| 7 | **AFTER-007**<br>POST `/admin/claims/:claimId/triage` | Phân loại yêu cầu | **Ghi:** after_sales.claim_events, after_sales.claims<br>**Đọc:** fulfillment.handover_records, fulfillment.handover_sessions | Operations | — | ✅ dev |

### MF04-S03 · Kiểm tra, Manager quyết định

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 8 | Yêu cầu bổ sung thông tin, kiểm tra trực tiếp (`NEED_MORE_INFO`, `INSPECTION_REQUIRED`, MF04-AF02) | _(xem cột API)_ | _Dự kiến._ **Ghi:** after_sales.claims, after_sales.claim_events | Operations | — | ❌ Chưa có |
| 9 | **AFTER-008**<br>POST `/admin/claims/:claimId/decisions` | Manager quyết định xử lý yêu cầu | _Dự kiến._ **Ghi:** after_sales.claims, after_sales.claim_events | Operations | — | ❌ Chưa có |

### MF04-S04 · Quyền lợi, gói bảo dưỡng, báo giá dịch vụ

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | **AFTER-014**<br>GET `/claims/:claimId`<br>`/maintenance-eligibility` | Kiểm tra yêu cầu có được hưởng bảo hành, gói bảo dưỡng | _Dự kiến._ **Đọc:** after_sales.claims, after_sales.maintenance_plans | Operations | — | ❌ Chưa có |
| 11 | **AFTER-015**<br>GET `/admin/maintenance-plans` | Liệt kê gói bảo dưỡng | _Dự kiến._ **Đọc:** after_sales.maintenance_plans | Operations | — | ❌ Chưa có |
| 12 | **AFTER-016**<br>POST `/admin/maintenance-plans` | Tạo gói bảo dưỡng | _Dự kiến._ **Ghi:** after_sales.maintenance_plans | Operations | — | ❌ Chưa có |
| 13 | Tạo báo giá dịch vụ cho bảo dưỡng trả phí (`ISSUED`, MF04-BR14) | _(xem cột API)_ | _Dự kiến._ **Ghi:** ordering.quotes, ordering.quote_items | Commerce | ← Operations sau quyết định của Manager (chưa có RPC) | ❌ Chưa có |
| 14 | **ORDER-024**<br>GET `/claims/:claimId/quotes` | Khách xem báo giá dịch vụ của yêu cầu | **Đọc:** ordering.quotes | Commerce | → Operations `AuthorizeClaimQuoteAccess` | ✅ dev |
| 15 | **ORDER-025**<br>POST `/claims/:claimId/quotes/:quoteId`<br>`/accept` | Khách chấp nhận báo giá dịch vụ | **Ghi:** ordering.quotes | Commerce | → Operations `AuthorizeClaimQuoteAccess` | ✅ dev |
| 16 | Khách từ chối báo giá dịch vụ (`SERVICE_DECLINED`, MF04-AF05) | _(xem cột API)_ | _Dự kiến._ **Ghi:** ordering.quotes | Commerce | → Operations cập nhật yêu cầu (chưa có RPC) | ❌ Chưa có |
| 17 | **ORDER-026**<br>POST `/claims/:claimId/payments` | Tạo link thanh toán PayOS cho báo giá dịch vụ | **Ghi:** ordering.payment_transactions, ordering.orders, inventory.certified_gemstones, inventory.allocations, inventory.inventory_movements, ordering.sales_document_jobs†<br>**Đọc:** ordering.quotes, ordering.ring_item_version_gemstones, ordering.final_confirmations | Commerce | → Operations `AuthorizeClaimQuoteAccess`; → PayOS | ✅ dev |

### MF04-S05 · Tiếp nhận nhẫn, theo dõi người giữ

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 18 | **AFTER-006**<br>POST `/admin/claims/:claimId/intake` | Tiếp nhận nhẫn của khách tại cửa hàng | _Dự kiến._ **Ghi:** after_sales.claims, after_sales.chain_of_custody_events | Operations | — | ❌ Chưa có |
| 19 | **AFTER-009**<br>POST `/admin/claims/:claimId`<br>`/custody-events` | Ghi người đang giữ nhẫn | _Dự kiến._ **Ghi:** after_sales.chain_of_custody_events | Operations | — | ❌ Chưa có |

### MF04-S06 · Sửa hoặc làm lại

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 20 | **AFTER-010**<br>Bắt đầu sửa gắn với yêu cầu | Tạo lệnh sửa hoặc làm lại gắn với yêu cầu | _Dự kiến._ **Ghi:** production.work_orders, production.production_attempts | Operations | Nội bộ Operations (after-sales → production) | ❌ Chưa có (nội bộ) |

### MF04-S07 · QC hậu mãi, hoàn tiền

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 21 | **AFTER-011**<br>POST `/admin/claims/:claimId/qc` | QC sau khi sửa | _Dự kiến._ **Ghi:** production.qc_results, after_sales.claim_events | Operations | — | ❌ Chưa có |
| 22 | **ORDER-023**<br>POST `/admin/payments/:transactionId`<br>`/refund-requests` | Tạo yêu cầu hoàn tiền | **Ghi:** ordering.payment_transactions, ordering.payment_item_allocations<br>**Đọc:** ordering.orders, ordering.final_confirmations, ordering.ring_items, ordering.quote_items | Commerce | → Operations `GetReturnReceiptForRefund` | ✅ dev |

### MF04-S08 · Trả nhẫn sau hậu mãi

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 23 | Bàn giao lại gắn với yêu cầu (bản ghi bàn giao mới) | _(xem cột API)_ | _Dự kiến._ **Ghi:** fulfillment.handover_sessions, fulfillment.handover_records | Operations | — | ❌ Chưa có |

### MF04-S09 · Đóng yêu cầu, lịch sử

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 24 | **AFTER-012**<br>POST `/admin/claims/:claimId/close` | Đóng yêu cầu, trừ lượt gói bảo dưỡng | _Dự kiến._ **Ghi:** after_sales.claims, after_sales.maintenance_plans, after_sales.claim_events | Operations | — | ❌ Chưa có |
| 25 | **AFTER-013**<br>GET `/admin/claims/:claimId/timeline` | Xem lịch sử xử lý yêu cầu | _Dự kiến._ **Đọc:** after_sales.claim_events, after_sales.chain_of_custody_events | Operations | — | ❌ Chưa có |
| 26 | Gắn cờ quá hạn SLA, nhắc và chuyển cấp (`SLA_OVERDUE`, MF04-BR29, BR30) | _(xem cột API)_ | _Dự kiến._ **Ghi:** after_sales.claims, after_sales.claim_events, platform.notifications | Operations | Job nội bộ | ❌ Chưa có (nội bộ) |

## Hỗ trợ chung (không thuộc một bước MF)

| Bước | Nghiệp vụ | BM04 | Bảng BM04 chính |
| --- | --- | --- | --- |
| F-11 | Quản lý tri thức cho LightRAG | F-11, F-13 | platform.lightrag_knowledge_documents |
| F-13 | Audit, quyền dữ liệu cá nhân | F-13 | platform.audit_logs, privacy_requests |
| Thông báo | Email hoặc thông báo trong app cho khách | F-06, F-07, F-08 | platform.notifications |
| Quản trị | Catalog, giá, kho, đơn | — | catalog.*, pricing.*, inventory.*, ordering.orders |

### F-11 · Quản lý tri thức cho LightRAG

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **KNOW-001**<br>POST `/admin/knowledge/documents/uploads` | Lấy URL upload tài liệu tri thức | không đụng DB (chỉ presign object storage) | Experience | → object storage | ✅ dev |
| 2 | **KNOW-002**<br>POST `/admin/knowledge/documents` | Tạo tài liệu tri thức (nháp) | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG `/v1/documents/index` | ✅ dev |
| 3 | **KNOW-003**<br>GET `/admin/knowledge/documents` | Liệt kê tài liệu tri thức | **Đọc:** platform.lightrag_knowledge_documents | Experience | — | ✅ dev |
| 4 | **KNOW-004**<br>GET `/admin/knowledge/documents`<br>`/:documentId` | Xem một tài liệu tri thức | **Đọc:** platform.lightrag_knowledge_documents | Experience | — | ✅ dev |
| 5 | **KNOW-005**<br>POST `/admin/knowledge/documents`<br>`/:documentId/activate` | Duyệt và đưa tài liệu vào LightRAG | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG | ✅ dev |
| 6 | **KNOW-006**<br>POST `/admin/knowledge/documents`<br>`/:documentId/deactivate` | Gỡ tài liệu khỏi LightRAG | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG (xoá index) | ✅ dev |
| 7 | **KNOW-007**<br>POST `/admin/knowledge/documents`<br>`/:documentId/reindex` | Đánh index lại tài liệu | **Ghi:** platform.lightrag_knowledge_documents | Experience | → LightRAG | ✅ dev |

### F-13 · Audit, quyền dữ liệu cá nhân

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 8 | **PLATF-017**<br>GET `/admin/audit-logs` | Tra cứu nhật ký kiểm toán | **Đọc:** platform.audit_logs | Experience | — | ✅ dev |
| 9 | **PLATF-018**<br>gRPC `RecordAuditEvent` | Các service ghi sự kiện kiểm toán | **Ghi:** platform.audit_logs | Experience | Các service → Experience | ✅ dev (nội bộ) |
| 10 | **AFTER-017**<br>POST /claims/data-rights (phải chuyển sang use case DATA_RIGHTS) | Khách yêu cầu xem, sửa, xoá dữ liệu cá nhân | _Dự kiến._ **Ghi:** platform.privacy_requests | Operations hoặc Experience | — | ❌ Chưa có |
| 11 | **AFTER-018**<br>POST /admin/claims/:claimId/data-rights/resolve (như trên) | Xử lý yêu cầu dữ liệu cá nhân | _Dự kiến._ **Ghi:** platform.privacy_requests | Operations hoặc Experience | — | ❌ Chưa có |

### Thông báo · Email hoặc thông báo trong app cho khách

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 12 | Gửi thông báo: đơn sẵn sàng, nhắc nhận hàng, hoá đơn, yêu cầu hậu mãi (MF03-AF17, BR21) | _(xem cột API)_ | _Dự kiến._ **Ghi:** platform.notifications | Experience | Các service → Experience (chưa có RPC) | ❌ Chưa có |

### Quản trị · Catalog, giá, kho, đơn

| # | API | Làm gì | Bảng truy vấn | Service | Gọi sang service khác | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 13 | **CATAL-005..008**<br>Mẫu nhẫn: tạo, sửa, công bố, ngừng | Quản trị vòng đời mẫu nhẫn | **Ghi:** catalog.ring_templates, catalog.template_variants, catalog.gemstone_slots | Commerce | — | ✅ dev |
| 14 | **CATAL-010, 011, 013, 014, 017, 018, 020**<br>Chất liệu, biến thể, đá, tương thích, chính sách size | Quản trị dữ liệu catalog | **Ghi:** catalog.materials, catalog.template_variants, catalog.gemstone_options, catalog.template_compatibilities | Commerce | — | ✅ dev |
| 15 | **PRICI-002..010**<br>Bảng giá, phiên bản giá, quy tắc giá | Quản trị giá | **Ghi:** pricing.price_items, pricing.price_versions, pricing.pricing_rules | Commerce | — | ✅ dev |
| 16 | **INVEN-001..004, 006, 012, 013**<br>Phôi, lô đá, đá kiểm định, lịch sử, điều chỉnh kho | Quản trị kho | **Ghi:** inventory.stock_lots, inventory.certified_gemstones, inventory.inventory_movements | Commerce | — | ✅ dev |
| 17 | **ORDER-006**<br>GET `/admin/orders` | Nhân viên liệt kê đơn | **Đọc:** ordering.orders | Commerce | — | ✅ dev |
| 18 | GET `/admin/orders/:orderId` | Nhân viên xem chi tiết đơn | **Đọc:** ordering.orders, ordering.payment_transactions | Commerce | — | ✅ dev |
| 19 | PATCH `/admin/orders/:orderId/status` | Nhân viên đổi trạng thái sản xuất của đơn | **Ghi:** ordering.orders, inventory.allocations, inventory.certified_gemstones, inventory.inventory_movements, inventory.stock_lots<br>**Đọc:** ordering.ring_items | Commerce | — | ✅ dev |

## Contract giữa các service

| Bên gọi → bên nhận | RPC hoặc kênh | Dùng cho | Nhánh |
| --- | --- | --- | --- |
| Operations → Commerce | `GetOrderPersonalizationContext` | PERSO-001..003, 005, 009..011, 020, 041..043 | ✅ dev |
| Operations → Commerce | `GetTemplateEngravingSpec` | PERSO-015..017 | ✅ dev |
| Operations → Commerce | `ListRingItemVersions`, `TransitionRingItemVersionStatus` | PERSO-015, 016, 018, 019 | ✅ dev |
| Operations → Commerce | `CreateRingItemVersionFromCurrent` | PERSO-023, 025 (RPC có, API chưa có) | ✅ dev |
| Operations → Commerce | `ApplyRingItemReviewTransition` | PERSO-022 | ✅ dev |
| Experience → Commerce | `ListMaterials`, `ListGemstoneOptions`, `SearchTemplatesForAdvice` | AI-002 | ✅ dev |
| Gateway → Experience | `ProvisionMemoryCard`, `GetCardByRingItemId` | ORDER-001, ORDER-007 | ✅ dev |
| Commerce → Operations | `CreateProductionLock` | PRODU-002 sau khi đủ điều kiện thanh toán | ✅ dev |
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
| Operations ← Commerce | dòng gói bảo dưỡng trong báo giá cuối | Kích hoạt gói sau bàn giao (MF03-S09) | ❌ Chưa có |
| Operations (after-sales → production) | lệnh sản xuất gắn yêu cầu | AFTER-010 | ❌ Chưa có |
| Operations → Experience | kiểm tra nội dung Memory của nhẫn | PERSO-018 (MF01-BR19, chờ quyết định) | ❌ Chưa có |
| Experience → Commerce | kiểm tra nhẫn FP/SW và P1 trước khi sửa nội dung | MEMOR-008, 009 (chờ quyết định) | ❌ Chưa có |
| Operations → Experience | tự kích hoạt thẻ Memory sau bàn giao | MF03-S09 | ❌ Chưa có |
| Commerce → Operations | dừng lệnh sản xuất khi Manager duyệt huỷ sau khoá | MF02-AF15 | ❌ Chưa có |
| Operations → Commerce | tạo báo giá dịch vụ, báo khách từ chối | MF04-S04 | ❌ Chưa có |
| Các service → Experience | gửi thông báo | MF03 nhắc nhận hàng, hoá đơn; MF04 | ❌ Chưa có |
| Operations → Python worker | HTTP, qua BullMQ | PERSO-008, 010, 013, 035, 038, 040 | ✅ dev |
| Experience → LightRAG | HTTP `/v1/analyze`, `/v1/query`, `/v1/documents/index` | AI-002, KNOW-002, 005..007 | ✅ dev |
| Commerce ↔ PayOS | link thanh toán, webhook, đối soát | ORDER-016, 019, 020, 026 | ✅ dev |
| ESP32 → Operations | MQTT | PERSO-007 | ✅ dev |

## Còn thiếu

- **MF01**: Chặn bật Memory cho nhẫn NONE (MF01-BR17) (MF01-S03), Mở link chia sẻ để xem chỉ đọc (MF01-BR23) (MF01-S03), Nhập Design Code để chép thiết kế vào giỏ trên thiết bị khác (MF01-AF15, BR29, BR30) (MF01-S03), Gộp giỏ khách vào giỏ tài khoản sau khi đăng nhập (MF01-AF01, BR31) (MF01-S04), P1 quá 24 giờ chuyển `EXPIRED_UNPAID`, trả đá đang giữ (MF01-AF05, AF13) (MF01-S06), Chỉ cho sửa thẻ của nhẫn FP/SW, sau P1 (chờ quyết định) (MF01-S07h), Nội dung Memory hợp lệ trước khi khách duyệt (MF01-BR19, chờ quyết định) (MF01-S08)
- **MF02**: PERSO-020 (MF02-S01), PERSO-021 (MF02-S01), PERSO-022 (MF02-S01), PERSO-023 (MF02-S01), PERSO-024 (MF02-S01), PERSO-025 (MF02-S01), Gia hạn giữ đá kiểm định: 7 ngày, khách trễ tối đa 14 ngày (MF02-BR14, AF06) (MF02-S05), Gửi yêu cầu huỷ sau khoá, Manager duyệt hoặc từ chối (MF02-AF15, BR24) (MF02-AF14/AF15), PRODU-001 (MF02-S06), PRODU-004 (MF02-S07), PRODU-005 (MF02-S07), PRODU-006 (MF02-S07), PRODU-007 (MF02-S07), PRODU-008 (MF02-S07), PRODU-009 (MF02-S07), PRODU-027 (MF02-S07), PRODU-028 (MF02-S07), PRODU-010 (MF02-S07), PRODU-020 (MF02-S08), PRODU-021 (MF02-S08)
- **MF03**: Thu tiền mặt tại cửa hàng (All-NONE nhận tại cửa hàng) (MF03-S01..S03), Nhân viên giao nhận nhận hoặc từ chối nhiệm vụ (MF03-BR16, AF11) (MF03-S05), FULFI-010 (MF03-S05), Ngoại lệ khi xuất hàng: thiếu nhẫn, sai niêm phong, hư hỏng (MF03-AF12) (MF03-S05), Xác minh dự phòng qua OTP email hoặc magic link (MF03-AF08, BR12) (MF03-S06), Manager cho phép bỏ qua xác minh, có lý do (`HANDOVER_OVERRIDE`, MF03-AF09) (MF03-S06), FULFI-011 (MF03-S06), FULFI-012 (MF03-S07/S08), FULFI-013 (MF03-S07/S08), FULFI-014 (MF03-S07/S08), Trả hàng về cửa hàng sau 2 lần giao thất bại, chờ khách đến nhận (MF03-AF14) (MF03-S07/S08), Ngoại lệ hư hỏng hoặc thiếu nhẫn trước bàn giao (MF03-AF15, BR20) (MF03-S07/S08), Đổi địa chỉ hoặc người nhận sau khoá, chỉ trong TP.HCM (MF03-AF20) (MF03-S07/S08), Nhắc ngày 3, 7, 14; mở hồ sơ cho Manager ngày 30 (MF03-BR21) (MF03-§5.1), Manager gia hạn hoặc duyệt huỷ đơn chưa nhận (MF03-AF06, AF19, BR23) (MF03-§5.1), Kích hoạt bảo hành và gói bảo dưỡng sau bàn giao, thử lại khi lỗi (MF03-BR25, BR37, AF26) (MF03-S09), Hệ thống tự kích hoạt thẻ Memory sau bàn giao, thử lại khi lỗi (MF03-BR33, AF18, AF23) (MF03-S09), Chặn đặt PIN và mời người nhận khi thẻ chưa kích hoạt (MF01-BR17) (MF03-S10), Lưu ảnh nhận diện AR cho soundwave (`ar_target_asset_key`, MF03-BR36) (MF03-S10)
- **MF04**: Huỷ yêu cầu (`CANCELLED`, MF04 §5.3) (MF04-S01), Yêu cầu bổ sung thông tin, kiểm tra trực tiếp (`NEED_MORE_INFO`, `INSPECTION_REQUIRED`, MF04-AF02) (MF04-S03), AFTER-008 (MF04-S03), AFTER-014 (MF04-S04), AFTER-015 (MF04-S04), AFTER-016 (MF04-S04), Tạo báo giá dịch vụ cho bảo dưỡng trả phí (`ISSUED`, MF04-BR14) (MF04-S04), Khách từ chối báo giá dịch vụ (`SERVICE_DECLINED`, MF04-AF05) (MF04-S04), AFTER-006 (MF04-S05), AFTER-009 (MF04-S05), AFTER-010 (MF04-S06), AFTER-011 (MF04-S07), Bàn giao lại gắn với yêu cầu (bản ghi bàn giao mới) (MF04-S08), AFTER-012 (MF04-S09), AFTER-013 (MF04-S09), Gắn cờ quá hạn SLA, nhắc và chuyển cấp (`SLA_OVERDUE`, MF04-BR29, BR30) (MF04-S09)
- **Hỗ trợ chung**: AFTER-017 (F-13), AFTER-018 (F-13), Gửi thông báo: đơn sẵn sàng, nhắc nhận hàng, hoá đơn, yêu cầu hậu mãi (MF03-AF17, BR21) (Thông báo)

## Ghi chú

- PERSO-020..022 đã được duyệt nhưng chưa làm. RPC `ApplyRingItemReviewTransition` mà chúng cần đã có trên `dev`. PERSO-023..025 chưa duyệt.
- Thẻ Memory được tạo `PENDING` lúc tạo đơn (Gateway gọi Experience). Khách thiết kế nội dung ở MF01-S07h; kích hoạt, PIN, lời mời chỉ sau bàn giao (MF01-BR17, MF03-BR33). Hiện kích hoạt đã kiểm tra bàn giao, còn PIN và lời mời chưa chặn.
- Hai điểm cần chốt trước khi làm: nội dung Memory có bắt buộc không rỗng khi khách duyệt (MF01-BR19) không; có chặn sửa nội dung trước P1 không.
- Dòng có mã `—` là bước requirement yêu cầu nhưng chưa có mã API trong plan. Khi duyệt, cần cấp mã mới hoặc gộp vào API có sẵn.
- Chưa đưa vào: maker-checker cho hoàn tiền, làm lại, huỷ bỏ vượt ngưỡng (MF04-BR31); tính lượt gói bảo dưỡng khi đóng yêu cầu (MF04-BR12, nằm trong AFTER-012).
- `dev` có vài bảng ngoài 74 bảng BM04 (dấu †, ví dụ `sales_document_jobs`, bằng chứng hậu mãi). Cần cập nhật BM04 cho khớp.
- Ba route phụ gọi chung RPC với API đã có, nên không có dòng riêng: `POST /orders/:orderId/quotes/confirm` (như ORDER-014), `POST /orders/:orderId/quotes/:quoteId/reject` (như ORDER-015 Part B), `POST /orders/:orderId/cancel-requests` (như ORDER-005, chưa phải luồng huỷ sau khoá MF02-AF15).
- Checklist chỉ gồm API của main flow. Các API đăng nhập, tài khoản, quản trị user, role, permission (IAM) và quản trị catalog, giá, kho (CATAL-005..008, 010, 011, 013, 014, 017, 018, 020; PRICI-002..010; INVEN-001..004, 006, 012, 013) có trên `dev` nhưng không liệt kê ở đây.
- PRODU-003 và PRODU-011 không có route riêng: gói sản xuất và lần sản xuất được tạo cùng lệnh sản xuất (PRODU-012).
