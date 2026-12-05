# Plan nhóm C (phần Kiệt) · backlog 1.3, 2.3, 2.9

- Nguồn: [fe-review-be-backlog.md](../../api/fe-review-be-backlog.md), quyết định đã chốt 04/12/2026 trong [main-flow-api-checklist.md](../../api/main-flow-api-checklist.md).
- Plan status: **APPROVED (user 2026-12-04)**. Quyết định ghi ở từng mục, dòng "Đã duyệt".
- Hệ thống một Store. C1 cần **một migration nhỏ** (cột `wave_style`); C2, C3 không migration.

## C1 · Backlog 1.3: SoundWave dùng chung file, mỗi nhẫn chọn đoạn 3 giây và kiểu sóng riêng

**Quyết định đã chốt:** hai nhẫn SHARED dùng chung file âm thanh, nhưng mỗi nhẫn có đoạn 3 giây, kiểu sóng và artwork riêng theo Ring Item Version (MF01 mục SHARED, MF01-BR19).

**Hiện trạng code (đã đọc):**
- Bảng `personalization.personalization_placements` lưu **theo `ring_item_version_id`** và đã có `segment_start_ms`, `segment_end_ms`, `vector_asset_key`, `placement_hash`. Không cần migration.
- Nhưng đoạn 3 giây đang lưu ở **metadata của nguồn** (`personalization_sources.metadata_json.segmentStartMs`, PERSO-010 lúc tải lên, PERSO-035 resegment), và wavecode (file SVG theo kiểu sóng) cũng sinh **theo nguồn** (PERSO-032/033/034).
- PERSO-016 với SOUNDWAVE từ chối nếu `segmentStartMs` khác đoạn của nguồn (`SEGMENT_MISMATCH`, `placement-support.ts`).

**Đề xuất:**
1. Đoạn của **nhẫn** là `personalization_placements.segment_start_ms`. Đoạn trong metadata nguồn chỉ còn là **đoạn mặc định** khi nhẫn chưa chọn.
2. PERSO-016 (PUT placement) với SOUNDWAVE nhận `segmentStartMs` riêng, kiểm `0 ≤ start` và `start + 3000 ≤ durationMs`; bỏ `SEGMENT_MISMATCH`.
3. Wavecode theo nhẫn: gọi worker render đoạn của nhẫn (cùng hợp đồng worker hiện có, truyền `segmentStartMs` của nhẫn), lưu khoá file vào `personalization_placements.vector_asset_key`. Kiểu sóng của nhẫn lưu trong khoá file hoặc metadata của placement (xem "Cần duyệt").
4. PERSO-018 khách duyệt và hash placement đã gồm `segmentStartMs` (`placement-hash.ts`), nên duyệt vẫn đúng theo từng nhẫn.
5. PERSO-035 (resegment cấp nguồn) giữ cho trường hợp một nhẫn; với SHARED, FE dùng PERSO-016 cho từng nhẫn. Swagger ghi rõ.
6. Gói sản xuất (backlog 1.6, Duy) lấy asset khắc từ placement của từng nhẫn thay vì từ nguồn.

**Đã duyệt 2026-12-04:** (a) thêm cột `wave_style` (VARCHAR, nullable) vào `personalization.personalization_placements` bằng migration Operations, kiểu sóng nằm trong `placement_hash`; (b) giữ PERSO-035 làm đoạn mặc định của nguồn, SHARED chọn đoạn từng nhẫn qua PERSO-016. Migration chỉ chạy lên server khi được cho phép riêng.

**Đã làm 2026-12-05:** migration `20261205090000_personalization_placement_wave_style` thêm cột `personalization_placements.wave_style VARCHAR(20) NULL` (đã áp lên DB server 05/12 sau khi được cho phép). PERSO-016/017 với SOUNDWAVE nhận thêm `segmentStartMs` (mặc định = đoạn của nguồn) và `waveStyle` (mặc định = kiểu đã duyệt/hiện tại của nguồn); sai khoảng thì `SEGMENT_OUT_OF_RANGE`, sai kiểu thì `INVALID_WAVECODE_STYLE` (PERSO-016 trả 422 `PLACEMENT_INVALID:<mã>`, PERSO-017 trả mã trong `violations`). Bỏ `SEGMENT_MISMATCH`. Artwork: nếu (đoạn, kiểu) của nhẫn trùng nguồn thì dùng lại khoá vector của nguồn (không gọi worker); khác thì gọi worker `POST /v1/soundwave/process` (hợp đồng hiện có, không cần sửa worker) với audio dùng chung, đoạn và kiểu của nhẫn, `outputPrefix` = `personalization/soundwave/{orderId}/rings/{ringItemVersionId}/`; khoá lưu vào `vector_asset_key`. Khoá đoạn/kiểu của nguồn (`WAVECODE_STYLE_LOCKED`) chỉ áp cho nguồn, không chặn kiểu riêng của nhẫn vì file của nhẫn nằm ở prefix riêng. `placement_hash` thêm `waveStyle` (chỉ khi có giá trị nên hash cũ giữ nguyên); nhẫn có artwork riêng được PERSO-018 duyệt mà không cần nguồn chấp nhận kiểu. PERSO-015/016 trả `segmentStartMs`, `segmentEndMs`, `waveStyle`. PERSO-035 ghi rõ chỉ đặt đoạn mặc định của nguồn. Lỗi mới: 503 `PROCESSING_WORKER_UNAVAILABLE`, 409 `RING_WAVECODE_FAILED`. Chưa làm: kiểm tra wavecode không trùng (uniqueness theo levels) cho file riêng của nhẫn; dọn file cũ của nhẫn khi đổi lại về nguồn. Chưa chạy worker thật, Postgres, E2E.

**Đã cân nhắc:**
- (a) Kiểu sóng theo nhẫn lưu ở đâu: **đề xuất** thêm vào `placement_hash`/metadata placement qua cột có sẵn `mapping_version` hoặc mã hoá trong `vector_asset_key` (không migration). Nếu muốn cột riêng `wave_style` thì cần migration nhỏ.
- (b) Có giữ PERSO-035 hay bỏ hẳn, dồn mọi chọn đoạn về PERSO-016.

## C2 · Backlog 2.3: Danh tính guest gắn với email đã xác minh

**Quyết định đã chốt:** guest OTP lại đúng email đã dùng khi đặt thì xem lại được đơn All-NONE cũ trên thiết bị khác; không tự gộp vào tài khoản (MF01-BR07).

**Hiện trạng code (đã đọc):** `apps/iam-service/src/application/users/guest-identity.service.ts`, `finishChallenge` luôn tạo **danh tính mới** (`randomUUID()`) cho mỗi lần OTP. Đơn gắn `owner_customer_identity_id`, nên lần OTP sau là danh tính khác và không thấy đơn cũ. `iam.customer_identities.contact_email` chỉ có index, không unique.

**Đề xuất:**
1. Khi OTP đúng, tìm danh tính guest đã xác minh có cùng `contact_email` (so chữ thường), `user_id IS NULL`, `email_verified_at IS NOT NULL`. Có thì **dùng lại**; không có thì tạo mới như hiện tại.
2. Nếu có nhiều danh tính guest cũ trùng email (dữ liệu trước khi sửa): dùng **bản tạo sớm nhất** làm danh tính chuẩn. Đơn của các bản trùng khác không tự hiện (xem "Cần duyệt").
3. **Không** dùng danh tính đã liên kết tài khoản (`user_id` khác NULL): guest OTP không bao giờ mở được dữ liệu của tài khoản đã đăng ký.
4. Chống đoán và giới hạn tần suất OTP giữ nguyên. Thêm test: OTP lần 2 cùng email ra cùng `customerIdentityId`; email khác ra danh tính khác; email của danh tính đã liên kết tài khoản không được dùng lại.
5. Review bảo mật bằng skill `auth-change-review` trước khi merge.

**Đã duyệt 2026-12-04:** dùng danh tính guest tạo sớm nhất cùng email; không viết script gộp.

**Đã làm 2026-12-04:** `finishChallenge` tra danh tính guest đã xác minh cùng email (`contact_email` là CITEXT nên không phân biệt hoa thường), `user_id IS NULL`, `email_verified_at` có giá trị, `status = ACTIVE`, lấy bản tạo sớm nhất (`created_at, id`) để dùng lại; không có thì tạo mới. Thêm `findEarliestVerifiedGuestByEmail` (repository và service) và `guest-identity.service.spec.ts`. Hai lần OTP đầu tiên đồng thời vẫn có thể tạo hai danh tính (không thêm ràng buộc DB), lần sau bản sớm nhất được chọn.

**Đã cân nhắc:**
- (a) Dữ liệu guest trùng email đã có trên server: chấp nhận "chỉ thấy đơn của danh tính sớm nhất" (đề xuất, vì hiện production gần như chưa có đơn guest), hay viết script gộp đơn (đụng dữ liệu Commerce).

## C3 · Backlog 2.9: API đọc phiên bản chính sách đang hiệu lực

**Quyết định đã chốt:** BE có API đọc policy version đang hiệu lực; gửi version cũ thì 409.

**Hiện trạng code (đã đọc):**
- Consent (PERSO-001): version hiệu lực lấy từ env `OPERATIONS_CONSENT_POLICY_VERSION`; gửi khác thì 412 `POLICY_VERSION_MISMATCH` (Gateway trả 409). FE hiện phải tự biết version.
- Thông báo trước P1 (ORDER-001, `preP1Acknowledgement.noticeVersion`): Commerce **không kiểm** version, chỉ lưu.

**Đề xuất:**
1. Route công khai `GET /api/v1/personalization/policies/current` (Gateway → Operations), trả `{ consentPolicyVersion, privacyNoticeVersion, effectiveFrom? }`. Không cần đăng nhập vì đây là thông tin công khai cho trang checkout.
2. Thêm env `OPERATIONS_PRIVACY_NOTICE_VERSION` cạnh `OPERATIONS_CONSENT_POLICY_VERSION` (một nơi quản lý hai version).
3. ORDER-001 kiểm `noticeVersion` bằng version hiện hành (Commerce đọc qua RPC Operations hoặc env riêng `COMMERCE_PRIVACY_NOTICE_VERSION`); sai thì 409 `NOTICE_VERSION_MISMATCH`. Phần này là code Commerce của Duy, cần báo Duy.
4. **Nội dung** chính sách (văn bản) không lưu ở BE: FE giữ văn bản theo version (hoặc trang tĩnh), BE chỉ trả version.

**Đã duyệt 2026-12-04:** thêm `GET /api/v1/personalization/policies/current` (công khai) trả hai version từ env Operations; văn bản FE giữ; ORDER-001 kiểm `noticeVersion` bằng env `COMMERCE_PRIVACY_NOTICE_VERSION` (phần Commerce báo Duy).

**Đã làm 2026-12-05:** route công khai `GET /api/v1/personalization/policies/current` (Gateway -> `PolicyService.GetCurrentPolicies` của Operations), trả `{ consentPolicyVersion, privacyNoticeVersion }`, có `Cache-Control: public, max-age=300`. Thêm env `OPERATIONS_PRIVACY_NOTICE_VERSION` (bắt buộc ngoài development như `OPERATIONS_CONSENT_POLICY_VERSION`; đã thêm vào `.env.example`, `deploy/secrets/operations.env.example`, `ci.yml` smoke; server cần đặt biến này trước lần deploy `main` kế tiếp). Chưa làm kiểm tra `noticeVersion` ở Commerce ORDER-001 (env `COMMERCE_PRIVACY_NOTICE_VERSION`): phần này để Duy.

**Đã cân nhắc:**
- (a) Văn bản chính sách để FE giữ (đề xuất) hay BE lưu và trả nội dung.
- (b) ORDER-001 kiểm `noticeVersion` qua RPC Operations (một nguồn duy nhất, thêm phụ thuộc) hay env riêng trong Commerce (đơn giản, phải nhớ đổi cả hai nơi). Đề xuất: env riêng.

## Thứ tự làm sau khi duyệt

1. C2 (nhỏ, chỉ IAM, cần review bảo mật).
2. C3 (route mới nhỏ + env; phần Commerce báo Duy).
3. C1 (lớn nhất, sau khi 1.1/1.2/1.4 đã merge vì cùng module placement).
