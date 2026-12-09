# Template cho Digital Memory

## 1. Thông tin

- Nhánh dự kiến: `feat/memory-templates` (từ `origin/dev`)
- Domain / service: `memory` / Experience; IAM (quyền mới); Gateway
- Trạng thái plan: APPROVED (chốt với user 09/12/2026, trong chat)
- Migration: Experience (bảng template, cột trên thẻ), IAM (quyền mới)

## 2. Hiện trạng

- Không có danh mục template. Giao diện chỉ nằm trong `memory_contents.layout_json` (JSONB tự do, từng mục), BE lưu và trả nguyên.
- Production 09/12: 16 thẻ (10 `ACTIVE`, 6 `PENDING`), 20 mục (11 `TEXT`, 9 `IMAGE`); chỉ 2 mục có `layout_json` = `{"theme":"romantic"}`.
- `layoutJson` chỉ được Gateway kiểm là chuỗi; `JSON.parse` nằm ở repository Experience, chuỗi sai có thể thành 500.
- `POST .../media/initiate` nhận MIME bất kỳ; lúc lưu không kiểm loại file khớp `contentType` của mục. Không giới hạn số mục.

## 3. Quyết định đã chốt

| # | Quyết định |
|---|---|
| T1 | Danh mục template do Admin quản lý (bảng mới), khách chọn từ danh sách. |
| T2 | Template gắn ở cấp thẻ (`template_id`). `layout_json` từng mục giữ lại cho tuỳ chỉnh riêng mục. |
| T3 | Khách chọn hoặc đổi template trong trình soạn Memory, bất kỳ lúc nào; không ảnh hưởng giá hay đơn. |
| T4 | Template là bộ khung khởi đầu: khách vẫn thêm, sửa, xoá, sắp xếp mục tự do. |
| T5 | Đổi template chỉ đổi giao diện, **không** đụng nội dung. Bộ mục mẫu chỉ để FE điền sẵn khi thẻ còn trống; BE không tự tạo mục. |
| T6 | Template gồm: theme (màu, font, nền), bộ mục mẫu, ảnh xem trước. Không có nhạc nền. |
| T7 | Quyền mới `MEMORY_TEMPLATE_MANAGE`, chỉ ADMIN. |
| T8 | Tối đa 50 mục mỗi thẻ; `layout_json` tối đa 8 KB. |
| T9 | Xoá template đang có thẻ dùng thì chuyển `INACTIVE` (thẻ cũ vẫn hiển thị, khách mới không chọn được); chưa thẻ nào dùng thì xoá hẳn. |
| T10 | Sửa validate: `layoutJson` sai trả 400; kiểm MIME theo loại mục. |

## 4. Mô hình dữ liệu (Experience, schema `memory`)

**Bảng mới `memory_templates`**
- `id` uuid, `code` varchar(50) duy nhất (`^[A-Z0-9_]{2,50}$`, không đổi sau khi tạo), `name` varchar(100), `description` varchar(500) nullable.
- `status` `ACTIVE` | `INACTIVE` (CHECK), `sort_order` int ≥ 0.
- `theme_json` JSONB (mục 5), `sample_sections_json` JSONB (mục 5).
- `preview_asset_key` text nullable, `background_asset_key` text nullable.
- `created_by_user_id`, `updated_by_user_id`, `created_at`, `updated_at`.

**`memory_cards`** thêm `template_id` uuid nullable, FK tới `memory_templates` (cùng schema, cùng service). Thẻ cũ để null: FE dùng giao diện mặc định.

Không có seed template; Admin tự tạo trên portal.

## 5. Cấu trúc JSON

**`theme`** (BE validate, field lạ thì 400):
```json
{
  "primaryColor": "#B5546A",
  "backgroundColor": "#FFF6F7",
  "textColor": "#2B2B2B",
  "fontFamily": "Playfair Display",
  "frameStyle": "ROUNDED"
}
```
- Màu: `^#[0-9A-Fa-f]{6}$`, bắt buộc `primaryColor`, `backgroundColor`, `textColor`.
- `fontFamily`: chuỗi 1–64 ký tự; FE tự rơi về font mặc định nếu không hỗ trợ.
- `frameStyle`: `NONE` | `ROUNDED` | `POLAROID` | `ORNATE`, mặc định `NONE`.
- Ảnh nền: cột `background_asset_key`, trả `backgroundUrl` (presigned) trong response.

**`sampleSections`**: mảng 0–50 phần tử:
```json
{ "contentType": "TEXT", "title": "Câu chuyện của chúng mình", "placeholderText": "Viết lời nhắn...", "layoutJson": "{...}" }
```
- `contentType` thuộc `TEXT`, `IMAGE`, `AUDIO`, `VIDEO`; `title` ≤ 200; `placeholderText` ≤ 2000; `layoutJson` cùng luật mục 7. Không chứa `assetKey`.

## 6. API

| ID | Method / route | Quyền | Mô tả |
|---|---|---|---|
| MT-01 | `GET /admin/memory/templates?status=` | `MEMORY_TEMPLATE_MANAGE` | Danh sách mọi template, kèm `usageCount` (số thẻ đang dùng). |
| MT-02 | `GET /admin/memory/templates/{templateId}` | `MEMORY_TEMPLATE_MANAGE` | Chi tiết. |
| MT-03 | `POST /admin/memory/templates` | `MEMORY_TEMPLATE_MANAGE` | Tạo (`code`, `name`, `description?`, `sortOrder`, `theme`, `sampleSections`, `previewAssetKey?`, `backgroundAssetKey?`). Trùng code `409 MEMORY_TEMPLATE_CODE_EXISTS`. |
| MT-04 | `PATCH /admin/memory/templates/{templateId}` | `MEMORY_TEMPLATE_MANAGE` | Sửa các trường trên (trừ `code`) và `status`; gửi `expectedUpdatedAt`, lệch thì `409 MEMORY_TEMPLATE_STALE`. |
| MT-05 | `DELETE /admin/memory/templates/{templateId}` | `MEMORY_TEMPLATE_MANAGE` | Có thẻ dùng: chuyển `INACTIVE`, trả `{ result: "DEACTIVATED", usageCount }`. Không: xoá hẳn, trả `{ result: "DELETED" }`. |
| MT-06 | `POST /admin/memory/templates/media/initiate` | `MEMORY_TEMPLATE_MANAGE` | URL upload ảnh preview/nền (`image/jpeg`, `image/png`, `image/webp`, tối đa 10 MB), key `memory-templates/{random}/{file}`. |
| MT-07 | `GET /memory/templates` | `MEMORY_MANAGE_OWN` | Template `ACTIVE` theo `sortOrder`: `id`, `code`, `name`, `description`, `theme`, `sampleSections`, `previewUrl`, `backgroundUrl`. |
| MT-08 | `PUT /memory/cards/{cardId}/template` `{ templateId: string \| null }` | `MEMORY_MANAGE_OWN` | Chủ thẻ chọn/đổi/bỏ template. Không đụng `memory_contents`. |

Lỗi MT-08:
- Không phải chủ thẻ hoặc không thấy thẻ: giữ mã hiện có của route nội dung (404/403).
- Thẻ `DELETED`, `ERASED`, `DISABLED`: `409 MEMORY_CARD_NOT_EDITABLE`.
- Template không tồn tại hoặc `INACTIVE`: `404 MEMORY_TEMPLATE_NOT_FOUND`. Gửi lại đúng template hiện tại của thẻ (kể cả đã `INACTIVE`) thì thành công, không đổi gì.
- Cùng điều kiện đủ điều kiện nhẫn/P1 như sửa nội dung.

**Đường đọc trả template:** `GetCardDetail`, `ListMyCards` (cả `includeShared`), `ListCardContents`, `GetMemoryBySession` (người nhận trên web), `ListSharedCardContents` và đường đọc AR nếu trả nội dung thẻ, thêm `template { id, code, name, theme, backgroundUrl } | null`. Template là tham chiếu sống: Admin sửa thì mọi thẻ đang dùng đổi theo. Template `INACTIVE` vẫn trả cho thẻ đang dùng.

**Data rights:** export dữ liệu Memory thêm `templateCode`; `ERASED` gỡ `template_id`.

## 7. Sửa validate nội dung (route hiện có)

- `layoutJson` (mục nội dung và `sampleSections`): phải parse được và là JSON object, tối đa 8 KB (byte UTF-8). Kiểm ở Gateway (DTO) và kiểm lại ở Experience trước khi ghi. Sai: `400 MEMORY_LAYOUT_INVALID`.
- `PUT /memory/cards/{cardId}/contents`: quá 50 mục thì `400 MEMORY_CONTENT_LIMIT_EXCEEDED`.
- `POST .../media/initiate`: MIME trong danh sách cho phép, sai thì `400 MEMORY_MEDIA_TYPE_NOT_ALLOWED`:
  - Ảnh: `image/jpeg`, `image/png`, `image/webp`, `image/heic`.
  - Âm thanh: `audio/mpeg`, `audio/mp4`, `audio/aac`, `audio/wav`.
  - Video: `video/mp4`, `video/quicktime`.
  - URL ký kèm `Content-Type` để storage ép đúng loại khi upload.
- Lúc lưu nội dung: với mục có `assetKey` **mới hoặc đổi** so với bản đang lưu, đọc `Content-Type` của object; nhóm (`image/`, `audio/`, `video/`) phải khớp `contentType` của mục, sai thì `400 MEMORY_MEDIA_TYPE_MISMATCH`. Mục cũ không kiểm lại, để không chặn dữ liệu đã có.

## 8. IAM

- Migration IAM mới thêm `MEMORY_TEMPLATE_MANAGE`, gán ADMIN (theo mẫu `20261209150000_iam_rbac_v1_5_system_settings`); cập nhật `libs/contracts/src/iam/permissions.ts` và `docs/architecture/iam-permission-matrix.md`.
- Token cũ của Admin cần đăng nhập lại để có quyền mới.

## 9. Thứ tự làm

1. Experience migration + Prisma + domain template (validate theme/sections).
2. IAM migration quyền + contracts.
3. Proto/contracts (RPC template admin, `ListActiveTemplates`, `SetCardTemplate`, field `template` trên các response đọc; chỉ thêm field mới).
4. Gateway: admin controller MT-01..06, customer MT-07..08, DTO + Swagger.
5. Validate nội dung mục 7.
6. Test, `npm run verify -- --build`.

## 10. Test

- [x] Tạo/sửa/xoá template: code trùng, theme sai màu, field lạ, quá 50 mục mẫu, `layoutJson` sai, stale `expectedUpdatedAt`.
- [x] Xoá template đang dùng chuyển `INACTIVE`; chưa dùng thì xoá hẳn.
- [ ] Customer list chỉ thấy `ACTIVE`; không có quyền Admin thì 403 ở route admin.
- [x] MT-08: chủ thẻ đổi template không đổi `memory_contents` và revision nội dung; người khác 404/403; template `INACTIVE` bị chặn trừ khi là template hiện tại; thẻ `ERASED` bị chặn.
- [ ] Đường đọc (chủ thẻ, người nhận web, người nhận đã claim) trả `template`.
- [x] Nội dung: 51 mục 400; `layoutJson` không phải object hoặc > 8 KB 400 (không 500); MIME ngoài danh sách 400; mục `IMAGE` trỏ file video 400; mục cũ giữ nguyên `assetKey` không bị kiểm lại.

## 11. Ngoài phạm vi

- Nhạc nền template, template theo bộ sưu tập nhẫn, giá theo template.
- Đổi template tự thay nội dung (đã chốt T5).
- Seed template mẫu.

## 12. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Triển khai MT-01..MT-08, validate mục 7, quyền IAM mục 8 (nhánh `feat/memory-templates`, chưa commit) | `npm run verify -- --build` PASS hết (typecheck, lint, jest 375 pass, proto, boundaries, guardrails, boot 364 operations, build). Chưa chạy migration trên DB nào; chưa E2E. Mục test 3 (403 route admin, customer list chỉ ACTIVE) và 5 (người nhận đã claim) mới có unit test một phần | Migration `20261210120000_memory_templates` (Experience), `20261210130000_iam_rbac_v1_6_memory_templates` (IAM) |
