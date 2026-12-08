# Kế hoạch triển khai Customer Mobile

- Baseline BE `dev@149fc2e`, rà ngày 08/12/2026. Các phiên bản Mobile, Web, Portal và OpenAPI production ghi theo `BE_HANDOFF_MOBILE_CATALOG.md`.
- Phạm vi gồm 25 mục của handoff. Câu 1a–1c, câu 2, `3A`, `4B`, `5A`, `6A`, `7B`, `8A`, `9A` và `10A` đã chốt. Trạng thái kế hoạch `APPROVED`. Công việc triển khai và nghiệm thu được theo dõi riêng.
- Gateway sở hữu HTTP, DTO và Swagger. IAM, Commerce, Operations và Experience chịu trách nhiệm cho dữ liệu và luật nghiệp vụ của từng phần. Mobile sở hữu Linking, cookie jar, adapter, registry và nghiệm thu Android. Phạm vi là Customer. Các thao tác nội bộ chỉ dùng để tạo dữ liệu nghiệm thu hoặc xác minh readback của Customer.
- Bằng chứng gồm source, proto, RBAC, schema liên quan và kết quả HTTP/OpenAPI được ghi trong handoff. SHA của tiến trình Gateway production, Android trên thiết bị thật, các ca có quyền/sửa dữ liệu và PayOS sandbox chưa được xác minh trong lượt lập kế hoạch. Chưa tìm thấy bản API Master Specification riêng trong docs workspace. Dùng hợp đồng đã duyệt, ADR, MF01–MF04, BM04 và source HTTP để đối chiếu. [ADR](../../architecture/memora-backend-4-service.md) · [RBAC](../../architecture/iam-permission-matrix.md) · [API checklist](../../api/main-flow-api-checklist.md) · [BE remediation](be-next-review-remediation.md)

## 1. Phạm vi đã duyệt

| Câu | Lựa chọn | Phạm vi và điều kiện |
| --- | --- | --- |
| 1a–1c | **Đã duyệt** | Gallery rỗng thành `[]`, validate giữ `201` và chuẩn hóa danh sách lỗi, kiểm consent trước khi ký URL media mới. |
| 2 | **Đã duyệt** | React Native Linking + Android App Link HTTPS + PKCE S256. Web giữ redirect và cookie hiện tại. Android nhận phiên qua exchange và nghiệm thu mở lại app. |
| 3 | **Đã chốt 3A · Giữ contract của 15 mục** | Nối đúng API, cấp fixture và nghiệm thu Mobile theo từng mục. Ma trận lệnh Design Review V1/V2 cần đối chiếu trước khi bật action. |
| 4 | **Đã chốt 4B · Bổ sung nguồn dữ liệu bán lẻ dùng chung từ BE** | Commerce công bố template/variant được bán theo bộ sưu tập cho Web và Mobile. Product xác nhận allowlist, mapping Aurelia/Roseraie, hiển thị Nocturne/Lumière và các chất liệu ngoài retail. |
| 5 | **Đã chốt 5A · Dùng Cart draft và Design Code** | Tiến độ Studio trước Add to Cart lưu tại thiết bị. Design Code tạo bản sao của draft đủ điều kiện trong Cart của người nhận. |
| 6 | **Đã chốt 6A · Yêu cầu đăng nhập khi mở Mobile** | Phiên còn hiệu lực vào thẳng app. Chưa có phiên hoặc refresh không còn hợp lệ thì đưa về màn đăng nhập trước các màn Customer, kể cả Catalog, Studio và Cart. Deep link callback Google vẫn mở được khi chưa có phiên. Checkout Mobile dùng tài khoản. |
| 7 | **Đã chốt 7B · Dùng GET quote và POST khi khách chủ động tiếp tục thanh toán Claim** | Đọc lại quote/Claim sau khi quay về từ PayOS hoặc mất phản hồi. Chỉ gọi POST khi khách bấm tiếp tục. Kiểm khả năng dùng lại link đang mở, lệch quote, hết hạn và đối soát trong sandbox. |
| 8 | **Đã chốt 8A · Hoãn Customer inbox** | Đợt này tiếp tục dùng inbox Shipper hiện có. Mở Customer inbox sau khi Product chốt sự kiện, bản ghi `IN_APP` và quyền đọc của chính Customer. |
| 9 | **Đã chốt 9A · Chọn địa chỉ và cỡ nhẫn theo từng đơn** | Dùng Fulfillment để chọn địa chỉ giao hàng và Catalog để chọn cỡ cho từng nhẫn. Sổ địa chỉ và cỡ mặc định thuộc một đợt sau nếu được duyệt. |
| 11 | **Đã chốt (08/12, lượt 2)** | Mảng rỗng: bật `arrays: true` khi Gateway nạp proto, mọi trường mảng rỗng trả `[]`. CATAL-021 giữ `201`, sửa Swagger. PERSO-01 trả 409 `CONSENT_REVOKED`, không ký URL. MOB-CAT-02 lưu bằng cột `collection_codes` trên biến thể, tên bộ sưu tập cố định trong code, dữ liệu đầu theo rule Web. AFTER-02 không thêm route. REV-01 giữ luồng V1/V2 hiện tại. |
| 10 | **Đã chốt 10A · Gửi và hiển thị xác nhận tiếp nhận** | Mobile mở màn gửi yêu cầu qua `POST /data-rights/requests`, giữ cùng `requestId` khi thử lại và hiển thị xác nhận cùng mã hồ sơ. Theo dõi tiến độ và thông báo trạng thái thuộc một đợt sau nếu được duyệt. |

## 2. Công việc BE đã duyệt

### AUTH-01/02 · Đăng nhập Android và thiết lập phiên

IAM và Gateway phụ trách chức năng xác thực phục vụ MF01-S04. Start, OAuth authorize/callback và exchange là các điểm vào công khai, dùng giới hạn tần suất và kiểm chứng OAuth/PKCE. `/me` tiếp tục yêu cầu bearer. Dùng Redis cho attempt và mã một lần, tái sử dụng tài khoản Google, quy tắc liên kết và refresh session của IAM. Dự kiến dùng schema hiện có và bổ sung RPC nội bộ cho vòng đời attempt/exchange. Gateway dùng cơ chế xác thực caller sẵn có khi gọi IAM. [Google OAuth Controller](../../../apps/api-gateway/src/modules/iam/auth/controllers/google-oauth.controller.ts) · [Auth Controller](../../../apps/api-gateway/src/modules/iam/auth/controllers/auth.controller.ts) · [IAM proto](../../../proto/iam/v1/iam.proto)

1. `POST /api/v1/auth/google/mobile/start` nhận `codeChallenge` và `codeChallengeMethod`, chỉ hỗ trợ `S256`. Đề xuất `201` với `data.attemptId`, `data.authorizationUrl`, `data.expiresIn` bằng `600` giây. URL bắt đầu trỏ đến Gateway và chứa `attemptId`. Dùng URL từ cấu hình server. Swagger mô tả `400` cho payload sai và `429` khi vượt giới hạn.
2. `GET /api/v1/auth/google` nhận `attemptId` tùy chọn. Với Mobile, đọc attempt còn hiệu lực và ràng buộc mode Mobile cùng `attemptId` vào OAuth state do server xác minh. App mở URL bằng trình duyệt hệ thống. Yêu cầu không có `attemptId` tiếp tục vào Web. Yêu cầu có attempt không hợp lệ kết thúc với lỗi có kiểm soát.
3. `GET /api/v1/auth/google/callback` xác minh state và kết quả Google trước khi chọn đích. IAM tạo mã ngẫu nhiên dùng một lần, gắn với attempt và danh tính đã xác minh, TTL 60 giây. Gateway trả `302` về HTTPS App Link `/auth/{attemptId}?code=...` từ cấu hình allowlist. Với lỗi hoặc hủy và state Mobile hợp lệ, trả mã lỗi có thể xử lý về App Link. Với state thiếu hoặc sai, dùng nhánh lỗi an toàn. Giữ rule hiện tại cho user bị khóa, email trùng và liên kết tài khoản. Trao đổi cách quay về màn liên kết trong hợp đồng Mobile, ưu tiên dùng lại xác nhận tài khoản của IAM và chỉ cấp phiên sau khi rule liên kết đạt. Giữ cơ chế Web hiện tại.
4. `POST /api/v1/auth/google/mobile/exchange` nhận `attemptId`, `code`, `codeVerifier`. IAM đối chiếu mã, attempt, TTL và PKCE rồi tiêu thụ nguyên tử, kể cả khi hai request hợp lệ đến đồng thời. Đề xuất `200` với auth session DTO hiện có và `Set-Cookie` cho refresh/CSRF. Dùng `400` cho DTO sai và lỗi xác thực thống nhất cho sai verifier, mã sai, hết hạn hoặc đã dùng. Đánh dấu response chứa phiên và redirect nhạy cảm `no-store`. Giữ access token trong response trao đổi qua HTTPS, refresh credential trong HttpOnly cookie, OAuth code và credential ngoài log.
5. Mobile lưu cookie phiên ở HTTP client của app, dùng `GET /auth/csrf` lấy token CSRF rồi gửi `x-csrf-token` khi `POST /auth/refresh` và `POST /auth/logout`. Nghiệm thu `GET /me`, xoay và thu hồi phiên, xóa cookie, mở lại app, và xử lý khi exchange bị mất phản hồi bằng cách bắt đầu lượt mới. Mobile và chủ domain xác nhận host App Link theo môi trường, package ID và SHA-256 của chứng thư ký app để phát hành `assetlinks.json`.

- [ ] Kiểm OpenAPI, DTO, allowlist, state bind, ký hiệu S256 và nội dung redirect của Web/Mobile. Chạy hồi quy Web login, callback thành công/lỗi và Google link hiện có.
- [ ] Integration tests gồm Android success, hủy với state hợp lệ, state sửa/thiếu, clash email/account link, user bị khóa, sai verifier, code sai/hết hạn/đã dùng, sai attempt và hai exchange cùng lúc chỉ cấp một phiên. Kiểm cả hết hạn attempt và mã riêng.
- [ ] Build Android trên thiết bị thật. Kiểm lúc mở app với phiên hợp lệ, chưa đăng nhập hoặc phiên hết hạn. Kiểm callback App Link khi app đã tắt/đang mở và đang ở màn đăng nhập, cookie sau khi đóng mở, CSRF, refresh, `/me` và quay về đăng nhập sau logout. Ghi app build, môi trường và kết quả với dữ liệu đã ẩn thông tin xác thực.

### MOB-CAT-02 · Dữ liệu bộ sưu tập bán lẻ dùng chung

- MF01-S01/S02. Commerce sở hữu dữ liệu sản phẩm được bán theo bộ sưu tập, Gateway công bố hợp đồng đọc cho Web và Mobile. Phạm vi đã duyệt ở 4B. Product xác nhận mapping ban đầu và sản phẩm được công bố. Thiết kế đã chốt (08/12): migration Commerce thêm cột `collection_codes text[] NOT NULL DEFAULT '{}'` trên `catalog.template_variants`; danh sách bộ sưu tập (mã, tên, thứ tự) cố định trong code: `AURELIA`, `ROSERAIE`, `NOCTURNE`, `LUMIERE`. Route công khai `GET /catalog/collections` và `GET /catalog/collections/{code}` trả `templateId` và các `variantId` đang bán (biến thể và mẫu `ACTIVE`). Manager gán qua `PATCH /admin/catalog/variants/{variantId}` với `collectionCodes`. Dữ liệu ban đầu theo rule Web: Aurelia → `YG18K`, Roseraie → `RG18K` trên các mẫu allowlist, bỏ `SS925`; Nocturne và Lumière để trống, không hiện khi chưa có biến thể. Đổi tên hoặc thứ tự bộ sưu tập phải deploy.
- Contract đề xuất cho phép FE lấy `templateId` và các `variantId` được bán trong bộ sưu tập. FE tải detail và `configuration-options` bằng `templateId`, lấy phần giao giữa danh sách variant retail với `availableVariants[].id`, rồi ghép `availableVariants[].materialId` với `availableMaterials[].id` để hiển thị tên/mã chất liệu. Khi tính giá hoặc thêm giỏ, gửi `templateVariantId` của lựa chọn thực tế.
- Production mẫu BAR trả 23 chất liệu đang hoạt động trong `availableMaterials` và 6 biến thể thực tế trong `availableVariants`. Nếu Product xác nhận Aurelia dùng BAR `YG18K`, variant chính xác là `fa3be0fb-e9e9-4eb9-b79a-486ff19b96df`. Dùng cùng fixture để so sánh màn Web và Mobile.
- [ ] Kiểm Web/Mobile hiển thị cùng template/variant cho một bộ sưu tập, loại variant đã ngưng hoặc không được công bố, xử lý bộ sưu tập rỗng và chọn đúng variant khi tính giá/thêm giỏ.

### MOB-CAT-03 · Gallery công khai

- MF01-S01. `GET /api/v1/catalog/templates` (CATAL-001, query lọc/phân trang) và `GET /api/v1/catalog/templates/{templateId}` (CATAL-002, UUID). Public, `200` giữ envelope hiện có. Giữ lỗi lọc/tham số và `404` detail hiện tại. RPC `ListTemplates` và `GetTemplateById`, dữ liệu do Commerce sở hữu.
- Nguyên nhân gốc (đã kiểm production 08/12): Gateway nạp proto không bật `arrays: true`, nên mọi trường `repeated` rỗng bị bỏ khỏi response (244 trường trong các proto). Đã chốt sửa ở gốc: bật `arrays: true` trong `apps/api-gateway/src/common/grpc/domain-grpc.ts` và client IAM, rà các chỗ code phân biệt "thiếu trường" với "mảng rỗng". `galleryImages` và `validationErrors` hết lỗi theo. Bảo toàn `galleryRevision`, ảnh đã có, `sortOrder`, thumbnail và metadata. Giá ước tính, khi bật, dùng `/pricing/estimates` theo cấu hình.
- [ ] Kiểm list trống, list có template gallery rỗng và có ảnh, detail tương ứng và ID không tồn tại. So với Swagger. Commerce cấp một template có gallery thật. [Catalog Gateway](../../../apps/api-gateway/src/modules/catalog/browse/controllers/catalog-browse.controller.ts) · [Catalog proto](../../../proto/commerce/v1/catalog.proto)

### MOB-CAT-04 · Validate cấu hình Studio

- MF01-S02/S03. `POST /api/v1/catalog/configurations/validate` (CATAL-021), public, giữ DTO và RPC `ValidateConfiguration`. Giữ HTTP `201` cho cả `data.isValid=true` lẫn `false`; `validationErrors: []` khi hợp lệ nhờ sửa gốc ở MOB-CAT-03. Swagger hiện ghi sai `200`/`422`, sửa thành `201` với hai kết quả nghiệp vụ, `400` cho payload sai schema và các lỗi thực sự hiện có.
- [ ] Kiểm template/variant tương thích, BAR vượt giới hạn resize với mã lỗi nghiệp vụ, payload sai schema và Mobile dùng `data.isValid` để quyết định thêm giỏ. Dùng GLB/anchors cùng revision làm fixture. [Catalog Swagger](../../../apps/api-gateway/src/modules/catalog/browse/docs/catalog-browse.swagger.ts) · [Commerce validate](../../../apps/commerce-service/src/modules/catalog/catalog-core/application/validate-configuration.use-case.ts)

### PERSO-01 · Kiểm consent trước khi ký URL media mới

- MF01-S04 và S06/S07. Operations giữ quyền quyết định consent theo Order, Ring Item và source binding. Gateway tiếp tục chuyển verified Customer actor. Các GET `personalization-sources/{sourceId}/artwork` và `/wavecode` (PERSO-037/032) nhận UUID của nguồn. Tái sử dụng `GetFingerprintArtwork`, `GetSoundwaveWavecode`, dữ liệu `consents`, `consent_ring_items`, `personalization_sources` và `source_bindings`.
- Bắt đầu từ hai luồng GET và kiểm cùng điều kiện ở các response Customer dùng chung mapper để ký URL mới (crop/accept artwork, style/segment/accept wavecode). Đã kiểm 08/12: thu hồi đồng ý hiện chỉ hủy phiên chụp, API đọc artwork/wavecode chỉ lọc chủ sở hữu và nguồn chưa xóa, nên vẫn ký URL mới. Đã chốt: khi consent không còn `ACCEPTED` hoặc nguồn không còn binding hiệu lực, trả 409 `CONSENT_REVOKED` và không ký URL. Rà cả đường trả URL thay thế trong phạm vi Customer. URL đã cấp hết hạn theo TTL hiện tại. Giữ lịch sử theo chính sách hiện hành và giới hạn thu hồi hiện có khi version đã khóa quyền thu hồi.
- [ ] Kiểm trước/sau thu hồi hợp lệ, chủ khác, consent sai phạm vi, một nhẫn, hai nhẫn `SHARED` và `SEPARATE`, cùng các response ghi có URL. Kiểm rằng acknowledge trước P1 và formal consent sau P1 vẫn được xử lý đúng. [MF01](../../requirements/MF01.md) · [Artwork](../../../apps/operations-service/src/modules/personalization/sources/application/artwork.use-cases.ts) · [Wavecode](../../../apps/operations-service/src/modules/personalization/sources/application/wavecode-style.use-cases.ts) · [Personalization proto](../../../proto/personalization/v1/personalization.proto)

## 3. Bảng rà đủ 25 mục

| Mã | Kết luận BE và đầu việc tích hợp | Chủ trì |
| --- | --- | --- |
| AUTH-01 | **Bổ sung đã duyệt.** Start, state/callback Mobile và exchange. Nghiệm thu App Link, hủy, liên kết, mã sai/hết hạn/replay. | IAM, Gateway, Mobile |
| AUTH-02 | **Tái sử dụng.** Cookie, CSRF, refresh, logout hiện có. Phần thiết lập phiên Android triển khai ở AUTH-01. | IAM, Mobile |
| AUTH-03 | **Tái sử dụng.** `GET/PATCH /me` thay path profile cũ. Kiểm Google lần đầu, email trùng, user bị khóa. Product chốt màn email/mật khẩu và logout-all nếu muốn bật. | IAM, Mobile |
| MOB-CAT-01 | **Tái sử dụng.** Catalog options, variants, GLB, resize và anchors. Nghiệm thu BAR_001_SW, `YG18K` và render Android. | Commerce, Mobile |
| MOB-CAT-02 | **Bổ sung đã duyệt (4B).** Commerce cung cấp nguồn dữ liệu bộ sưu tập cho cả Web và Mobile. Product xác nhận mapping và danh sách công bố. | Product, Commerce, Gateway, Web, Mobile |
| MOB-CAT-03 | **Sửa đã duyệt.** Catalog list/detail luôn có mảng gallery. Publish fixture ảnh và kiểm thứ tự. | Gateway, Commerce |
| MOB-CAT-04 | **Sửa đã duyệt.** Giữ `201`, đồng bộ Swagger, chuẩn hóa mảng lỗi. | Gateway, Commerce |
| CART-01 | **Đã chốt 5A và 6A.** Dùng Cart draft và Design Code có sẵn sau khi đăng nhập. Studio lưu tiến độ trên thiết bị trước Add to Cart. | Commerce, Mobile |
| ORDER-01 | **Tái sử dụng.** `POST /orders`, giữ cùng `requestId` và payload khi thử lại, gửi `expectedDrafts`. Kiểm draft/giá đổi, draft chưa chọn còn trong Cart và đọc lại đúng Order. | Commerce, Mobile |
| PERSO-01 | **Sửa đã duyệt.** Kiểm consent/binding còn hiệu lực trước URL media mới. Nghiệm thu FP/SW và thu hồi. | Operations |
| PERSO-02 | **Tái sử dụng.** Snapshot và placement theo đúng Ring Item Version, nguồn audio chung với `SHARED`. Kiểm hết hạn link và trạng thái xử lý. | Operations, Mobile |
| REV-01 | **Tái sử dụng, giữ luồng hiện tại (chốt 08/12).** `DRAFT` → `READY_FOR_REVIEW` → `SUBMITTED` → `MANAGER_APPROVED` hoặc `CHANGES_REQUESTED`; khách sửa sau `CHANGES_REQUESTED` thì tạo V(n+1) `DRAFT`, bản cũ `SUPERSEDED`. Sau `SUBMITTED`/`MANAGER_APPROVED`: khách gửi yêu cầu sửa, Manager chấp nhận thì tạo V(n+1) và hủy báo giá cuối, từ chối thì giữ nguyên. Không có lệnh rút yêu cầu sửa hay quay lại bản cũ. Gặp `409` thì đọc lại version/placement. | Operations, Commerce, Mobile |
| ORDER-02 | **Tái sử dụng.** Đọc Order, quote, confirmation, lock, hủy và giao dịch `REFUND` của đơn. Restore Draft sau hết hạn chờ Product. | Commerce, Mobile |
| PAY-01 | **Tái sử dụng.** Dùng `nextPayment`, `expectedQuoteId`, hạn P1 riêng hạn link, settlement do BE. Nghiệm thu sandbox, webhook trễ, quote đổi, P2 có credit và P3. | Commerce, Mobile |
| PAY-02 | **Tái sử dụng.** `/orders/{orderId}/payments/stream` cho account, GET list/detail để polling và xác nhận lại. Kiểm receipt/invoice PDF theo owner. | Commerce, Mobile |
| FUL-01 | **Tái sử dụng.** Dùng readback handover, lịch và phí giao lại, gửi `expectedAppointmentId` ở lệnh hỗ trợ. Kiểm hết chỗ và `409`. | Operations, Mobile |
| FUL-02 | **Tái sử dụng.** Owner đọc đúng QR session, OTP xin cấp lại QR, ẩn QR hết hạn/đã bàn giao. Nghiệm thu pickup và delivery. | Operations, Mobile |
| MEM-01 | **Tái sử dụng.** `activationState` khi có, fallback trạng thái card. Kiểm trước bàn giao, retry, active, lỗi cuối, PIN và invite/revoke. | Experience, Mobile |
| MEM-02 | **Tái sử dụng.** Media ticket và `expectedRevision`, kiểm điều kiện item/P1, link hết hạn, mất quyền và revision cũ. Poster/theme riêng chờ Product. | Experience, Mobile |
| AFTER-01 | **Tái sử dụng.** Claim Detail, eligibility, evidence và handback theo từng Ring Item. Nghiệm thu WARRANTY, MAINTENANCE, RETURN và quyền owner. | Operations, Mobile |
| AFTER-02 | **Đã chốt 7B, không thêm route.** Gửi lại `POST /claims/{claimId}/payments` cùng `expectedQuoteId` trả link đang mở hoặc cấp link mới nếu lần trước mất (ORDER-026). Dùng `GET /claims/{claimId}/quotes` và `POST /claims/{claimId}/payments` hiện có. Mobile dùng lại POST theo thao tác chủ động của khách và đọc quote/Claim sau khi quay về từ PayOS. | Commerce, Operations, Mobile |
| PLAT-01 | **Đã chốt hoãn Customer inbox (8A).** Inbox hiện tại phục vụ Shipper qua quyền `DELIVERY_ACCEPT`. Customer inbox cần nguồn sự kiện, ghi `IN_APP` và quyền owner khi đưa vào một đợt sau. | Experience, Product |
| PLAT-02 | **Tái sử dụng.** `/ai/conversations` thay wrapper cũ, Bearer + `X-Guest-Session` khi claim. Sau timeout đọc lại message trước khi gửi lại. | Experience, Mobile |
| PLAT-03 | **Đã chốt 9A.** Chọn địa chỉ giao hàng và cỡ nhẫn theo từng đơn qua Fulfillment và Catalog hiện có. | Operations, Commerce, Mobile |
| PLAT-04 | **Đã chốt 10A.** Mobile dùng `POST /data-rights/requests` cho tài khoản có quyền. Khi mất phản hồi, gửi lại cùng `requestId`. Dùng kết quả `201` để hiển thị xác nhận và mã hồ sơ từ `caseId`, `requestNo` và `status`. | Experience, Mobile |

## 4. Một đợt triển khai và nghiệm thu

1. **Khởi động cùng baseline.** Xác nhận SHA BE/Mobile, dữ liệu retail đã được Product duyệt và cấu hình App Link theo môi trường. Chốt các tiêu chí để bật từng màn. Đối chiếu các điểm cần xác nhận ở dưới.
2. **Hoàn tất các thay đổi BE trước tích hợp Customer.** Làm IAM/Gateway OAuth start → callback → exchange và kiểm phiên Web/Android. Trong cùng đợt, công bố dữ liệu bộ sưu tập, sửa hai hợp đồng Catalog hiện hành và điều kiện cấp URL media ở Operations. Chạy integration tests cho OAuth, Catalog và consent, kiểm Swagger, proto và `npm run verify -- --build`.
3. **Nối Mobile theo phụ thuộc.** Auth/Profile và Catalog → Studio/Cart → Checkout/Order → consent/nguồn/Review → thanh toán/Fulfillment → Memory, Claim và các chức năng Platform đã duyệt. Nối registry khi chuyển mock sang live và kiểm request thực cho các màn đã nối. Với mục tái sử dụng, dùng đúng contract và fixture ở mục 3.
4. **Nghiệm thu xuyên suốt trên cùng môi trường.** Dùng hai Customer khác nhau để thử quyền owner, một template có gallery/GLB và một template gallery trống, All-NONE pickup/delivery, đơn FP/SW và Mixed, đơn có Maintenance Plan theo phạm vi đã duyệt, hai nhẫn `SHARED` và `SEPARATE`, quote cũ/mới và PayOS sandbox, đơn hoàn tất có Memory và Claim. Kiểm trả lại từ PayOS, mất response, mở lại app, retry cùng request ID, readback `409`, QR hết hạn, thu hồi consent và link hết hạn. Với Data Rights, kiểm tài khoản có quyền gửi, lần gửi lại cùng `requestId` trả đúng hồ sơ và Mobile hiển thị mã tiếp nhận.
5. **Bàn giao một lần theo 25 mã.** Ghi owner, hợp đồng hoặc commit, môi trường/SHA đã phát hành, fixture, kết quả dự kiến và kết quả chạy. Bật các màn đã đạt nghiệm thu theo thứ tự phụ thuộc. Báo rõ mục theo Product và kết quả `PASS`, `FAIL` hoặc `NOT RUN`. Dùng staging cho Android và PayOS trước khi phát hành.

## 5. Điểm cần xác nhận

- **App Link và account linking.** Xác nhận host, package ID, chứng thư phát hành, và UX khi IAM yêu cầu liên kết/xác nhận. Thiếu cấu hình môi trường thì vẫn triển khai và kiểm cục bộ, đánh dấu ca xác minh App Link thật chưa chạy.
- **Billing All-NONE (đã xử lý tài liệu 08/12).** `MF03.md` đã sửa theo P1 30% và P3 chỉ PayOS. `MEMORA_BM04_Review2_Commitment.md` là bản cam kết Review 2 nên giữ nguyên; các dòng AC5 WF-02, AC2/AC3/AC5 WF-03 và SR-01 còn ghi không P1 và Store Cash. Trước đây ghi: các đoạn MF03 và BM04 cũ còn ghi không P1 và tùy chọn Store Cash. Quyết định MF01 ngày 08/12/2026 và Swagger thanh toán ở baseline ghi P1 30% trong 24 giờ từ xác nhận, P3 thu phần còn lại, PayOS. Dùng source `nextPayment` và hợp đồng baseline cho Mobile, yêu cầu Commerce/Product xác nhận SHA staging và đồng bộ tài liệu trước nghiệm thu. [MF01](../../requirements/MF01.md#reference--change-record) · [MF03](../../requirements/MF03.md) · [BM04](../../requirements/MEMORA_BM04_Review2_Commitment.md) · [Payment Swagger](../../../apps/api-gateway/src/modules/ordering/payments/docs/payments.swagger.ts)
- **V1/V2 và dữ liệu thử.** Ánh xạ V1/V2 đã chốt ở REV-01. Xác nhận fixture đúng owner, revision, payment stage và tình trạng bàn giao. Nếu phát hiện còn thiếu contract, ghi cụ thể route/actor/nguồn quyết định trong log của đợt.
- **Dữ liệu retail.** Hợp đồng đọc đã chốt ở MOB-CAT-02. Product xác nhận mapping ban đầu và gán Nocturne/Lumière qua route admin khi có.

## 6. Nhật ký

- 08/12/2026 — Rà handoff trên baseline và lập kế hoạch chung. Implementation và runtime acceptance chưa chạy.
- 08/12/2026 — Chốt 3A và 4B. Chạy lại GET detail, variants và configuration-options của BAR trên production. Cả ba trả `200`. Dùng kết quả để thống nhất cách ghép dữ liệu cho FE.
- 08/12/2026 — Chốt 5A và 6A. Mobile yêu cầu đăng nhập ngay khi mở app nếu chưa có phiên hợp lệ.
- 08/12/2026 — Chốt 7B. Dùng báo giá và thanh toán Claim hiện có, khởi tạo hoặc lấy lại link khi khách chủ động tiếp tục.
- 08/12/2026 — Chốt 8A. Hoãn hộp thông báo Customer trong app đến một đợt sau.
- 08/12/2026 — Chốt 9A. Dùng API hiện có để chọn địa chỉ và cỡ nhẫn theo từng đơn.
- 08/12/2026 — Chốt 10A. Mobile gửi yêu cầu về dữ liệu cá nhân và hiển thị xác nhận tiếp nhận qua API hiện có. Hoàn tất duyệt phạm vi Customer Mobile.
- 08/12/2026 — Claude rà lại handoff và plan theo code `dev` và production: xác nhận lỗi mảng rỗng (nguyên nhân chung của MOB-CAT-03/04), PERSO-01, Swagger CATAL-021 sai mã. Chốt thêm cách sửa gốc mảng rỗng, MOB-CAT-02 bằng cột trên biến thể, PERSO-01 409, AFTER-02 không thêm route, REV-01 giữ luồng hiện tại. Sửa `MF03.md`.
- 08/12/2026 — Đợt 1 BE (nhánh `fix/gateway-mobile-wave-1`): Gateway bật `arrays: true` (Gateway và client IAM; rà các chỗ kiểm sự có mặt của mảng, không cần sửa); PERSO-01 trả 409 `CONSENT_REVOKED` khi không còn consent `ACCEPTED` hoặc binding hiệu lực, ở mọi đường ký URL artwork/wavecode; MOB-CAT-02 migration `20261208120000_template_variant_collection_codes`, RPC `ListCollections`/`GetCollectionByCode`, route `GET /catalog/collections` và `/catalog/collections/{code}`, `collectionCodes` trên PATCH biến thể (proto `TemplateVariantResponse.collection_codes = 14`, `UpdateVariantRequest.collection_codes = 13`); script dữ liệu đầu `server-scripts/mobile-collections/seed-collections.sql` (chưa chạy); Swagger CATAL-021 sửa thành `201`. `npm run verify -- --build` PASS (267 test, boot 309 thao tác). Migration và script chưa chạy trên server.
