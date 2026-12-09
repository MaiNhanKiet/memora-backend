# Người nhận ký ức gắn thẻ vào tài khoản trên app

## 1. Metadata

- Quyết định: Kiệt chốt bằng câu hỏi ngày 09/12/2026. Plan status: APPROVED.
- Service: Experience (memory grants), IAM (đọc email đã xác minh), Gateway.

## 2. Luồng đã chốt

1. Email mời mở **trang web** kèm mã lời mời (`invitationToken`). Trang cho chọn:
   - **Tiếp tục trên web:** luồng hiện tại (OTP email → phiên xem → nhập PIN). Không đổi.
   - **Mở bằng app:** deep link `memora://memory/invitations/{invitationToken}`.
2. App: chưa đăng nhập thì mở màn đăng ký với email điền sẵn, khoá đúng email được mời (mật khẩu, xác nhận mật khẩu) → `POST /auth/register` → OTP → có phiên. Đã có tài khoản thì đăng nhập.
3. App gọi `POST /memory/invitations/claim { invitationToken }` (đã đăng nhập). BE gắn lời mời vào tài khoản; thẻ hiện trong danh sách thẻ của tài khoản.
4. Mỗi lần xem trên app vẫn phải nhập PIN. Chủ thẻ thu hồi quyền thì thẻ biến mất khỏi tài khoản.

## 3. Quy tắc

- Chỉ gắn khi email đã xác minh của tài khoản **trùng** `grantee_email` của lời mời; khác thì 403 `INVITATION_EMAIL_MISMATCH`.
- Lời mời phải còn hiệu lực (chưa thu hồi, chưa hết hạn); không thì 409/410 theo mã sẵn có.
- Gọi lại với cùng tài khoản trả kết quả cũ; lời mời đã gắn tài khoản khác thì 409 `INVITATION_ALREADY_CLAIMED`.
- Ghi `access_grants.grantee_user_id`, `linked_to_account_at`, `accepted_at` (nếu chưa có), chuyển `status` sang `ACTIVE` (trạng thái "đã nhận" sẵn có; DB không có `ACCEPTED`). Cột đã có, không migration.
- Không đổi API đăng ký. Chủ thẻ không tự claim được thẻ của chính mình.

## 4. Việc BE

- Experience: use case claim; đọc email đã xác minh của user qua IAM (port sẵn có cho Memory OTP); idempotent.
- Danh sách thẻ của tài khoản gồm thẻ được chia sẻ đã gắn (kiểm lại hành vi hiện có của `grantee_user_id`), có cờ phân biệt thẻ của mình và thẻ được chia sẻ.
- Xem thẻ được chia sẻ trên app bằng PIN qua phiên đăng nhập (không cần OTP email lần nữa); thu hồi thì mất quyền ngay.
- Gateway: route claim (CUSTOMER), Swagger, mã lỗi.

## 5. Ngoài BE

- Web: trang lời mời có hai nút; nút app mở `memora://memory/invitations/{token}`.
- Mobile: xử lý deep link, màn đăng ký khoá email, gọi claim sau khi có phiên.

## 6. Kết quả (09/12)

- `POST /memory/invitations/claim`, `POST /memory/shared-cards/{cardId}/unlock { pin }`, `GET /memory/shared-cards/{cardId}/contents` (header `X-Memory-Unlock`), `GET /memory/cards?includeShared=true` (mỗi thẻ có `accessRole` OWNER | SHARED). Quyền `MEMORY_MANAGE_OWN`.
- Mã mới: 403 `INVITATION_EMAIL_MISMATCH`, 403 `INVITATION_OWNER_CANNOT_CLAIM`, 409 `INVITATION_ALREADY_CLAIMED`, 403 `MEMORY_UNLOCK_REQUIRED`, 404 `MEMORY_SHARED_CARD_NOT_FOUND`.
- Lời mời đã nhận trên web (ACTIVE, chưa gắn tài khoản) vẫn claim được dù quá hạn lời mời; lời mời PENDING phải còn hạn.
