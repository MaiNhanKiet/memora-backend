# API Gateway theo role

> File này được SINH TỰ ĐỘNG từ code, không sửa tay.
> Lệnh: `npm run docs:api-by-role` (kiểm tra lỗi thời: `npm run docs:api-by-role -- --check`)
> Ngày sinh: 2026-12-10

## Cách tính quyền

- Quyền của role trên một route = quyền route yêu cầu ∩ quyền của role trong `RBAC_V1_ROLE_PERMISSIONS` (`libs/contracts/src/iam/permissions.ts`). `@RequirePermissions` = cần đủ tất cả; `@RequireAnyPermissions` = cần một trong các quyền.
- `@Roles(...)` thu hẹp thêm: role phải nằm trong danh sách VÀ có quyền. Decorator ở method ghi đè decorator cùng loại ở class.
- Route chỉ yêu cầu đăng nhập (không có quyền) nằm ở mục "Mọi user đã đăng nhập (service kiểm chủ sở hữu)", không lặp lại ở từng role; service sở hữu dữ liệu kiểm tra chủ sở hữu.
- Route `@AllowGuest` nhận khách (`X-Guest-Session` / `X-Guest-Access` đã xác minh) và cả user đã đăng nhập (Bearer).
- Route `@Public` không cần xác thực. Prefix toàn cục `/api/v1`, trừ `GET /health/live` và `GET /health/ready`.
- Một route có thể xuất hiện ở nhiều role nếu nhiều role cùng thỏa quyền; tổng theo role vì vậy lớn hơn số route phân biệt.

## Tổng hợp

| Đối tượng | Số route |
|---|---|
| Tổng route phân biệt | 379 |
| Public | 42 |
| Khách vãng lai | 48 |
| Mọi user đã đăng nhập | 64 |
| CUSTOMER (chỉ route có quyền riêng) | 24 |
| STORE_STAFF (chỉ route có quyền riêng) | 54 |
| MANAGER (chỉ route có quyền riêng) | 132 |
| JEWELER (chỉ route có quyền riêng) | 7 |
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
| POST | `/api/v1/auth/resend-verification` | công khai | `apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts` |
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
| POST | `/api/v1/identities/guest/sessions` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/identities/guest/verify/confirm` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/identities/guest/verify/request` | công khai | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| GET | `/api/v1/inventory/certified-gemstones/availability` | công khai | `apps/api-gateway/src/modules/inventory/gemstones/controllers/gemstone-availability.controller.ts` |
| GET | `/api/v1/memory/access/:accessSessionId` | công khai | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/access/:accessSessionId/unlock` | công khai | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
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
| POST | `/api/v1/identities/link-account` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| GET | `/api/v1/identities/me` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| GET | `/api/v1/identities/me/guest-orders` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| POST | `/api/v1/identities/me/guest-orders/sync` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/guest-identity/controllers/guest-identity.controller.ts` |
| GET | `/api/v1/me` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
| PATCH | `/api/v1/me` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
| GET | `/api/v1/me/permissions` | đăng nhập / chủ sở hữu | `apps/api-gateway/src/modules/iam/me/controllers/me.controller.ts` |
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
| PUT | `/api/v1/memory/cards/:cardId/template` | MEMORY_MANAGE_OWN | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| POST | `/api/v1/memory/invitations/claim` | MEMORY_MANAGE_OWN | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| GET | `/api/v1/memory/shared-cards/:cardId/contents` | MEMORY_MANAGE_OWN | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| POST | `/api/v1/memory/shared-cards/:cardId/unlock` | MEMORY_MANAGE_OWN | `apps/api-gateway/src/modules/memory/grants/controllers/memory-grants.controller.ts` |
| GET | `/api/v1/memory/templates` | MEMORY_MANAGE_OWN | `apps/api-gateway/src/modules/memory/templates/controllers/memory-templates.controller.ts` |
| GET | `/api/v1/orders/:orderId/consents` | CONSENT_MANAGE_OWN | `apps/api-gateway/src/modules/personalization/consent/controllers/consent.controller.ts` |
| POST | `/api/v1/orders/:orderId/consents` | CONSENT_MANAGE_OWN | `apps/api-gateway/src/modules/personalization/consent/controllers/consent.controller.ts` |
| POST | `/api/v1/orders/:orderId/consents/:consentId/revoke` | CONSENT_MANAGE_OWN | `apps/api-gateway/src/modules/personalization/consent/controllers/consent.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/customer-approvals` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| GET | `/api/v1/orders/:orderId/items/:ringItemId/placement` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| PUT | `/api/v1/orders/:orderId/items/:ringItemId/placement` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/placement/validate` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| POST | `/api/v1/orders/:orderId/items/:ringItemId/submit-review` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/placement/controllers/placement.controller.ts` |
| GET | `/api/v1/orders/:orderId/personalization-sources` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/orders/:orderId/soundwave/uploads/complete` | SOURCE_AUDIO_UPLOAD_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/soundwave-upload.controller.ts` |
| POST | `/api/v1/orders/:orderId/soundwave/uploads/initiate` | SOURCE_AUDIO_UPLOAD_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/soundwave-upload.controller.ts` |
| GET | `/api/v1/personalization-sources/:sourceId/artwork` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-artwork.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/artwork/accept` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-artwork.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/artwork/crops` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/fingerprint-artwork.controller.ts` |
| GET | `/api/v1/personalization-sources/:sourceId/processing` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/segment` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| GET | `/api/v1/personalization-sources/:sourceId/wavecode` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/wavecode/accept` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/wavecode/style` | DESIGN_SUBMIT_OWN | `apps/api-gateway/src/modules/personalization/sources/controllers/sources.controller.ts` |

## STORE_STAFF

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| POST | `/api/v1/admin/claims` | CLAIM_CREATE_ON_BEHALF | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/custody-events` | CLAIM_INTAKE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/evidence/uploads` | CLAIM_INTAKE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/handback-session` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/handback-sessions` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/intake` | CLAIM_INTAKE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/quotes` | CLAIM_SERVICE_QUOTE_MANAGE | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes` | CLAIM_SERVICE_QUOTE_MANAGE | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes/preview` | CLAIM_SERVICE_QUOTE_MANAGE | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips` | một trong: DELIVERY_ASSIGN \| DELIVERY_DISPATCH | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/:tripId/actions` | một trong: DELIVERY_ASSIGN \| DELIVERY_DISPATCH \| DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips/:tripId/incidents/:incidentId/resolution-preview` | một trong: DELIVERY_ASSIGN \| DELIVERY_DISPATCH \| DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| GET | `/api/v1/admin/fulfillment/handover-sessions` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/admin/fulfillment/handover-sessions` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/fulfillment/handover-sessions/:sessionId` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/orders` | ORDER_READ_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId` | ORDER_READ_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/consents` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-follow-ups` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/payments/cash` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PUT | `/api/v1/admin/orders/:orderId/pickup-appointment` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/pickup-exceptions` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/pickup-exceptions` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/pickup-exceptions/:exceptionId` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/quotes` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PATCH | `/api/v1/admin/orders/:orderId/quotes/:quoteId` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/quotes/:quoteId/publish` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/quotes/preview` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PATCH | `/api/v1/admin/orders/:orderId/status` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/payments` | ORDER_READ_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:refundTransactionId/settlement-evidence` | ORDER_MANAGE_OPERATIONS; @Roles(STORE_STAFF) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:transactionId/reconcile` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/:transactionId/refund-limit` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:transactionId/refund-requests` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/refund-destinations` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/fingerprint/capture-devices` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| POST | `/api/v1/fingerprint/capture-devices/:deviceCode/attempts` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| POST | `/api/v1/fingerprint/capture-devices/:deviceCode/hello` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| GET | `/api/v1/fingerprint/capture-devices/:deviceCode/messages` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/capture-device-bridge.controller.ts` |
| GET | `/api/v1/fingerprint/capture-sessions/:sessionId` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| GET | `/api/v1/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/image` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/attempts/:attemptNo/reject` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/close` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/complete` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fingerprint/capture-sessions/:sessionId/next-attempt` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/complete` | HANDOVER_RECORD | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/dispatch` | một trong: DELIVERY_DISPATCH \| DELIVERY_UPDATE | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/recipient-verify` | RECIPIENT_VERIFY | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/fulfillment/delivery-trips/:tripId/dispatch-manifest` | DELIVERY_DISPATCH | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/handover-sessions/:sessionId/complete` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| POST | `/api/v1/fulfillment/handover-sessions/:sessionId/verify` | PICKUP_HANDOVER | `apps/api-gateway/src/modules/fulfillment/handover/controllers/pickup-handover.controller.ts` |
| GET | `/api/v1/orders/:orderId/fingerprint/capture-sessions` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/orders/:orderId/fingerprint/capture-sessions` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |
| POST | `/api/v1/personalization-sources/:sourceId/processing/retry` | SOURCE_CAPTURE | `apps/api-gateway/src/modules/personalization/fingerprint-capture/controllers/fingerprint-capture.controller.ts` |

## MANAGER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/after-sales/holidays` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| POST | `/api/v1/admin/after-sales/holidays` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| DELETE | `/api/v1/admin/after-sales/holidays/:holiday` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| PUT | `/api/v1/admin/catalog/compatibilities` | CATALOG_OPTION_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| POST | `/api/v1/admin/catalog/gemstone-options` | CATALOG_OPTION_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| POST | `/api/v1/admin/catalog/materials` | CATALOG_OPTION_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| PATCH | `/api/v1/admin/catalog/materials/:materialId` | CATALOG_OPTION_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| PUT | `/api/v1/admin/catalog/resize-policies` | CATALOG_VARIANT_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| GET | `/api/v1/admin/catalog/templates` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| GET | `/api/v1/admin/catalog/templates/:templateId` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| PATCH | `/api/v1/admin/catalog/templates/:templateId` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/archive` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| PUT | `/api/v1/admin/catalog/templates/:templateId/gallery` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/gallery/upload-urls` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/glb` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| GET | `/api/v1/admin/catalog/templates/:templateId/glb/pending` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/glb/pending/apply` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/glb/uploads` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/templates/:templateId/publish` | CATALOG_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/catalog/templates-admin/controllers/admin-template.controller.ts` |
| POST | `/api/v1/admin/catalog/variants` | CATALOG_VARIANT_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| PATCH | `/api/v1/admin/catalog/variants/:variantId` | CATALOG_VARIANT_MANAGE | `apps/api-gateway/src/modules/catalog/materials-admin/controllers/admin-material.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/close` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/decisions` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/eligibility` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/qc` | FINAL_QC; @Roles(MANAGER) | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/quotes` | CLAIM_SERVICE_QUOTE_MANAGE | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/refund-authorization` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes` | CLAIM_SERVICE_QUOTE_MANAGE | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/service-quotes/preview` | CLAIM_SERVICE_QUOTE_MANAGE | `apps/api-gateway/src/modules/ordering/claims/controllers/claim-quotes.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/sla/:milestone/pause` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/sla/:milestone/resume` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| PUT | `/api/v1/admin/claims/:claimId/target-completion` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claim-sla.controller.ts` |
| GET | `/api/v1/admin/claims/:claimId/work-order-options` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| POST | `/api/v1/admin/claims/:claimId/work-orders` | CLAIM_DECIDE | `apps/api-gateway/src/modules/after-sales/claims/controllers/claims.controller.ts` |
| GET | `/api/v1/admin/design/reviews` | DESIGN_REVIEW | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| GET | `/api/v1/admin/design/reviews/:reviewId` | DESIGN_REVIEW | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| POST | `/api/v1/admin/design/reviews/:reviewId/decide` | DESIGN_REVIEW | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| POST | `/api/v1/admin/design/reviews/:reviewId/start` | DESIGN_REVIEW | `apps/api-gateway/src/modules/personalization/design-reviews/controllers/design-reviews.controller.ts` |
| GET | `/api/v1/admin/fulfillment/deliveries` | DELIVERY_ASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries` | DELIVERY_ASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/assign` | DELIVERY_ASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/:deliveryId/redeliver` | DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/admin/fulfillment/deliveries/unbooked-overdue` | DELIVERY_ASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-scheduling.controller.ts` |
| POST | `/api/v1/admin/fulfillment/deliveries/unbooked-overdue/:orderId/note` | DELIVERY_ASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-scheduling.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips` | một trong: DELIVERY_ASSIGN \| DELIVERY_DISPATCH | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips` | DELIVERY_ASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/delivery-trips/:tripId/actions` | một trong: DELIVERY_ASSIGN \| DELIVERY_DISPATCH \| DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| GET | `/api/v1/admin/fulfillment/delivery-trips/:tripId/incidents/:incidentId/resolution-preview` | một trong: DELIVERY_ASSIGN \| DELIVERY_DISPATCH \| DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-trip.controller.ts` |
| POST | `/api/v1/admin/fulfillment/orders/:orderId/delivery-unschedule` | DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery-scheduling.controller.ts` |
| POST | `/api/v1/admin/inventory/adjustments` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-movement.controller.ts` |
| GET | `/api/v1/admin/inventory/allocations` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/allocate` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/consume` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/extend-reservation` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/release` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/:allocationId/reserve` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/allocations/hold` | INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-allocation.controller.ts` |
| POST | `/api/v1/admin/inventory/certified-gemstones` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/gemstones/controllers/admin-gemstone.controller.ts` |
| GET | `/api/v1/admin/inventory/gemstone-batches` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/gemstones/controllers/admin-gemstone.controller.ts` |
| POST | `/api/v1/admin/inventory/gemstone-batches/receipts` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/gemstones/controllers/admin-gemstone.controller.ts` |
| GET | `/api/v1/admin/inventory/movements` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/allocations-movements/controllers/admin-movement.controller.ts` |
| GET | `/api/v1/admin/inventory/ring-blanks` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/ring-blanks/controllers/admin-ring-blank.controller.ts` |
| POST | `/api/v1/admin/inventory/ring-blanks/receipts` | INVENTORY_MANAGE | `apps/api-gateway/src/modules/inventory/ring-blanks/controllers/admin-ring-blank.controller.ts` |
| GET | `/api/v1/admin/knowledge/documents` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| GET | `/api/v1/admin/knowledge/documents/:documentId` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/activate` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/deactivate` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/:documentId/reindex` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| POST | `/api/v1/admin/knowledge/documents/uploads` | KNOWLEDGE_MANAGE | `apps/api-gateway/src/modules/platform/knowledge-admin/controllers/knowledge-admin.controller.ts` |
| GET | `/api/v1/admin/maintenance-plans` | CLAIM_DECIDE; @Roles(MANAGER) | `apps/api-gateway/src/modules/after-sales/maintenance/controllers/maintenance.controller.ts` |
| POST | `/api/v1/admin/maintenance-plans` | CLAIM_DECIDE; @Roles(MANAGER) | `apps/api-gateway/src/modules/after-sales/maintenance/controllers/maintenance.controller.ts` |
| GET | `/api/v1/admin/orders` | ORDER_READ_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId` | ORDER_READ_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/cancel-requests/:requestId` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/cancel-requests/:requestId/decision` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/cancel-requests/:requestId/resume` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/delivery-change-requests` | DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-change-requests/:requestId/decision` | DELIVERY_REASSIGN | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/delivery-follow-ups` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/payments/cash` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/personalization-sources` | DESIGN_REVIEW | `apps/api-gateway/src/modules/personalization/sources/controllers/source-recapture.controller.ts` |
| PUT | `/api/v1/admin/orders/:orderId/pickup-appointment` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/production-lock/retry` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/quotes` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PATCH | `/api/v1/admin/orders/:orderId/quotes/:quoteId` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/quotes/:quoteId/publish` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/:orderId/quotes/preview` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| PATCH | `/api/v1/admin/orders/:orderId/status` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| POST | `/api/v1/admin/orders/:orderId/unclaimed-case/decision` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/orders/unclaimed-cases` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/order-management/controllers/admin-orders.controller.ts` |
| GET | `/api/v1/admin/payments` | ORDER_READ_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:refundTransactionId/confirm-settlement` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/:refundTransactionId/payout-preview` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:refundTransactionId/payouts` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:transactionId/reconcile` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/:transactionId/refund-limit` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/:transactionId/refund-requests` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/payments/payouts/:payoutId/refresh` | ORDER_MANAGE_OPERATIONS; @Roles(MANAGER) | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| GET | `/api/v1/admin/payments/refund-destinations` | ORDER_MANAGE_OPERATIONS | `apps/api-gateway/src/modules/ordering/payments/controllers/admin-payments.controller.ts` |
| POST | `/api/v1/admin/personalization-sources/:sourceId/recapture` | DESIGN_REVIEW | `apps/api-gateway/src/modules/personalization/sources/controllers/source-recapture.controller.ts` |
| GET | `/api/v1/admin/pricing/items` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/items` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| GET | `/api/v1/admin/pricing/rules` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| POST | `/api/v1/admin/pricing/rules` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| POST | `/api/v1/admin/pricing/rules/:ruleId/activate` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/pricing-rules/controllers/admin-pricing-rule.controller.ts` |
| GET | `/api/v1/admin/pricing/versions` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions/:versionId/approve` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| POST | `/api/v1/admin/pricing/versions/:versionId/reject` | PRICING_MANAGE | `apps/api-gateway/src/modules/pricing/price-items/controllers/admin-price-item.controller.ts` |
| GET | `/api/v1/admin/production/attempts/:attemptId/qc` | FINAL_QC | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| POST | `/api/v1/admin/production/attempts/:attemptId/qc` | FINAL_QC | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| POST | `/api/v1/admin/production/attempts/:attemptId/qc/evidence/uploads` | FINAL_QC | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/dashboard` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/setup/controllers/production-dashboard.controller.ts` |
| POST | `/api/v1/admin/production/exceptions/:exceptionId/resolve` | PRODUCTION_EXCEPTION_APPROVE | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/jeweler-skills` | PRODUCTION_ASSIGN | `apps/api-gateway/src/modules/production/setup/controllers/jeweler-skills.controller.ts` |
| PUT | `/api/v1/admin/production/jeweler-skills/:jewelerId` | PRODUCTION_ASSIGN | `apps/api-gateway/src/modules/production/setup/controllers/jeweler-skills.controller.ts` |
| GET | `/api/v1/admin/production/laser-profiles` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/setup/controllers/laser-profiles.controller.ts` |
| POST | `/api/v1/admin/production/laser-profiles` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/setup/controllers/laser-profiles.controller.ts` |
| POST | `/api/v1/admin/production/laser-profiles/:profileId/approve` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/setup/controllers/laser-profiles.controller.ts` |
| GET | `/api/v1/admin/production/packages/:packageId` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/setup/controllers/production-packages.controller.ts` |
| POST | `/api/v1/admin/production/qc/:qcResultId/disposition` | PRODUCTION_DISPOSITION | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/qc/queue` | FINAL_QC | `apps/api-gateway/src/modules/production/final-qc/controllers/final-qc.controller.ts` |
| GET | `/api/v1/admin/production/routes` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/routes` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/setup/controllers/production-routes.controller.ts` |
| GET | `/api/v1/admin/production/work-orders` | PRODUCTION_PLAN | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders` | PRODUCTION_PLAN, INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders/:workOrderId/assignments` | PRODUCTION_ASSIGN | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/admin/production/work-orders/preview` | PRODUCTION_PLAN, INVENTORY_ALLOCATE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/admin/system-configurations` | một trong: DELIVERY_ASSIGN \| SYSTEM_SETTINGS_MANAGE | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| GET | `/api/v1/admin/system-configurations/:key/history` | một trong: DELIVERY_ASSIGN \| SYSTEM_SETTINGS_MANAGE | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |

## JEWELER

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| POST | `/api/v1/production/work-orders/:workOrderId/complete` | PRODUCTION_STEP_EXECUTE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/exceptions` | PRODUCTION_STEP_EXECUTE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/laser/authorize` | LASER_OPERATE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/laser/executions` | LASER_OPERATE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/start` | PRODUCTION_STEP_EXECUTE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| POST | `/api/v1/production/work-orders/:workOrderId/steps/:stepId/complete` | PRODUCTION_STEP_EXECUTE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |
| GET | `/api/v1/production/work-orders/assigned` | PRODUCTION_STEP_EXECUTE | `apps/api-gateway/src/modules/production/work-orders/controllers/work-orders.controller.ts` |

## DELIVERY_STAFF

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/fulfillment/deliveries/:deliveryId` | DELIVERY_ACCEPT | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/complete` | HANDOVER_RECORD | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/dispatch` | một trong: DELIVERY_DISPATCH \| DELIVERY_UPDATE | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/failed` | DELIVERY_UPDATE | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/deliveries/:deliveryId/recipient-verify` | RECIPIENT_VERIFY | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| GET | `/api/v1/fulfillment/deliveries/assigned` | DELIVERY_ACCEPT | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |
| POST | `/api/v1/fulfillment/delivery-trips/:tripId/actions` | DELIVERY_UPDATE | `apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts` |

## ADMIN

| Method | Route | Quyền kiểm tra | Controller |
|---|---|---|---|
| GET | `/api/v1/admin/audit-logs` | IAM_SECURITY_AUDIT_READ | `apps/api-gateway/src/modules/platform/audit/controllers/admin-audit.controller.ts` |
| GET | `/api/v1/admin/data-rights/requests` | DATA_RIGHTS_PROCESS; @Roles(ADMIN) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
| GET | `/api/v1/admin/data-rights/requests/:caseId` | DATA_RIGHTS_PROCESS; @Roles(ADMIN) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
| POST | `/api/v1/admin/data-rights/requests/:caseId/decisions` | DATA_RIGHTS_PROCESS; @Roles(ADMIN) | `apps/api-gateway/src/modules/platform/data-rights/controllers/data-rights.controller.ts` |
| GET | `/api/v1/admin/memory/templates` | MEMORY_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| POST | `/api/v1/admin/memory/templates` | MEMORY_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| DELETE | `/api/v1/admin/memory/templates/:templateId` | MEMORY_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| GET | `/api/v1/admin/memory/templates/:templateId` | MEMORY_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| PATCH | `/api/v1/admin/memory/templates/:templateId` | MEMORY_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| POST | `/api/v1/admin/memory/templates/media/initiate` | MEMORY_TEMPLATE_MANAGE | `apps/api-gateway/src/modules/memory/templates/controllers/admin-memory-templates.controller.ts` |
| GET | `/api/v1/admin/permissions` | IAM_RBAC_MANAGE | `apps/api-gateway/src/modules/iam/permission-management/controllers/permission-management.controller.ts` |
| GET | `/api/v1/admin/roles` | một trong: IAM_USER_ROLE_ASSIGN \| IAM_RBAC_MANAGE | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/roles/:roleCode/permissions` | IAM_RBAC_MANAGE | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| POST | `/api/v1/admin/roles/:roleCode/permissions` | IAM_RBAC_MANAGE | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| DELETE | `/api/v1/admin/roles/:roleCode/permissions/:permissionCode` | IAM_RBAC_MANAGE | `apps/api-gateway/src/modules/iam/role-management/controllers/role-management.controller.ts` |
| GET | `/api/v1/admin/system-configurations` | một trong: DELIVERY_ASSIGN \| SYSTEM_SETTINGS_MANAGE | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| PUT | `/api/v1/admin/system-configurations/:key` | SYSTEM_SETTINGS_MANAGE | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| GET | `/api/v1/admin/system-configurations/:key/history` | một trong: DELIVERY_ASSIGN \| SYSTEM_SETTINGS_MANAGE | `apps/api-gateway/src/modules/platform/system-configurations/controllers/system-configurations.controller.ts` |
| GET | `/api/v1/admin/users` | IAM_USER_READ | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| POST | `/api/v1/admin/users` | IAM_USER_PROVISION | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| GET | `/api/v1/admin/users/:userId` | IAM_USER_READ | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| GET | `/api/v1/admin/users/:userId/authorization` | IAM_USER_READ | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| GET | `/api/v1/admin/users/:userId/roles` | IAM_USER_READ | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| POST | `/api/v1/admin/users/:userId/roles` | IAM_USER_ROLE_ASSIGN | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| POST | `/api/v1/admin/users/:userId/roles/:roleCode/revoke` | IAM_USER_ROLE_ASSIGN | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| GET | `/api/v1/admin/users/:userId/security-audit-events` | IAM_SECURITY_AUDIT_READ | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |
| PATCH | `/api/v1/admin/users/:userId/status` | IAM_USER_STATUS_MANAGE | `apps/api-gateway/src/modules/iam/user-management/controllers/user-management.controller.ts` |

## Route chưa phân loại

_Không có._
