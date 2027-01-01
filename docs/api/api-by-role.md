# API Gateway theo role

> File này được SINH TỰ ĐỘNG từ code, không sửa tay.
> Lệnh: `npm run docs:api-by-role` (kiểm tra lỗi thời: `npm run docs:api-by-role -- --check`)
> Ngày sinh: 2027-01-01

## Cách tính quyền

- Quyền của role trên một route = quyền route yêu cầu ∩ quyền của role trong `SYSTEM_ROLE_PERMISSIONS` (`libs/contracts/src/iam/permissions.ts`). `@RequirePermissions` = cần đủ tất cả; `@RequireAnyPermissions` = cần một trong các quyền. Tên quyền cũ trong code được đổi sang mã V3 (`legacy-permissions.ts`).
- `@Roles(...)` thu hẹp thêm: role phải nằm trong danh sách VÀ có quyền. Decorator ở method ghi đè decorator cùng loại ở class.
- Route chỉ yêu cầu đăng nhập (không có quyền) nằm ở mục "Mọi user đã đăng nhập (service kiểm chủ sở hữu)", không lặp lại ở từng role; service sở hữu dữ liệu kiểm tra chủ sở hữu.
- Route `@AllowGuest` nhận khách (`X-Guest-Session` / `X-Guest-Access` đã xác minh) và cả user đã đăng nhập (Bearer). `chỉ email`: nhận cả khách mới xác minh email, dành cho hậu mãi.
- Route `@Public` không cần xác thực. Prefix toàn cục `/api/v1`, trừ `GET /health/live` và `GET /health/ready`.
- Một route có thể xuất hiện ở nhiều role nếu nhiều role cùng thỏa quyền; tổng theo role vì vậy lớn hơn số route phân biệt.

## Tổng hợp

| Đối tượng | Số route |
|---|---|
| Tổng route phân biệt | 311 |
| Public | 37 |
| Khách vãng lai | 49 |
| Mọi user đã đăng nhập | 39 |
| CUSTOMER (chỉ route có quyền riêng) | 16 |
| STORE_STAFF (chỉ route có quyền riêng) | 43 |
| MANAGER (chỉ route có quyền riêng) | 124 |
| JEWELER (chỉ route có quyền riêng) | 9 |
| DELIVERY_STAFF (chỉ route có quyền riêng) | 7 |
| ADMIN (chỉ route có quyền riêng) | 27 |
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
| POST | `/api/v1/guest/email/code` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/guest/email/verify` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/guest/sessions` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/memory/ar-scan` | công khai | `apps/api-gateway/src/modules/memory/sharing/controllers/ring-scan.controller.ts` |
| GET | `/api/v1/memory/ar-scan/:scanToken` | công khai | `apps/api-gateway/src/modules/memory/sharing/controllers/ring-scan.controller.ts` |
| POST | `/api/v1/memory/ar-scan/:scanToken/unlock` | công khai | `apps/api-gateway/src/modules/memory/sharing/controllers/ring-scan.controller.ts` |
| GET | `/api/v1/memory/shared-cards/:cardId/contents` | công khai | `apps/api-gateway/src/modules/memory/sharing/controllers/shared-memory-cards.controller.ts` |
| POST | `/api/v1/memory/shared-cards/:cardId/unlock` | công khai | `apps/api-gateway/src/modules/memory/sharing/controllers/shared-memory-cards.controller.ts` |
| POST | `/api/v1/payments/payos/webhook` | công khai | `apps/api-gateway/src/modules/ordering/payments/controllers/payments-webhook.controller.ts` |
| GET | `/api/v1/personalization/fingerprint/frames` | công khai | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-frames.controller.ts` |
| GET | `/api/v1/personalization/policies/current` | công khai | `apps/api-gateway/src/modules/personalization/policies/controllers/policies.controller.ts` |
| GET | `/api/v1/personalization/soundwave/styles` | công khai | `apps/api-gateway/src/modules/personalization/sources/controllers/soundwave-styles.controller.ts` |
| POST | `/api/v1/pricing/estimates` | công khai | `apps/api-gateway/src/modules/pricing/estimates/controllers/pricing-estimate.controller.ts` |
| GET | `/api/v1/store` | công khai | `apps/api-gateway/src/modules/platform/store-info/controllers/store-info.controller.ts` |
| GET | `/health/live` | công khai | `apps/api-gateway/src/modules/health/health.controller.ts` |
| GET | `/health/ready` | công khai | `apps/api-gateway/src/modules/health/health.controller.ts` |

## Khách vãng lai (guest session / verified guest)

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/after-sales/services` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/services/controllers/services.controller.ts` |
| GET | `/api/v1/ai/conversations` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| GET | `/api/v1/ai/conversations/:conversationId/messages` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations/:conversationId/messages` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations/:conversationId/store-questions` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| POST | `/api/v1/ai/conversations/claim-guest` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/consultation/controllers/consultation.controller.ts` |
| GET | `/api/v1/cart` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/claim-guest` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/items` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| DELETE | `/api/v1/cart/items/:itemId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| PATCH | `/api/v1/cart/items/:itemId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/validate-checkout` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| GET | `/api/v1/claims` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/cancel` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/consent` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/evidence` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId/pickup-code` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/pickup-code` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/delivery-addresses/places/:refId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/delivery-addresses/reverse` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/delivery-addresses/suggestions` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/orders` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/cancel` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| PUT | `/api/v1/orders/:orderId/delivery-appointment` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-booking/controllers/delivery-booking.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-requests` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/own-delivery-requests.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-requests/:requestId/cancel` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/own-delivery-requests.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-requests/:requestId/respond` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/own-delivery-requests.controller.ts` |
| GET | `/api/v1/orders/:orderId/delivery-slots` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-booking/controllers/delivery-booking.controller.ts` |
| GET | `/api/v1/orders/:orderId/documents` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| PUT | `/api/v1/orders/:orderId/fulfillment-method` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId/handover` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover-code/controllers/handover-code.controller.ts` |
| GET | `/api/v1/orders/:orderId/invoice` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId/engravings` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| POST | `/api/v1/orders/:orderId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/:paymentId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/:paymentId/receipt` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| GET | `/api/v1/orders/:orderId/pickup-code` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/pickup-code` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/shortages/:shortageId/choice` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/shortages/controllers/order-shortages.controller.ts` |
| GET | `/api/v1/orders/:orderId/shortages/:shortageId/substitutes` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/shortages/controllers/order-shortages.controller.ts` |
| GET | `/api/v1/orders/:orderId/timeline` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/preview` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |

## Mọi user đã đăng nhập (service kiểm chủ sở hữu)

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/assets/:assetId/url` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/assets/controllers/assets.controller.ts` |
| POST | `/api/v1/assets/uploads` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/assets/controllers/assets.controller.ts` |
| DELETE | `/api/v1/auth/google/link` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/google/link` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/logout-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/password/change` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/claims` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/rings` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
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
| GET | `/api/v1/memory/cards` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| GET | `/api/v1/memory/cards/:cardId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| GET | `/api/v1/memory/cards/:cardId/contents` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/contents` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| DELETE | `/api/v1/memory/cards/:cardId/pin` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/pin` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/signature` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| PUT | `/api/v1/memory/cards/:cardId/template` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/cards/controllers/memory-cards.controller.ts` |
| GET | `/api/v1/memory/templates` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| GET | `/api/v1/notifications` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/notifications/:notificationId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/:notificationId/read` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/:notificationId/unread` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/read-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/notifications/stream` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/sse/notification-stream.controller.ts` |
| GET | `/api/v1/notifications/unread-count` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/stream` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments-sse.controller.ts` |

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
| POST | `/api/v1/orders/:orderId/items/:ringItemId/engravings/:zoneCode/retake` | order.create | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| PUT | `/api/v1/orders/:orderId/items/:ringItemId/engravings/:zoneCode/source` | order.create | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/engravings/confirm` | order.create | `apps/api-gateway/src/modules/personalization/ring-engravings/controllers/ring-engravings.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/memory` | order.create | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/order-memories.controller.ts` |
| POST | `/api/v1/quote-requests/:requestId/cancel` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/quote-requests/:requestId/restore` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/quotes/:quoteId/accept` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/quotes/:quoteId/reject` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |
| POST | `/api/v1/quotes/:quoteId/renew` | quote.request | `apps/api-gateway/src/modules/design/quotes/controllers/quotes.controller.ts` |

## STORE_STAFF

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/after-sales/rings` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/ring-lookup.controller.ts` |
| GET | `/api/v1/admin/after-sales/services` | claim.intake | `apps/api-gateway/src/modules/after-sales/services/controllers/manage-services.controller.ts` |
| GET | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/confirm-plan` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/consent` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/escalate` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/handover` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/intake` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/payments` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/proposal` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/timeline` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/triage` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/pickup-codes/check` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/requester-codes` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/claims/stage-counts` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/return-intact` | store.handover | `apps/api-gateway/src/modules/fulfillment/deliveries/controllers/intact-returns.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips` | một trong: delivery.manage \| store.handover | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trip-views.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips/:tripId` | một trong: delivery.manage \| store.handover | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trip-views.controller.ts` |
| GET | `/api/v1/admin/orders` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/documents` | order.read | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/admin-order-documents.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/events` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/handover` | store.handover | `apps/api-gateway/src/modules/ordering/order-handover/controllers/order-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/payments` | store.handover | `apps/api-gateway/src/modules/ordering/order-handover/controllers/order-handover.controller.ts` |
| GET | `/api/v1/admin/orders/action-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/pickup-codes/check` | store.handover | `apps/api-gateway/src/modules/ordering/order-handover/controllers/order-pickup-codes.controller.ts` |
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
| GET | `/api/v1/orders/:orderId/fingerprint/capture-sessions` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/orders/:orderId/fingerprint/capture-sessions` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |

## MANAGER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/after-sales/rings` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/ring-lookup.controller.ts` |
| GET | `/api/v1/admin/after-sales/services` | claim.intake | `apps/api-gateway/src/modules/after-sales/services/controllers/manage-services.controller.ts` |
| POST | `/api/v1/admin/after-sales/services` | claim.manage | `apps/api-gateway/src/modules/after-sales/services/controllers/manage-services.controller.ts` |
| PATCH | `/api/v1/admin/after-sales/services/:serviceId` | claim.manage | `apps/api-gateway/src/modules/after-sales/services/controllers/manage-services.controller.ts` |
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
| GET | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/confirm-plan` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/consent` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/escalate` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/handover` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/intake` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/payments` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/proposal` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/stop-repair` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/timeline` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/triage` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/pickup-codes/check` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| POST | `/api/v1/admin/claims/requester-codes` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/claims/stage-counts` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims-staff/controllers/claims-staff.controller.ts` |
| GET | `/api/v1/admin/fulfillment/deliveries` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/deliveries/controllers/deliveries.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/cancel` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/deliveries/controllers/deliveries.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/new-code` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/deliveries/controllers/deliveries.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/return` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/deliveries/controllers/deliveries.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-requests` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/delivery-requests.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-requests/:requestId/propose` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/delivery-requests.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-requests/:requestId/reject` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/delivery-requests.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips` | một trong: delivery.manage \| store.handover | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trip-views.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips/:tripId` | một trong: delivery.manage \| store.handover | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trip-views.controller.ts` |
| PATCH | `/api/v1/admin/fulfillment/delivery-trips/:tripId` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trips.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/:tripId/cancel` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trips.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/:tripId/close` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trips.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/:tripId/publish` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trips.controller.ts` |
| PUT | `/api/v1/admin/fulfillment/delivery-trips/:tripId/stops` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trips.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/plan` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-trips/controllers/delivery-trips.controller.ts` |
| POST | `/api/v1/admin/fulfillment/same-day-requests/decide` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/delivery-requests.controller.ts` |
| GET | `/api/v1/admin/fulfillment/same-day-requests/plan` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery-requests/controllers/delivery-requests.controller.ts` |
| GET | `/api/v1/admin/fulfillment/shipper-schedules` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/shipper-schedules/controllers/shipper-schedules.controller.ts` |
| DELETE | `/api/v1/admin/fulfillment/shippers/:shipperUserId/special-days/:date` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/shipper-schedules/controllers/shipper-schedules.controller.ts` |
| PUT | `/api/v1/admin/fulfillment/shippers/:shipperUserId/special-days/:date` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/shipper-schedules/controllers/shipper-schedules.controller.ts` |
| PUT | `/api/v1/admin/fulfillment/shippers/:shipperUserId/weekly-schedule` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/shipper-schedules/controllers/shipper-schedules.controller.ts` |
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
| GET | `/api/v1/admin/memory/templates` | catalog.manage | `apps/api-gateway/src/modules/memory/templates/controllers/manage-memory-templates.controller.ts` |
| POST | `/api/v1/admin/memory/templates` | catalog.manage | `apps/api-gateway/src/modules/memory/templates/controllers/manage-memory-templates.controller.ts` |
| GET | `/api/v1/admin/memory/templates/:templateId` | catalog.manage | `apps/api-gateway/src/modules/memory/templates/controllers/manage-memory-templates.controller.ts` |
| PATCH | `/api/v1/admin/memory/templates/:templateId` | catalog.manage | `apps/api-gateway/src/modules/memory/templates/controllers/manage-memory-templates.controller.ts` |
| GET | `/api/v1/admin/orders` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/cancel` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-failure/resolve` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/documents` | order.read | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/admin-order-documents.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/events` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/handover/refuse` | order.manage | `apps/api-gateway/src/modules/ordering/order-handover/controllers/order-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/items/:ringItemId/engravings/:zoneCode/drop` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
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
| GET | `/api/v1/admin/store-questions` | knowledge.manage | `apps/api-gateway/src/modules/platform/store-questions/controllers/store-questions.controller.ts` |
| GET | `/api/v1/admin/store-questions/:questionId` | knowledge.manage | `apps/api-gateway/src/modules/platform/store-questions/controllers/store-questions.controller.ts` |
| POST | `/api/v1/admin/store-questions/:questionId/answer` | knowledge.manage | `apps/api-gateway/src/modules/platform/store-questions/controllers/store-questions.controller.ts` |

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
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/arriving` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/complete` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/failed` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/parcel-issue` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |
| GET | `/api/v1/fulfillment/delivery-trips` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |
| GET | `/api/v1/fulfillment/delivery-trips/:tripId` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |
| POST | `/api/v1/fulfillment/delivery-trips/:tripId/start` | delivery.execute | `apps/api-gateway/src/modules/fulfillment/shipper-trips/controllers/shipper-trips.controller.ts` |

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
| POST | `/api/v1/admin/notifications/test` | setting.manage | `apps/api-gateway/src/modules/platform/notifications/controllers/admin-notifications.controller.ts` |
| GET | `/api/v1/admin/permissions` | role.manage | `apps/api-gateway/src/modules/iam/permission-management/controllers/permission-management.controller.ts` |
| GET | `/api/v1/admin/roles` | một trong: user.manage \| role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/roles/:roleCode/permissions` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| POST | `/api/v1/admin/roles/:roleCode/permissions` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| DELETE | `/api/v1/admin/roles/:roleCode/permissions/:permissionCode` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/settings` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/settings/controllers/settings.controller.ts` |
| PUT | `/api/v1/admin/settings/:key` | setting.manage | `apps/api-gateway/src/modules/platform/settings/controllers/settings.controller.ts` |
| GET | `/api/v1/admin/store-questions` | knowledge.manage | `apps/api-gateway/src/modules/platform/store-questions/controllers/store-questions.controller.ts` |
| GET | `/api/v1/admin/store-questions/:questionId` | knowledge.manage | `apps/api-gateway/src/modules/platform/store-questions/controllers/store-questions.controller.ts` |
| POST | `/api/v1/admin/store-questions/:questionId/answer` | knowledge.manage | `apps/api-gateway/src/modules/platform/store-questions/controllers/store-questions.controller.ts` |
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
