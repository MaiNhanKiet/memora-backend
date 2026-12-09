# Kế hoạch xử lý BE_NEXT_REVIEW

> **Ghi chú 09/12/2026:** PERSO-023/024/025 (ticket yêu cầu sửa thiết kế) đã gỡ khỏi code, thay bằng luồng V1/V2: mở/bỏ nháp `POST`/`DELETE /orders/:orderId/items/:ringItemId/versions/draft`, khách Confirm `POST .../design-confirmation`, Manager `POST /admin/design/reviews/:reviewId/start`. Xem [design-review-v1-v2.md](design-review-v1-v2.md). Phần nhắc PERSO-023..025 bên dưới giữ làm lịch sử.

## 1. Phạm vi và trạng thái

- **Trạng thái kế hoạch:** `APPROVED` trong chat ngày 08/12/2026. Mốc đối chiếu ban đầu là `dev@95d7f6fe`.
- **Phạm vi:** 10 mục trong `BE_NEXT_REVIEW.md`, từ NR01 đến NR07 và NR09 đến NR11. Các thay đổi liên quan Gateway, Commerce, Operations, Experience và hợp đồng IAM hiện có.
- **Nguồn đã đọc:** Báo cáo BE_NEXT_REVIEW trong Downloads, [checklist API MF01–MF04](../../api/main-flow-api-checklist.md), [kế hoạch FE_RES](fe-res-remediation.md), [ADR-001](../../architecture/memora-backend-4-service.md), [ma trận quyền](../../architecture/iam-permission-matrix.md), snapshot [BM04](../../requirements/MEMORA_BM04_Review2_Commitment.md), yêu cầu Main Flow và mã nguồn tại các vị trí ghi dưới đây.
- **Nguồn cần đối chiếu thêm:** Chưa tìm thấy bản API Master Specification riêng trong repo. Kết nối GitHub chưa đọc được file MF04 phía Portal nên bản cập nhật FE vẫn chờ đồng bộ. Quyết định NR09 đã chốt trong chat và được ghi trong tài liệu BE. Các ca dùng tài khoản thật hoặc PayOS chưa chạy lại.

## 2. Thứ tự triển khai

| Đợt | Hạng mục | Điều kiện bàn giao |
| --- | --- | --- |
| A | **NR04 → NR06a → NR02** | Gateway trả danh sách rỗng đúng, Swagger mô tả đúng số dư hoàn và placement đã gửi duyệt giữ nguyên. |
| B | **NR01 và NR03** | NR01 dùng mốc P1 đã duyệt. NR03 ràng buộc bản preview trong transaction Commerce. Khi cập nhật runtime từng service, cập nhật Commerce trước Operations để Commerce nhận và kiểm trường fingerprint. |
| C | **NR05, NR06b, NR07** | Query danh sách, trần hoàn và trạng thái Memory có hợp đồng theo quyết định đã duyệt. Khi cập nhật runtime từng service, cập nhật Operations trước Experience để có kết quả worker mới. |
| D | **NR09, NR10, NR11** | BE có hợp đồng Claim, tra liên hệ theo đơn và hồ sơ DATA_RIGHTS theo phạm vi đã duyệt. Tài liệu Portal và nghiệm thu FE chờ đồng bộ. |

## 3. Kiểm kê API hiện có

Các đường dẫn dưới đây dùng tiền tố `/api/v1`. Mã API theo checklist của repo. `EXISTING` xác nhận route/RPC đã có trong source. Trạng thái đề xuất thay đổi nằm ở từng hạng mục trong mục 4.

| Mục và mã API | HTTP | Luồng / service sở hữu | Quyền hiện tại | RPC | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| NR01 · ORDER-014 | POST `/orders/:orderId/final-confirmations` | MF02-S04 / Commerce | Thành viên hoặc guest đã xác minh, chỉ đơn thuộc mình | `ConfirmFinalQuote` | EXISTING |
| NR01 · ORDER-003 | GET `/orders/:orderId` | MF01-S05 / Commerce | Thành viên hoặc guest đã xác minh, chỉ đơn thuộc mình | `GetOrderById` | EXISTING |
| NR01 · ORDER-016 | POST `/orders/:orderId/payments` | MF01-S06, MF02-S05, MF03-S03 / Commerce | Thành viên hoặc guest đã xác minh, chỉ đơn thuộc mình | `CreateOrderPaymentLink` | EXISTING |
| NR02 · PERSO-016 | PUT `/orders/:orderId/items/:ringItemId/placement` | MF01-S07 / Operations | `DESIGN_SUBMIT_OWN` | `SavePlacement` | EXISTING |
| NR02 · PERSO-019 | POST `/orders/:orderId/items/:ringItemId/submit-review` | MF01-S08 / Operations | `DESIGN_SUBMIT_OWN` | `SubmitDesignForReview` | EXISTING |
| NR03 · R39 | POST `/admin/production/work-orders/preview` | MF02-S07 / Operations | `PRODUCTION_PLAN` và `INVENTORY_ALLOCATE` | `PreviewWorkOrder`, `PreviewProductionMaterials` nội bộ | EXISTING |
| NR03 · PRODU-012 | POST `/admin/production/work-orders` | MF02-S07 / Operations | `PRODUCTION_PLAN` và `INVENTORY_ALLOCATE` | `CreateWorkOrder`, `AllocateProductionMaterials` nội bộ | EXISTING |
| NR04 · PERSO-020 | GET `/admin/design/reviews` | MF02-S01 / Operations | `DESIGN_REVIEW` | `ListDesignReviews` | EXISTING |
| NR04 · PERSO-024 | GET `/admin/design/change-requests` | MF02-S01 / Operations | `DESIGN_CHANGE_APPROVE` | `ListChangeRequests` | EXISTING |
| NR04/05/06 · R15 | GET `/admin/payments` | Tài chính Order/Claim / Commerce | `ORDER_READ_OPERATIONS`, chứng từ có kiểm quyền riêng | `ListAdminPayments` | EXISTING |
| NR04 | GET `/admin/inventory/allocations` | MF02-S05/S07 / Commerce | `INVENTORY_ALLOCATE` | `ListInventoryAllocations` | EXISTING |
| NR04 · PRODU-013 | GET `/admin/production/work-orders` | MF02-S07 / Operations | `PRODUCTION_PLAN` | `ListManagedWorkOrders` | EXISTING |
| NR04 · FULFI-007 | GET `/admin/fulfillment/deliveries` | MF03-S05 / Operations | `DELIVERY_ASSIGN` | `ListDeliveries` | EXISTING |
| NR06 · ORDER-023 | POST `/admin/payments/:transactionId/refund-requests` | MF04-S07 / Commerce | `ORDER_MANAGE_OPERATIONS` | `CreateRefundRequest`, `GetReturnReceiptForRefund` nội bộ | EXISTING |
| NR07 · MEMOR-002 | GET `/memory/cards/:cardId` | MF03-S09/S10 / Experience | Người dùng có quyền với thẻ, theo kiểm tra owner/grant hiện tại | `GetCardDetail`, `GetFullOrderHandoverForRingItem` nội bộ | EXISTING |
| NR09 · AFTER-008 | POST `/admin/claims/:claimId/decisions` | MF04-S03/S04 / Operations | `CLAIM_DECIDE` | `RecordClaimDecision` | EXISTING |
| NR09 · R17 | POST `/admin/payments/:refundTransactionId/confirm-settlement` | MF04-S07 / Commerce | Manager có `ORDER_MANAGE_OPERATIONS`, khác người nộp chứng từ | `ConfirmRefundSettlement` | EXISTING |
| NR10 · ORDER-006 | GET `/admin/orders` | Tra cứu Order / Commerce | `ORDER_READ_OPERATIONS` | `ListAdminOrders` | EXISTING |
| NR10 | GET `/admin/users` | Quản trị IAM / IAM | `IAM_USER_READ` | `ListUsers` | EXISTING |

## 4. Hạng mục và tiêu chí nghiệm thu

### NR04 · Danh sách rỗng ở Gateway — APPROVED

- **Sửa:** Trong hai controller Design Reviews và Change Requests, dùng danh sách rỗng trước khi gọi `.map()`. Chuẩn hóa giá trị tổng bị bỏ trên wire thành 0 ở ranh giới sáu RPC trước khi tính `meta.totalPages`. Dùng mapper phân trang hiện có và giữ kiểm tra kiểu cho giá trị tổng thực sự có trong phản hồi. Các query hiện tại, phạm vi dữ liệu và bảng nguồn giữ theo từng route. Riêng Allocations vẫn cần `orderId` hoặc `ringItemId`.
- **Bằng chứng:** Phép kiểm với protobuf của sáu RPC cho thấy danh sách rỗng bị lược bỏ và tổng 0 gửi tường minh được giữ. Hai route thiết kế có lỗi trên phản hồi rỗng bình thường. Bốn route còn lại cần phòng trường hợp phía gửi bỏ `total`. Các điểm sửa gồm [Design Reviews](../../../apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts#L59), [Change Requests](../../../apps/api-gateway/src/modules/personalization/change-requests/controllers/admin-change-requests.controller.ts#L54) và [mapper phân trang](../../../apps/api-gateway/src/common/mappers/paginated-success.mapper.ts).
- [ ] Cả sáu route cho HTTP 200 với `data: []`, `meta.total: 0`, `meta.totalPages: 0` và nguyên `page/limit` khi tập lọc rỗng.
- [ ] Kiểm từng trường vắng độc lập, tổng 0 gửi tường minh và trang ngoài phạm vi với tổng khác 0. Xác nhận lọc và quyền truy cập hiện có vẫn hoạt động.

### NR06a · Mô tả số dư hoàn — APPROVED

- **Sửa:** Cập nhật Swagger và mô tả hợp đồng của R15. `refundable` là số tiền còn lại của giao dịch gốc sau hoàn đã hoặc đang xử lý. `refundableByRingItem` là số dư phân bổ trên chính giao dịch đó. Trần hoàn theo biên nhận trả nhẫn được kiểm riêng tại ORDER-023. Giữ nguyên tên trường và phép tính của cả hai API trong đợt này.
- **Nguồn:** [Swagger R15](../../../apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts#L55), [đọc số dư](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-claim-finance.repository.ts#L348), [MF04-BR19](../../requirements/MF04.md#7-business-rules).
- [ ] Swagger và tài liệu FE mô tả hai số dư đúng ngữ nghĩa. Dữ liệu phản hồi cũ vẫn đọc được. Ca nhẫn có plan đã dùng xác nhận số dư và trần hoàn là hai giá trị riêng.

### NR02 · Placement bất biến sau Submit — APPROVED

- **Sửa:** Giữ kết xuất artwork ngoài khóa. Trong `withVersionLock` đang dùng chung với Submit, đọc lại phiên bản hiện hành và trạng thái từ Commerce trước khi chuyển trạng thái hoặc ghi placement. Đối chiếu với phiên bản đã dùng để tạo artwork, kể cả version mới từ `CHANGES_REQUESTED`. Từ chối lần lưu đã cũ bằng 409 theo lỗi hiện có. Rà các đường chuyển trạng thái cạnh tranh với lượt ghi này để cùng tôn trọng điều kiện phiên bản, qua hợp đồng Commerce khi cần. Chỉ công bố placement/hash và tham chiếu asset sau khi kiểm tra thành công.
- **Hợp đồng và dữ liệu:** Giữ `expectedVersionId` của Save và `expectedPlacementHash` của Submit theo hợp đồng hiện có. Operations ghi `personalization.personalization_placements`, Commerce giữ quyền sở hữu `ordering.ring_item_versions`. [Save](../../../apps/operations-service/src/modules/personalization/placement/application/placement.use-cases.ts#L108) · [Submit](../../../apps/operations-service/src/modules/personalization/placement/application/design-approval.use-cases.ts#L143)
- [ ] Khi Save và Submit chạy đồng thời trên cùng version, kết quả hợp lệ theo thứ tự khóa. Nếu Submit hoàn tất trước, Save cũ trả 409 và placement/hash dùng trong preview của Manager giữ nguyên.
- [ ] Kiểm Save bình thường ở trạng thái cho phép, tạo phiên bản mới khi Manager yêu cầu chỉnh sửa, phiên bản đã đổi, lỗi xử lý artwork và quyền chủ đơn.

### NR01 · Một mốc hết hạn P1 — APPROVED

- **Đã chốt:** Cả hai nhánh có đủ 24 giờ trả P1. All-NONE tính từ lúc khách xác nhận Final Quote. FP/SW tính từ lúc tạo đơn. Mỗi link PayOS có hạn riêng tối đa 15 phút và chịu giới hạn giữ vật tư hiện có. Dùng mốc P1 chung cho UI, đối soát và hết hạn đơn.
- **Sửa sau khi chốt:** Tập trung quy tắc vào Commerce và dùng ở `nextPayment.expiresAt`, điều kiện tạo link PayOS, phân loại theo thời điểm thanh toán và job hết đơn/nhả vật tư. Giữ mốc hết hạn riêng theo từng link ngắn hạn và giới hạn giữ vật tư hiện có. Rà các đơn đang chờ và link đã phát hành. Với timestamp giao dịch chưa xác minh, dùng luồng đối soát hiện tại. Phân loại giao dịch đến muộn theo thời gian thanh toán đã xác minh.
- **Hợp đồng và dữ liệu:** Giữ `quoteId` khi xác nhận, `expectedQuoteId` khi tạo link và cấu trúc `nextPayment`. Commerce kiểm `ordering.orders`, `ordering.quotes`, `ordering.payment_transactions` và vật tư trong `inventory.allocations`. [Quy tắc P1 hiện tại](../../../apps/commerce-service/src/modules/ordering/ordering-core/application/ordering-state.ts#L282) · [MF01-S06](../../requirements/MF01.md#4-main-flow) · [MF02](../../requirements/MF02.md)
- [ ] Cùng một Order hiển thị đúng hạn, chặn tạo link tại biên đã chốt và hết đơn/nhả vật tư theo cùng policy. Kiểm quote cũ có `validUntil` và xác nhận sau mốc này.
- [ ] Kiểm trước, đúng và sau hạn với đồng hồ cố định, webhook đến muộn, đối soát lại, đơn đang chờ và link tạo lại. Kiểm All-NONE tự chốt, All-NONE chờ Manager và FP/SW. P1 quá hạn không đưa đơn vào sản xuất. P2/P3 giữ hành vi hiện tại.

### NR03 · Ràng buộc preview khi cấp vật tư — APPROVED

- **Sửa Operations:** Chuyển `expectedPlanFingerprint` qua `AllocateProductionMaterials` cho Work Order gốc. Commerce băm lại ID lô, số lượng và ID đá chứng nhận từ dữ liệu khóa hoặc allocation đã commit. Cách này dùng chính fingerprint đã xác nhận và cho phép retry nếu kho đã được ghi nhưng Work Order chưa lưu. Đường remake/Claim giữ hợp đồng riêng.
- **Sửa Commerce:** Thêm trường tùy chọn tương thích ngược trong proto và TypeScript. Trong transaction cấp vật tư, tính tập vật tư thực tế dưới khóa kho hiện có trước khi ghi. So sánh đầy đủ lô, lượng và đá. Nếu khác, trả 409 `PLAN_CHANGED` theo hợp đồng hiện có và để transaction kết thúc mà không ghi cấp phát. Rà đường replay theo `attemptId` để chỉ dùng lại allocation phù hợp với yêu cầu hiện hành.
- **Xử lý dở dang:** Operations hiện tạo package và attempt trong `prepare()` trước khi gọi Commerce. Dùng lại đúng bản chuẩn bị theo lock/ring/attempt khi thử lại, hoặc dọn phần chuẩn bị chưa có cấp phát theo quy tắc hiện có nếu không tái sử dụng được. Kiểm riêng lỗi sau khi Commerce đã cấp phát nhưng trước khi lưu Work Order, để lần thử lại hoàn tất trên cùng attempt hoặc báo xung đột rõ ràng. Khi triển khai hợp đồng gRPC, chỉ kích hoạt luồng gửi ràng buộc sau khi Commerce đã hỗ trợ kiểm tra.
- **Dữ liệu:** Commerce sở hữu `inventory.stock_lots`, `inventory.allocations` và `inventory.inventory_movements`. Operations sở hữu `production.production_packages`, `production.production_attempts` và `production.work_orders`. [Planning](../../../apps/operations-service/src/modules/production/work-orders/application/work-order-planning.use-cases.ts#L290) · [Prepare](../../../apps/operations-service/src/modules/production/work-orders/infrastructure/prisma-work-order.repository.ts#L285) · [Allocate](../../../apps/commerce-service/src/modules/inventory/inventory-core/infrastructure/prisma-inventory.repository.ts#L322)
- [ ] Khi tập vật tư vẫn khớp, Work Order dùng đúng lô và đá của preview. Khi tồn kho đổi hoặc không còn đủ, request có fingerprint lỗi rõ ràng, không tạo Work Order hay ghi cấp phát ngoài preview.
- [ ] Kiểm thử lại cùng `requestId`, lỗi giữa hai service, phiên bản tuyến thay đổi và caller cũ không gửi fingerprint. Sổ tồn kho, allocation và Work Order mỗi loại chỉ ghi một lần cho lần cấp phát đã thành công.

### NR05 · Bộ lọc danh sách Transactions — APPROVED

- **Đã chốt:** `status` là query đơn, `stages` nhận tham số lặp lại. All Transactions giữ giao dịch lịch sử, phí và hoàn tiền. Deposits gồm `DEPOSIT_P1` và `MILESTONE_P2`. Final Payments gồm `FINAL_P3`. Hai tab này gửi thêm `transactionType=PAYMENT` vì refund giữ stage của khoản thanh toán gốc.
- **Sửa sau khi chốt:** Nối DTO và Swagger qua `ListAdminPayments` tới Commerce. Kết hợp bộ lọc với `orderId/claimId` bằng điều kiện AND và trạng thái thanh toán trong nhóm stage tương ứng. Reuse cùng điều kiện Prisma cho `findMany` và `count` trên `ordering.payment_transactions` trước phân trang. Giữ kiểm quyền và cách gắn chứng từ theo phạm vi hiện tại. [DTO](../../../apps/api-gateway/src/modules/ordering/payments/dto/admin-claim-payments.dto.ts#L12) · [Repository](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-claim-finance.repository.ts#L278)
- [ ] Kiểm nhiều trang, lọc riêng và kết hợp, tổng sau lọc, trang rỗng, giá trị enum sai trả 400 và kết quả của caller không truyền bộ lọc.

### NR06b · Trần hoàn theo biên nhận — APPROVED

- **Đã chốt:** `GET /api/v1/admin/payments/:transactionId/refund-limit?claimId=<uuid>` đọc `maximumRefundAmount`, `currency`, ID giao dịch, Claim, nhẫn và biên nhận. Route dùng `ORDER_MANAGE_OPERATIONS` như route tạo hoàn. Thiếu biên nhận hợp lệ hoặc biên nhận thuộc đơn khác trả 409.
- **Sửa nếu được duyệt:** Dùng chung phần tính trần giữa đường đọc và lệnh hoàn trong Commerce. Tính mức còn có thể hoàn từ số dư giao dịch, phần phân bổ đúng nhẫn và trần của locked Final Quote sau điều chỉnh theo Order, loại phần phí giao, khấu trừ plan đã dùng và khoản hoàn đã/đang xử lý. Tái kiểm tra nguyên tử trong transaction tạo hoàn. Đọc biên nhận từ Operations qua hợp đồng đang có. Bảng chính gồm `ordering.payment_transactions`, `ordering.payment_item_allocations`, `ordering.quote_items` và `ordering.final_confirmations`. [Tính trần tại bước tạo hoàn](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-ordering-payments.delegate.ts#L303)
- [ ] Kiểm đơn một/hai nhẫn, adjustment toàn đơn, plan đã dùng, hoàn trước đó, chứng từ sai ngữ cảnh và giá trị thay đổi giữa lúc đọc và lúc gửi lệnh.

### NR07 · Trạng thái kích hoạt Memory — APPROVED

- **Đã chốt:** `ACTIVATING` khi tác vụ còn trong hàng đợi hoặc còn retry. `FAILED` chỉ khi worker ghi kết quả lỗi cuối. Nếu sự kiện cũ thiếu kết quả hoặc Operations không truy cập được, API bỏ trường trạng thái suy ra cho thẻ PENDING. Mốc 30 phút của G12.1b được thay bằng kết quả tác vụ thực tế.
- **Sửa sau khi chốt:** Để Operations cung cấp trạng thái tác vụ theo nhẫn qua hợp đồng nội bộ. Tái sử dụng dữ liệu `fulfillment.fulfillment_events` khi đủ bằng chứng, ghi rõ kết quả cuối của worker nếu dữ liệu cũ chỉ có `processed_at`. Định nghĩa fallback cho sự kiện cũ thiếu kết quả hoặc lúc RPC mất kết nối. Experience ưu tiên `memory.memory_cards` đã ACTIVE rồi mới suy trạng thái bằng thông tin bàn giao và tác vụ. Bảo toàn retry idempotent, quyền truy cập thẻ và Order `COMPLETED`. [Card query](../../../apps/experience-service/src/modules/memory/cards/application/card-query.use-cases.ts#L31) · [Worker](../../../apps/operations-service/src/modules/fulfillment/handover/infrastructure/handover-follow-up.worker.ts#L63)
- [ ] Kiểm trước bàn giao, đang retry quá 30 phút, phục hồi lên ACTIVE, kết quả cuối, dữ liệu cũ và mất kết nối. Xác nhận hoàn tất bàn giao và Maintenance Plan xử lý độc lập.

### NR09 · Quyết định Claim và xác nhận settlement — APPROVED

- **Đã chốt:** Portal và BE dùng MF04-BR31 ngày 08/12. Một Manager quyết định Claim mới và quyết định có hiệu lực ngay. `CONFIRM_PROPOSAL` chỉ đóng đề xuất cũ chưa xử lý, bất kỳ Manager hợp lệ nào cũng có thể xác nhận. Xác nhận settlement tiếp tục yêu cầu Manager khác người nộp chứng từ.
- **Thực hiện:** Nếu chốt theo BE hiện tại, cập nhật đặc tả chung và tiêu chí nghiệm thu FE. Ghi rõ hai bước độc lập, gắn với `after_sales.claims`, `after_sales.claim_events` và metadata chứng từ trong `ordering.payment_transactions`. [MF04-BR31](../../requirements/MF04.md#7-business-rules) · [Quyết định Claim](../../../apps/operations-service/src/modules/after-sales/claims/infrastructure/prisma-claim-resolution.repository.ts#L440) · [Xác nhận settlement](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-claim-finance.repository.ts#L610)
- [ ] Nghiệm thu Claim mới, đóng đề xuất cũ và xác nhận chứng từ riêng. Người đã nộp chứng từ nhận 409 khi tự xác nhận. Người đủ quyền khác xác nhận với đúng phiên bản chứng từ.

### NR10 · Phạm vi màn Customers — APPROVED

- **Đã chốt:** Tra liên hệ nhận hàng theo từng đơn qua ORDER-006. Giữ quyền `ORDER_READ_OPERATIONS`. FE dùng một dòng mỗi đơn, với tiêu đề và nhãn thể hiện số đơn và người nhận. [Tìm kiếm theo đơn](../../../apps/api-gateway/src/modules/ordering/order-management/dto/list-admin-orders.query.dto.ts#L43)
- [ ] Nếu chọn tra theo đơn, dữ liệu và nhãn UI thể hiện liên hệ theo từng đơn. Nếu chọn danh bạ, mỗi người mua chỉ có một mục theo quy tắc đã duyệt và tổng hợp/phân trang diễn ra phía BE sau khi áp quyền.

### NR11 · DATA_RIGHTS — APPROVED

- **Đã chốt:** Experience quản lý hồ sơ trong `platform.privacy_requests` và audit trong `platform.audit_logs`, cả hai bảng đã có trong baseline. Khách xác minh gửi yêu cầu cho dữ liệu của chính mình. Admin xác minh, ghi quyết định, lý do tạm giữ và kết quả xử lý thủ công. Phạm vi tự động xuất/xóa hoặc thu hồi cần được duyệt riêng. [MF04-BR34](../../requirements/MF04.md#7-business-rules) · [Checklist AFTER-017/018](../../api/main-flow-api-checklist.md#L616) · [RBAC](../../architecture/iam-permission-matrix.md)
- **Hợp đồng:** `POST /api/v1/data-rights/requests` nhận `requestId` và `requestType`. Truy cập bằng `DATA_RIGHTS_REQUEST_OWN` hoặc guest đã xác minh. Admin có `DATA_RIGHTS_PROCESS` dùng `GET /api/v1/admin/data-rights/requests` để lọc/phân trang, `GET .../:caseId` để xem hồ sơ và lịch sử, `POST .../:caseId/decisions` để gửi `decision`, `expectedRevision` và `reason`. Gửi lại cùng UUID khi nộp hồ sơ trả hồ sơ cũ. Khi revision quyết định đã đổi, trả 409 để Admin tải lại. Cập nhật hồ sơ và audit nằm trong một transaction.
- **Vòng đời:** `SUBMITTED` → `VERIFY` → `UNDER_REVIEW`. Admin có thể `HOLD` với lý do retention/Order/Claim rồi `RESUME`. `APPROVE` → `START` → `COMPLETE` hoặc `FAIL` ghi kết quả quản lý thủ công. `REJECT` đóng hồ sơ với lý do. Quyết định phải khớp revision hiện tại.
- [ ] Nghiệm thu yêu cầu xuất/xóa/thu hồi hợp lệ, trường hợp phải giữ dữ liệu, người yêu cầu sai chủ thể, Admin thiếu quyền, và lỗi một phần có thể thử lại với cùng hồ sơ.

## 5. Bàn giao Portal

- **Transactions:** All Transactions gửi `status` nếu người dùng chọn trạng thái. Deposits dùng `stages=DEPOSIT_P1&stages=MILESTONE_P2&transactionType=PAYMENT`. Final Payments dùng `stages=FINAL_P3&transactionType=PAYMENT`. Dùng `meta.total` và `meta.totalPages` trả về cho tập đã lọc.
- **Hoàn trả nhẫn:** Sau khi có Claim và biên nhận trả nhẫn, tải `maximumRefundAmount` qua API đọc trần. Nếu lệnh hoàn trả 409 sau khi màn hình đã đọc, tải lại trần trước khi cho gửi lại.
- **Claim:** Thay đoạn maker-checker của MF04-BR31 trong Portal bằng quy tắc đã duyệt tại NR09. Kiểm độc lập quyết định Claim và xác nhận chứng từ hoàn tiền. `CONFIRM_PROPOSAL` xuất hiện cho hồ sơ thật sự có đề xuất cũ.
- **Customers:** Dùng `GET /api/v1/admin/orders` và diễn giải dữ liệu theo liên hệ nhận hàng của từng đơn.
- **Digital Memory:** Hiển thị `ACTIVATING` khi hệ thống đang xử lý hoặc sẽ tự thử lại. Khi trạng thái kỹ thuật không xác định, dùng trạng thái thẻ hiện có. `FAILED` dành cho lỗi cuối đã được worker ghi nhận.
- **DATA_RIGHTS:** Dùng các route trong NR11. UI Admin hiển thị lý do tạm giữ và lịch sử quyết định. Các thao tác tự động trên tài sản hoặc dữ liệu cần hợp đồng riêng.

## 6. Kiểm tra và bàn giao từng đợt

- [x] Duyệt trong chat và ghi các quyết định tại từng mục.
- [x] Chạy hồi quy cục bộ với đồng hồ cố định cho NR01, fixture kiểm phiên bản Placement và kiểm cấp phát trước khi ghi cho NR02/NR03, phân trang cho NR04 và trạng thái retry của NR07.
- [x] Chạy các bước của `npm run verify` trên bản cuối bằng Node 20.19. Typecheck, lint, Jest, proto, boundary, guardrails và Gateway boot đều đạt. Build Gateway, Commerce, Operations và Experience đều đạt.
- [ ] Nghiệm thu tích hợp cho các luồng có phiên Manager, Customer, guest, PayOS hoặc dữ liệu bàn giao test khi môi trường sẵn sàng. Ghi bằng chứng, commit và kết quả PASS/FAIL/NOT RUN trong bảng dưới.

| Ngày | Mục | Kết quả | Bằng chứng |
| --- | --- | --- | --- |
| 08/12/2026 | NR04 | Đối chiếu baseline | Protobuf của sáu RPC và mapper đã được kiểm cục bộ ở lượt review. |
| 08/12/2026 | NR01–NR11 | Đã duyệt | Quyết định cho từng mục có ở phần trên. Các thay đổi đang ở workspace backend. |
| 08/12/2026 | NR01–NR07, NR11 | PASS hồi quy cục bộ | 87 test tập trung qua, gồm test với kho và thanh toán giả lập. Jest toàn repo cho 264 pass và 5 skip. |
| 08/12/2026 | NR09–NR10 | Sẵn sàng bàn giao BE | Quy tắc và hướng sử dụng API ở mục 5. Kết nối hiện tại chưa đọc được file MF04 của Portal. |
| 08/12/2026 | Backend | PASS kiểm tra tĩnh, build và boot | Không có lỗi typecheck, lint, proto hoặc boundary. Guardrails 13 pass. Gateway boot đọc Swagger với 307 thao tác. |
