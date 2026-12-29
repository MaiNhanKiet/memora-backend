# API Gateway theo role

> File này được SINH TỰ ĐỘNG từ code, không sửa tay.
> Lệnh: `npm run docs:api-by-role` (kiểm tra lỗi thời: `npm run docs:api-by-role -- --check`)
> Ngày sinh: 2026-12-29

## Cách tính quyền

- Quyền của role trên một route = quyền route yêu cầu ∩ quyền của role trong `SYSTEM_ROLE_PERMISSIONS` (`libs/contracts/src/iam/permissions.ts`). `@RequirePermissions` = cần đủ tất cả; `@RequireAnyPermissions` = cần một trong các quyền. Tên quyền cũ trong code được đổi sang mã V3 (`legacy-permissions.ts`).
- `@Roles(...)` thu hẹp thêm: role phải nằm trong danh sách VÀ có quyền. Decorator ở method ghi đè decorator cùng loại ở class.
- Route chỉ yêu cầu đăng nhập (không có quyền) nằm ở mục "Mọi user đã đăng nhập (service kiểm chủ sở hữu)", không lặp lại ở từng role; service sở hữu dữ liệu kiểm tra chủ sở hữu.
- Route `@AllowGuest` nhận khách (`X-Guest-Session` / `X-Guest-Access` đã xác minh) và cả user đã đăng nhập (Bearer).
- Route `@Public` không cần xác thực. Prefix toàn cục `/api/v1`, trừ `GET /health/live` và `GET /health/ready`.
- Một route có thể xuất hiện ở nhiều role nếu nhiều role cùng thỏa quyền; tổng theo role vì vậy lớn hơn số route phân biệt.

## Tổng hợp

| Đối tượng | Số route |
|---|---|
| Tổng route phân biệt | 326 |
| Public | 37 |
| Khách vãng lai | 22 |
| Mọi user đã đăng nhập | 75 |
| CUSTOMER (chỉ route có quyền riêng) | 18 |
| STORE_STAFF (chỉ route có quyền riêng) | 36 |
| MANAGER (chỉ route có quyền riêng) | 113 |
| JEWELER (chỉ route có quyền riêng) | 9 |
| DELIVERY_STAFF (chỉ route có quyền riêng) | 8 |
| ADMIN (chỉ route có quyền riêng) | 31 |
| Chưa phân loại | 0 |

## Public

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/auth/csrf` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| GET | `/api/v1/auth/google` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/google-oauth.controller.ts` |
| GET | `/api/v1/auth/google/callback` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/google-oauth.controller.ts` |
| POST | `/api/v1/auth/google/mobile/exchange` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/google-mobile-auth.controller.ts` |
| POST | `/api/v1/auth/google/mobile/start` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/google-mobile-auth.controller.ts` |
| POST | `/api/v1/auth/login` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/logout` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/password/forgot` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/password/reset` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/refresh` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/register` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/register/confirm` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/register/resend` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/catalog/configurations/validate` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/gemstones` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/materials` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/ring-sizes` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId/variants` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/delivery-areas/wards` | công khai | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| POST | `/api/v1/guest/phone/verify` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/guest/sessions` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| GET | `/api/v1/memory/access/:accessSessionId` | công khai | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/access/:accessSessionId/unlock` | công khai | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/ar-scan` | công khai | `apps/api-gateway/src/modules/memory/ar-scan/controllers/memory-ar-scan.controller.ts` |
| GET | `/api/v1/memory/ar-scan/:scanToken` | công khai | `apps/api-gateway/src/modules/memory/ar-scan/controllers/memory-ar-scan.controller.ts` |
| POST | `/api/v1/memory/ar-scan/:scanToken/unlock` | công khai | `apps/api-gateway/src/modules/memory/ar-scan/controllers/memory-ar-scan.controller.ts` |
| POST | `/api/v1/memory/invitations/challenge` | công khai | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/invitations/redeem` | công khai | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/payments/payos/webhook` | công khai | `apps/api-gateway/src/modules/ordering/payments/controllers/payments-webhook.controller.ts` |
| GET | `/api/v1/personalization/fingerprint/frames` | công khai | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-frames.controller.ts` |
| GET | `/api/v1/personalization/policies/current` | công khai | `apps/api-gateway/src/modules/personalization/policies/controllers/policies.controller.ts` |
| GET | `/api/v1/personalization/soundwave/styles` | công khai | `apps/api-gateway/src/modules/personalization/sources/controllers/soundwave-styles.controller.ts` |
| POST | `/api/v1/pricing/estimates` | công khai | `apps/api-gateway/src/modules/pricing/estimates/controllers/pricing-estimate.controller.ts` |
| GET | `/health/live` | công khai | `apps/api-gateway/src/modules/health/health.controller.ts` |
| GET | `/health/ready` | công khai | `apps/api-gateway/src/modules/health/health.controller.ts` |

## Khách vãng lai (guest session / verified guest)

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/cart` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/claim-guest` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/items` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| DELETE | `/api/v1/cart/items/:itemId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| PATCH | `/api/v1/cart/items/:itemId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/validate-checkout` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| GET | `/api/v1/claims/:claimId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/claims/:claimId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| GET | `/api/v1/claims/:claimId/quotes` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/claims/:claimId/quotes/:quoteId/accept` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/claims/:claimId/quotes/:quoteId/decline` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| GET | `/api/v1/delivery-addresses/places/:refId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/delivery-addresses/reverse` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/delivery-addresses/suggestions` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/fulfillment/handover-sessions/:sessionId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| PUT | `/api/v1/orders/:orderId/delivery-appointment` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-appointment/change-requests` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-appointment/window-response` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/orders/:orderId/handover` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/orders/:orderId/handover/qr-reissue` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/orders/:orderId/handover/qr-reissue/challenge` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| PUT | `/api/v1/orders/:orderId/pickup-appointment` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |

## Mọi user đã đăng nhập (service kiểm chủ sở hữu)

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/claims` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/timeline` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/triage` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/ai/conversations` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| GET | `/api/v1/ai/conversations/:conversationId/messages` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations/:conversationId/messages` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations/claim-guest` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| GET | `/api/v1/assets/:assetId/url` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/assets/controllers/assets.controller.ts` |
| POST | `/api/v1/assets/uploads` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/assets/controllers/assets.controller.ts` |
| DELETE | `/api/v1/auth/google/link` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/google/link` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/logout-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/password/change` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| GET | `/api/v1/claims` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/cancel` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/evidence` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/evidence/uploads` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId/handback-session` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId/maintenance-eligibility` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/designs` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/designs/controllers/designs.controller.ts` |
| POST | `/api/v1/designs` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/designs/controllers/designs.controller.ts` |
| DELETE | `/api/v1/designs/:designId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/designs/controllers/designs.controller.ts` |
| GET | `/api/v1/designs/:designId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/designs/controllers/designs.controller.ts` |
| PATCH | `/api/v1/designs/:designId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/designs/controllers/designs.controller.ts` |
| POST | `/api/v1/designs/:designId/blank-generations` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/blanks/controllers/blanks.controller.ts` |
| GET | `/api/v1/designs/:designId/blank-generations/current` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/blanks/controllers/blanks.controller.ts` |
| POST | `/api/v1/designs/:designId/blank-versions/:glbAssetId/select` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/blanks/controllers/blanks.controller.ts` |
| GET | `/api/v1/designs/:designId/shape-chat` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/blanks/controllers/blanks.controller.ts` |
| POST | `/api/v1/designs/:designId/shape-chat` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/blanks/controllers/blanks.controller.ts` |
| POST | `/api/v1/designs/estimates` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/designs/controllers/designs.controller.ts` |
| GET | `/api/v1/me` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
| PATCH | `/api/v1/me` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
| GET | `/api/v1/me/permissions` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
| POST | `/api/v1/me/phone/verify` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
| GET | `/api/v1/memory/cards` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| GET | `/api/v1/memory/cards/:cardId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/activate` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| GET | `/api/v1/memory/cards/:cardId/contents` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/contents/controllers/memory-contents.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/contents` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/contents/controllers/memory-contents.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/contents/unlock` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/contents/controllers/memory-contents.controller.ts` |
| GET | `/api/v1/memory/cards/:cardId/grants` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/grants` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| DELETE | `/api/v1/memory/cards/:cardId/grants/:grantId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/media/initiate` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/contents/controllers/memory-contents.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/pin` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/pin` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/pin/reset` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| POST | `/api/v1/memory/cards/:cardId/pin/reset/challenge` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| GET | `/api/v1/notifications` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/notifications/:notificationId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/:notificationId/read` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/:notificationId/unread` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/read-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/notifications/stream` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/sse/notification-stream.controller.ts` |
| GET | `/api/v1/notifications/unread-count` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/orders` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/cancel` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| PUT | `/api/v1/orders/:orderId/fulfillment-method` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId/invoice` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId/engravings` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| POST | `/api/v1/orders/:orderId/payments` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/:paymentId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/:paymentId/receipt` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/stream` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments-sse.controller.ts` |
| POST | `/api/v1/orders/:orderId/shortages/:shortageId/choice` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/shortages/controllers/order-shortages.controller.ts` |
| GET | `/api/v1/orders/:orderId/shortages/:shortageId/substitutes` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/shortages/controllers/order-shortages.controller.ts` |
| GET | `/api/v1/orders/:orderId/timeline` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/preview` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |

## CUSTOMER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/designs/:designId/quote-requests` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/designs/:designId/quote-requests` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| GET | `/api/v1/engraving-sources` | source.manage | `apps/api-gateway/src/modules/personalization/engraving-sources/controllers/engraving-sources.controller.ts` |
| POST | `/api/v1/engraving-sources` | source.manage | `apps/api-gateway/src/modules/personalization/engraving-sources/controllers/engraving-sources.controller.ts` |
| DELETE | `/api/v1/engraving-sources/:sourceId` | source.manage | `apps/api-gateway/src/modules/personalization/engraving-sources/controllers/engraving-sources.controller.ts` |
| PATCH | `/api/v1/engraving-sources/:sourceId` | source.manage | `apps/api-gateway/src/modules/personalization/engraving-sources/controllers/engraving-sources.controller.ts` |
| GET | `/api/v1/engraving-sources/:sourceId/wave` | source.manage | `apps/api-gateway/src/modules/personalization/engraving-sources/controllers/engraving-sources.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/template` | order.create | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| POST | `/api/v1/memory/invitations/claim` | order.create | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| GET | `/api/v1/memory/shared-cards/:cardId/contents` | order.create | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/shared-cards/:cardId/unlock` | order.create | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| GET | `/api/v1/memory/templates` | order.create | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/engravings/:zoneCode/retake` | order.create | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| PUT | `/api/v1/orders/:orderId/items/:ringItemId/engravings/:zoneCode/source` | order.create | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/engravings/confirm` | order.create | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| POST | `/api/v1/quote-requests/:requestId/cancel` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/quotes/:quoteId/accept` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/quotes/:quoteId/reject` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |

## STORE_STAFF

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| POST | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/custody-events` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/evidence/uploads` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/handback-session` | store.handover | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/handback-sessions` | store.handover | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/intake` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/fulfillment/handover-sessions` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/admin/fulfillment/handover-sessions` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/fulfillment/handover-sessions/:sessionId` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/fulfillment/pickup-appointments` | store.handover | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/admin/orders` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/events` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/handover` | store.handover | `apps/api-gateway/src/modules/ordering/order-handover/controllers/order-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/payments` | store.handover | `apps/api-gateway/src/modules/ordering/order-handover/controllers/order-handover.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/pickup-exceptions` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/pickup-exceptions` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/pickup-exceptions/:exceptionId` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/orders/action-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/stage-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/payments` | order.read | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/summary` | order.read | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/fingerprint/capture-devices` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| POST | `/api/v1/fingerprint/capture-devices/:deviceCode/attempts` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| POST | `/api/v1/fingerprint/capture-devices/:deviceCode/hello` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| GET | `/api/v1/fingerprint/capture-devices/:deviceCode/messages` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| GET | `/api/v1/fingerprint/capture-sessions/:sessionId` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| GET | `/api/v1/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/reject` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/close` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/complete` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/next-attempt` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fulfillment/handover-sessions/:sessionId/complete` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/fulfillment/handover-sessions/:sessionId/verify` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/orders/:orderId/fingerprint/capture-sessions` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/orders/:orderId/fingerprint/capture-sessions` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |

## MANAGER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/after-sales/holidays` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| POST | `/api/v1/admin/after-sales/holidays` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| DELETE | `/api/v1/admin/after-sales/holidays/:holiday` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| GET | `/api/v1/admin/catalog/gemstone-types` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| POST | `/api/v1/admin/catalog/gemstone-types` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| PATCH | `/api/v1/admin/catalog/gemstone-types/:code` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| GET | `/api/v1/admin/catalog/gemstones` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| POST | `/api/v1/admin/catalog/gemstones` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| PATCH | `/api/v1/admin/catalog/gemstones/:gemstoneId` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| GET | `/api/v1/admin/catalog/materials` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| POST | `/api/v1/admin/catalog/materials` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| PATCH | `/api/v1/admin/catalog/materials/:materialId` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-materials.controller.ts` |
| GET | `/api/v1/admin/catalog/templates` | catalog.manage | `apps/api-gateway/src/modules/catalog/rings-admin/controllers/admin-rings.controller.ts` |
| POST | `/api/v1/admin/catalog/templates` | catalog.manage | `apps/api-gateway/src/modules/catalog/rings-admin/controllers/admin-rings.controller.ts` |
| GET | `/api/v1/admin/catalog/templates/:templateId` | catalog.manage | `apps/api-gateway/src/modules/catalog/rings-admin/controllers/admin-rings.controller.ts` |
| PATCH | `/api/v1/admin/catalog/templates/:templateId` | catalog.manage | `apps/api-gateway/src/modules/catalog/rings-admin/controllers/admin-rings.controller.ts` |
| POST | `/api/v1/admin/catalog/variants` | catalog.manage | `apps/api-gateway/src/modules/catalog/rings-admin/controllers/admin-rings.controller.ts` |
| PATCH | `/api/v1/admin/catalog/variants/:variantId` | catalog.manage | `apps/api-gateway/src/modules/catalog/rings-admin/controllers/admin-rings.controller.ts` |
| POST | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/close` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/custody-events` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/decisions` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/eligibility` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/evidence/uploads` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/intake` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/qc` | production.qc; @Roles(MANAGER) | `apps/api-gateway/src/modules/production/claim-qc/controllers/claim-qc.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/quotes` | claim.manage | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/refund-authorization` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes` | claim.manage | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes/preview` | claim.manage | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/sla/:milestone/pause` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/sla/:milestone/resume` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| PUT | `/api/v1/admin/claims/:claimId/target-completion` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/work-order-options` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/work-orders` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/fulfillment/couriers` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-couriers.controller.ts` |
| GET | `/api/v1/admin/fulfillment/deliveries` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/assign` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/redeliver` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/admin/fulfillment/deliveries/unbooked-overdue` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-scheduling.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/unbooked-overdue/:orderId/note` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-scheduling.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips` | một trong: delivery.manage \| delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/:tripId/actions` | một trong: delivery.manage \| delivery.manage \| delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips/:tripId/incidents/:incidentId/resolution-preview` | một trong: delivery.manage \| delivery.manage \| delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/orders/:orderId/delivery-unschedule` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-scheduling.controller.ts` |
| POST | `/api/v1/admin/inventory/adjustments` | inventory.manage | `apps/api-gateway/src/modules/inventory/stock/controllers/admin-stock.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/release` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations/controllers/admin-allocations.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/scrap` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations/controllers/admin-allocations.controller.ts` |
| GET | `/api/v1/admin/inventory/custom-blank-orders` | inventory.manage | `apps/api-gateway/src/modules/inventory/workshop-blanks/controllers/admin-workshop-blanks.controller.ts` |
| POST | `/api/v1/admin/inventory/custom-blank-orders` | inventory.manage | `apps/api-gateway/src/modules/inventory/workshop-blanks/controllers/admin-workshop-blanks.controller.ts` |
| PATCH | `/api/v1/admin/inventory/custom-blank-orders/:workshopBlankId` | inventory.manage | `apps/api-gateway/src/modules/inventory/workshop-blanks/controllers/admin-workshop-blanks.controller.ts` |
| POST | `/api/v1/admin/inventory/custom-blank-orders/:workshopBlankId/cancel` | inventory.manage | `apps/api-gateway/src/modules/inventory/workshop-blanks/controllers/admin-workshop-blanks.controller.ts` |
| POST | `/api/v1/admin/inventory/custom-blank-orders/:workshopBlankId/qc` | inventory.manage | `apps/api-gateway/src/modules/inventory/workshop-blanks/controllers/admin-workshop-blanks.controller.ts` |
| GET | `/api/v1/admin/inventory/movements` | inventory.manage | `apps/api-gateway/src/modules/inventory/stock/controllers/admin-stock.controller.ts` |
| GET | `/api/v1/admin/inventory/shortages` | inventory.manage | `apps/api-gateway/src/modules/ordering/shortages/controllers/admin-shortages.controller.ts` |
| PUT | `/api/v1/admin/inventory/shortages/:shortageId/answer` | inventory.manage | `apps/api-gateway/src/modules/ordering/shortages/controllers/admin-shortages.controller.ts` |
| GET | `/api/v1/admin/inventory/stock-lots` | inventory.manage | `apps/api-gateway/src/modules/inventory/stock/controllers/admin-stock.controller.ts` |
| POST | `/api/v1/admin/inventory/stock-lots` | inventory.manage | `apps/api-gateway/src/modules/inventory/stock/controllers/admin-stock.controller.ts` |
| POST | `/api/v1/admin/inventory/stock-lots/:lotId/block` | inventory.manage | `apps/api-gateway/src/modules/inventory/stock/controllers/admin-stock.controller.ts` |
| POST | `/api/v1/admin/inventory/stock-lots/:lotId/unblock` | inventory.manage | `apps/api-gateway/src/modules/inventory/stock/controllers/admin-stock.controller.ts` |
| GET | `/api/v1/admin/knowledge/documents` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| GET | `/api/v1/admin/knowledge/documents/:documentId` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/activate` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/deactivate` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/reindex` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/uploads` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| GET | `/api/v1/admin/maintenance-plans` | claim.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/after-sales/maintenance/controllers/maintenance.controller.ts` |
| POST | `/api/v1/admin/maintenance-plans` | claim.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/after-sales/maintenance/controllers/maintenance.controller.ts` |
| GET | `/api/v1/admin/orders` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/cancel` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/delivery-change-requests` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-change-requests/:requestId/decision` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/events` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/items/:ringItemId/engravings/:zoneCode/drop` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PUT | `/api/v1/admin/orders/:orderId/pickup-appointment` | order.manage | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/refund-destinations` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-refunds.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/refunds` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-refunds.controller.ts` |
| GET | `/api/v1/admin/orders/action-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/stage-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/payments` | order.read | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:paymentId/confirm-settlement` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:paymentId/mark-failed` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/:paymentId/payout-preview` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:paymentId/payouts` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:paymentId/refresh` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/payout-balance` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/summary` | order.read | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/pricing/items` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/items` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| GET | `/api/v1/admin/pricing/versions` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| GET | `/api/v1/admin/production/dashboard` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| GET | `/api/v1/admin/production/jewelers` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| GET | `/api/v1/admin/production/rings` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| GET | `/api/v1/admin/production/work-orders` | một trong: production.assign \| production.qc | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| GET | `/api/v1/admin/production/work-orders/:workOrderId` | một trong: production.assign \| production.qc | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| PATCH | `/api/v1/admin/production/work-orders/:workOrderId` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders/:workOrderId/issue/resolve` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders/:workOrderId/qc-checks` | production.qc | `apps/api-gateway/src/modules/production/work-orders/controllers/admin-work-orders.controller.ts` |
| GET | `/api/v1/admin/quote-requests` | một trong: quote.assess \| quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| GET | `/api/v1/admin/quote-requests/:requestId` | một trong: quote.assess \| quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| POST | `/api/v1/admin/quote-requests/:requestId/price-preview` | quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| POST | `/api/v1/admin/quote-requests/:requestId/quotes` | quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| POST | `/api/v1/admin/quote-requests/:requestId/return` | quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| GET | `/api/v1/admin/quote-requests/:requestId/waves/:zoneCode` | một trong: quote.assess \| quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| GET | `/api/v1/admin/settings` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/settings/controllers/settings.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/dispatch` | một trong: delivery.manage \| delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/fulfillment/delivery-trips/:tripId/dispatch-manifest` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |

## JEWELER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/quote-requests` | một trong: quote.assess \| quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| GET | `/api/v1/admin/quote-requests/:requestId` | một trong: quote.assess \| quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| POST | `/api/v1/admin/quote-requests/:requestId/assess` | quote.assess | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| GET | `/api/v1/admin/quote-requests/:requestId/waves/:zoneCode` | một trong: quote.assess \| quote.approve | `apps/api-gateway/src/modules/design/quotes/controllers/admin-quote-requests.controller.ts` |
| GET | `/api/v1/production/work-orders` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/jeweler-work.controller.ts` |
| GET | `/api/v1/production/work-orders/:workOrderId` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/jeweler-work.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/complete` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/jeweler-work.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/issue` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/jeweler-work.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/start` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/jeweler-work.controller.ts` |

## DELIVERY_STAFF

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/fulfillment/deliveries/:deliveryId` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/complete` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/dispatch` | một trong: delivery.manage \| delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/failed` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/recipient-verify` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/fulfillment/deliveries/assigned` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/fulfillment/deliveries/history` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/delivery-trips/:tripId/actions` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |

## ADMIN

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/audit-logs` | audit.read | `apps/api-gateway/src/modules/platform/audit/controllers/admin-audit.controller.ts` |
| GET | `/api/v1/admin/knowledge/documents` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| GET | `/api/v1/admin/knowledge/documents/:documentId` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/activate` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/deactivate` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/reindex` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/uploads` | knowledge.manage | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| GET | `/api/v1/admin/memory/templates` | setting.manage | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| POST | `/api/v1/admin/memory/templates` | setting.manage | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| DELETE | `/api/v1/admin/memory/templates/:templateId` | setting.manage | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| GET | `/api/v1/admin/memory/templates/:templateId` | setting.manage | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| PATCH | `/api/v1/admin/memory/templates/:templateId` | setting.manage | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| POST | `/api/v1/admin/memory/templates/media/initiate` | setting.manage | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| POST | `/api/v1/admin/notifications/test` | setting.manage | `apps/api-gateway/src/modules/platform/notifications/controllers/admin-notifications.controller.ts` |
| GET | `/api/v1/admin/permissions` | role.manage | `apps/api-gateway/src/modules/iam/permission-management/controllers/permission-management.controller.ts` |
| GET | `/api/v1/admin/roles` | một trong: user.manage \| role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/roles/:roleCode/permissions` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| POST | `/api/v1/admin/roles/:roleCode/permissions` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| DELETE | `/api/v1/admin/roles/:roleCode/permissions/:permissionCode` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/settings` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/settings/controllers/settings.controller.ts` |
| PUT | `/api/v1/admin/settings/:key` | setting.manage | `apps/api-gateway/src/modules/platform/settings/controllers/settings.controller.ts` |
| GET | `/api/v1/admin/users` | user.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| POST | `/api/v1/admin/users` | user.manage, role.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| GET | `/api/v1/admin/users/:userId` | user.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| PATCH | `/api/v1/admin/users/:userId` | user.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| GET | `/api/v1/admin/users/:userId/authorization` | user.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| POST | `/api/v1/admin/users/:userId/password/reset` | user.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| POST | `/api/v1/admin/users/:userId/roles` | role.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| DELETE | `/api/v1/admin/users/:userId/roles/:roleCode` | role.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| PATCH | `/api/v1/admin/users/:userId/status` | user.manage | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |

## Route chưa phân loại

_Không có._
