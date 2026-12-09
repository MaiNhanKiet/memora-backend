# Việc BE phải làm theo FE review (04/12/2026)

File này gom mọi thay đổi BE cần làm sau khi rà `BE_CHECKLIST_REVIEW.md` của FE (cột **BE phản hồi**), gồm cả API lẫn tài liệu. Mỗi việc ghi: API hoặc chỗ sửa, service sở hữu, loại thay đổi, nguồn (mã G của FE, quyết định đã chốt, requirement) và điều kiện xong.

- Quyết định gốc: [main-flow-api-checklist.md](main-flow-api-checklist.md) mục "Quyết định đã chốt với FE (04/12/2026)".
- Requirement đã cập nhật: [MF01](../requirements/MF01.md), [MF02](../requirements/MF02.md), [MF03](../requirements/MF03.md), [MF04](../requirements/MF04.md) (các dòng "Chốt 2026-12-04", MF04 §4.6).
- Hệ thống chỉ có **một Store**: không thêm bảng, cột, bộ lọc hay quyền theo Store ở bất kỳ việc nào dưới đây.
- **Ràng buộc khi gọi API** (header guest, `expected*`, `requestId`, upload qua URL ký sẵn, mã lỗi 409, ràng buộc theo MF01–MF04) và **bảng trường bắt buộc theo từng route** nằm ở [main-flow-api-checklist.md](main-flow-api-checklist.md), mục "Ràng buộc cần chú ý khi gọi API".

## Cách đọc

| Loại | Nghĩa |
| --- | --- |
| **API mới** | Route hoặc RPC chưa có, phải lập plan và được duyệt trước khi code (skill `plan-api`, `implement-business-api`) |
| **Sửa API** | Route đã có, đổi validation, contract hoặc hành vi |
| **Swagger** | Chỉ đổi mô tả hoặc schema tài liệu |
| **Dữ liệu** | Seed, migration dữ liệu hoặc dọn dữ liệu production |
| **Hạ tầng** | DNS, CORS, storage, deploy |

Thứ tự đợt là đề xuất: đợt 0 không cần plan mới và nên làm ngay; đợt 1–4 mỗi đợt là một feature cần plan riêng.

Cột **Hoàn thành**: ✅ đã merge `dev` và đạt điều kiện "Xong khi"; 🟡 làm một phần hoặc còn ở nhánh chưa merge; trống là chưa thấy code. Bổ sung tiến độ ngày 05/12/2026 từ `DuyPQ@ea2993a` và `dev@bba9608`. Các dòng 🟡 DuyPQ mô tả code đã có trên nhánh và phần còn mở. Bản hợp nhất đã kiểm thử local với phần MF04 của Kiệt làm nền. Nghiệm thu staging vẫn đang chờ.

## Tra nhanh theo main flow và service

| Main flow | Việc |
| --- | --- |
| MF01 | 0.5, 0.6, 0.7, 0.8, 0.9, 0.10, 0.11, 0.13, 0.15, 0.16, 0.18, 1.2, 1.3, 1.15, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 4.15 |
| MF02 | 0.4, 0.11, 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 1.16, 2.2, 3.10, 4.13 |
| MF03 | 0.1, 0.2, 0.3, 0.11, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.11, 4.1, 4.2, 4.14, 4.16 |
| MF04 | 0.11, 0.13, 0.14, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12 |
| Hỗ trợ | 0.12, 0.17 |
| Quản trị | 2.11, 4.13 |

| Service sở hữu | Số việc | Việc |
| --- | --- | --- |
| Commerce | 34 | 0.4, 0.5, 0.8, 0.9, 0.10, 0.11, 0.13, 0.14, 0.15, 1.2, 1.5, 1.6, 1.8, 1.11, 1.15, 1.16, 2.1, 2.2, 2.4, 2.5, 2.6, 2.7, 2.8, 2.10, 2.11, 3.6, 3.8, 3.9, 3.10, 4.1, 4.7, 4.12, 4.13, 4.15 |
| Operations | 35 | 0.6, 0.7, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 1.10, 1.12, 1.13, 1.14, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.10, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11 |
| Experience | 9 | 0.1, 0.2, 0.3, 0.12, 3.11, 4.2, 4.14, 4.15, 4.16 |
| IAM | 1 | 2.3 |
| Gateway | 21 | 0.3, 0.5, 0.9, 0.10, 0.11, 0.13, 0.18, 1.1, 1.4, 1.7, 1.9, 2.1, 2.2, 2.5, 2.8, 2.9, 2.11, 3.5, 3.9, 4.3, 4.13 |
| Hạ tầng | 2 | 0.16, 0.17 |

Gateway có mặt ở mọi việc đổi HTTP (route, DTO, Swagger); bảng trên chỉ ghi Gateway khi việc có sửa phía Gateway rõ ràng.

| Code hiện tại của | Số việc | Việc |
| --- | --- | --- |
| **Duy** | 58 | 0.1, 0.2, 0.3, 0.4, 0.5, 0.8, 0.9, 0.10, 0.11, 0.13, 0.14, 0.15, 1.5, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 1.16, 2.1, 2.2, 2.4, 2.5, 2.6, 2.7, 2.8, 2.10, 2.11, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 4.16 |
| **Kiệt** | 9 | 0.6, 0.7, 0.12, 0.16, 0.17, 0.18, 1.3, 2.3, 2.9 |
| Cả hai (một bên làm chính, bên kia sửa phần liên quan) | 4 | 1.1, 1.2, 1.4, 1.6 |
| Chưa có code | 1 | 3.11 |

Xác định bằng `git blame` số dòng hiện tại của module mỗi việc đụng tới (04/12/2026). Kiệt: Operations `personalization`, Gateway `personalization`, Experience `platform/knowledge`, IAM, hạ tầng. Duy: Commerce (`design`, `catalog`, `pricing`, `inventory`, `ordering`), Operations `production`, `fulfillment`, `after-sales`, Experience `memory` và các module Gateway tương ứng.

## Đã xong (không cần làm lại)

| Việc | Commit |
| --- | --- |
| MF01–MF04 ghi toàn bộ quyết định đã chốt, MF04 thêm §4.6 bảo hành, gói `POLISHING_3Y`, bảng giá dịch vụ | `724c043` |
| Checklist thêm cột Role, mục "Quyết định đã chốt", sửa 3 dòng giao nhận cũ, bỏ `HANDOVER_OVERRIDE`, sửa tên RPC PERSO-015..019, mô tả PERSO-031 | `724c043` |
| PERSO-023..025 duyệt trong plan personalization (đã gỡ 09/12, thay bằng V1/V2) | `724c043` |
| Swagger: PERSO-004 `SHARED`/`SEPARATE`, PERSO-012 `PENDING`, quote line `ringItemId`, INVEN-008 TTL, DESIG-004 xoá thật, ORDER-025 trả 201, AI-005 giữ token guest | `0940396` |
| Swagger inventory và các mô tả 403 theo mã quyền (RBAC v1.3) | `a34914c` |

## Đợt 0 · Sửa nhanh (không cần plan feature mới)

| # | Main flow | Việc | API | Service sở hữu | Code hiện tại của | Loại | Nguồn | Xong khi | Hoàn thành |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.1 | MF03-S10 | **Reset PIN phải xác minh mã** (lỗi bảo mật: hiện bỏ qua `verificationCode`) | MEMOR-006 `POST /memory/cards/:cardId/pin/reset` | Experience | Duy | Sửa API | G12 | Có challenge dùng một lần, có hạn, rate limit; mã sai hoặc đã dùng bị từ chối | ✅ 06/12 (Duy) · dev `7a3be1d` · reset PIN cần OTP qua IAM (`92cb899`) |
| 0.2 | MF03-S10 | Đặt PIN, đổi PIN, tạo lời mời chỉ khi thẻ `ACTIVE` | MEMOR-004, 005, 010 | Experience | Duy | Sửa API | MF03-BR33, MF01-BR17 | Thẻ `PENDING` trả lỗi trạng thái | ✅ 06/12 (Duy) · dev `7a3be1d` · PIN và lời mời chỉ dùng khi thẻ `ACTIVE` (`92cb899`) |
| 0.3 | MF03-S10 | Đưa PIN ra khỏi query string: mở khoá bằng body, cấp phiên xem ngắn hạn, `Cache-Control: no-store` | MEMOR-007 `GET /memory/cards/:cardId/contents`, MEMOR-014 `GET /memory/access/:accessSessionId` | Gateway, Experience | Duy | Sửa API (đổi contract, báo FE) | G12 | Không route nào nhận PIN qua URL | ✅ 06/12 (Duy) · dev `7a3be1d` · mở khoá bằng body, dùng header `X-Memory-Unlock`, phiên 15 phút (`92cb899`) |
| 0.4 | MF02-S02/S03, S04 | Bỏ hạn mặc định 7 ngày của Final Quote; quote chỉ mất hiệu lực khi version đổi | ORDER-013 `POST /admin/orders/:orderId/quotes/:quoteId/publish`, ORDER-014 | Commerce | Duy | Sửa API | MF02-BR06, G06 | Xác nhận quote cũ hơn 7 ngày vẫn được nếu version không đổi | ✅ 04/12 (Duy) · `df2d65f` trên dev · bỏ mặc định 7 ngày khi phát hành; quote đã phát hành giữ hạn cũ |
| 0.5 | MF01-S03, S05 | Chặn bật Memory cho nhẫn NONE bằng lỗi validation | DESIG-002/003, ORDER-001, provision thẻ | Commerce, Gateway | Duy | Sửa API | MF01-BR17 | Giỏ, tạo đơn, provision đều trả 400 cho NONE + Memory | ✅ 06/12 (Duy) · dev `7a3be1d` · giỏ, ORDER-001 và provision thẻ đều trả 400 cho NONE + Memory (`df2d65f`, `bc3e05b`) |
| 0.6 | MF01-S07g, S08 | Kiểm consent `ACCEPTED` khi lưu vị trí khắc, khách duyệt, gửi duyệt và trong job xử lý | PERSO-016, 018, 019 | Operations | Kiệt | Sửa API | PERSO-003, G04 | Consent bị thu hồi thì các thao tác này trả lỗi | ✅ 04/12 · review đạt, commit `8bb26d2`, đã merge `dev` (`cce32dd`) |
| 0.7 | MF01-S07c | Tách mã lỗi upload SoundWave: file chưa có (giữ `PENDING`, PUT lại) khác file sai (`UPLOAD_INVALID`) | PERSO-010 `POST /orders/:orderId/soundwave/uploads/complete` | Operations | Kiệt | Sửa API | PERSO-009, G04 | Hai trường hợp có mã lỗi khác nhau, Swagger ghi rõ | ✅ 04/12 · review đạt, commit `4d4f255`, đã merge `dev` (`cce32dd`) |
| 0.8 | MF01-S03 | Một giỏ `ACTIVE` mỗi người kể cả khi gọi đồng thời; giỏ hết hạn không dùng lại | DESIG-001 `GET /cart` | Commerce | Duy | Sửa API | G03 | Hai request đầu tiên song song chỉ tạo một giỏ | ✅ 06/12 (Duy) · dev `7a3be1d` · Giỏ `ACTIVE` khóa theo chủ giỏ và loại giỏ hết hạn (`b75365c`). |
| 0.9 | MF01-S03 | Abandon nhận `expectedCartId`, khác giỏ hiện tại thì 409 | DESIG-006 `POST /cart/abandon` | Commerce, Gateway | Duy | Sửa API | G03 | Tab cũ abandon giỏ mới bị từ chối | ✅ 06/12 (Duy) · dev `7a3be1d` · Abandon kiểm `expectedCartId`, khác giỏ trả 409 (`b75365c`). |
| 0.10 | MF01-S03 | Duplicate draft nhận khoá idempotency | DESIG-008 `POST /design/drafts/:draftId/duplicate` | Commerce, Gateway | Duy | Sửa API | G03 | Gửi lại cùng khoá không tạo bản sao thứ hai | ✅ 06/12 (Duy) · dev `7a3be1d` · Nhân bản theo khóa khi bản sao còn trong giỏ; sau khi xóa bản sao có thể tạo lại theo quyết định đã chốt (`ab9eb99`). |
| 0.11 | MF01-S06, MF02-S04/S05, MF03-S01, MF04-S04 | Thanh toán và xác nhận nhận `expectedQuoteId` (+ `stage`), từ chối khi quote đã đổi; response trả `amountDue` | ORDER-016 `POST /orders/:orderId/payments`, ORDER-014 `POST /orders/:orderId/final-confirmations`, ORDER-026 `POST /claims/:claimId/payments` | Commerce, Gateway | Duy | Sửa API | G06, G11 | Quote đổi giữa lúc xem và bấm thì 409 | ✅ 06/12 (Duy) · dev `7a3be1d` · ORDER-014 có `quoteId` trên dev. ORDER-016 có `expectedQuoteId` và `amountDue` (`349e460`, `bc3e05b`). ORDER-026 đã bổ sung `expectedQuoteId`, chặn quote cũ bằng 409 và trả `amountDue` khi tạo hoặc dùng lại link. |
| 0.12 | Hỗ trợ F-11 (Knowledge) | Knowledge chỉ chuyển bản cũ `SUPERSEDED` khi bản mới đã `INDEXED` | KNOW-005 `POST /admin/knowledge/documents/:documentId/activate` | Experience | Kiệt | Sửa API | G12 | Worker lỗi thì bản cũ vẫn hoạt động | ✅ 04/12 · review đạt, commit `f4693da`, đã merge `dev` (`cce32dd`) |
| 0.13 | MF01-S03, MF04 | Đổi mã gói `LIFETIME_POLISHING` → `POLISHING_3Y` (3 năm) | Enum DTO giỏ (DESIG-002/003), seed `PLAN_POLISHING_3Y`, ngừng `PLAN_LIFETIME_POLISHING`, chuyển draft và đơn đang lưu mã cũ | Gateway, Commerce | Duy | Dữ liệu + Sửa API | MF04 §4.6 | Giỏ nhận mã mới, giá 500.000đ; dữ liệu cũ đã chuyển | 🟡 dev `7a3be1d` (Duy) · DTO, Commerce và seed đã dùng `POLISHING_3Y` 500.000đ (`b75365c`); rollout seed trên môi trường chạy còn mở. Chuyển dữ liệu cũ được gác theo quyết định lúc triển khai. |
| 0.14 | MF04-S04 | Seed bảng giá dịch vụ loại `SERVICE`: đánh bóng 150.000đ, đổi size 300.000đ, siết/gắn đá 200.000đ/viên | pricing seed | Commerce | Duy | Dữ liệu | MF04 §4.6 | Price item `SERVICE` có phiên bản giá hiệu lực | ✅ 05/12 (Kiệt) · script riêng `prisma:commerce:seed:service-prices` (`SERVICE_POLISH` 150.000, `SERVICE_RESIZE` 300.000, `SERVICE_STONE_TIGHTEN` 200.000/viên), đã chạy lên DB server; DuyPQ đồng bộ seed tổng và báo giá theo ba mã của dev |
| 0.15 | MF01-S01 | Ẩn 16 mẫu QA khỏi catalog công khai (chuyển `ARCHIVED`); kiểm 04/12: 15 mẫu trỏ `models/rings/solitaire-autotest.glb`, 1 mẫu trỏ `models/minimal_01.glb`, đều không tồn tại | CATAL-001 | Commerce (dữ liệu production) | Duy | Dữ liệu | FE review CATAL-001 | `GET /catalog/templates` chỉ trả mẫu bán thật | 🟡 dev `7a3be1d` (Duy) · Đã thử archive qua use case trên DB local. Staging và danh sách ID server chờ xác minh. |
| 0.16 | MF01-S02 | Sửa DNS và CORS `cdn.memora.style`, gửi FE mẫu GLB hợp lệ | CATAL-004 | Hạ tầng | Kiệt | Hạ tầng | FE review CATAL-004 | GLB tải được từ web FE | ✅ 04/12 · Garage bật cổng web 3902, bucket `memora-catalog` có alias `cdn.memora.style` + website access, CORS GET/HEAD, Cloudflare hostname `cdn.memora.style` → `garage:3902`. 5 mẫu bán thật tải GLB được; 16 mẫu QA trỏ file không tồn tại (xem 0.15) |
| 0.17 | Hỗ trợ F-11 (Knowledge) | Thu hẹp CORS bucket `memora-knowledge` (đang `*`) về domain Portal | KNOW-001 | Hạ tầng | Kiệt | Hạ tầng | FE review KNOW-001 | Chỉ origin Portal PUT/GET được | ✅ 04/12 · Chốt giữ `AllowedOrigins: *` (bucket private, chỉ truy cập bằng URL ký sẵn); thu hẹp về domain Portal khi chạy chính thức |
| 0.18 | MF01-S07d | Sửa mô tả PERSO-042 (bỏ chữ "để duyệt") | PERSO-042 | Gateway | Kiệt | Swagger | FE review | — | ✅ 04/12 · review đạt, commit `fc1d41d`, đã merge `dev` (`cce32dd`) |

## Đợt 1 · Đơn FP/SW tới sản xuất

Hiện đơn FP/SW kẹt: Manager chưa duyệt được thiết kế, và P2 không dẫn tới Lock. Đây là đợt quan trọng nhất về nghiệp vụ.

| # | Main flow | Việc | API | Service sở hữu | Code hiện tại của | Loại | Nguồn | Xong khi | Hoàn thành |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1 | MF02-S01 | Manager hàng chờ, chi tiết, quyết định APPROVE/REQUEST_CHANGES (kèm lý do) theo exact version; nộp từng nhẫn được, đủ nhẫn mới cho tạo Final Quote | PERSO-020 `GET /admin/design/reviews`, PERSO-021 `GET /admin/design/reviews/:reviewId`, PERSO-022 `POST /admin/design/reviews/:reviewId/decide` | Gateway, Operations (→ Commerce `ApplyRingItemReviewTransition`) | Kiệt (RPC Commerce của Duy đã có) | API mới (đã duyệt) | G05 | Version chuyển `MANAGER_APPROVED` hoặc `CHANGES_REQUESTED` |  ✅ 04/12 · review đạt · commit 004a8da, merge dev 3d32356 |
| 1.2 | MF01-S07g, MF02-S01 | Lưu vị trí khắc khi `CHANGES_REQUESTED` tạo version mới có lineage; PUT nhận `expectedVersion`, lệch thì 409 | PERSO-016 `PUT /orders/:orderId/items/:ringItemId/placement` | Operations, Commerce | Kiệt + Duy (Commerce tạo version) | Sửa API | MF02-AF01, G05 | Không còn đưa bản cũ về `DRAFT` | ✅ 05/12 · review đạt · `feat/personalization-placement-new-version`, merge dev 05/12 (Commerce không cần sửa, RPC đã nhận `CHANGES_REQUESTED`) |
| 1.3 | MF01-S07e | SoundWave chung file: đoạn 3 giây, kiểu sóng, artwork lưu theo nhẫn + version | PERSO-035 `POST /personalization-sources/:sourceId/segment`, PERSO-033/034 | Operations | Kiệt | Sửa API (+ có thể migration) | MF01 (SHARED), quyết định (1) | Hai nhẫn SHARED chọn được hai đoạn khác nhau | ✅ 05/12 · review đạt · `feat/personalization-soundwave-per-ring`, merge dev 05/12 · migration `wave_style` |
| 1.4 | MF02-S01 (trước Lock) | Yêu cầu thay đổi thiết kế trước Lock | PERSO-023 `POST /orders/:orderId/items/:ringItemId/change-requests`, PERSO-024 `GET /admin/design/change-requests`, PERSO-025 `POST /admin/design/change-requests/:changeRequestId/decide` | Gateway, Operations (→ Commerce `CreateRingItemVersionFromCurrent`) | Kiệt (RPC Commerce của Duy đã có) | API mới (đã duyệt 04/12) | Quyết định PERSO-023..025 | Chấp thuận thì có version mới, quote và xác nhận cũ mất hiệu lực | ✅ 04/12 · review đạt · `feat/personalization-change-requests`, merge dev 05/12 · **Gỡ 09/12**: PERSO-023/024/025 bị xóa, thay bằng luồng V1/V2 (`POST`/`DELETE /orders/:orderId/items/:ringItemId/versions/draft`, `POST .../design-confirmation`, `POST /admin/design/reviews/:reviewId/start`), xem `docs/plans/archive/design-review-v1-v2.md`. |
| 1.5 | MF02-S05, S06 | **P2 đã trả (hoặc zero due) → Production Lock cho đơn FP/SW**; bước cấp quyền sản xuất nhận cả FP/SW (version `MANAGER_APPROVED`, P2 SATISFIED) | Webhook ORDER-019, reconcile ORDER-020, `CreateProductionLock` (PRODU-002) | Commerce, Operations | Duy | Sửa API + logic | G06, MF02 | Callback lặp chỉ tạo một Lock; đơn sang `PRODUCTION_AUTHORIZED` | ✅ 06/12 (Duy) · dev `7a3be1d` · P2 đã trả hoặc zero due → Lock, nhận FP/SW `MANAGER_APPROVED` |
| 1.6 | MF02-S06, S07 | Gói sản xuất có dữ liệu khắc (artwork, wavecode, vị trí) cho FP/SW | Contract Lock/Production Package | Commerce, Operations | Duy + Kiệt (asset khắc) | Sửa contract | G06, G08 | Thợ đọc được asset đã khoá | ✅ 05/12 · review đạt · merge dev 05/12 · cần 1.5 của Duy để có Lock cho FP/SW |
| 1.7 | MF02-S06 | API đọc Lock: đơn, quote, xác nhận, version từng nhẫn, trạng thái | PRODU-001 `GET /orders/:orderId/production-lock` | Gateway, Operations | Duy | API mới | G06 | FE hiển thị đúng version đã khoá sau reload | ✅ 06/12 (Duy) · dev `7a3be1d` · Đã thêm API đọc Production Lock theo quote, confirmation và phiên bản từng nhẫn (`8a4db7f`). |
| 1.8 | MF02-S02/S03 | Server kiểm giá từng dòng Final Quote theo bảng giá, trả breakdown | ORDER-011 `POST /admin/orders/:orderId/quotes` | Commerce | Duy | Sửa API | G06 | Giá staff nhập lệch bảng giá thì bị từ chối hoặc gắn cờ | ✅ 06/12 (Duy) · dev `7a3be1d` · Final Quote kiểm giá từng dòng, trả 409 và giữ bản cũ khi không khớp bảng giá (`b75365c`). |
| 1.9 | MF02-S07 | Danh sách route và thợ đủ điều kiện theo nhẫn | Mở rộng PRODU-012 hoặc route đọc mới | Operations, Gateway | Duy | API mới | G08 | Màn Manager chọn được route và thợ hợp lệ | ✅ 06/12 (Duy) · dev `7a3be1d` · Có danh sách route/thợ đủ điều kiện theo nhẫn, kiểm kỹ năng từ IAM (`8a4db7f`). |
| 1.10 | MF02-S07 | Giao thợ nhận `expectedAssignment` | PRODU-016 `POST /admin/production/work-orders/:workOrderId/assignments` | Operations | Duy | Sửa API | G08 | Hai Manager giao đồng thời, người sau nhận 409 | ✅ 06/12 (Duy) · dev `7a3be1d` · Phân công kiểm `expectedAssignment`, thử hai request đồng thời trên PostgreSQL tạm (`8a4db7f`). |
| 1.11 | MF02-S07 | Allocate kiểm attempt ↔ nhẫn ↔ version ↔ Lock | INVEN-009 `POST /admin/inventory/allocations/:allocationId/allocate` | Commerce | Duy | Sửa API | G08 | Không allocate nhầm attempt cũ | ✅ 06/12 (Duy) · dev `7a3be1d` · Cấp vật tư kiểm attempt, nhẫn, version và Lock; retry giữ một movement (`8a4db7f`). |
| 1.12 | MF02-S08 | Lệnh laser theo route/profile, kiểm asset đã khoá và checksum | PRODU-020 `POST /production/work-orders/:workOrderId/laser/authorize`, PRODU-021 | Operations | Duy | Sửa API | G08 | Asset sai checksum bị chặn | 🟡 nghiệm thu · code đủ trên dev (Duy `7a3be1d`, `8a4db7f`): cấp quyền khắc, kiểm profile và SHA-256 asset đã khoá. Kiểm lại 09/12: chỉ còn cấu hình máy laser thật và nghiệm thu staging (đợt 7 lộ trình). |
| 1.13 | MF02-S09/S10 | QC FAIL nhận evidence; API đọc kết quả QC theo attempt | PRODU-023 `POST /admin/production/attempts/:attemptId/qc` + route đọc mới | Operations | Duy | Sửa API + API mới | G08 | FAIL không có bằng chứng bị từ chối | ✅ 06/12 (Duy) · dev `7a3be1d` · Có ảnh QC FAIL và đọc kết quả theo attempt; đã thử kho ảnh giả lập (`8a4db7f`). |
| 1.14 | MF02-S09/S10 | REWORK nhận `evidenceNote` | PRODU-024 `POST /admin/production/qc/:qcResultId/disposition` | Operations | Duy | Sửa API | MF02-AF10 | REWORK lưu bằng chứng | ✅ 06/12 (Duy) · dev `7a3be1d` · REWORK nhận và lưu `evidenceNote` (`8a4db7f`). |
| 1.15 | MF01-S06 | P1 quá 24 giờ chuyển `EXPIRED_UNPAID`, trả đá đang giữ | Job | Commerce | Duy | API mới (job) | MF01-AF05 | Callback đến muộn chỉ ghi giao dịch | ✅ 06/12 (Duy) · dev `7a3be1d` · worker đối soát P1 quá hạn, trả giữ hàng |
| 1.16 | MF02-S05 | Gia hạn giữ đá kiểm định tới tối đa 14 ngày, Manager thực hiện | Lệnh mới | Commerce | Duy | API mới | MF02-BR14 | Có audit, từ chối viên đã hết hạn | ✅ 06/12 (Duy) · dev `7a3be1d` · Đã giới hạn gia hạn giữ đá tới mốc 14 ngày và ghi audit (`8a4db7f`). |

## Đợt 2 · Guest, giỏ hàng, catalog và giá

| # | Main flow | Việc | API | Service sở hữu | Code hiện tại của | Loại | Nguồn | Xong khi | Hoàn thành |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2.1 | MF01-S04 | Gộp giỏ guest vào tài khoản sau đăng nhập; FE gọi song song với AI-005 | `POST /cart/claim-guest` (Bearer + `X-Guest-Session`, idempotent) | Gateway, Commerce | Duy | API mới | MF01-BR31, G01 | Trả mapping draft, giá mới, lỗi theo item | ✅ 06/12 (Duy) · dev `7a3be1d` · Có `POST /cart/claim-guest`, giữ draft hợp lệ, tính lại giá và trả mapping (`ab9eb99`). |
| 2.2 | MF01-S04, S05, MF02-S04 | Guest All-NONE đã xác minh tạo, liệt kê, xem đơn và xác nhận báo giá | ORDER-001, 002, 003, 014 (thêm `@AllowGuest({ verified: true })`) | Gateway, Commerce | Duy | Sửa API | G01 | Guest có `X-Guest-Access` tạo được đơn All-NONE; FP/SW vẫn bắt buộc đăng nhập | ✅ 04/12 (Duy) · `df2d65f` trên dev · ORDER-001/002/003/014 và thanh toán nhận guest đã xác minh |
| 2.3 | MF01-S04 | Danh tính guest gắn với email đã xác minh (OTP lại đúng email thấy đơn cũ) | IAM-012 `POST /identities/guest/verify/confirm` | IAM | Kiệt | Sửa API | MF01-BR07, G01 | Đổi thiết bị vẫn xem lại đơn cũ; không tự gộp vào tài khoản | ✅ 04/12 · review đạt (auth-change-review) · `feat/iam-guest-identity-email`, merge dev 05/12 |
| 2.4 | MF01-S05 | Tạo đơn chỉ nhận draft thuộc giỏ `ACTIVE` chưa hết hạn, chỉ convert draft được chọn | ORDER-001 `POST /orders` | Commerce | Duy | Sửa API | G01, G03 | Trộn hai giỏ hoặc giỏ hết hạn bị từ chối | ✅ 06/12 (Duy) · dev `7a3be1d` · Checkout khóa và kiểm giỏ ACTIVE, chỉ convert draft được chọn (`b75365c`). |
| 2.5 | MF01-S03 | Estimate nhận payload cùng dạng giỏ (slot, viên chứng nhận, gói), trả breakdown và phiên bản giá | PRICI-001 `POST /pricing/estimates` | Commerce, Gateway | Duy | Sửa API | G03 | Giá estimate khớp giá thêm vào giỏ | ✅ 06/12 (Duy) · dev `7a3be1d` · Estimate nhận cấu hình đá theo slot và trả nguồn giá cùng breakdown (`b75365c`). |
| 2.6 | MF01-S02 | Mapping variant/slot → option hợp lệ | CATAL-003 `GET /catalog/templates/:templateId/configuration-options` | Commerce | Duy | Sửa API | G03 | FE dựng cấu hình đầy đủ từ một response | ✅ 06/12 (Duy) · dev `7a3be1d` · Configuration options trả option hợp lệ theo variant và slot (`b75365c`). |
| 2.7 | MF01-S02 | Trường hiển thị được cho viên chứng nhận + mapping slot | INVEN-005 `GET /inventory/certified-gemstones/availability` | Commerce | Duy | Sửa API | G03 | Không lộ giá vốn, vị trí kho | ✅ 06/12 (Duy) · dev `7a3be1d` · Đọc đá theo variant/slot, trả chứng thư và giá bán công khai (`b75365c`). |
| 2.8 | MF01-S03 | Design Code: chỉ phát hành cho draft `IN_CART` thuộc giỏ ACTIVE; API xem trước và nhận mã (chép cấu hình, tính giá lại) | DESIG-009 + 2 route mới | Commerce, Gateway | Duy | API mới + Sửa API | MF01-BR29, G03 | Nhận mã tạo draft mới với giá hiện hành | ✅ 06/12 (Duy) · dev `7a3be1d` · Có cấp mã, xem trước và nhận mã một lần; nhẫn nguồn phải còn trong giỏ ACTIVE (`ab9eb99`). |
| 2.9 | MF01-S04, S07a | API đọc policy version và nội dung đang hiệu lực; gửi version cũ thì 409 | Route mới; PERSO-001 `POST /orders/:orderId/consents`, ORDER-001 | Operations hoặc Commerce, Gateway | Kiệt | API mới | G04 | FE hiển thị đúng notice trước P1 | ✅ 06/12 (Duy) · dev `7a3be1d` · Giữ API policy hiện hành của Kiệt trên dev. Commerce ORDER-001 trên DuyPQ đã so `noticeVersion` và trả 409 khi lệch (`75d11ab`). |
| 2.10 | MF01-S05 | Timeline đơn ghi rõ mốc đã ghi hay suy ra | ORDER-004 `GET /orders/:orderId/timeline` | Commerce | Duy | Sửa API | FE review ORDER-004 | Mỗi mốc có cờ | ✅ 06/12 (Duy) · dev `7a3be1d` · Timeline trả `RECORDED` hoặc `DERIVED` theo nguồn mốc (`b75365c`). |
| 2.11 | Quản trị (catalog) | GET admin danh sách và chi tiết mẫu nhẫn ở mọi trạng thái | Route mới cạnh CATAL-005..008 | Commerce, Gateway | Duy | API mới | FE review Quản trị | Portal mở lại được mẫu DRAFT/ARCHIVED | ✅ 06/12 (Duy) · dev `7a3be1d` · Có danh sách và chi tiết mẫu cho Portal, đọc được DRAFT, ACTIVE, ARCHIVED (`b75365c`). |

## Đợt 3 · Giao nhận, bàn giao, thông báo

| # | Main flow | Việc | API | Service sở hữu | Code hiện tại của | Loại | Nguồn | Xong khi | Hoàn thành |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3.1 | MF03-S05 | Đặt ngày giao (thứ 2–thứ 7, khung 9h–18h, sớm nhất E+2), giữ và đổi lịch | Route mới + FULFI-006 `POST /admin/fulfillment/deliveries` | Operations | Duy | API mới | G09, MF03 | Khách chọn ngày hợp lệ, đổi lịch thu hồi QR cũ | ✅ 06/12 (Duy) · dev `7a3be1d` · hẹn lịch nhận và giao (`PUT /orders/:orderId/pickup-appointment`, `.../delivery-appointment`), D−1 và ETA (`528b9e1`, `3067294`) |
| 3.2 | MF03-S05 | Manifest theo lô có version; Store xuất, shipper nhận đủ kiện | FULFI-007, FULFI-010 `POST /fulfillment/deliveries/:deliveryId/dispatch` + route mới | Operations | Duy | API mới + Sửa API | G09 | Thiếu kiện chặn chuyển người giữ | ✅ 06/12 (Duy) · dev `7a3be1d` · đã thử local; xem đợt hoàn thiện ở cuối file. |
| 3.3 | MF03-S05 | Manager phát hành, huỷ, phát hành lại chuyến; hệ thống phân shipper (không accept/decline) | FULFI-008 `POST /admin/fulfillment/deliveries/:deliveryId/assign` + route phát hành | Operations | Duy | Sửa API + API mới | MF03-BR16, G09 | Shipper nhận thông báo app khi phát hành | ✅ 06/12 (Duy) · dev `7a3be1d` · đã thử local; xem đợt hoàn thiện ở cuối file. |
| 3.4 | MF03-S05 | Lịch 7 ngày của shipper (dự kiến và đã phát hành) | FULFI-009 `GET /fulfillment/deliveries/assigned` | Operations | Duy | Sửa API | G09 | — | ✅ 09/12 · kiểm code: `GET /fulfillment/deliveries/assigned` và `ListOwnDeliveryTrips` cho shipper đọc chuyến của mình trong khoảng tối đa 7 ngày, gồm chuyến `DRAFT` (dự kiến) và đã phát hành (mọi chuyến bắt buộc có `shipper_user_id`), loại `CANCELLED`. |
| 3.5 | MF03-S05, S06 | QR gắn lịch hiện hành, dùng một lần, hoàn tất trong 15 phút sau quét; mở cho FP/SW và guest | FULFI-001, 002, 003 | Operations, Gateway | Duy | Sửa API | MF03-BR12, G10 | QR cũ bị thu hồi khi đổi lịch; quá 15 phút phải quét lại | ✅ 06/12 (Duy) · dev `7a3be1d` · Pickup có lịch, QR một lần, hạn 15 phút sau quét, nhận FP/SW và guest hợp lệ (`528b9e1`); QR giao nhà thuộc 3.7. |
| 3.6 | MF03-S07/S08 | API đọc riêng trạng thái biên bản, đơn và quyền lợi; retry an toàn khi biên bản đã ghi mà đơn chưa `COMPLETED` | FULFI-004 `POST /fulfillment/handover-sessions/:sessionId/complete`, FULFI-005 `GET /orders/:orderId/handover` | Operations, Commerce | Duy | Sửa API | G10 | Lỗi giữa hai bước tiếp tục đúng chỗ | ✅ 06/12 (Duy) · dev `7a3be1d` · Đọc riêng proof, Order và quyền lợi; retry theo biên bản đã lưu (`528b9e1`, `174dbba`). |
| 3.7 | MF03-S06, S07/S08 | Xác minh QR và biên bản cho giao nhà | FULFI-011, FULFI-012 `POST /fulfillment/deliveries/:deliveryId/complete` | Operations | Duy | API mới | G10 | Chỉ hoàn tất khi biên bản và thanh toán hợp lệ | ✅ 06/12 (Duy) · dev `7a3be1d` · FULFI-011 xác minh người nhận, FULFI-012 hoàn tất giao nhà (`92cb899`) |
| 3.8 | MF03-S07/S08 | Giao hụt: trả kiện về Store trong ngày; sau lượt thứ 2 chuyển nhận tại Store; giao lại do lỗi khách thu 30.000đ qua PayOS | FULFI-013 `POST /fulfillment/deliveries/:deliveryId/failed`, FULFI-014 `POST /admin/fulfillment/deliveries/:deliveryId/redeliver` | Operations, Commerce | Duy | API mới | MF03-AF13/14, BR18 | — | ✅ 06/12 (Duy) · dev `7a3be1d` · đã thử local; xem đợt hoàn thiện ở cuối file. |
| 3.9 | MF03-S01..S03 | Staff ghi nhận tiền mặt tại Store cho đơn All-NONE nhận tại Store | Route mới | Commerce, Gateway | Duy | API mới | MF03 | Có biên lai, đối soát | Không làm · 09/12: tạm tắt thu tiền mặt tại Store cho mọi đơn, chỉ PayOS (`POST /admin/orders/:orderId/payments/cash` trả `409 CASH_NOT_ALLOWED`). |
| 3.10 | MF02-AF14/AF15 | Huỷ sau Lock: khách gửi yêu cầu, một Manager duyệt, khấu trừ chi phí thực tế có bằng chứng; tách `/cancel-requests` khỏi huỷ ngay | `POST /orders/:orderId/cancel-requests` + route quyết định | Commerce, Operations | Duy | Sửa API + API mới | MF02-AF15, G07 | Không còn alias của huỷ ngay | ✅ 06/12 (Duy) · dev `7a3be1d` · Tách yêu cầu hủy và quyết định Manager, khấu trừ có căn cứ (`528b9e1`). Ca 0đ kết thúc trực tiếp. Khoản phải hoàn dùng API chứng từ theo 1A, Staff ghi và Manager khác người ghi xác nhận để kết thúc đơn và yêu cầu hủy. |
| 3.11 | MF03 §5.1, thông báo | Thông báo chỉ email: QC đạt (mở đặt ngày), hoá đơn, nhắc 3/7/14 (ngày 30 báo Manager), D-3, D-1, giao hụt, lời mời Memory; gửi lỗi retry riêng | Job + email | Experience hoặc service phát sự kiện | Chưa có code, cần phân công | API mới | MF03-BR21, BR30 | Mỗi loại idempotent, không chặn nghiệp vụ | ✅ 06/12 (Duy) · dev `7a3be1d` · Giữ hạ tầng email Kiệt đã merge, gồm migration `dedupe_key` đã áp server theo [plan notification](../plans/archive/platform-notifications.md). DuyPQ đã nối QC PASS, hóa đơn và nhắc pickup 3/7/14/30 (`528b9e1`), nhắc nhận lại nhẫn Claim (`ea2993a`). Email giao nhà và lời mời Memory còn mở. |

## Đợt 4 · Hậu mãi, bảo hành, gói, tài chính, Memory

| # | Main flow | Việc | API | Service sở hữu | Code hiện tại của | Loại | Nguồn | Xong khi | Hoàn thành |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4.1 | MF03-S09 | Khi bàn giao: tạo gói `POLISHING_3Y` `ACTIVE` (ends_at = +3 năm) cho nhẫn đã mua, lưu hạn bảo hành 12 tháng theo nhẫn; retry riêng | Hook sau `COMPLETED` | Operations, Commerce | Duy | API mới (nội bộ) | MF03-S09, MF04 §4.6 | Khách đã trả gói thấy gói ACTIVE | ✅ 06/12 (Duy) · dev `7a3be1d` · Sau proof nhận tại Store, ghi bảo hành theo nhẫn và kích hoạt gói đã mua, retry qua FULFI-004 hoặc AFTER-016 (`174dbba`). |
| 4.2 | MF03-S09 | Hệ thống tự kích hoạt thẻ Memory sau bàn giao, retry theo nhẫn | Trigger Operations → Experience | Experience, Operations | Duy | API mới (nội bộ) | MF03-BR33, G12 | MEMOR-003 chỉ còn để thử lại | ✅ 06/12 (Duy) · dev `7a3be1d` · tự kích hoạt thẻ Memory sau bàn giao đủ điều kiện (`92cb899`) |
| 4.3 | MF04-S01 | Mở điều kiện gửi Claim cho FP/SW và giao nhà; guest xác minh OTP email | AFTER-001 `POST /claims` | Operations, Gateway | Duy | Sửa API | G11 | Claim nhận mọi nhẫn đã bàn giao | ✅ 05/12 (Kiệt) · AFTER-001 nhận mọi biên bản bàn giao đủ đơn và guest OTP; FP/SW, giao nhà có dữ liệu khi 3.5, 3.7 xong · `feat/after-sales-claims-phase1`, merge dev 05/12 |
| 4.4 | MF04-S01 | Upload ảnh bằng chứng gắn đúng Claim và nhẫn | AFTER-004 `POST /claims/:claimId/evidence` | Operations | Duy | Sửa API | G11 | — | ✅ 05/12 (Kiệt) · AFTER-021 + AFTER-004 ảnh (bucket Operations, URL ký 300 giây) · merge dev 05/12 |
| 4.5 | MF04-S02 | Phân loại nhận `expectedEvidenceRevision` | AFTER-007 `POST /admin/claims/:claimId/triage` | Operations | Duy | Sửa API | G11 | Bằng chứng đổi giữa chừng thì 409 | ✅ 05/12 (Kiệt) · AFTER-007 `expectedEvidenceRevision`, 409 `EVIDENCE_CHANGED` · merge dev 05/12 |
| 4.6 | MF04-S03, S04 | Manager quyết định Claim (bảo hành, gói, trả phí, đổi trả, từ chối); kiểm hạn bảo hành, gói còn hiệu lực và còn lượt trong kỳ | AFTER-008 `POST /admin/claims/:claimId/decisions`, AFTER-014 `GET /claims/:claimId/maintenance-eligibility` | Operations | Duy | API mới | G11, MF04 | Có revision, actor, lý do, audit | ✅ 06/12 (Duy) · dev `7a3be1d` · Giữ AFTER-008/014/022 và `NEED_MORE_INFO` của Kiệt trên dev. Migration Operations đã áp server theo ghi chú của Kiệt. DuyPQ có nhánh duyệt dùng gói, duyệt trả phí và hai Manager cho quyết định cần kiểm soát (`ea2993a`); đã ghép hai hợp đồng trên cùng route và kiểm thử local. Chờ nghiệm thu staging. **06/12:** hợp đồng AFTER-008 đã gộp một: chỉ còn tên quyết định của Duy (`APPROVE_*`, `expectedDecisionVersion`), bỏ nhánh cũ `WARRANTY`/`MAINTENANCE`/`RETURN` (cùng gộp AFTER-006, AFTER-009). |
| 4.7 | MF04-S04 | Staff phát hành, sửa, huỷ Service Quote theo bảng giá `SERVICE`; thanh toán chỉ PayOS | Route mới (Commerce quote `SERVICE`) | Commerce, Operations | Duy | API mới | MF04 §4.6, BR14 | Khách chấp nhận rồi trả 100% mới làm | ✅ 06/12 (Duy) · dev `7a3be1d` · Đã có ISSUE/REVISE/VOID Service Quote, khách chấp nhận hoặc từ chối và thanh toán chênh qua PayOS (`ea2993a`). ORDER-026 đã nhận phiên bản và trả tiền còn thiếu theo mục 0.11. Còn chạy grant IAM và seed trên môi trường nghiệm thu. |
| 4.8 | MF04-S05 | Nhận nhẫn tại Store, theo dõi người giữ | AFTER-006 `POST /admin/claims/:claimId/intake`, AFTER-009 `POST /admin/claims/:claimId/custody-events` | Operations | Duy | API mới | G11 | Mỗi lần đổi người giữ có sự kiện | ✅ 06/12 (Duy) · dev `7a3be1d` · AFTER-006/009 ghi nhận nhẫn tại Store và các lần đổi người giữ (`ea2993a`). |
| 4.9 | MF04-S06 | Lệnh sửa hoặc làm lại gắn Claim, QC sau sửa | AFTER-010, AFTER-011 `POST /admin/claims/:claimId/qc` | Operations | Duy | API mới | MF04-BR21, BR25 | QC độc lập như sản xuất | ✅ 06/12 (Duy) · dev `7a3be1d` · Work Order gắn Claim, QC độc lập và REWORK đã thử local (`ea2993a`). Đã nối dùng lại hoặc thay đá chứng nhận, lưu chứng từ khách đồng ý khi đổi mã chứng thư và yêu cầu hai Manager duyệt theo 2A. · 06/12: route QC Claim trùng đã xử lý, giữ bản `production/final-qc` (có REMAKE), xoá bản after-sales |
| 4.10 | MF04-S08, S09 | Trả nhẫn tại Store bằng QR, đóng Claim khi đủ điều kiện, trừ một lượt gói khi đóng | AFTER-012 `POST /admin/claims/:claimId/close`, AFTER-013 | Operations | Duy | API mới | MF04-BR12, BR27, BR28 | Lượt chỉ trừ khi `CLOSED` | ✅ 06/12 (Duy) · dev `7a3be1d` · Trả QR qua FULFI-001–004 theo Claim, AFTER-012 đóng và AFTER-013 đọc lịch sử. Lượt gói được tính khi Claim đóng thành công (`ea2993a`). |
| 4.11 | MF04-S08 | Khách không nhận lại nhẫn: nhắc 3/7/14, ngày 30 báo Manager | Job | Operations | Duy | API mới | MF04 §7.3 | Claim không tự đóng | ✅ 06/12 (Duy) · dev `7a3be1d` · Có nhắc 3/7/14 và mở hồ sơ cho Manager ngày 30 theo mốc email đã gửi (`ea2993a`); chờ thử Resend trên staging. |
| 4.12 | MF04-S07 | Hoàn tiền đổi trả: theo dòng của nhẫn (kể cả gói nếu chưa dùng), chia điều chỉnh theo tỷ lệ; chuyển khoản có chứng từ; phê duyệt | ORDER-023 `POST /admin/payments/:transactionId/refund-requests` | Commerce | Duy | Sửa API | MF04 §7.3, G11 | Có bằng chứng hoàn tiền | ✅ 06/12 (Duy) · dev `7a3be1d` · Có khoản hoàn theo nhẫn và chứng từ riêng tư, Staff ghi và Manager xác nhận (`ea2993a`); chờ nghiệm thu xuyên luồng. |
| 4.13 | MF02-S05, quản trị đơn | GET giao dịch cho staff (đơn, stage, quote, số tiền, tham chiếu PayOS, trạng thái trước/sau) | Route mới; quyền `ORDER_READ_OPERATIONS` | Commerce, Gateway | Duy | API mới | G07 | Portal đối chiếu được sau reconcile | ✅ 06/12 (Duy) · dev `7a3be1d` · Có GET `/admin/payments` phân trang và lọc theo đơn hoặc Claim; giới hạn quyền xem chứng từ (`ea2993a`). |
| 4.14 | MF03-S10 | Người nhận lời mời Memory xác minh OTP email được mời; BE gửi email lời mời; host link lấy từ cấu hình | MEMOR-010 `POST /memory/cards/:cardId/grants`, MEMOR-013 `POST /memory/invitations/redeem` | Experience | Duy | Sửa API | G12 | Link chuyển tiếp không dùng được | ✅ 09/12 · kiểm code: tạo lời mời gửi email `MEMORY_INVITATION` qua `EnqueueNotification`, link `/memory/redeem?token=` dựng từ host web cấu hình; người nhận xác minh OTP (`92cb899`). |
| 4.15 | MF01-S07h | Sửa nội dung Memory: chỉ nhẫn FP/SW bật Memory, sau P1; nhận `expectedRevision` | MEMOR-008 `PUT /memory/cards/:cardId/contents` (→ Commerce kiểm P1) | Experience, Commerce | Duy | Sửa API | MF01-BR19 | Hai tab ghi đè thì 409 | ✅ 09/12 · kiểm code: sửa nội dung và tải media gọi Commerce `GetMemoryContentEligibility` (nhẫn FP/SW, bật Memory, đúng chủ đơn, đã trả P1), chưa đủ thì 409; có `expectedRevision`. |
| 4.16 | MF03-S10 | Link media ký sẵn 15 phút; thu hồi quyền chặn cấp link mới ngay | MEMOR-012, MEMOR-014 | Experience | Duy | Sửa API | G12 | — | ✅ 09/12 · kiểm code: link media ký 15 phút (`SIGNED_MEDIA_LINK_SECONDS`); mỗi lần đọc kiểm quyền còn `ACTIVE` trước khi cấp link, thu hồi thì 403 ngay; link đã cấp tự hết hạn. |

## Tài liệu phải cập nhật khi làm từng việc

- **Plan feature:** mỗi đợt 1–4 có một plan trong `docs/plans/active/` (skill `plan-api`), được duyệt từng API trước khi code. Việc đã có plan: PERSO-020..025 trong [operations-personalization.md](../plans/archive/operations-personalization.md).
- **Swagger:** mọi API mới hoặc đổi contract cập nhật DTO và `*.swagger.ts` cùng commit.
- **Checklist:** đổi ô "Nhánh" sang ✅ dev khi merge, chạy lại cột Role nếu thêm mã quyền.
- **Permission matrix:** chỉ khi thêm hoặc đổi mã quyền ([iam-permission-matrix.md](../architecture/iam-permission-matrix.md)). Hiện các việc trên dùng mã quyền có sẵn.
- **Báo FE:** đổi contract ở 0.3 (PIN), 0.11 (`expectedQuoteId`), 0.13 (mã gói), 2.2 (guest) phải báo trước khi deploy.

## Không làm (đã bỏ theo quyết định)

- Phạm vi, bộ lọc, quyền theo Store; check-in thiết bị theo Store.
- `HANDOVER_OVERRIDE`; shipper accept/decline; OTP thay QR khi bàn giao.
- Bán gói bảo dưỡng sau bàn giao.
- Kiểm nội dung Memory trước khi gửi duyệt thiết kế.
- Thêm mã quyền `*_OWN` cho 40 route chỉ cần đăng nhập; quyền Finance riêng.

## Tiến độ Phase 6–7 trên DuyPQ

- **3.2–3.4** Có đề xuất D-2, xếp manifest tự động và sinh mã kiện/mã niêm phong, kiểm OSRM lúc phát hành, xác nhận kiện, xuất phát, hoàn kiện, đóng chuyến và thông báo app đúng Shipper. FULFI-009 có lịch 7 ngày. Chờ nghiệm thu với app.
- **3.1 và email giao nhà ở 3.11** Có email mời sau QC, giữ/đổi lịch theo tọa độ, duyệt đổi địa chỉ/người nhận, nhắc D-3, giờ dự kiến D-1, email lúc xuất phát và cuộc gọi Staff. Tại giờ chốt PayOS, giữ lịch khi chưa xác minh được hoặc nhả lịch và thông báo khi xác minh thiếu tiền.
- **3.7–3.8** Có QR theo chuyến, OTP cấp lại, quét và ghi proof một lần, kiểm phiên bản tại Commerce, giao hụt và nhận kiện về Store. Manager duyệt giao lại, tính E+2 từ email mới, thu PayOS 30.000đ nếu lỗi khách và chuyển Pickup sau hai lượt hụt. Chờ nghiệm thu PayOS, email và lưu phiên trên staging.
- **0.1–0.3** 🟡 Phase 7 đã có OTP reset PIN, gate `ACTIVE` và token mở khóa qua body/headers trên DuyPQ. Cần phối hợp Web/Mobile và kiểm hệ thống email/Redis trên staging.
- **4.2** 🟡 Nhận tại Store và giao nhà đã nối trigger kích hoạt/retry theo từng nhẫn đủ điều kiện. Cần xác minh xuyên luồng trên staging.
- **4.14–4.16** 🟡 Có gửi lời mời theo host cấu hình, OTP đến đúng email người nhận, thêm P1/revision, và link media 15 phút. Nghiệm thu staging còn mở.

### Đợt hoàn thiện giao nhận và đối soát hậu mãi trên DuyPQ

- **3.2–3.3 · AF12/AF15.** FULFI-010 ghi thiếu/sai/hỏng kiện và nhẫn thiếu/hỏng trước bàn giao. Manager xử lý hoàn kiện và xếp lại bằng API chuyến hiện có. PRODU-026 hỗ trợ `PROCEED` sau đối soát nguyên vẹn và `REWORK` cho công đoạn sửa. Operations chặn QR và bàn giao trong lúc xử lý. Commerce đồng bộ `IN_PRODUCTION` và `READY_FOR_HANDOVER` theo đúng lượt và phiên bản. Phạm vi làm lại nhẫn theo quyết định B giữ điều kiện cấp vật tư hiện tại. Kiểm thử local trên PostgreSQL với ca hai nhẫn.
- **3.1, 3.3, 3.8, 3.11 · D−1 và ETA.** Manager ghi công việc gửi khung giờ trước khi phát hành. Portal thấy `PENDING`, `SENT` hoặc `FAILED`. Sự cố trước lượt giao thực tế giữ `deliveryId`, số lượt và số phí, thu hồi QR cũ. ETA được tính từ mốc giao có xác thực và đọc qua FULFI-009/FULFI-005. Đã thử logic trên DB local với OSRM giả lập. Cần nghiệm thu OSRM, Resend, kho ảnh và FE/Portal trên staging.
- **4.10, 4.12 · Đổi trả.** AFTER-012 vẫn đóng hồ sơ theo quyết định Manager và tham chiếu chuyển khoản. ORDER-023 đọc được proof của hồ sơ đã đóng nếu có biên bản nhận đúng nhẫn, sự kiện AFTER-023 và mã chuyển khoản. Đã thử gate proof với PostgreSQL local. MF04-2A còn nghiệm thu PLAN/PAID chung với phần Operations của Kiệt và môi trường PayOS.
- **0.15 · Catalog.** CATAL-008 và CATAL-001 đã đối chiếu bằng fixture local. Dữ liệu staging và danh sách ID trên server phục vụ FE vẫn chờ xác minh. Không có thay đổi catalog trên server phục vụ FE trong đợt này.
