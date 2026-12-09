# Đăng nhập Google trên Mobile: redirect về scheme riêng (`exp://`, `memora://`)

- Nguồn: Kiệt chốt trong chat ngày 09/12/2026, chọn cách 1. Mobile chỉ làm Android: lúc dev chạy Expo Go, khi phát hành thì build APK cài thẳng lên máy, không qua CH Play.
- Trạng thái: APPROVED.
- Nhánh: `feat/iam-mobile-redirect-uri`.

## Quyết định

| # | Chủ đề | Quyết định |
|---|---|---|
| M1 | Hợp đồng R50 | `POST /auth/google/mobile/start` nhận thêm trường tùy chọn `redirectUri`. IAM lưu giá trị này cùng lượt đăng nhập (TTL 600 giây). Đăng nhập xong, Gateway redirect về `{redirectUri}/{attemptId}?code=…`; thất bại thì redirect về `?error=…`. |
| M2 | Danh sách cho phép | Env `MOBILE_REDIRECT_URIS` trong `gateway.env`, các mục cách nhau bằng dấu phẩy. Mục kết thúc bằng `*` thì khớp theo tiền tố, còn lại phải khớp đúng nguyên chuỗi. Ví dụ `exp://*,memora://auth`. Không nhận các scheme `http`, `javascript`, `data`, `file`. Gửi `redirectUri` không có trong danh sách thì trả `400 MOBILE_REDIRECT_URI_NOT_ALLOWED`. |
| M3 | `exp://` trên production | Cho phép tới khi APK chạy ổn, sau đó xoá `exp://*` khỏi env. An toàn nhờ PKCE: có `code` mà không có `codeVerifier` thì không đổi được phiên đăng nhập. |
| M4 | Không gửi `redirectUri` | Dùng `MOBILE_APP_LINK_BASE_URL` (App Link https) như trước. Nếu env này cũng không có thì trả `400 MOBILE_REDIRECT_URI_REQUIRED`. Luồng Mobile được coi là bật khi Google OAuth đã bật và có ít nhất một trong hai env trên. |
| M5 | Bàn giao | Commit và merge vào `dev`. Release khi Kiệt yêu cầu. |

## Nhật ký

| Ngày | Phần | Kết quả |
|---|---|---|
| 09/12 | Kế hoạch | Đã chốt M1–M5. |
