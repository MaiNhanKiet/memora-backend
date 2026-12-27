# API Gateway theo role

> File này được SINH TỰ ĐỘNG từ code, không sửa tay.
> Lệnh: `npm run docs:api-by-role` (kiểm tra lỗi thời: `npm run docs:api-by-role -- --check`)
> Ngày sinh: 2026-12-27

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
| Tổng route phân biệt | 398 |
| Public | 44 |
| Khách vãng lai | 48 |
| Mọi user đã đăng nhập | 61 |
| CUSTOMER (chỉ route có quyền riêng) | 24 |
| STORE_STAFF (chỉ route có quyền riêng) | 37 |
| MANAGER (chỉ route có quyền riêng) | 153 |
| JEWELER (chỉ route có quyền riêng) | 10 |
| DELIVERY_STAFF (chỉ route có quyền riêng) | 8 |
| ADMIN (chỉ route có quyền riêng) | 34 |
| Chưa phân loại | 1 |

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
| GET | `/api/v1/catalog/collections` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/collections/:code` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| POST | `/api/v1/catalog/configurations/validate` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/gemstone-options` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/materials` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/resize-policies` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId/3d-assets` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId/configuration-options` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId/gemstone-slots` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/catalog/templates/:templateId/variants` | công khai | `apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts` |
| GET | `/api/v1/delivery-areas/wards` | công khai | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| POST | `/api/v1/guest/phone/verify` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/guest/sessions` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| GET | `/api/v1/inventory/certified-gemstones/availability` | công khai | `apps/api-gateway/src/modules/inventory/gemstones/controllers/gemstone-availability.controller.ts` |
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
| GET | `/api/v1/shares/:shareToken` | công khai | `apps/api-gateway/src/modules/platform/sharing/controllers/sharing.controller.ts` |
| GET | `/health/live` | công khai | `apps/api-gateway/src/modules/health/health.controller.ts` |
| GET | `/health/ready` | công khai | `apps/api-gateway/src/modules/health/health.controller.ts` |

## Khách vãng lai (guest session / verified guest)

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/cart` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/abandon` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/items` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| DELETE | `/api/v1/cart/items/:draftId` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| PATCH | `/api/v1/cart/items/:draftId` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| POST | `/api/v1/cart/validate-checkout` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| GET | `/api/v1/claims/:claimId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/claims/:claimId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| GET | `/api/v1/claims/:claimId/quotes` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/claims/:claimId/quotes/:quoteId/accept` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/claims/:claimId/quotes/:quoteId/decline` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/data-rights/requests` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
| GET | `/api/v1/delivery-addresses/places/:refId` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/delivery-addresses/reverse` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/delivery-addresses/suggestions` | khách (session + verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/delivery-areas/controllers/delivery-areas.controller.ts` |
| GET | `/api/v1/design/drafts/:draftId` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/drafts/controllers/design-draft.controller.ts` |
| POST | `/api/v1/design/drafts/:draftId/duplicate` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/drafts/controllers/design-draft.controller.ts` |
| POST | `/api/v1/design/drafts/:draftId/share-links` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/drafts/controllers/design-draft.controller.ts` |
| DELETE | `/api/v1/design/drafts/:draftId/share-links/:linkId` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/drafts/controllers/design-draft.controller.ts` |
| POST | `/api/v1/design/drafts/design-code/preview` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/drafts/controllers/design-draft.controller.ts` |
| POST | `/api/v1/design/drafts/design-code/redeem` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/design/drafts/controllers/design-draft.controller.ts` |
| GET | `/api/v1/fulfillment/handover-sessions/:sessionId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/orders` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/cancel` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/cancel-requests` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| PUT | `/api/v1/orders/:orderId/delivery-appointment` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-appointment/change-requests` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/orders/:orderId/delivery-appointment/window-response` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/orders/:orderId/final-confirmations` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| POST | `/api/v1/orders/:orderId/final-confirmations` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| GET | `/api/v1/orders/:orderId/handover` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/orders/:orderId/handover/qr-reissue` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/orders/:orderId/handover/qr-reissue/challenge` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| POST | `/api/v1/orders/:orderId/payments` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/:transactionId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments.controller.ts` |
| PUT | `/api/v1/orders/:orderId/pickup-appointment` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/orders/:orderId/production-lock` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/production/locks/controllers/production-lock.controller.ts` |
| GET | `/api/v1/orders/:orderId/quotes` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| GET | `/api/v1/orders/:orderId/quotes/:quoteId` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| POST | `/api/v1/orders/:orderId/quotes/:quoteId/reject` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| POST | `/api/v1/orders/:orderId/quotes/confirm` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| POST | `/api/v1/orders/:orderId/quotes/reject` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/quotes/controllers/order-quotes.controller.ts` |
| GET | `/api/v1/orders/:orderId/refund-destinations` | khách (verified) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/shares` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/sharing/controllers/sharing.controller.ts` |
| DELETE | `/api/v1/shares/:shareLinkId` | khách (session) hoặc đã đăng nhập (chủ sở hữu) | `apps/api-gateway/src/modules/platform/sharing/controllers/sharing.controller.ts` |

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
| DELETE | `/api/v1/auth/google/link` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/google/link` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/logout-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/auth/password/change` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
| POST | `/api/v1/cart/claim-guest` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/design/cart/controllers/cart.controller.ts` |
| GET | `/api/v1/claims` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/cancel` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/evidence` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/claims/:claimId/evidence/uploads` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId/handback-session` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/claims/:claimId/maintenance-eligibility` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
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
| DELETE | `/api/v1/notifications/:notificationId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/notifications/:notificationId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/:notificationId/read` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| PATCH | `/api/v1/notifications/:notificationId/unread` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| POST | `/api/v1/notifications/devices` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notification-devices.controller.ts` |
| DELETE | `/api/v1/notifications/devices/:installationId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notification-devices.controller.ts` |
| PATCH | `/api/v1/notifications/read-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| POST | `/api/v1/notifications/read-all` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/notifications/stream` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/sse/notification-stream.controller.ts` |
| GET | `/api/v1/notifications/unread-count` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/platform/notifications/controllers/notifications.controller.ts` |
| GET | `/api/v1/orders/:orderId/invoice` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/design-confirmation` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId/versions` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| PATCH | `/api/v1/orders/:orderId/items/:ringItemId/versions/current` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| DELETE | `/api/v1/orders/:orderId/items/:ringItemId/versions/draft` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/versions/draft` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/:transactionId/receipt` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/receipts-invoices/controllers/receipts-invoices.controller.ts` |
| GET | `/api/v1/orders/:orderId/payments/stream` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/payments/controllers/order-payments-sse.controller.ts` |
| GET | `/api/v1/orders/:orderId/timeline` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/ordering/checkout-orders/controllers/checkout-orders.controller.ts` |
| GET | `/api/v1/production/work-orders/:workOrderId` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |

## CUSTOMER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| PUT | `/api/v1/memory/cards/:cardId/template` | order.create | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| POST | `/api/v1/memory/invitations/claim` | order.create | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| GET | `/api/v1/memory/shared-cards/:cardId/contents` | order.create | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/shared-cards/:cardId/unlock` | order.create | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| GET | `/api/v1/memory/templates` | order.create | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| GET | `/api/v1/orders/:orderId/consents` | source.manage | `apps/api-gateway/src/modules/personalization/consent/controllers/consent.controller.ts` |
| POST | `/api/v1/orders/:orderId/consents` | source.manage | `apps/api-gateway/src/modules/personalization/consent/controllers/consent.controller.ts` |
| POST | `/api/v1/orders/:orderId/consents/:consentId/revoke` | source.manage | `apps/api-gateway/src/modules/personalization/consent/controllers/consent.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/customer-approvals` | source.manage | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId/placement` | source.manage | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| PUT | `/api/v1/orders/:orderId/items/:ringItemId/placement` | source.manage | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/placement/validate` | source.manage | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/submit-review` | source.manage | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| GET | `/api/v1/orders/:orderId/personalization-sources` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/orders/:orderId/soundwave/uploads/complete` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/soundwave-upload.controller.ts` |
| POST | `/api/v1/orders/:orderId/soundwave/uploads/initiate` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/soundwave-upload.controller.ts` |
| GET | `/api/v1/personalization-sources/:sourceId/artwork` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-artwork.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/artwork/accept` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-artwork.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/artwork/crops` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-artwork.controller.ts` |
| GET | `/api/v1/personalization-sources/:sourceId/processing` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/segment` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| GET | `/api/v1/personalization-sources/:sourceId/wavecode` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/wavecode/accept` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/wavecode/style` | source.manage | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |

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
| GET | `/api/v1/admin/orders/:orderId/consents` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/events` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/pickup-exceptions` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/pickup-exceptions` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/pickup-exceptions/:exceptionId` | store.handover | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/quotes/:quoteId` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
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
| POST | `/api/v1/personalization-sources/:sourceId/processing/retry` | fingerprint.capture | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |

## MANAGER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/after-sales/holidays` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| POST | `/api/v1/admin/after-sales/holidays` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| DELETE | `/api/v1/admin/after-sales/holidays/:holiday` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| PUT | `/api/v1/admin/catalog/compatibilities` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| POST | `/api/v1/admin/catalog/gemstone-options` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| POST | `/api/v1/admin/catalog/materials` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| PATCH | `/api/v1/admin/catalog/materials/:materialId` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| PUT | `/api/v1/admin/catalog/resize-policies` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| GET | `/api/v1/admin/catalog/templates` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| GET | `/api/v1/admin/catalog/templates/:templateId` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| PATCH | `/api/v1/admin/catalog/templates/:templateId` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/archive` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| PUT | `/api/v1/admin/catalog/templates/:templateId/gallery` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/gallery/upload-urls` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| GET | `/api/v1/admin/catalog/templates/:templateId/gemstone-layout` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| PUT | `/api/v1/admin/catalog/templates/:templateId/gemstone-layout` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/glb` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| GET | `/api/v1/admin/catalog/templates/:templateId/glb/pending` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/glb/pending/apply` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/glb/uploads` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/pause` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/publish` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/resume` | catalog.manage | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/variants` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| PATCH | `/api/v1/admin/catalog/variants/:variantId` | catalog.manage | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| POST | `/api/v1/admin/claims` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/close` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/custody-events` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/decisions` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/eligibility` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/evidence/uploads` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/intake` | claim.intake | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/qc` | production.qc; @Roles(MANAGER) | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/quotes` | claim.manage | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/refund-authorization` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes` | claim.manage | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes/preview` | claim.manage | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/sla/:milestone/pause` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/sla/:milestone/resume` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| PUT | `/api/v1/admin/claims/:claimId/target-completion` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/work-order-options` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/work-orders` | claim.manage | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/design/reviews` | quote.approve | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| GET | `/api/v1/admin/design/reviews/:reviewId` | quote.approve | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| POST | `/api/v1/admin/design/reviews/:reviewId/ar-check` | quote.approve | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| POST | `/api/v1/admin/design/reviews/:reviewId/ar-scan` | quote.approve | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| POST | `/api/v1/admin/design/reviews/:reviewId/decide` | quote.approve | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| POST | `/api/v1/admin/design/reviews/:reviewId/start` | quote.approve | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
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
| POST | `/api/v1/admin/inventory/adjustments` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-movement.controller.ts` |
| GET | `/api/v1/admin/inventory/allocations` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/allocate` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/consume` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/extend-reservation` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/release` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/reserve` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/hold` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/certified-gemstones` | inventory.manage | `apps/api-gateway/src/modules/inventory/gemstones/controllers/admin-gemstone.controller.ts` |
| GET | `/api/v1/admin/inventory/gemstone-batches` | inventory.manage | `apps/api-gateway/src/modules/inventory/gemstones/controllers/admin-gemstone.controller.ts` |
| POST | `/api/v1/admin/inventory/gemstone-batches/receipts` | inventory.manage | `apps/api-gateway/src/modules/inventory/gemstones/controllers/admin-gemstone.controller.ts` |
| GET | `/api/v1/admin/inventory/movements` | inventory.manage | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-movement.controller.ts` |
| GET | `/api/v1/admin/inventory/ring-blanks` | inventory.manage | `apps/api-gateway/src/modules/inventory/ring-blanks/controllers/admin-ring-blank.controller.ts` |
| POST | `/api/v1/admin/inventory/ring-blanks/receipts` | inventory.manage | `apps/api-gateway/src/modules/inventory/ring-blanks/controllers/admin-ring-blank.controller.ts` |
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
| GET | `/api/v1/admin/orders/:orderId/cancel-requests/:requestId` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/cancel-requests/:requestId/decision` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/cancel-requests/:requestId/resume` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/delivery-change-requests` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-change-requests/:requestId/decision` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-follow-ups` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/events` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/payments/cash` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/personalization-sources` | quote.approve | `apps/api-gateway/src/modules/personalization/sources/controllers/source-recapture.controller.ts` |
| PUT | `/api/v1/admin/orders/:orderId/pickup-appointment` | order.manage | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/production-lock/retry` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/quotes` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/quotes/:quoteId` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PATCH | `/api/v1/admin/orders/:orderId/quotes/:quoteId` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/quotes/:quoteId/publish` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/quotes/preview` | order.manage | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/unclaimed-case/decision` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/action-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/stage-counts` | order.read | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/unclaimed-cases` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/payments` | order.read | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:refundTransactionId/confirm-settlement` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/:refundTransactionId/payout-preview` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:refundTransactionId/payouts` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:transactionId/reconcile` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/:transactionId/refund-limit` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:transactionId/refund-requests` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/payout-balance` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/payouts` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/payouts/:payoutId/refresh` | order.manage; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/refund-destinations` | order.manage | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/summary` | order.read | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/personalization-sources/:sourceId/recapture` | quote.approve | `apps/api-gateway/src/modules/personalization/sources/controllers/source-recapture.controller.ts` |
| GET | `/api/v1/admin/pricing/items` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/items` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| GET | `/api/v1/admin/pricing/rules` | price.manage | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| POST | `/api/v1/admin/pricing/rules` | price.manage | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| DELETE | `/api/v1/admin/pricing/rules/:ruleId` | price.manage | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| POST | `/api/v1/admin/pricing/rules/:ruleId/activate` | price.manage | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| POST | `/api/v1/admin/pricing/rules/:ruleId/archive` | price.manage | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| GET | `/api/v1/admin/pricing/versions` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions/:versionId/approve` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions/:versionId/reject` | price.manage | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| GET | `/api/v1/admin/production/attempts/:attemptId/qc` | production.qc | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| POST | `/api/v1/admin/production/attempts/:attemptId/qc` | production.qc | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| POST | `/api/v1/admin/production/attempts/:attemptId/qc/evidence/uploads` | production.qc | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/dashboard` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/production-dashboard.controller.ts` |
| POST | `/api/v1/admin/production/exceptions/:exceptionId/resolve` | production.assign | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/jeweler-skills` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/jeweler-skills.controller.ts` |
| PUT | `/api/v1/admin/production/jeweler-skills/:jewelerId` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/jeweler-skills.controller.ts` |
| GET | `/api/v1/admin/production/laser-profiles` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/laser-profiles.controller.ts` |
| POST | `/api/v1/admin/production/laser-profiles` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/laser-profiles.controller.ts` |
| POST | `/api/v1/admin/production/laser-profiles/:profileId/approve` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/laser-profiles.controller.ts` |
| GET | `/api/v1/admin/production/packages/:packageId` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/production-packages.controller.ts` |
| POST | `/api/v1/admin/production/qc/:qcResultId/disposition` | production.qc | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/qc/queue` | production.qc | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/routes` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/routes` | production.assign | `apps/api-gateway/src/modules/production/setup/controllers/production-routes.controller.ts` |
| GET | `/api/v1/admin/production/work-orders` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders` | production.assign, inventory.manage | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders/:workOrderId/assignments` | production.assign | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders/preview` | production.assign, inventory.manage | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/admin/system-configurations` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| GET | `/api/v1/admin/system-configurations/:key/history` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/dispatch` | một trong: delivery.manage \| delivery.execute | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/fulfillment/delivery-trips/:tripId/dispatch-manifest` | delivery.manage | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |

## JEWELER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| POST | `/api/v1/production/work-orders/:workOrderId/complete` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/exceptions` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/production/work-orders/:workOrderId/history-detail` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/laser/authorize` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/laser/executions` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/production/work-orders/:workOrderId/materials` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/start` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/steps/:stepId/complete` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/production/work-orders/assigned` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/production/work-orders/history` | production.execute | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |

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
| GET | `/api/v1/admin/data-rights/requests` | user.manage; @Roles(ADMIN) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
| GET | `/api/v1/admin/data-rights/requests/:caseId` | user.manage; @Roles(ADMIN) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
| POST | `/api/v1/admin/data-rights/requests/:caseId/decisions` | user.manage; @Roles(ADMIN) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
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
| GET | `/api/v1/admin/permissions` | role.manage | `apps/api-gateway/src/modules/iam/permission-management/controllers/permission-management.controller.ts` |
| GET | `/api/v1/admin/roles` | một trong: user.manage \| role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/roles/:roleCode/permissions` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| POST | `/api/v1/admin/roles/:roleCode/permissions` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| DELETE | `/api/v1/admin/roles/:roleCode/permissions/:permissionCode` | role.manage | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/system-configurations` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| PUT | `/api/v1/admin/system-configurations/:key` | setting.manage | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| GET | `/api/v1/admin/system-configurations/:key/history` | một trong: delivery.manage \| setting.manage | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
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

| Method | Route | Lý do | Controller |
|---|---|---|---|
| POST | `/api/v1/admin/payments/:refundTransactionId/settlement-evidence` | không role nào thỏa quyền yêu cầu | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
