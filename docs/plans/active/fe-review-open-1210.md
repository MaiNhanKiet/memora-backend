# Plan A · Bản rà FE `BE_HANDOFF_OPEN_2026-12-10` (mục 01–09)

## 1. Thông tin

- Nguồn: `C:\Users\kietmn\Downloads\fix\BE_HANDOFF_OPEN_2026-12-10.md` (FE rà `main@d10a650`, `dev@6622444`).
- Service: Commerce (01, 02, 03, 09), Operations (04, 05, 06, 07, 08), Gateway (DTO/Swagger/client của cả hai).
- Trạng thái plan: APPROVED (Kiệt chốt từng mục trong chat 10/12/2026, mục 3). Chưa triển khai.
- Ngoài phạm vi: mục 10 (hạ tầng rate limit), 11 và 16 (đã xong), 12–14 (đã chốt, không đổi code ở plan này), 13 (Plan B riêng), 15 và 17 (cấu hình/dữ liệu).
- Nhánh dự kiến từ `origin/dev`: `fix/ordering-fe-review-1210` (Commerce), `fix/fulfillment-fe-review-1210` (Operations).

## 2. Danh sách việc

| # | API | Service | Lỗi hiện tại (đã kiểm code) | Thay đổi đề xuất | Mã lỗi | Phá vỡ FE? |
|---|---|---|---|---|---|---|
| 01 | `POST /orders` | Commerce | `expectedTotal` chỉ dùng khi `confirmFinalQuote` (All-NONE); đơn FP/SW tính lại giá trong transaction (`prisma-ordering-orders.delegate.ts` ~L356-393) mà không đối chiếu số khách đã thấy (`POST /cart/validate-checkout` → `finalTotal`) | `expectedTotal` **bắt buộc cho mọi đơn** (thiếu → 400); truyền vào `createOrderTransaction`; sau khi tính giá từng draft, trước khi chuyển draft `IN_CART → CONVERTED`, so tổng với `expectedTotal` (Decimal) | 409 `PRICE_CHANGED:<total>` (mã đã có ở báo giá) | Có: FE gửi `finalTotal` của validate-checkout |
| 02 | `POST /cart/claim-guest` + ghi giỏ guest | Commerce | Không có dấu đã chuyển: gọi lại trả `drafts: []` như giỏ rỗng; ghi giỏ guest trong lúc chuyển thì chờ khoá chứ không báo | Migration Commerce: `carts.claimed_at`, `claimed_by_user_id`, `claimed_into_cart_id`, `claimed_drafts_json`. Gọi lại bởi cùng user → trả danh sách đã chuyển. Thêm/sửa/xoá draft guest dùng `pg_try_advisory_xact_lock('cart:guest:<id>')`; không lấy được khoá → 409. Giỏ guest đã chuyển thì không nhận ghi thêm | 409 `CART_CLAIM_IN_PROGRESS`; ghi vào giỏ đã chuyển → 409 `CART_ALREADY_CLAIMED` | Không (thêm mã lỗi) |
| 03 | `POST /orders/{orderId}/cancel-requests` | Commerce | `savePreLockRequest` (`prisma-order-cancellation.repository.ts` ~L228) không nhận/lưu `refundDestinationPaymentId`; nhánh sau Lock có lưu | Thêm tham số, truyền ở lời gọi ~L177, ghi `refund_destination_payment_id`. Bước chi (`prisma-refund-payout.repository.ts` ~L154) đã đọc cột này | — | Không |
| 04 | `POST /orders/{orderId}/delivery-appointment/window-response`, thông báo D-1, `GET` lịch giao của khách | Operations (+ template Experience) | Đã kiểm `expectedAppointmentId` nhưng không biết khách trả lời cho bản thông báo D-1 nào. Chuyến đã phát hành thì khoá (chỉ sửa điểm giao khi `DRAFT`), email gửi lại chỉ khi lỗi gửi và dùng cùng bản ghi; khung giờ chỉ đổi khi Manager huỷ chuyến đã phát hành rồi xếp lại. Template `DELIVERY_REMINDER_D1` không có đường dẫn nên email/hộp thư/push không có nút | (a) `noticeId` = id bản ghi `DELIVERY_REMINDER_D1` hiện hành. (b) Template D-1 có `actionPath` `/orders/{orderId}/delivery?notice={noticeId}` → nút trong email, bấm thông báo trong hộp thư/push mở màn xác nhận. (c) `GET` lịch giao của khách trả thêm `windowNoticeId` (đã có `timeWindow`). (d) `window-response` nhận `expectedNoticeId` (bắt buộc), kiểm trong transaction sau kiểm appointment. (e) Quy tắc từ chối nhiều lần: mục 3 | 409 `WINDOW_NOTICE_CHANGED:<noticeId>` (FE đọc lại `GET` để hiện khung mới) | Có: FE gửi `expectedNoticeId` |
| 05 | `POST /admin/fulfillment/orders/{orderId}/delivery-unschedule` | Operations | Chỉ có `requestId`, `reason`; repository tự tìm lịch `SCHEDULED` của đơn | Thêm `expectedAppointmentId` (DTO, proto field 5, contract); kiểm sau khi đọc lịch; đưa vào so sánh replay. Danh sách `GET /admin/fulfillment/deliveries` trả thêm `appointmentId` để Portal có giá trị gửi | 409 `APPOINTMENT_CHANGED:<id>` (giống mục 04) | Không nếu optional |
| 06 | `GET /admin/fulfillment/deliveries` | Operations | Không trả lý do thất bại, lượt có tính hay không, đã xác nhận lỗi Memora chưa | Thêm `failureReason`, `attemptCounted`, `faultReviewed` (`fault_confirmed_at` khác null), `requiresMemoraFaultConfirmation` (FAILED + lý do thuộc nhóm lỗi Memora + chưa xác nhận, dùng `isMemoraFaultReason`) | — | Không |
| 07 | `GET /admin/orders/{orderId}/pickup-exceptions?status=OPEN\|ALL` (mới) | Operations | `exceptionId` chỉ có trong response lúc tạo; bản đọc bàn giao chỉ báo `RECOVERY_IN_PROGRESS` | Route danh sách (quyền `PICKUP_HANDOVER`): mọi sự cố `PICKUP_EXCEPTION` của đơn kèm nhẫn, ảnh, trạng thái phục hồi; mặc định `OPEN` (phục hồi chưa xử lý xong) | 404 đơn không tồn tại | Không |
| 08 | `GET /admin/production/attempts/{attemptId}/qc` | Operations | `listQcResults` và `findEngravingEvidence` lọc `claim_id: null` → attempt của claim trả 404/rỗng | Khi attempt có `claim_id`, đọc kết quả QC và bằng chứng khắc theo đúng `claim_id` và Work Order của claim (dùng lại logic `claimTarget` ~L1503); response thêm `claimId` | — | Không |
| 09 | `POST /admin/catalog/templates/{templateId}/glb` | Commerce | `savePendingGlb` ghi đè `ring_templates.pending_glb` không kiểm revision; route apply thì có | Thêm `expectedPendingRevision` (DTO, proto `RegisterTemplateGlbRequest` field 5, contract); kiểm trong transaction của `savePendingGlb`. Chưa có bản chờ: không cần gửi. Đã có bản chờ: bắt buộc gửi đúng revision | 409 `GLB_PENDING_CHANGED:<rev\|NONE>` | Có: Portal gửi revision khi sửa bản chờ |

## 3. Đã chốt

| # | Quyết định | Ngày |
|---|---|---|
| 01 | `expectedTotal` bắt buộc cho mọi đơn | 10/12 |
| 02 | Chuyển giỏ hiện có tại lúc ghi; gọi lặp từ tab khác trả kết quả bình thường kèm danh sách đã chuyển; BE khoá phiên guest trong lúc chuyển (409 `CART_CLAIM_IN_PROGRESS`); FE khoá một tab | 10/12 |
| 04 | Giữ quy tắc khoá chuyến sau khi phát hành. Mã thông báo ẩn trong đường dẫn D-1 (không đổi khi gửi lại vì lỗi); nút xác nhận có cả trong email, hộp thư trong app và push; màn xác nhận luôn đọc khung giờ mới nhất từ `GET` | 10/12 |
| 04b | **Quy tắc mới (cần báo BA/Leader, bổ sung G09.3b và B10):** khách trả lời `NOT_AVAILABLE` trước hạn thì hệ thống tự gỡ đơn khỏi chuyến (dùng lại logic gỡ lịch của mục 05, không cần Manager), không thu phí, không tính lượt thất bại; khách đặt lại lịch. Mỗi đơn tối đa 2 lần: response lần 2 báo đây là lần cuối; sau 2 lần, đặt giao nhà mới bị từ chối 409 `DELIVERY_DECLINE_LIMIT_REACHED` và đơn chuyển sang nhận tại Store như khi chạm giới hạn B10 | 10/12 |
| 07 | Route danh sách sự cố của đơn | 10/12 |
| 09 | `expectedPendingRevision` bắt buộc khi đã có bản chờ | 10/12 |

## 4. Cần chốt

Không còn. Cần báo BA/Leader quy tắc 04b.

## 5. Migration

- Commerce: cột claim của `carts` (mục 02).
- Operations: không cần bảng mới; số lần từ chối đếm từ `fulfillment_events` phản hồi D-1 của đơn (kiểm lại khi làm, cần index thì thêm migration nhỏ).

## 6. Test chính

- [ ] 01: giá đổi giữa validate-checkout và tạo đơn → 409, draft còn trong giỏ, không tạo đơn/P1; giá khớp → tạo bình thường.
- [ ] 02: gọi lặp cùng user trả danh sách cũ; user khác gọi với phiên đã chuyển → lỗi; ghi giỏ guest trong lúc chuyển → 409; ghi vào giỏ đã chuyển → 409.
- [ ] 03: huỷ trước Lock với hai nguồn thanh toán → lưu đúng nguồn, bước chi đọc lại đúng.
- [ ] 04: chuyến bị huỷ và xếp lại → phản hồi với mã cũ 409, mã mới → lưu; email gửi lại vì lỗi giữ mã cũ; template D-1 có nút; `GET` trả `windowNoticeId`.
- [ ] 04b: `NOT_AVAILABLE` tự gỡ khỏi chuyến, không phí; lần 2 báo lần cuối; sau 2 lần đặt giao nhà → 409 `DELIVERY_DECLINE_LIMIT_REACHED`, đơn chuyển nhận tại Store.
- [ ] 05: Manager xem lịch A, khách đổi sang B → 409, B giữ nguyên.
- [ ] 06: các trường mới đúng cho lượt FAILED lỗi Memora chưa/đã xác nhận và lượt lỗi khách.
- [ ] 07: đơn hai nhẫn, sự cố mở/đã xử lý, sự cố thuộc đơn khác không lộ.
- [ ] 08: claim làm lại sau QC trượt thấy bằng chứng của attempt claim, không thấy của đơn gốc hay lần trước.
- [ ] 09: hai Manager sửa mapping từ cùng bản chờ → người sau 409, giữ mapping mới hơn.

## 7. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Rà code | 2 subagent chỉ đọc (haiku) xác nhận lỗi 01, 03–09 và vị trí sửa | Báo cáo trong chat |
| 10/12/2026 | Commerce 01, 02, 03, 09 (nhánh `fix/ordering-fe-review-1210`) | **01** `expectedTotal` bắt buộc cho mọi đơn (DTO Gateway + use case → 400); transaction so tổng giá tính lại của các draft (Decimal) với `expectedTotal` ngay sau khi tính giá, trước kiểm kho và `IN_CART → CONVERTED` → 409 `PRICE_CHANGED:<total>`, không ghi gì; All-NONE `confirmFinalQuote` giữ nguyên. `finalTotal` của validate-checkout và tổng trong transaction cùng dùng `EstimatePriceUseCase`, phí giao 0, giá draft phải bằng `estimated_price` (VND số nguyên nên không lệch làm tròn). Proto field 14 giữ `optional`, chỉ sửa comment. Script E2E `test/automation` gửi `expectedTotal` từ validate-checkout. **02** Migration `20261210100000_cart_guest_claim_markers`: `design.carts` thêm `claimed_at`, `claimed_by_user_id`, `claimed_into_cart_id`, `claimed_drafts_json` (nullable, CHECK đủ bộ + chỉ giỏ guest, index một phần `guest_session_id WHERE claimed_at IS NOT NULL`). Claim ghi dấu trong cùng transaction (chỉ khi giỏ guest có draft); gọi lại cùng user trả kết quả đã lưu (cùng `cartId`, `drafts`, `issues`), user khác → 409 `CART_ALREADY_CLAIMED`. Ghi draft guest (thêm, sửa, xoá, nhân bản, redeem) lấy `pg_try_advisory_xact_lock_shared` trên khoá `cart:guest-claim:<id>` mà claim giữ độc quyền → 409 `CART_CLAIM_IN_PROGRESS`; giỏ đã claim → 409 `CART_ALREADY_CLAIMED`. Mã lỗi ở `libs/contracts/src/commerce/cart.grpc.ts`. Lệch plan: dùng khoá riêng + shared thay vì try-lock độc quyền trên `cart:guest:<id>`, vì `GET /cart` và hai tab ghi cùng lúc cũng lấy khoá đó và sẽ nhận 409 sai. Swagger claim-guest mô tả ngữ nghĩa và khoá một tab. **03** `savePreLockRequest` nhận và ghi `refund_destination_payment_id`; bước chi `findRefund` đọc cột này cho mọi refund huỷ đơn. **09** `expectedPendingRevision` (DTO: UUID hoặc `NONE`; proto `RegisterTemplateGlbRequest` field 5 `optional string`; contract). Không có bản chờ: bỏ trống hoặc `NONE`; có bản chờ: bắt buộc và phải khớp, sai → 409 `GLB_PENDING_CHANGED:<rev\|NONE>`. Kiểm sớm trong use case và kiểm lại dưới row lock trong `savePendingGlb` và trong nhánh template DRAFT áp dụng ngay (`applyTemplateGlb.replacesPending`) | `npm run verify -- --build` PASS hết: typecheck, lint, jest 626 test pass (55 suite), proto, boundaries 0 finding, guardrails 13/13, boot 374 operation, build. Test mới: `prisma-ordering-orders.delegate.spec.ts`, `create-order.request.dto.spec.ts`, `prisma-order-cancellation.repository.spec.ts`, `prisma-cart.repository.spec.ts`, `prisma-catalog.repository.spec.ts`, `template-glb.request.dto.spec.ts`. Prisma client Commerce sinh lại trong worktree. CHƯA chạy: migration trên DB thật hay Postgres tạm (`migrate deploy`/`migrate diff`), script E2E và FE thật |
