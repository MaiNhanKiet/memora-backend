# Xử lý danh sách vấn đề API còn mở của FE (FE_RES) · kế hoạch

## 1. Metadata

- Nguồn: `FE_RES.md` của FE ngày 07/12/2026 (34 mục, đối chiếu BE `main` `35acbb9`, Swagger deploy 297 thao tác). Bản có cột kết luận và phương án của BE nằm ở máy Kiệt (thư mục Downloads). Cập nhật lại file đó sau khi làm xong.
- Service: Gateway, Commerce, Operations, Experience, IAM.
- Plan status: APPROVED (Kiệt, 07/12/2026, qua câu hỏi): duyệt cả sáu đợt A–F, gồm migration `gallery_images`, route mới đợt D, đổi auth đợt E và mở quyền guest G01a.
- Updated: 2026-12-07

## 2. Kết quả đối chiếu (đọc code, chưa chạy ca đồng thời trên dữ liệu thật)

| Kết luận | Số mục | Mục |
| --- | --- | --- |
| Lỗi BE | 21 | G01a, G03.1a, G03.2a, G05.1a (một phần), G05.2a, G05.3a, PERSO-041, G09.3b, G09.3c, G09.4d, G10.1b, ORDER-026, G11.4b, AFTER-010, AFTER-009 (một phần), G08.4a, CATAL-011/018, G08.5a, INVEN-013, G12.1b, MEMOR-008 |
| Đúng thiết kế hiện tại, đã chốt requirement mới | 7 | ORDER-015, G03.3, IAM link Google, G08.1a, G07, CATAL-013/014/020, G02c |
| Không lỗi | 1 | G05.2b (use case đã chặn hai yêu cầu sửa cùng hoạt động: tính cả `SUBMITTED` và `APPROVING`) |
| Chưa kiểm đủ lúc đối chiếu, đã kiểm bổ sung (đều đúng như FE mô tả) | 5 | G09.4e, G11.1b, AFTER báo giá staff, ORDER-023, INVEN gia hạn (xem đợt F) |

## 3. Quyết định đã chốt (Kiệt, 07/12/2026, qua câu hỏi)

| Mục | Quyết định |
| --- | --- |
| G01a | Mở mọi route đơn, báo giá, thanh toán cho guest đã xác minh email (`AllowGuest({ verified: true })`). Service chủ tiếp tục kiểm chủ đơn theo actor. |
| **All-NONE thanh toán** (thay quyết định mục 5b của `fe-handoff-remediation.md`) | Checkout vẫn tự chốt Final Quote và lưu xác nhận. Đơn chờ **P1 30%**, chỉ qua PayOS, hạn 24 giờ (hoặc hạn Final Quote nếu ngắn hơn); quá hạn tự hủy đơn và giải phóng đá, phôi. **Production Lock chỉ tạo sau khi P1 thành công.** **P3** (70% còn lại) trả sau khi QC đạt (`READY_FOR_HANDOVER`). Mục đích: tránh đặt rồi không nhận. |
| ORDER-015 | Nhánh ngoại lệ All-NONE (`PENDING_MANAGER`): chưa thu gì khi chờ Manager; khách xác nhận Final Quote rồi mới trả P1. Khách, kể cả guest đã xác minh, được gọi route từ chối trực tiếp; chưa trả nên không phải hoàn. |
| G03.3 | Giữ nguyên: claim-guest nhận toàn bộ giỏ guest. Không đổi code. |
| IAM link Google | Lưu OAuth `state` phía server (Redis, TTL như hiện tại) gắn với `linkIntentId`, trả `state` cho BFF; callback chấp nhận `state` từ query khi không có cookie. Giữ PKCE. Làm theo skill `auth-change-review`. |
| G08.1a | Preview trả `planFingerprint` (băm lô phôi và đá). Tạo Work Order nhận `expectedPlanFingerprint` tùy chọn; lô đã đổi thì 409 `PLAN_CHANGED`. Không gửi thì giữ hành vi cũ. |
| G07 | Giữ quy tắc MF02-AF15 (Manager nhập chi phí thực tế kèm bằng chứng, tối đa số khách đã trả, nay gồm P1). Thêm `suggestedCost` = giá vốn phôi và đá đã xuất cho lệnh sản xuất theo sổ kho; tiền công Manager cộng thêm kèm bằng chứng. Lưu cả gợi ý và số duyệt để audit. |
| G02c | Rào tối thiểu cho cấp/gỡ quyền theo vai trò: không gỡ quyền quản trị vai trò/quyền khỏi `ADMIN`; không cấp quyền quản trị cho `CUSTOMER`; ghi audit mỗi thay đổi. |
| G08.4a | Publish bắt buộc `glbAssetKey` không rỗng và tải được (409 `TEMPLATE_ASSET_REQUIRED`); sửa mẫu chặn chuỗi rỗng; publish nhận `expectedUpdatedAt` tùy chọn. Thêm gallery: cột `gallery_images` (JSONB) trong `catalog.ring_templates`, không tạo bảng riêng. Mỗi phần tử `id`, `asset_key`, `sort_order`, `is_primary`; lưu asset key, không lưu presigned URL. Tối đa 5 ảnh/mẫu, 5 MB/ảnh, JPEG/PNG/WebP. Cho thêm, xóa, thay, sắp xếp, chọn ảnh đại diện; upload qua presigned URL, độc lập với GLB. Publish bắt buộc đúng một ảnh đại diện. |
| CATAL-013/014/020 | Vẫn cho sửa biến thể của mẫu đang bán. Chặn tạo biến thể khi mẫu `ARCHIVED`. Tạo và sửa nhận `expectedTemplateUpdatedAt` tùy chọn; mẫu đã đổi thì 409. |
| G12.1b | Thêm `activationState = ACTIVATING` khi bàn giao xong và còn trong cửa sổ thử lại 30 phút; quá cửa sổ mà thẻ vẫn `PENDING` mới là `FAILED`. |
| MEMOR-008 | Mỗi mục trong `PUT /memory/cards/{cardId}/contents` nhận `status` tùy chọn (`ACTIVE` hoặc `HIDDEN`), mặc định `ACTIVE`. |
| PERSO-041 | Đọc lại trạng thái đồng ý trong giao dịch xóa nguồn; đã thu hồi thì dừng. Trạng thái nhẫn (Commerce) kiểm trước như hiện tại; chấp nhận khoảng hở ngắn. |
| AFTER-010 | Route mới `GET /admin/claims/{claimId}/work-order-options` (tuyến và `routeVersion` theo ngữ cảnh claim, quyền như tạo lệnh sửa). `POST /admin/claims/{id}/work-orders` nhận `expectedRouteVersion` tùy chọn. API tuyến của sản xuất giữ nguyên. |
| Hạn P1 All-NONE | 24 giờ **tính từ lúc khách xác nhận Final Quote**: nhánh tự chốt là lúc tạo đơn; nhánh chờ Manager là lúc khách xác nhận Final Quote do Manager phát hành (không tính thời gian chờ Manager). |
| G02c (mã cụ thể) | Không gỡ `IAM_RBAC_MANAGE` và `IAM_USER_ROLE_ASSIGN` khỏi `ADMIN`. Không cấp bất kỳ mã `IAM_*` hoặc `DATA_RIGHTS_PROCESS` cho `CUSTOMER`. |
| G08.4a (storage, route) | Thêm env `COMMERCE_CATALOG_STORAGE_*` (endpoint, bucket, access key) trỏ vào bucket đang phục vụ `CATALOG_CDN_BASE_URL`; thiếu biến thì API upload trả 503. Hai route: `POST /admin/catalog/templates/{id}/gallery/upload-urls` (cấp presigned URL, kiểm loại file và tối đa 5 MB) và `PUT /admin/catalog/templates/{id}/gallery` (gửi cả danh sách: thêm, xóa, thay, sắp xếp, chọn đại diện trong một lần, kèm `expectedRevision`; BE kiểm file tồn tại, đúng loại, đúng kích thước). |
| G11.1b | **Quyết định claim chỉ cần một Manager**: bỏ bước đề xuất và xác nhận của Manager thứ hai, quyết định có hiệu lực ngay. Giữ `CONFIRM_PROPOSAL` để đóng các đề xuất đang chờ (dữ liệu cũ). Sửa `docs/requirements/MF04.md` theo. Không đổi bước xác nhận chứng từ hoàn tiền (người xác nhận vẫn phải khác người nộp, G11.4b). |
| AFTER báo giá staff | Route mới `GET /admin/claims/{claimId}/quotes`, quyền như route tạo báo giá dịch vụ; trả dữ liệu như khách thấy (dòng giá, khoản chuyển từ báo giá cũ, số còn thu) kèm trạng thái thanh toán. |
| INVEN gia hạn | Route mới `GET /admin/inventory/allocations?orderId=&ringItemId=&status=`, quyền như route gia hạn; trả allocation, đá hoặc lô, trạng thái, `expiresAt`. |
| G09.4e | `GET /admin/fulfillment/deliveries` thêm `windowNotice` (trạng thái, thời điểm gửi), `windowResponse`, `rescheduledAfterNotice`. Chỉ thêm trường. |
| ORDER-023 | `GET /admin/payments` thêm `refundable` (tổng còn hoàn) và `refundableByRingItem[]`, tính theo phân bổ đang dùng khi tạo yêu cầu hoàn. Chỉ thêm trường. |

### Tài liệu phải sửa theo quyết định All-NONE (trước khi code)

- `docs/requirements/MF01.md`: MF01-BR27 ("All-NONE không tạo P1/P2"), bảng trạng thái sau Create Order (dòng "P1 30% trong MF01").
- `docs/requirements/MF02.md`: MF02-BR24 và ví dụ "payment credit = 0đ", mục Certified Gemstone & cancellation ("All-NONE không có tiền thanh toán ban đầu").
- `docs/plans/archive/fe-handoff-remediation.md` mục 5b: ghi rõ quyết định thanh toán đã được thay bởi kế hoạch này.
- `docs/api/main-flow-api-checklist.md` và Swagger của `POST /orders`, payments.

## 4. Nguyên tắc

1. Trường mới trong request luôn tùy chọn; không gửi thì giữ hành vi cũ.
2. Quyết định nghiệp vụ ghi vào `docs/requirements/` trước khi code.
3. Mỗi mục có test tập trung; test tạm của đợt xóa sau khi chạy. `npm run verify -- --build` qua trước khi merge.
4. Mỗi đợt một nhánh từ `dev` mới nhất. Kiệt cho phép (07/12/2026): xong đợt và verify qua thì tự commit, merge vào `dev`, push `dev`, rồi sang đợt sau. **Không** tự release `main`, không chạy migration trên server; cuối cùng hỏi Kiệt.
5. Cách làm: giao từng nhóm việc cho subagent; Claude đọc diff, chạy verify, sửa rồi mới commit.
6. Xong mỗi đợt: cập nhật checklist API, ghi tiến độ ở mục 7, gom danh sách thay đổi cho FE. Cập nhật `FE_RES.md` khi xong toàn bộ.

## 5. Lộ trình

Trạng thái ban đầu: `PROPOSED` (làm khi đợt được duyệt) hoặc `NEEDS_REVIEW` (cần duyệt riêng: migration, route mới, đổi auth). Ngày 07/12/2026 Kiệt đã duyệt toàn bộ, kể cả các dòng `NEEDS_REVIEW`.

### Đợt A · chặn luồng chính (sửa nhỏ, không migration)

| Mục | Việc | Service | Trạng thái |
| --- | --- | --- | --- |
| G01a | `AllowGuest({ verified: true })` cho `POST/GET /orders`, `GET /orders/{id}`, `GET quotes`, `GET quotes/{quoteId}`, `POST final-confirmations`, `POST quotes/confirm`, `GET final-confirmations`, `POST/GET payments`, `GET payments/{transactionId}`. Kiểm từng use case chấp nhận actor `VERIFIED_GUEST` và chặn đơn của người khác. | Gateway, Commerce (kiểm) | PROPOSED |
| ORDER-015 | Hai route `reject` nhận guest đã xác minh (`toActorFromUserOrGuest`); use case từ chối chấp nhận actor guest. | Gateway, Commerce | PROPOSED |
| G03.1a | Thêm `updatedAt` vào `CartItemDraftDto`, mapper giỏ và bản nháp, contract. | Gateway, Commerce, contracts | PROPOSED |
| G09.3c | `SEND_DELIVERY_WINDOW`: điểm có thông báo D-1 cũ đã thất bại thì đặt lại hàng chờ; điểm `SENT` không đụng. | Operations | PROPOSED |
| G09.4d | Hẹn lại do sự cố vận hành (delivery lượt đầu, `operationalRecovery`) không đi qua cổng tiền lượt giao lại; sửa `getRedeliveryPaymentContext`, đối soát hạn tiền và điều kiện xếp chuyến (đọc `prisma-delivery-trip.repository.ts` quanh dòng 1793 và `process-pickup-notification.use-case.ts` quanh dòng 477 trước). `GET handover` tách nhóm trường giao lại và hẹn lại vận hành. | Operations, Gateway | PROPOSED |
| ORDER-026 | Retry link thanh toán dịch vụ: PayOS `PENDING`, đúng số tiền, chưa lưu URL thì hủy link cũ (kiểm khớp), đóng attempt, tạo link mới. Test ngắt giữa tạo link và lưu link. | Commerce | PROPOSED |
| G05.1a | Kiểm `PUT placement` có chặn khi version khác `DRAFT`; nếu chưa, chặn hoặc dùng chung advisory lock theo `ringItemVersionId` với `submit-review`. | Operations | PROPOSED |
| G10.1b | Cấp lại QR: phiên đang `VERIFIED` thì 409 `SESSION_ALREADY_VERIFIED`; chỉ hủy `CREATED`/`EXPIRED`. | Operations | PROPOSED |

### Đợt B · All-NONE cọc P1 30%

| Bước | Việc | Service | Trạng thái |
| --- | --- | --- | --- |
| B1 | Sửa tài liệu theo mục 3 ("Tài liệu phải sửa"). | docs | PROPOSED |
| B2 | `POST /orders` All-NONE nhánh chốt được: giữ Final Quote, xác nhận, giữ đá trong cùng giao dịch; đơn sang `AWAITING_P1`, **không** tạo Production Lock. Nhánh `PENDING_MANAGER` giữ nguyên, sau khi khách xác nhận Final Quote thì sang `AWAITING_P1`. | Commerce | PROPOSED |
| B3 | `resolveOrderNextPayment`: `DEPOSIT_P1` 30% cho All-NONE trên Final Quote đã chấp nhận; `FINAL_P3` (phần còn lại, chỉ PayOS) ở `READY_FOR_HANDOVER`; bỏ `FULL_PAYMENT` cho đơn mới. Hạn P1 24 giờ tính từ lúc khách xác nhận Final Quote. | Commerce | PROPOSED |
| B4 | P1 thành công (webhook PayOS hoặc đối soát) thì tạo Production Lock qua `afterConfirmation` hiện có, chuyển `PRODUCTION_AUTHORIZED`. Lỗi lock giữ cơ chế thử lại hiện có. | Commerce, Operations | PROPOSED |
| B5 | Quá hạn P1: dùng lại job hết hạn P1 của FP/SW cho All-NONE, hủy đơn, giải phóng đá và phôi đang giữ. | Commerce | PROPOSED |
| B6 | Hủy sau Lock: khấu trừ tối đa bằng số đã trả (gồm P1), hoàn phần còn lại (luồng G07 hiện có). | Commerce | PROPOSED |
| B7 | Response `POST /orders` và `GET /orders/{id}` trả `nextPayment` cho P1; Swagger, checklist, danh sách gửi FE. | Gateway | PROPOSED |
| B8 | Test: tạo đơn All-NONE (guest và tài khoản) ra `AWAITING_P1` không có Lock; P1 thành công tạo Lock; quá hạn hủy và nhả đá; P3 sau QC; nhánh `PENDING_MANAGER`. | Commerce | PROPOSED |

Đã chốt khi duyệt đợt (07/12/2026):

- P3 của All-NONE **chỉ qua PayOS**; không thu tiền mặt cho P3 All-NONE (đổi so với bước thanh toán cuối hiện tại có nhận CASH).
- Các đơn All-NONE đang có trên server chỉ là dữ liệu test: không cần xử lý chuyển tiếp hay script dữ liệu; quy tắc mới áp dụng cho đơn tạo sau release.

### Đợt C · toàn vẹn dữ liệu (thêm trường tùy chọn, không migration)

| Mục | Việc | Service | Trạng thái |
| --- | --- | --- | --- |
| G05.2a | Advisory lock theo `ringItemVersionId` quanh đọc trạng thái, ghi dòng quyết định và chuyển trạng thái. | Operations | PROPOSED |
| G05.3a | ORDER-009 nhận `expectedRevision`; bản đọc trả `revision` (dùng `updated_at` nếu bảng có, nếu không băm size, Memory, lý do); 409 `VERSION_CONTENT_CHANGED:<revision>`. | Gateway, Commerce | PROPOSED |
| G03.2a | Preview Design Code trả `sourceRevision`; redeem nhận `expectedSourceRevision`; 409 `DESIGN_CODE_CHANGED:<revision>`. | Gateway, Commerce | PROPOSED |
| G09.3b | `GET handover` trả `appointmentId` và khung giờ đã gửi; `window-response` nhận `expectedAppointmentId`; 409 `APPOINTMENT_CHANGED`; ghi khung giờ vào payload sự kiện. | Gateway, Operations | PROPOSED |
| G11.4b | `settlement-evidence` nhận `expectedEvidenceRequestId`; đã có chứng từ mà không khai báo thì 409 `EVIDENCE_EXISTS:<requestId>`; lưu bản cũ vào `settlementHistory`. | Gateway, Commerce | PROPOSED |
| INVEN-013 | Điều chỉnh tồn chỉ chuyển `INACTIVE` sang `ACTIVE`; trạng thái khóa khác giữ nguyên (xác nhận tên trạng thái trong schema). | Commerce | PROPOSED |
| CATAL-011/018 | Chất liệu nhận `expectedUpdatedAt`; tương thích `GET` trả `revision`, `PUT` nhận `expectedRevision`, 409 `COMPATIBILITY_CHANGED:<revision>`. | Gateway, Commerce | PROPOSED |
| CATAL-013/014/020 | Chặn tạo biến thể khi mẫu `ARCHIVED`; `expectedTemplateUpdatedAt` cho tạo và sửa. | Gateway, Commerce | PROPOSED |
| G08.5a | Approve phiên bản giá nhận `expectedActiveVersionId`; 409 `ACTIVE_PRICE_CHANGED:<id>`. Đọc code activate rule rồi làm tương tự. | Gateway, Commerce | PROPOSED |
| G08.1a | `planFingerprint` ở preview, `expectedPlanFingerprint` khi tạo Work Order, 409 `PLAN_CHANGED`. | Gateway, Operations | PROPOSED |
| AFTER-009 | Custody `TO_JEWELER` nhận `expectedWorkOrderId`; lệch thì 409. | Gateway, Operations | PROPOSED |
| PERSO-041 | Đọc lại trạng thái đồng ý trong giao dịch `discard`. | Operations | PROPOSED |
| MEMOR-008 | `status` tùy chọn cho từng mục khi thay nội dung thẻ. | Gateway, Experience | PROPOSED |
| G12.1b | `ACTIVATING` trong 30 phút sau bàn giao; mở rộng port để biết thời điểm hoàn tất bàn giao. | Experience, Operations | PROPOSED |

### Đợt D · tính năng mới

| Mục | Việc | Service | Trạng thái |
| --- | --- | --- | --- |
| G08.4a | Migration Commerce thêm `gallery_images` JSONB (mặc định `[]`) cho `catalog.ring_templates`; API presigned upload, thêm, xóa, thay, sắp xếp, chọn ảnh đại diện; trả gallery trong bản đọc mẫu (asset key đổi sang URL CDN khi trả); publish bắt buộc GLB tải được và đúng một ảnh đại diện; chặn GLB rỗng khi sửa. Route và env theo mục 3. Kiệt thêm `COMMERCE_CATALOG_STORAGE_*` vào `server-secrets/commerce.env` trước khi release. | Commerce, Gateway | NEEDS_REVIEW (migration, route mới) |
| AFTER-010 | `GET /admin/claims/{claimId}/work-order-options` và `expectedRouteVersion` khi tạo lệnh sửa. | Gateway, Operations | NEEDS_REVIEW (route mới) |
| G07 | `suggestedCost` (giá vốn phôi và đá đã xuất) trong bản đọc yêu cầu hủy; lưu gợi ý cùng số duyệt. | Commerce, Operations | PROPOSED |
| G02c | Rào cấp/gỡ quyền theo vai trò như mục 3, kèm audit. | IAM | PROPOSED |

### Đợt E · liên kết Google qua BFF

| Mục | Việc | Service | Trạng thái |
| --- | --- | --- | --- |
| IAM link | `state` lưu Redis gắn `linkIntentId`, trả trong body; callback nhận `state` từ query khi không có cookie; giữ PKCE, chống dùng lại `state`. Rà theo `auth-change-review`, giữ test đăng nhập và refresh hiện có. **Chốt 08/12/2026:** Gateway không có Redis, nên IAM lưu `state` bằng Redis sẵn có của IAM qua 2 RPC nội bộ mới (lưu, lấy-và-xóa), có internal token. | Gateway, IAM | NEEDS_REVIEW (đổi auth) |

### Đợt F · các mục kiểm bổ sung (đã kiểm và chốt 07/12/2026)

| Mục | Việc | Service | Trạng thái |
| --- | --- | --- | --- |
| G11.1b | Bỏ bước Manager thứ hai: mọi quyết định claim có hiệu lực ngay; giữ `CONFIRM_PROPOSAL` cho đề xuất đang chờ; sửa test hai Manager; sửa MF04. | Operations, docs | PROPOSED |
| AFTER báo giá staff | `GET /admin/claims/{claimId}/quotes`. | Gateway, Commerce | PROPOSED |
| INVEN gia hạn | `GET /admin/inventory/allocations`. | Gateway, Commerce | PROPOSED |
| G09.4e | Trường thông báo và phản hồi trong danh sách deliveries. | Gateway, Operations | PROPOSED |
| ORDER-023 | `refundable`, `refundableByRingItem[]` trong danh sách payments. | Gateway, Commerce | PROPOSED |

## 6. Việc phía FE

- Gửi `X-Guest-Access` cho các route đơn, báo giá, thanh toán khi khách là guest (sau đợt A).
- All-NONE: sau checkout hiện bước trả P1 30%, đếm hạn 24 giờ; P3 qua PayOS khi đơn sẵn sàng bàn giao, không còn trả tiền mặt tại Store cho P3 All-NONE (sau đợt B).
- Gửi các trường `expected*`, `updatedAt`, `revision` mới khi có (đợt A, C).
- Portal: gallery ảnh mẫu, route tuyến theo claim (đợt D).

## 7. Nhật ký tiến độ

| Ngày | Mục | Kết quả | Bằng chứng |
| --- | --- | --- | --- |
| 2026-12-08 | G01a | PASS | `AllowGuest({ verified: true })` cho 13 handler đơn/báo giá/thanh toán; use case Commerce đã lọc theo `customerIdentityId` của guest (không đổi). Spec tạm guest đã chạy rồi xóa. Chưa kiểm bộ lọc Prisma `findOrderById` trên DB thật. |
| 2026-12-08 | ORDER-015 | PASS | Hai route reject nhận guest đã xác minh; `RejectFinalQuoteUseCase` trả 403 cho `GUEST_SESSION`. |
| 2026-12-08 | G03.1a | PASS | `CartItemDraft.updated_at = 17` (proto), contract, mapper, DTO; `cart.mapper.spec.ts` kiểm round-trip. |
| 2026-12-08 | ORDER-026 | PASS | Retry hủy link PayOS mồ côi (PENDING, chưa trả), đóng attempt, cấp link mới một lần; 2 ca thêm vào `quote-and-payment.use-cases.spec.ts`. |
| 2026-12-08 | G09.3c | PASS | Notice `DELIVERY_REMINDER_D1` FAILED được đặt lại (`processed_at = null`, `noticeAttempt + 1`); worker gửi với khóa `:retry:<n>`. Spec tạm đã chạy rồi xóa. |
| 2026-12-08 | G09.4d | PASS | Đặt lịch sau hẹn lại vận hành ghi `operationalRebookId` thay vì `redeliveryId`; `getRedeliveryPaymentContext` trả 0 cho lượt đầu có `DELIVERY_INCIDENT_REBOOK`; `rebook_reason = 18` trong `GetPickupHandoverStatusResponse`. Chuỗi đối soát → `PAID_IN_TIME` → xếp chuyến đọc từ code, chưa chạy E2E. |
| 2026-12-08 | G10.1b | PASS | Cấp lại QR khi phiên `VERIFIED` còn hạn: 409 `SESSION_ALREADY_VERIFIED`. |
| 2026-12-08 | G05.1a | PASS | Xác nhận khe hở (PUT placement đưa version về DRAFT). Thêm `withVersionLock` (advisory lock theo `ring-item-version:<id>`) cho lưu placement và submit-review. Chưa chạy trên DB thật. |
| 2026-12-08 | B1 | PASS | MF01 (BR12, BR27, S06, bảng sau Create Order, ghi chú 7.2), MF02 (BR24 và ví dụ P1 3.000.000đ, gate, vòng đời 5.2), ghi chú thay thế ở mục 5b `fe-handoff-remediation.md`. Còn vài câu lịch sử "không P1/P2" để nguyên. |
| 2026-12-08 | B2–B5 | PASS | Checkout All-NONE → `AWAITING_P1`, bỏ lock tại checkout; `resolveP1Deadline` (All-NONE: `acceptedAt` + 24h); `settleDeposit` trả `AUTHORIZE` → `afterPaidMilestone` tạo lock; P1 quá hạn → `EXPIRED_UNPAID`, nhả đá/phôi (job cũ). Tạo link P1 kiểm đá RESERVED thay vì giữ lại. |
| 2026-12-08 | B6 | PASS | Không đổi code: `finish()` hủy sau Lock tính credit = tổng giao dịch SUCCEEDED trừ hoàn (gồm P1), khấu trừ ≤ credit. |
| 2026-12-08 | B7 | PASS | `CreateOrderResponse.next_payment = 15` (proto); `FINAL_P3` cho All-NONE; tiền mặt All-NONE 409 `CASH_NOT_ALLOWED`; Swagger cập nhật. |
| 2026-12-08 | B8 | PASS | Sửa `ordering-state.spec.ts`, `create-order.use-case.spec.ts`; spec tạm (lock sau P1, retry, từ chối tiền mặt) chạy rồi xóa. Chưa test: job hết hạn P1 trên DB, webhook thật, rollback. `npm run verify -- --build` PASS (247 test), boundaries cảnh báo cũ. |
| 2026-12-08 | Đợt C (14 mục) | PASS | G05.3a (`revision` băm nội dung, điều kiện trong `updateManyAndReturn`), G03.2a (`sourceRevision`, kiểm trong giao dịch redeem), G11.4b (`expectedEvidenceRequestId`, `settlementHistory`), CATAL-011/018, CATAL-013/014 (sửa mẫu nay cập nhật `updated_at`; CATAL-020 chính sách resize không đổi), G08.5a (approve + activate rule, khóa advisory theo phạm vi), INVEN-013 (`BLOCKED` giữ nguyên), G05.2a (`withVersionLock`), G09.3b, G08.1a (còn khe hở giữa preview mới và allocate của Commerce), AFTER-009, PERSO-041, MEMOR-008, G12.1b (handler Operations trả `completedAt`). Proto chỉ thêm field. `npm run verify -- --build` PASS (253 test), boundaries cảnh báo cũ. Không chạy DB thật; nhiều spec tạm đã xóa nên phần repository chưa có test cố định. |
| 2026-12-08 | Đợt D | PASS | G08.4a: migration `20261208090000_template_gallery_images` (cột `gallery_images` JSONB + CHECK mảng, chưa chạy trên DB), env `COMMERCE_CATALOG_STORAGE_*`, 2 route gallery, quy tắc publish; mẫu `ACTIVE` không được bỏ ảnh đại diện (Claude bổ sung khi review). Ảnh bị bỏ khỏi danh sách chưa xóa khỏi bucket. AFTER-010: RPC `ListClaimWorkOrderOptions`, route mới, `expected_route_version = 6`. G07: `suggestedCost` từ allocation CONSUMED hoặc ALLOCATED cho attempt đã bắt đầu, lưu ở `decision_snapshot.suggestedCost`. G02c: 2 chặn + audit `role_permission_granted/revoked`; `RevokeRolePermissionRequest.revoked_by_user_id = 3`. `npm run verify -- --build` PASS (261 test), boundaries cảnh báo cũ. |
| 2026-12-08 | Đợt E | PASS | RPC `SaveGoogleLinkOAuthState` (IAM kiểm access token và intent của chính user) và `ConsumeGoogleLinkOAuthState` (`GETDEL`, khóa `iam:google-link:oauth-state:<sha256>`, TTL kẹp 1–900 giây), trong controller có `InternalGrpcAuthGuard`. Callback dùng cookie trước, sau đó mới tra IAM; đăng nhập vẫn chỉ cookie. Rủi ro gắn chéo tài khoản được chặn bởi bước xác nhận khi email Google khác email tài khoản. Spec tạm (10 test) đã chạy rồi xóa; `npm run verify` PASS. **Chưa chạy Google OAuth thật.** |
| 2026-12-08 | Đợt F | PASS | G11.1b: quyết định claim có hiệu lực ngay, bỏ `NEEDS_SECOND_MANAGER`; `APPROVE_SCRAP` trực tiếp cũng chạy xóa sổ vật tư; MF04 (mục 5.2, BR31) cập nhật. Route `GET /admin/claims/:claimId/quotes` (RPC `ListAdminClaimQuotes`; claim không tồn tại trả danh sách rỗng). Route `GET /admin/inventory/allocations` (RPC `ListInventoryAllocations`). Deliveries thêm `window_notice=10`, `window_response=11`, `rescheduled_after_notice=12`. Payments thêm `refundable=19`, `refundable_by_ring_item=20`. Spec tạm đã chạy rồi xóa; `npm run verify -- --build` PASS (261 test). |
| 2026-12-08 | Đợt A | PASS | `npm run verify -- --build`: typecheck, lint, jest (25 suite, 240 test), proto, guardrails, build PASS; boundaries 1 cảnh báo cũ (`handover-follow-up.worker.ts`). |
