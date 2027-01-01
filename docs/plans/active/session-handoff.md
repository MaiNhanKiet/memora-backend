# Bàn giao session · MEMORA backend

> Cập nhật: **2026-12-10** (khuya), sau release `main@bc72cb4` (Plan D: sửa theo chốt xung đột BA XB1, XB2, XB7, XC3).
> - Người phụ trách: **Kiệt** (personalization, IAM, Experience platform/knowledge, hạ tầng, MF04, các đợt 08–09/12).
> - Cộng sự: **Duy** (Commerce, production, fulfillment, after-sales đợt 2, Memory).
>
> Session mới: đọc hết file này trước, rồi `CLAUDE.md` và `.claude/rules/00-memora-core.md`. File này chỉ ghi **trạng thái và quyết định**; chi tiết nằm trong plan, checklist và backlog được link bên dưới.

## 1. Trạng thái nhánh và môi trường (09/12 tối)

| Mục | Giá trị |
| --- | --- |
| `origin/main` | Release 10/12 `7345943`: Plan E outbox thông báo Commerce (migration Commerce `20261211100000` đã chạy) và cờ `MOBILE_REDIRECT_ALLOW_LOOPBACK_HTTP` (`a1aa130`; production đang bật `true` kèm `http://localhost:5176/*` để FE test Google, **tắt sau khi test**). Release khuya 10/12 `3f57c92` (Swagger 381): Plan C app thợ/shipper (lịch sử, vật tư, đọc lại, ẩn thông tin khách, sửa CLOSE chuyến) và ngày dự kiến claim cho khách; không migration. Release khuya 10/12 `bc72cb4` (Swagger 377): Plan D (XB1 lưu chế độ nhận hàng ban đầu, XB2 đóng claim đổi trả khi đã chi, XB7 hẹn nhận Store bỏ ngày lễ, XC3 gợi ý hoàn giá gói). Release tối 10/12 `f5628cb` (Swagger 377): Plan A bản rà FE (mục 01–09, quy tắc 04b: từ chối D-1 tối đa 2 lần, phát hành chuyến sau 20:00 D-1) + Plan B đồng bộ đơn guest có đồng ý. Trước đó release 10/12 `4cef299` (374): template Digital Memory; cấu hình tập trung `platform.system_configurations` (13 khoá, gỡ `/admin/operational-settings`); audit log mọi thao tác ghi qua queue `platform-audit` (IAM ngừng ghi `security_audit_events`, đã backfill 123 dòng); hộp thư + SSE, outbox + FCM (tắt sẵn), 12 loại thông báo mới; `targetCompletionAt` cho mốc SLA COMPLETION. Lần deploy đầu `19fc308` lỗi do `iam.env` CRLF, đã tự khôi phục; env đã chuyển LF. |
| `origin/dev` | Bằng `main@7345943` cộng commit tài liệu. |
| Release trước | `c83291d` (đêm 09/12, chấm AR + AR target sau công tắc, `accountType`, sửa R56, 334), `84235d6` (tối muộn 09/12, bản rà FE `7054628`, 334), `8891509` (tối muộn 09/12, R50 `redirectUri`, 331), `4500c7f` (cuối ngày 09/12, cache catalog, 331), `7054628` (khuya 09/12, kiểm tồn kho trước Lock, R54, 331 thao tác), `343bad6` (tối 09/12, V1/V2, 330 thao tác), `88581ee` (chiều 09/12, 329 thao tác), `efb684c` (08/12, 312), `35acbb9` (07/12, 297). |
| Migration trên server | Khớp repo (10/12): Experience `20261210120000`…`20261211100000` (5 migration), Operations `20261210170000_after_sales_claim_target_completion_events`, `20261210180000_delivery_customer_decline`, Commerce `20261210100000_cart_guest_claim_markers`, `20261210110000_order_fulfillment_mode_change`, `20261211100000_ordering_notification_outbox` chạy tay qua tunnel (chạy thử trên DB tạm trước); IAM `20261210130000` chạy khi deploy. Sao lưu: `memora-20261210-pre-platform-release.dump`, `memora-20261210-pre-sla-release.dump`, `memora-20261210-pre-fe-review-release.dump`, `memora-20261210-pre-pland-release.dump`, `memora-20261210-pre-outbox-release.dump`. |
| Sao lưu DB gần nhất | `D:\1_CAPSTON\MEMORA\backups\memora-20261210-pre-platform-release.dump` (trước 5 migration Experience ngày 10/12, đã thử khôi phục được), `D:\1_CAPSTON\MEMORA\backups\memora-20261209-pre-leader-release.dump` (trước 10 migration của release `fa78914`), `memora-20261209-pre-design-v2.dump` (trước migration V1/V2), `memora-20261209-pre-release.dump` (trước migration SLA). |

Không có worktree hay nhánh tạm đang mở ngoài nhánh tài liệu hiện tại.

## 2. Đã xong từ 07/12 đến 09/12 (không làm lại)

| Đợt | Nội dung | Plan |
| --- | --- | --- |
| FE_RES A–F | Guest trên route đơn/quote/thanh toán, All-NONE P1 30% + P3 PayOS, khóa lạc quan, gallery mẫu, OAuth link qua IAM, quyết định claim một Manager… | [fe-res-remediation.md](../archive/fe-res-remediation.md) |
| Customer Mobile | `arrays: true`, bộ sưu tập (cột `collection_codes`), Google login Android (App Link), `CONSENT_REVOKED` | [customer-mobile-handoff.md](../archive/customer-mobile-handoff.md) |
| Review báo giá, vân tay | Preview báo giá dịch vụ, `requestId` thu vân tay, preview hình khắc, `expectedUpdatedAt` sửa mẫu | [fe-review-quotes-fingerprint.md](../archive/fe-review-quotes-fingerprint.md) |
| PRODU | 8 API quản trị sản xuất (gói, laser profile, route, dashboard, kỹ năng thợ) | [production-admin-setup.md](../archive/production-admin-setup.md) |
| Giỏ hàng | Đổi chất liệu item (`templateVariantId`, `409 VARIANT_CHANGE_CONFLICT`), kiểm tồn kho phôi/đá thường (`OUT_OF_STOCK`, `inStock`) | [cart-stock-check.md](../archive/cart-stock-check.md) |
| MF03 §5.1 | Đơn không đến nhận: danh sách case, gia hạn, liên hệ, hủy (All-NONE chưa trả đủ) | [remaining-work-roadmap.md](remaining-work-roadmap.md) đợt 3 |
| MF04 §5.3 | SLA claim: 2 bảng, job 15 phút, chuyển cấp email, tạm dừng, ngày lễ | [remaining-work-roadmap.md](remaining-work-roadmap.md) đợt 4 |
| FE handoff 09/12 | SQ-01b, FP-03b, QUOTE-01, MF03-01/03/04, IAM-01 | [fe-handoff-open-1209.md](../archive/fe-handoff-open-1209.md) |
| V1/V2 | Start Review, mở/bỏ nháp, 1 lượt khách tự sửa, vòng sửa theo Manager không giới hạn, Confirm trước Final Quote, gỡ PERSO-023/024/025, tắt tiền mặt | [design-review-v1-v2.md](../archive/design-review-v1-v2.md) |

## 3. Việc còn lại

Danh sách đầy đủ ở [remaining-work-roadmap.md](remaining-work-roadmap.md) và mục "Còn thiếu" của [checklist](../../api/main-flow-api-checklist.md).

1. **FE/Portal** cập nhật theo release `343bad6` (thay đổi phá vỡ): bỏ ticket PERSO-023..025, nút Confirm thiết kế, nút Start Review, bỏ thu tiền mặt. Phản hồi từng mục ở `C:\Users\kietmn\Downloads\fix\BE_HANDOFF_OPEN_2026-12-09.md`.
2. **Server**: thêm `OPERATIONS_PICKUP_MANAGER_EMAIL` vào `operations.env` (email case ngày 30 và chuyển cấp SLA). Chỉ cho bản đang chạy; bản V3 bỏ biến này và báo cho mọi tài khoản MANAGER ([platform-v3-shared.md](platform-v3-shared.md)).
3. **Dữ liệu**: laser profile, route, kỹ năng thợ (Manager nhập qua PRODU); lô kho thật thay `[SEED-SAMPLE]`; đá tương thích Aurelia và giá `POLISHING_3Y`; biến thể Nocturne/Lumière; App Link Android; dữ liệu nghiệm thu Mobile.
4. **Code còn mở**: ảnh nhận diện AR soundwave (MF03-BR36, chờ FE chốt WebAR); case đơn giao nhà trả về Store không đến nhận; hạn mức sửa cho nhẫn NONE (chưa chốt).
5. **Nghiệm thu thật** (đợt 7 lộ trình): PayOS, PRODU, tồn kho, unclaimed, SLA, V1/V2, báo giá hậu mãi, máy quét vân tay, laser (backlog 1.12).
6. **Cache catalog** (`docs/plans/archive/catalog-read-cache.md`): đã release `main@4500c7f`. Dùng Redis riêng `memora-redis-cache`, không dùng Valkey.
   - Stack infra do **Arcane** quản lý (compose và `.env` nằm trong volume `arcane_data`), không dùng `/opt/memora/infra`. Thêm biến infra thì thêm trong Arcane; đừng sửa các dòng `POSTGRES_*`, vì sửa chúng làm Postgres bị tạo lại.
   - Env server đã sửa ngày 09/12. Bản gốc ở `D:/1_CAPSTON/MEMORA/server-secrets/old/2026-12-09-before-audit`.
     - Thêm `CACHE_REDIS_*`.
     - Thay `GOOGLE_OAUTH_STATE_SECRET`, trước đó còn là giá trị mẫu.
     - Thêm `API_GATEWAY_WEB_PUBLIC_BASE_URL=https://memora.style` (bản V3 không đọc biến này nữa).
     - Đổi storage public của Operations sang `storage.memora.style`.
     - Thêm `OPERATIONS_PICKUP_MANAGER_EMAIL`, hiện còn trống.
   - Kiệt giữ `NODE_ENV=development` cho Gateway và IAM, và giữ các URL `localhost:5176`.
7. **Đăng nhập Google trên Mobile bằng scheme riêng** (`docs/plans/archive/mobile-google-redirect-uri.md`): đã release `main@8891509`; server đã có `MOBILE_REDIRECT_URIS=exp://*,memora://auth`. Đã kiểm trên production: R50 trả 201, 400 `NOT_ALLOWED` và 400 `REQUIRED` đúng trường hợp; `authorizationUrl` chuyển sang Google. Còn chờ Mobile thử đủ vòng trên máy thật (Expo Go lúc dev, APK cài thẳng khi phát hành).
8. **Bản rà FE `7054628`** (`docs/plans/archive/fe-review-open-7054628.md`): 10 mục đã release `main@84235d6`. Có thay đổi phá vỡ: `expectedActiveRouteId` khi thay tuyến, kỹ năng thợ chỉ tạo mới khi không gửi `expectedUpdatedAt`, `revision` tính cả đá. Cần thử mã `101` của PayOS trên sandbox.
9. **Chấm AR và AR target** (`docs/plans/archive/personalization-ar-scannability.md`): đã release `main@c83291d`, công tắc còn tắt. Migration Operations `20261209130000_placement_ar_check` đã chạy trên server. Thứ tự bật: phía Python deploy worker 1.1.0, release BE, rồi bật `OPERATIONS_AR_CHECK_ENABLED` và `OPERATIONS_AR_TARGET_ENABLED` trong `operations.env`. G4 (luật cắt vân tay) chờ nhóm duyệt.
11. **Dữ liệu trên server (09/12):**
    - Đã seed dữ liệu mẫu cho FE (`server-scripts/fe-display-seed/`, có rollback; sao lưu trước tại `memora-20261209-pre-fe-seed.dump`).
    - Đã sửa chủ sở hữu của 28 đơn cũ từ user id sang customer identity id (`server-scripts/owner-identity-fix/`; sao lưu trước tại `memora-20261209-pre-owner-fix.dump`).
12. **Final QC cho đơn FP/SW** (`docs/plans/archive/final-qc-fp-sw.md`): lỗ hổng luồng chính, đơn FP/SW không ghi được QC nên không bàn giao được. Đã chốt F1–F7, release `main@42c96a3`. Hợp đồng ở checklist, mục thay đổi 09/12 (khuya). Còn lại: QC claim chưa kiểm khắc; chưa chạy E2E với DB.
14. **Quyết định Leader 09/12** (`docs/plans/archive/business-decisions-1209.md`): 22 mục đã chốt, file gửi BA ở Downloads. Đợt A (WP1 C5, WP2 C1, WP3 B3/B8) đã merge `dev`, chưa release. Đợt B và Đợt C đã merge `dev` hết, chưa release (cần migration và env trên server, xem checklist). Tiếp theo: plan `docs/plans/archive/fe-handoff-open-f1ffb81.md` (WP-C1 đến WP-C4). Mỗi gói chỉ commit nhánh, merge khi Kiệt yêu cầu.
13. **Test hẹn giờ P1** (`create-order.use-case.spec.ts`): đã sửa, fixture tính theo đồng hồ thật nên hạn P1 luôn còn mở. Release `main@42c96a3`.
10. **`BE_HANDOFF_LATEST`** (FE, 09/12): IAM-01 (`accountType` cho `GET /admin/users`) và sửa MF02-Q3 (R56 tra đá theo nhẫn và slot) đã release `main@c83291d`.
15. **Cấu hình tập trung + audit log** (`docs/plans/archive/platform-audit-and-configurations.md`, APPROVED, merge `dev` 10/12; bản V3 thay bằng `platform.settings` và `platform.audit_events`, xem [platform-v3-shared.md](platform-v3-shared.md)):
    - Experience sở hữu `system_configurations` (13 khoá, gồm `AUDIT_LOG_RETENTION_DAYS`, `NOTIFICATION_RETENTION_DAYS`); Operations đọc qua gRPC, cache 60 giây, rơi về giá trị cuối hoặc mặc định. Env `OPERATIONS_DELIVERY_PAYMENT_CUTOFF` không còn được đọc (server dùng 15:00, khớp seed).
    - Audit: Gateway interceptor + IAM đẩy vào BullMQ `platform-audit` (queue Redis DB 2), worker Experience ghi `audit_logs`, giữ 365 ngày. Không ghi `/auth/*`, webhook PayOS, health, 401/403 của guard.
    - Đã release `4cef299`, env `QUEUE_REDIS_*` (Gateway, IAM) và `EXPERIENCE_*` (Commerce) đã thêm, backfill đã chạy. **Còn:** điền cấu hình `MANAGER_ALERT_EMAIL`; Portal chuyển sang `/admin/system-configurations`; FE gửi `targetCompletionAt` khi duyệt claim có làm việc trên nhẫn.
16. **Thông báo** (`docs/plans/archive/notification-realtime-push.md`, APPROVED N1–N8; bản V3 bỏ outbox và push, xem [platform-v3-shared.md](platform-v3-shared.md)): phase 1–5 đã merge `dev` 10/12. Hộp thư + SSE; outbox một transaction + dispatcher `SKIP LOCKED` (retry `npm run experience:notification-outbox:retry-failed [-- --apply]`); FCM viết xong, tắt bằng `PUSH_ENABLED=false` (bật cần `FIREBASE_SERVICE_ACCOUNT_FILE` + app mobile gọi `POST /notifications/devices`); 12 loại mới chỉ-hộp-thư từ Commerce (gửi sau commit, lỗi thì mất, không retry) và Operations (qua outbox `fulfillment_events`). Hạn chế: hộp thư khớp theo `customerIdentityId` primary; thông báo của identity vãng lai chưa gắn tài khoản bị ẩn tới khi gắn. Chưa có thông báo thanh toán thất bại/link hết hạn (thiếu chuyển trạng thái).
17. **Test**: user chốt 10/12 giữ test của tính năng trong repo (khác dòng "xoá test đã thêm" của `00-memora-core.md`; chưa sửa rule).
18. **Bản rà FE `BE_HANDOFF_OPEN_2026-12-10`** (Downloads\fix): 17 mục. Lỗi/thiếu BE cần làm: 01 (`expectedTotal` cho đơn FP/SW), 03 (`refundDestinationPaymentId` mất ở huỷ trước Lock), 04 (phản hồi D-1 không gắn bản thông báo), 05 (gỡ lịch không có `expectedAppointmentId`), 06 (danh sách giao thiếu `failureReason`), 07 (không tìm được sự cố pickup đang mở theo đơn), 08 (bằng chứng khắc Final QC claim lọc `claim_id = null`), 09 (đăng ký lại GLB thiếu revision). Đã chốt 10/12 (Kiệt, chat): xem các dòng con. Hạ tầng/dữ liệu: 10, 15, 17. Đã xong: 11, 16.
    - **Plan A** và **Plan B** đã release `main@f5628cb` 10/12 (plan ở `archive`). Còn: FE làm theo `Downloads\fix\BE_HANDOFF_OPEN_2026-12-10_RESPONSE.md` (phá vỡ: `expectedTotal`, `expectedNoticeId`, `expectedPendingRevision`, 409 `GUEST_ORDER_SYNC_REQUIRED`; Portal phát hành chuyến sau 20:00 D-1); báo BA/Leader quy tắc 04b; mục 10 đã release `main@fcaeb2c`: Gateway tin IP người dùng do máy chủ Next ký HMAC (`x-memora-client-ip`, `-ts`, `-sig`); `TRUSTED_CLIENT_IP_SECRET` đã nạp vào Gateway (10/12) và có trong `web.env`, `portal.env` trên server. Còn FE: thêm biến vào `environment:` của compose memora-web và memora-web-portal, code ký header, deploy lại.
    - **02** Chuyển giỏ guest: chuyển giỏ hiện có tại lúc ghi; lệnh lặp từ tab khác trả kết quả bình thường kèm danh sách nhẫn đã chuyển; **BE khoá phiên guest trong lúc chuyển** (thêm/sửa giỏ guest khi đang chuyển → 409 `CART_CLAIM_IN_PROGRESS`); FE khoá một tab (BroadcastChannel/localStorage). Chưa làm.
    - **12** V2: giữ quyết định Leader 09/12 (khách tự sửa 1 lần, Manager yêu cầu sửa không giới hạn, Memory không thuộc bản duyệt). BE không đổi; BA sửa tài liệu 07/12 và MF02.
    - **13** Đơn guest: bỏ tự gắn D1 cho lần đăng nhập sau release; thêm API liệt kê đơn guest cùng email đã xác minh chưa thuộc tài khoản và API khách đồng ý đồng bộ; Account hiện mục "Đồng bộ đơn". Tài khoản đã tự gắn từ 09/12 giữ nguyên. Cần plan riêng (đổi luồng IAM đã release). Chưa làm.
    - **14** WebAR SW chưa có target: Memory mở bình thường, phát audio, nút AR báo chưa sẵn sàng; quyền đọc Memory tách khỏi điều kiện quét AR. Còn: deploy worker 1.1.0, bật `OPERATIONS_AR_CHECK_ENABLED`/`OPERATIONS_AR_TARGET_ENABLED`.
19. **Xung đột tài liệu và hệ thống** (10/12, gửi BA: `Downloads\fix\BA_HANDOFF_2026-12-10.md`, tổng hợp quy tắc: `BUSINESS_RULES_CURRENT_2026-12-10.md`). Nhóm B đã chốt: XB1 giữ ghi đè chế độ PICKUP nhưng lưu chế độ ban đầu và lý do (BE làm); XB2 chỉ đóng claim đổi trả khi hoàn tiền đã chi xong (BE làm); XB3 tạm dừng SLA linh hoạt (sửa quyết định L3); XB4 giữ Claim Owner sau quyết định đầu; XB5 một trần 14 ngày giữ đá; XB6 giữ chặn huỷ claim khi Store giữ nhẫn; XB7 hẹn nhận tại Store cũng chặn ngày lễ (BE làm); XB8 trừ vật tư theo bước. XB1, XB2, XB7 và XC3 đã merge `dev@ef72ffd` (plan ở archive, release `main@bc72cb4` 10/12; migration Commerce `20261210110000` đã chạy). Nhóm C đã chốt: XC1 P2 không có hạn (chỉ sửa tài liệu); XC3 đổi trả hoàn giá gói bảo dưỡng nếu chưa dùng lượt (đã làm: gợi ý số tiền hoàn); XC2, XC4 sửa tài liệu; XC5 đã sửa số hiệu N1–N8.
20. **Plan C app thợ/shipper** (`mobile-jeweler-deliverer.md`): đã release `main@3f57c92` 10/12. Đã hợp nhất file Mobile 3 app (`Downloads\fix\MEMORA_BE_FULL_INTEGRATION_3_APPS.md`): thêm D-RING, D-OPEN, D-PRIV, D-B1, C-ETA; J-03 giữ 90 ngày; bỏ QA-01. Sau release viết file phản hồi theo mục 10.2 của file Mobile. Plan riêng sau đó: outbox thông báo Commerce, tạo lại ảnh nhận diện AR.
21. **Rà mục A (10/12)**: A-2 sửa mô tả Swagger dashboard shipper (`overdue`, `reconciliation`); A-4b thêm `completionPending`/`pendingCompletionNote` cho bước vật tư treo (chưa tự hoàn tất bằng job, thợ bấm lại); A-4a lập `operations-notification-relay.md` (Plan F, chưa duyệt chi tiết); A-5 plan test 80 API Commerce chuyển archive (lỗi thời). **A-1 còn chờ FE**: email Manager (`UNCLAIMED_MANAGER_REVIEW`, `DELIVERY_UNBOOKED_*`, `CLAIM_PICKUP_MANAGER_REVIEW`, `CLAIM_SLA_OVERDUE`) đang ghép `/admin/...` vào web khách; đã chốt thêm biến `EXPERIENCE_NOTIFICATION_PORTAL_BASE_URL` (`https://portal.memora.style`), đường dẫn trang chi tiết đơn/claim trên Portal chờ FE xác nhận. Lưu ý: server đặt `EXPERIENCE_NOTIFICATION_WEB_BASE_URL=http://localhost:5176` nên link email khách cũng đang trỏ localhost.

## 4. Quyết định đã chốt (chưa nằm hết trong code hoặc khác tài liệu cũ)

- **Một Store duy nhất**: không phạm vi, quyền hay bộ lọc theo Store.
- **Thanh toán**: All-NONE P1 30% sau xác nhận Final Quote, hạn 24 giờ từ lúc khách xác nhận; P3 chỉ PayOS; **tạm tắt tiền mặt cho mọi đơn** (route giữ, trả `409 CASH_NOT_ALLOWED`). Phí hủy sau Lock theo chi phí thực tế (G07, `suggestedCost` từ sổ kho), không dùng 50/70/100%. Ba điểm này khác bản quyết định 07/12; Product cần sửa tài liệu.
- **V1/V2**: 1 lượt khách tự sửa mỗi nhẫn FP/SW; Manager Request Changes thì sửa lại không tốn lượt, không giới hạn (khác tài liệu 07/12: không có ngoại lệ V2). Khách bắt buộc Confirm bản duyệt trước Final Quote. Memory không thuộc lượt sửa.
- **Tồn kho**: chỉ kiểm, không giữ hàng; trừ nhu cầu đơn mở chưa phân bổ; món chưa có lô coi là hết; luồng nhân viên không kiểm. Trước Production Lock kiểm lại, chỉ trừ đơn đã Lock chưa phân bổ; thiếu thì chưa Lock, `attentionReason = STOCK_UNAVAILABLE`, tự thử lại 30 phút trong 7 ngày, Manager thử ngay bằng `POST /admin/orders/{orderId}/production-lock/retry`.
- **Đơn không đến nhận**: không tự hủy; hủy chỉ cho đơn All-NONE chưa trả đủ; xử lý nhẫn khi hủy chỉ ghi audit.
- **SLA**: ngày làm việc thứ 2–thứ 7 trừ ngày lễ, hạn hết 23:59 ngày thứ N; cờ quá hạn không đóng claim; email "mọi Manager" về một hộp thư cấu hình.
- **PRODU**: `PRODUCTION_PLAN` / `PRODUCTION_ASSIGN`; tự duyệt laser profile được; route mới `ACTIVE` ngay, ngưng version cũ cùng mã.
- **D-3** chỉ là email nhắc, không có API xác nhận.
- **RBAC**: `DESIGN_CHANGE_REQUEST_OWN` và `DESIGN_CHANGE_APPROVE` giữ trong danh mục dù không còn route dùng (09/12).
- **Upload file**: luôn dùng URL ký sẵn; key do BE tạo.
- **Primary identity D1** (09/12, [plan](../archive/iam-primary-customer-identity.md)): khi cấp phiên cho CUSTOMER chưa có primary, IAM gắn identity vãng lai cùng email đã xác minh (cái tạo sớm nhất) hoặc tạo mới; không tạo identity mới khi đã gắn được.
- **Primary identity D3**: tài khoản do Admin tạo (`createdByUserId` khác null) chỉ được tạo identity mới, không gắn identity vãng lai.
- **Primary identity D5**: lỗi khi gắn hoặc tạo không chặn đăng nhập; ghi log, lần đăng nhập sau thử lại.
- **Primary identity D6**: không sửa luồng refresh token, không chạy script bổ sung dữ liệu; user cũ có identity ở lần đăng nhập kế.
- **Đường dẫn `/admin`**: không đổi tiền tố theo role; xem bảng [API theo role](../../api/api-by-role.md) (sinh bằng `npm run docs:api-by-role`).

## 5. Server và dữ liệu

- **Truy cập**: Tailscale `kietmn@100.78.222.34`, container `memora-*`. Migration chạy từ máy local bằng user `memora` (chủ bảng); mật khẩu lấy bằng `docker exec memora-postgres printenv`, không in ra. Chạy thử migration trong transaction rồi rollback trước khi `migrate deploy` khi có backfill.
- **Bí mật**: chỉ ở `D:\1_CAPSTON\MEMORA\server-secrets` và `/opt/memora/secrets` trên server (user `kietmn` không đọc được thư mục này). Không in bí mật.
- **Dữ liệu đã nhập 09/12**: lô kho mẫu `[SEED-SAMPLE]` (script và rollback ở `D:\1_CAPSTON\MEMORA\server-scripts\stock-seed\`); bộ sưu tập Aurelia, Roseraie; 3 ảnh gallery cho BAR_001_SW.
- **Deploy**: push `main` → CI (quality gates, publish GHCR 6 image, deploy Mini PC). Health: `https://api.memora.style/health/live`, `/health/ready`. Swagger JSON: `https://api.memora.style/api/docs-json`.

## 6. Cách làm việc (bắt buộc)

- **Không commit, push, merge, chạy migration, seed hay deploy** khi user chưa cho phép trong lượt đó. Không thêm `Co-Authored-By`. Conventional Commits, scope theo domain.
- **Nhánh mới luôn tạo từ `origin/dev` mới nhất.** Release: merge `dev` vào `main` khi user bảo, chạy `npm run verify -- --build` trên `main`, push, theo dõi CI, kiểm health và số thao tác Swagger.
- **Quy trình một đợt**: chốt quyết định bằng câu hỏi → plan trong `docs/plans/active/` → agent Sonnet theo vùng tách biệt (prompt nêu: không commit, không đọc `.env`, không prettier cả thư mục, xóa spec tự tạo) → review → `npm run verify -- --build` → commit theo nhóm → merge `dev` → cập nhật checklist, plan, file phản hồi FE (thêm cột, sửa thẳng file FE).
- **Test**: spec mới của task chạy xong thì xóa (rule core); sửa spec có sẵn thì giữ.
- **Graphify**: tra `graphify def` / `callers` / `query` trước khi grep; hook tự cập nhật graph sau commit.
- **Trả lời user bằng tiếng Việt, ngắn gọn**; ghi rõ đã chạy gì, kết quả, cái gì chưa kiểm chứng.

## 7. Tài liệu chính

| Tài liệu | Dùng để |
| --- | --- |
| [main-flow-api-checklist.md](../../api/main-flow-api-checklist.md) | Mọi API theo MF01–MF04, thay đổi hợp đồng theo ngày, mục "Còn thiếu" |
| [api-by-role.md](../../api/api-by-role.md) | Route theo từng role, sinh từ code |
| [remaining-work-roadmap.md](remaining-work-roadmap.md) | 8 đợt việc còn lại và quyết định từng đợt |
| [fe-review-be-backlog.md](../../api/fe-review-be-backlog.md) | Việc BE theo FE review 04/12, trạng thái từng mục |
| [db/MEMORA_BM04_Addendum.md](../../../db/MEMORA_BM04_Addendum.md) | Bảng, cột, ràng buộc mới so với BM04 74 bảng |
| [iam-permission-matrix.md](../../architecture/iam-permission-matrix.md) | Danh mục quyền và gán role |
| [requirements/MF01–MF04](../../requirements/) | Requirement và các dòng chốt |
