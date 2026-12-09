# Primary Customer Identity khi cấp phiên đăng nhập (hướng C)

- **Phát hiện ngày 09/12/2026:** nhóm báo "đăng ký Google xong không tạo record customer identity". Tài khoản đăng nhập được nhưng đặt đơn, xem đơn, Memory đều bị `400 Actor customer identity id is required`.
- **Trạng thái:** APPROVED. Kiệt chọn hướng C trong chat ngày 09/12/2026 và chốt D1–D7 ở mục 3.
- **Nhánh:** `fix/iam-primary-customer-identity`, tạo từ `origin/dev` mới nhất (lúc viết plan: `dev@71f6f15`).
- **Phạm vi:** chỉ IAM. Không đổi DB, proto, Gateway, Commerce, Operations, Experience.

## 1. Nguyên nhân (rà ở `dev@71f6f15`)

1. Đơn, báo giá, Memory, consent, claim đều thuộc **Customer Identity**, không thuộc User. `ordering.orders` chỉ có `owner_customer_identity_id`, không có cột user. Đây là thiết kế BM04, đúng.
2. Gateway lấy `customerIdentityId` từ `ValidateAccessToken`. IAM tra `findPrimaryByUserId` mỗi request ([authorization.grpc.controller.ts:32-40](../../../apps/iam-service/src/presentation/grpc/authorization.grpc.controller.ts)). Không có primary thì actor không có identity.
3. Commerce bắt buộc identity cho user từ commit `41ea5d9` (26/11): `validateOrderingActor` gọi `requireCustomerActor`. Experience và Operations dùng `requireCustomerIdentity` / `requireCustomerActor` cùng cách.
4. **IAM không bao giờ tạo primary identity khi đăng ký hay đăng nhập:**
   - Đăng ký email: `registerCustomer` → `createWithRoleAssignment` chỉ tạo `users`, `user_roles` và audit. `confirmRegistration` chỉ đặt `emailVerifiedAt`.
   - Đăng ký Google (web và mobile): `registerGoogleCustomer` → `createWithRoleAssignment`, giống trên.
   - Cách duy nhất để có primary là khách tự xác minh email như khách vãng lai rồi gọi `POST /api/v1/identities/link-account` (IAM-014, D9 của `plans/archive/iam-me-guest-identity.md`).
5. Trước `41ea5d9`, Commerce dùng tạm user id làm chủ đơn nên lỗi bị che. Đó cũng là nguồn của 28 đơn ghi user id đã sửa ngày 09/12 (`server-scripts/owner-identity-fix/`).

## 2. Hành vi mới

Mỗi lần IAM **cấp phiên đăng nhập**, nếu user chưa có primary identity và đủ điều kiện, IAM tự gắn hoặc tạo một primary identity, trước khi trả phiên.

Điểm cấp phiên (cả hai đều là hàm private `issueSession`):

| Service | Luồng đi qua |
| --- | --- |
| `AuthenticationService.issueSession` | `confirmRegistration` (xác nhận OTP đăng ký), `login` (mật khẩu) |
| `GoogleAuthService.issueSession` | `authenticate` (Google web), `startSession` (Google mobile) |

Refresh token **không** đi qua đây (D6).

Thuật toán `ensurePrimaryForSession(user)`:

1. `findPrimaryByUserId(user.id)` có kết quả → dừng. Đây là đường nhanh cho mọi lần đăng nhập sau.
2. User không có role `CUSTOMER` đang hiệu lực (`AuthorizationService.hasAnyRole(user.id, [ROLE_CODE.CUSTOMER])`) → dừng. Staff thuần không có identity.
3. `user.emailVerifiedAt === null` → dừng, ghi log cảnh báo không kèm email. Thực tế không xảy ra: login mật khẩu đã bắt buộc email xác minh, Google luôn đặt giá trị này.
4. Trong **một transaction**, giữ advisory lock `memora:guest-identity:<email chuẩn hóa>`. Đây là cùng khóa với `resolveOrCreateVerifiedGuestByEmail`, nên luồng này và luồng khách vãng lai xác minh email không chạy chồng nhau:
   1. Đọc lại primary của user. Có rồi (một lần đăng nhập khác vừa tạo) → trả về.
   2. **Chỉ khi tài khoản tự đăng ký** (`user.createdByUserId === null`, D3): tìm identity vãng lai `contact_email = user.email`, `user_id IS NULL`, `email_verified_at IS NOT NULL`, `status = 'ACTIVE'`, sắp xếp `created_at, id` tăng dần, lấy dòng đầu. Đây là cùng quy tắc MF01-BR07 mà `resolveOrCreateVerifiedGuestByEmail` đang dùng.
      - Có → `updateMany` có điều kiện (`id`, `user_id IS NULL`, `email_verified_at IS NOT NULL`) đặt `user_id = user.id`, `is_primary_for_user = true`, `account_linked_at = now()`. Ghi audit `guest_identity_linked` với metadata `{ customerIdentityId, source: 'account_session' }`. Kết quả `linked`.
   3. Không gắn được → tạo identity mới: `user_id = user.id`, `is_primary_for_user = true`, `contact_email = user.email`, `display_name = user.fullName`, `contact_phone = user.phone`, `email_verified_at = user.emailVerifiedAt`, `account_linked_at = now()`, `status = 'ACTIVE'`. Ghi audit mới `primary_identity_created` với metadata `{ customerIdentityId }`. Kết quả `created`.
   4. Bắt `P2002`, do unique index `customer_identities_one_primary_per_user_key` khi đăng nhập song song: đọc lại primary và trả về, không báo lỗi.
5. Sau commit, nếu kết quả là `linked`: gọi `GuestAccessService.revokeAccessForIdentity(id)` và nuốt lỗi kèm log, giống IAM-014. `GuestAccessService` vốn đã từ chối identity có `user_id`, nên bỏ sót bước dọn này không khai thác được.
6. **Mọi lỗi ở bước 1–5 không chặn đăng nhập** (D5): bắt lỗi, `logger.error('Primary identity provisioning failed: <error.name>')`, không ghi email hay id, rồi tiếp tục cấp phiên. Lần đăng nhập sau tự thử lại.

Hệ quả cho client (không đổi hợp đồng HTTP):
- `GET /api/v1/identities/me` trả `primary` khác null ngay sau đăng nhập.
- `POST /api/v1/identities/link-account` trả `409 User already has a primary identity` cho mọi khách đã đăng nhập ít nhất một lần sau release. Route giữ nguyên; FE không cần bước OTP liên kết sau đăng ký nữa.
- Đơn vãng lai cũ (cùng email, tài khoản tự đăng ký) tự hiện trong `GET /api/v1/orders` của tài khoản, vì đơn thuộc identity A và A giờ là primary.

## 3. Quyết định đã chốt (Kiệt, 09/12/2026)

| # | Quyết định |
| --- | --- |
| D1 | Hướng C: IAM tự gắn identity vãng lai cùng email đã xác minh, hoặc tạo mới, làm primary. Không tạo B khi đã có A. |
| D2 | Bằng chứng sở hữu email là OTP đăng ký (LOCAL) hoặc `email_verified` của Google ID token. `GoogleIdTokenVerifier` đã bắt buộc `email_verified === true`. |
| D3 | Tài khoản do Admin tạo (`createdByUserId` khác null, email do Admin nhập) **chỉ được tạo identity mới**, không gắn identity vãng lai. |
| D4 | Nhiều identity vãng lai cùng email → gắn cái tạo sớm nhất; các cái khác giữ nguyên, không gộp. |
| D5 | Lỗi khi gắn/tạo không chặn đăng nhập; ghi log, lần đăng nhập sau thử lại. |
| D6 | Không sửa luồng refresh token. User đang giữ phiên cũ phải đăng nhập lại. Không chạy script bổ sung dữ liệu: user cũ tự có identity ở lần đăng nhập kế. |
| D7 | Sửa rule `.claude/rules/23-database-rbac.md`: câu "Never link ... identities automatically from matching emails" thêm ngoại lệ hẹp cho đúng luồng mục 2. Đã sửa cùng commit với plan này. |

**Ngoài phạm vi, giữ hành vi cũ:**
- Sau khi A đã gắn vào tài khoản, khách đăng xuất rồi mua vãng lai bằng cùng email → `resolveOrCreateVerifiedGuestByEmail` tạo identity vãng lai mới C (không bao giờ dùng identity đã gắn tài khoản). Đơn đó không vào tài khoản.
- Gắn thêm identity phụ (`is_primary_for_user = false`) và lọc đơn theo mọi identity của user: cần đổi D9, làm sau nếu nhóm duyệt.
- Gộp giỏ hàng vãng lai vào tài khoản.

## 4. Việc cần làm

### 4.1 Code (IAM)

| File | Thay đổi |
| --- | --- |
| `apps/iam-service/src/repositories/customer-identity.repository.ts` | Thêm `ensurePrimaryForAccount(input)` chạy bước 4 mục 2 trong một `$transaction`. Input: `userId`, `email`, `fullName`, `phone`, `emailVerifiedAt`, `allowGuestLink`, `newIdentityId`, và callback audit `(tx, outcome) => Promise<void>`. Trả `{ kind: 'existing' \| 'linked' \| 'created'; identity }`. Dùng chung hằng `GUEST_IDENTITY_LOCK_NAMESPACE` và cùng câu `pg_advisory_xact_lock(hashtextextended(...))` như `resolveOrCreateVerifiedGuestByEmail`. |
| `apps/iam-service/src/application/users/primary-identity.service.ts` (mới) | `PrimaryIdentityService.ensureForSession(user: User): Promise<void>` chạy bước 1–3, 5, 6. Phụ thuộc: `CustomerIdentityRepository`, `AuthorizationService`, `GuestAccessService`, `SecurityAuditService`. Không tạo vòng DI: không cái nào phụ thuộc `AuthenticationService` hay `GoogleAuthService`. Không gộp vào `CustomerIdentitiesService`, vì `GuestAccessService` đã phụ thuộc service đó, gộp vào sẽ tạo vòng. |
| `apps/iam-service/src/application/application.module.ts` | Thêm `PrimaryIdentityService` vào `providers`. Không cần export. |
| `apps/iam-service/src/application/auth/authentication.service.ts` | Inject `PrimaryIdentityService`; trong `issueSession` gọi `await this.primaryIdentity.ensureForSession(user)` trước `refreshTokens.createSession`. |
| `apps/iam-service/src/application/auth/google-auth.service.ts` | Như trên, trong `issueSession`. **Không sửa** `signInExisting`, `registerGoogleCustomer`, vì nhánh `feat/iam-staff-password-only` đang sửa `signInExisting`. |
| `apps/iam-service/src/application/auth/security-audit.ts` | Thêm `PRIMARY_IDENTITY_CREATED: 'primary_identity_created'`. Cột `action` không có CHECK, nên không cần migration. Metadata chỉ có `customerIdentityId` và `source`; `safeMetadata` vẫn lọc email. |

Không thêm route, DTO, proto hay migration. Không đổi `linkVerifiedGuestAsPrimary` và IAM-014.

### 4.2 Test

Viết `primary-identity.service.spec.ts` (unit, mock repository và các service). Theo rule core, spec mới chạy xong thì xóa; spec có sẵn thì giữ và phải vẫn pass.

| # | Ca | Mong đợi |
| --- | --- | --- |
| T1 | Đã có primary | Không gọi `hasAnyRole`, không ghi gì |
| T2 | Không có role CUSTOMER (staff thuần) | Không tạo identity |
| T3 | Tự đăng ký, có A vãng lai đã xác minh cùng email | `linked`, A có `user_id` và primary, audit `guest_identity_linked` `source=account_session`, gọi revoke guest access của A |
| T4 | Có hai A cùng email | Gắn cái `created_at` sớm nhất |
| T5 | A chưa xác minh, hoặc không ACTIVE, hoặc đã gắn user khác | Bỏ qua A, `created` |
| T6 | Tài khoản Admin tạo, có A cùng email | Không gắn A, `created` |
| T7 | Không có A | `created` với `contact_email`, `display_name`, `email_verified_at` đúng; audit `primary_identity_created` |
| T8 | Repository ném `P2002` | Đọc lại primary, không ném lỗi |
| T9 | Repository ném lỗi khác | `ensureForSession` không ném; log không chứa email |
| T10 | Revoke guest access ném lỗi | Không ném, có log |

Kiểm repository với Postgres thật (chỉ phiên local, cần Postgres dev đã chạy migration IAM): hai lời gọi `ensurePrimaryForAccount` song song cho cùng user → đúng một primary, một audit; có A thì A được gắn, không sinh B. Viết spec live tạm, chỉ chạy khi `MEMORA_IAM_LIVE=1` (cách các spec live IAM trước đây đã làm), chạy xong thì xóa.

Hồi quy, các spec có sẵn phải pass không sửa: `refresh-token.service.spec.ts`, `refresh-session.store.spec.ts`, cùng toàn bộ `npm test`.

### 4.3 Kiểm tra

1. `npx tsc --noEmit -p apps/iam-service/tsconfig.app.json`.
2. `npx jest apps/iam-service --runInBand --no-coverage`.
3. `npm run verify -- --build`.
4. `node .claude/scripts/check-boundaries.cjs --all`.
5. `graphify update .`

### 4.4 Tài liệu (làm trên cùng nhánh)

- `docs/api/main-flow-api-checklist.md`: mục thay đổi theo ngày ghi hành vi mới của `GET /identities/me` và `POST /identities/link-account` (mục 2).
- `docs/plans/active/session-handoff.md` mục 4: thêm quyết định D1, D3, D5, D6.
- File phản hồi FE đang mở (`docs/plans/active/fe-handoff-open-*.md` mới nhất): báo FE bỏ bước OTP liên kết sau đăng ký; link-account sẽ trả 409 với khách đã đăng nhập.
- Cuối đợt: chuyển plan này sang `docs/plans/archive/`.

## 5. Chia việc giữa session remote và local

| Việc | Remote (cloud, nhánh trên GitHub) | Local (máy Kiệt) |
| --- | --- | --- |
| 4.1 code, 4.2 unit test, 4.3 bước 1–5, 4.4 tài liệu | Làm được | Làm được |
| Kiểm repository với Postgres thật | Không (không có DB) | Làm |
| Đếm dữ liệu server, release, kiểm sau release (mục 6) | Không (không có Tailscale, không có bí mật) | Làm, khi Kiệt cho phép trong lượt đó |

**Remote:** checkout `origin/dev`, tạo nhánh `fix/iam-primary-customer-identity`, `npm ci`, sinh Prisma client cho cả 4 service (`npm run prisma:iam:generate`, `prisma:commerce:generate`, `prisma:operations:generate`, `prisma:experience:generate`) để typecheck toàn repo chạy được, rồi làm 4.1–4.4. Push nhánh khi được cho phép, không merge.

**Local:** `npm run wt:new -- iamid fix/iam-primary-customer-identity -Base origin/dev`, hoặc fetch nhánh remote đã push. Chạy kiểm Postgres thật, rồi review và merge `dev` khi Kiệt bảo.

**Phối hợp:** nhánh `feat/iam-staff-password-only` (worktree `wt/wpa2`) sửa `google-auth.service.ts` ở `signInExisting`, `startGoogleLink` và thêm `assertNotStaff`. Plan này chỉ sửa constructor và `issueSession` của file đó, nên xung đột ít. Nhánh nào merge sau thì rebase lên `dev`.

Quy tắc chung: không commit, push, merge, chạy migration, seed hay deploy khi Kiệt chưa cho phép trong lượt đó. Không đọc `.env`. Không prettier cả thư mục. Commit theo Conventional Commits, scope `iam`, không thêm `Co-Authored-By`.

## 6. Server và release (local, cần Kiệt cho phép từng bước)

1. **Trước release, đếm chỉ đọc** bằng `server-scripts/owner-identity-fix/ro-query.sh`, chỉ in số lượng, không in email:
   - Số user CUSTOMER chưa có primary, theo `auth_provider` và theo tự đăng ký hay Admin tạo.
   - Trong số đó, bao nhiêu sẽ được gắn A (tự đăng ký, có identity vãng lai ACTIVE đã xác minh cùng email, chưa gắn), bao nhiêu sẽ tạo mới.
2. Sao lưu DB như mọi lần release.
3. Release theo quy trình thường lệ (merge `dev` vào `main` khi Kiệt bảo, `npm run verify -- --build` trên `main`, push, theo dõi CI, health, số thao tác Swagger). Số thao tác Swagger không đổi.
4. **Sau release:** báo FE và QA đăng xuất rồi đăng nhập lại. Kiểm bằng tài khoản Google thử: `GET /identities/me` có `primary`; `POST /orders` không còn 400. Đếm lại bước 1.

**Đảo ngược:**
- Code: revert commit.
- Identity đã gắn bởi luồng này: tìm qua `iam.security_audit_events` có `action = 'guest_identity_linked'` và `metadata->>'source' = 'account_session'`. Gỡ bằng cách đặt `user_id = NULL`, `is_primary_for_user = false`, `account_linked_at = NULL`. Đơn vẫn thuộc identity đó, chỉ không hiện trong tài khoản nữa.
- Identity tạo mới: để nguyên, vì đơn mới có thể đã trỏ tới.

## 7. Dữ liệu nghiệm thu (sau release)

Theo [mobile-acceptance-fixtures.md](mobile-acceptance-fixtures.md):
- Tạo Customer Google thử, đánh dấu `[QA-MOBILE]`. Kiểm có primary identity, đặt đơn tới `AWAITING_P1`.
- **Memory** cần đơn đã qua sản xuất, QC, P3 và bàn giao. Quyết định 08/12 là không thanh toán PayOS thật cho dữ liệu thử và không ghi thẳng DB. Vì vậy dữ liệu Memory để nghiệm thu **chưa tạo được** nếu không có quyết định mới: hoặc dùng một đơn thật đi hết luồng, hoặc cho phép seed riêng. Cần Kiệt chốt trước khi làm.

## 8. Nhật ký

| Ngày | Việc | Kết quả |
| --- | --- | --- |
| 09/12/2026 | Phân tích nguyên nhân, chốt hướng C và D1–D7, viết plan, sửa rule 23 | Đếm dữ liệu server chưa chạy (lệnh SSH bị chặn trong session phân tích) |
| 09/12/2026 | Làm 4.1 (code IAM), 4.2 (spec tạm T1–T10, chạy xong đã xóa), 4.3 bước 1–4, 4.4 (checklist API, session-handoff) trên worktree `wt/iamid` | Spec tạm 13/13 pass; `npm run verify -- --build` pass hết; boundaries 0 finding. Chưa chạy: kiểm Postgres thật (không có `MEMORA_IAM_LIVE`, không có Postgres local), `graphify update`, file phản hồi FE, chuyển plan sang archive. Chưa commit |
