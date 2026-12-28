# Memory kit templates (phương án B) API plan

## 1. Metadata

- Branch: `feat/memory-kit-templates`
- Domain: `memory`
- Service: `experience-service` (Gateway: `apps/api-gateway/src/modules/memory/`)
- Feature: lưu template version, cờ chữ ký và kiểm độ dài field theo MEMORA Digital Memory Kit
- Plan status: RELEASED (APPROVED by Kiệt 2026-12-10: MK-01…MK-06 theo đề xuất D1–D3)
- Updated: 2026-12-10

## 2. Scope and references

- **Bối cảnh.** Kit (`MEMORA_Digital_Memory_Kit`, manifest `schemaVersion 1`) có 15 template poster 3:4. Layers, mask, font, field box nằm trong app (`registry.generated.ts`), backend không giữ. README kit mục 6 yêu cầu persist: `templateId`, `templateVersion`, giá trị theo field id, ảnh + crop theo slot, signature visibility.
- **Phương án A đã làm (10/12):** 15 dòng `memory.memory_templates` (`code` = id kit viết hoa), 6 `ACTIVE`, 9 `INACTIVE`; sampleSections mang quy ước `layoutJson` `{"slot": id}` / `{"field": id, "maxLength": n}`. Chi tiết: `server-scripts/memory-kit-templates/README.md` (ngoài repo).
- **In scope (B):**
  - thêm `kit_template_id`, `template_version` vào template;
  - ghim `template_version` và `signature_visible` trên thẻ;
  - trả các giá trị này ở API đọc;
  - kiểm độ dài field text theo template đã chọn.
- **Out of scope:**
  - render poster ở backend;
  - lưu layers/mask/font;
  - đổi lifecycle Memory hay activation sau handover;
  - đổi API AR/PIN/grant;
  - kiểm quyền gói FP/SW cho chữ ký: Memory chỉ có ở nhẫn FP/SW, nên thẻ nào cũng đủ điều kiện.
- **Read:**
  - `proto/experience/v1/memory.proto`: `MemoryTemplateItem`, `MemoryTemplateOption`, `MemoryCardTemplate`, `SetCardTemplateRequest`;
  - `apps/experience-service/src/modules/memory/templates/**`, `cards/**`, `contents/**`;
  - `apps/api-gateway/src/modules/memory/templates/**`;
  - `docs/plans/archive/memory-templates.md` (MT-01…MT-08);
  - `apps/experience-service/prisma/schema.prisma`.
- **Not found:** không có.

## 3. API inventory

| API ID | Method | Endpoint | Flow | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- | --- |
| MK-01 | — | Migration Experience | MF04 | — | — | APPROVED |
| MK-02 | GET | `/api/v1/memory/templates` | MF04 | `MEMORY_MANAGE_OWN` | `ListActiveTemplates` (thêm field) | APPROVED |
| MK-03 | PUT | `/api/v1/memory/cards/{cardId}/template` | MF04 | `MEMORY_MANAGE_OWN` | `SetCardTemplate` (thêm field) | APPROVED |
| MK-04 | GET | `/api/v1/memory/cards`, `/memory/cards/{cardId}`, đường đọc thẻ được chia sẻ | MF04 | không đổi | `ListMyCards`, `GetCardDetail`, … (thêm field) | APPROVED |
| MK-05 | PUT | `/api/v1/memory/cards/{cardId}/contents` | MF04 | không đổi | `UpdateCardContents` (thêm luật) | APPROVED |
| MK-06 | POST/PATCH | `/api/v1/admin/memory/templates[/{id}]` | MF04 | không đổi | `CreateMemoryTemplate` / `UpdateMemoryTemplate` (thêm field) | APPROVED |

Mọi thay đổi proto đều là thêm field (additive), không đổi số field cũ.

## 4. Dependencies and order

1. MK-01: các API còn lại cần cột mới.
2. MK-06: admin đặt được `kitTemplateId` và `templateVersion`. Có backfill trong migration cho 15 template của A.
3. MK-02: app đọc `kitTemplateId` và `templateVersion`.
4. MK-03: ghim version và cờ chữ ký trên thẻ.
5. MK-04: đọc lại version và cờ.
6. MK-05: kiểm độ dài theo template đã ghim.

## 5. API checklists

### MK-01: Migration Experience

- **`memory.memory_templates`:**
  - `kit_template_id varchar(64) NULL`, unique khi khác NULL, dạng `^[a-z0-9-]{2,64}$`;
  - `template_version integer NOT NULL DEFAULT 1`, CHECK `>= 1`.
- **`memory.memory_cards`:**
  - `template_version integer NULL`: NULL khi chưa chọn template;
  - `signature_visible boolean NOT NULL DEFAULT false`.
- **Backfill:**
  - template có `preview_asset_key LIKE 'memory-templates/kit-v1-%'`: `kit_template_id` = phần id lấy từ key, `template_version` = 1;
  - thẻ đang có `template_id`: `template_version` = version hiện tại của template.
- Additive, không khoá bảng lâu (vài chục dòng). Rollback tiến: xoá cột bằng migration mới, nếu cần.

### MK-02: GET `/memory/templates`

- **Response:** mỗi item thêm `kitTemplateId?: string` và `templateVersion: number`.
- **Purpose:** app tra registry kit bằng `kitTemplateId`, không phải đổi `code` thủ công nữa.

### MK-03: PUT `/memory/cards/{cardId}/template`

- **Body:**
  - `templateId: string | null` (như cũ);
  - thêm `templateVersion?: number`: version app đang có;
  - thêm `signatureVisible?: boolean`.
- **Rules:**
  - chọn template: thẻ ghim `template_version` = version hiện tại của template;
  - nếu client gửi `templateVersion` khác version hiện tại: `409 MEMORY_TEMPLATE_VERSION_CHANGED`, không ghi gì;
  - `templateId: null` thì xoá `template_version`;
  - không gửi `signatureVisible` thì giữ cờ hiện tại;
  - không đụng `memory_contents` (như MT-08).
- **Response:** `template` thêm `kitTemplateId` và `templateVersion` (version đã ghim); thêm `signatureVisible`.
- **Errors:** như MT-08, thêm 409 ở trên.

### MK-04: Đường đọc thẻ

- `MemoryCardTemplate` thêm `kitTemplateId?` và `templateVersion`, là **version ghim trên thẻ**, không phải version mới nhất của template.
- `MemoryCardTemplate` thêm `signatureVisible` (cài đặt của thẻ). Đặt ở đây thay vì từng response, vì mọi đường đọc vẽ artwork đều trả `template`. Thẻ chưa có template thì không có artwork. `SetCardTemplateResponse` vẫn có `signatureVisible` riêng.
- Áp dụng cho danh sách thẻ của chủ, chi tiết thẻ, và đường đọc của người được chia sẻ (grant / shared-cards).

### MK-05: PUT `/memory/cards/{cardId}/contents`

- **Luật mới:** chỉ áp dụng khi thẻ có template, và section của template có `layoutJson.field` cùng `maxLength`.
  - Item `TEXT` có `layoutJson.field` trùng field đó: `textContent` chuẩn hoá NFC, độ dài theo code point không vượt `maxLength`.
  - Vượt thì `400 MEMORY_FIELD_TOO_LONG:<field>`, không ghi gì.
- Field lạ (không có trong template, ví dụ còn lại sau khi đổi template) được giữ, không kiểm.
- Backend không cắt chuỗi.

### MK-06: Admin template

- Create/patch nhận thêm `kitTemplateId?` (dạng như MK-01, unique) và `templateVersion?` (số nguyên ≥ 1).
- Patch chỉ được tăng version, không được giảm.
- Item admin trả thêm hai field này.
- **Errors:**
  - `409 MEMORY_TEMPLATE_KIT_ID_EXISTS`;
  - `400 MEMORY_TEMPLATE_INVALID` khi version giảm hoặc sai dạng.

Mỗi API dùng chung checklist implement:

- [ ] Method, path, request, response, permission đã được duyệt
- [ ] Không trùng route, RPC, DTO, migration
- [ ] Experience giữ luật và quyền sở hữu thẻ
- [ ] DTO Gateway, Swagger và map lỗi khớp contract
- [ ] Ghi kết quả kiểm tra PASS/FAIL/NOT RUN

### MK-SIG · Ảnh chữ ký FP/SW cho poster (Kiệt duyệt 2026-12-11: "làm luôn rồi release")

- **Vì sao:** FE tích hợp kit thì thấy API đọc Memory chỉ trả `signatureVisible`, không có ảnh khắc đã xử lý. `arTarget` là ảnh xám dùng để quét AR, không dùng làm chữ ký được.
- **Operations:** thêm `ArTargetService.GetSignatureArtworkUrl(ringItemId)`.
  - Lấy phiên bản thiết kế đã khoá của nhẫn (`design_lock_items` thuộc design lock đang `ACTIVE`), rồi `personalization_placements.vector_asset_key` của phiên bản đó.
  - Ký URL đọc file SVG, sống 900 giây.
  - Chỉ nhận file `.svg` nằm dưới `personalization/fingerprint/` hoặc `personalization/soundwave/`.
  - Không có phiên bản đã khoá thì trả NOT_FOUND; kho lưu trữ lỗi thì trả UNAVAILABLE.
- **Experience:** trong `MemoryCardTemplate` thêm `signatureArtwork { svgUrl, kind, expiresAt }`.
  - Chỉ có khi đọc **một thẻ** (`forCard`): chi tiết thẻ, nội dung thẻ, màn xem thẻ được chia sẻ. Danh sách thẻ không có.
  - Lỗi hoặc chưa có thiết kế khoá thì không trả trường này.
  - Không bao giờ trả ảnh vân tay hay audio gốc.

## 6. Acceptance criteria and test cases

- [ ] MK-01: migration chạy trên DB tạm (bản restore) rồi DB thật. 15 template kit có `kit_template_id` đúng, `template_version` = 1.
- [ ] MK-02: item có `kitTemplateId` và `templateVersion`. Template ngoài kit không có `kitTemplateId`.
- [ ] MK-03:
  - chọn template: thẻ ghim version;
  - gửi version cũ: 409;
  - `signatureVisible` bật/tắt và giữ nguyên khi không gửi;
  - `templateId: null` xoá version;
  - thẻ của người khác: 404/403 như cũ.
- [ ] MK-04: sau khi admin tăng version, thẻ đã chọn vẫn trả version cũ. Chọn lại thì nhận version mới.
- [ ] MK-05: lời nhắn 200 ký tự tiếng Việt (NFC) qua; 201 ký tự: 400; field lạ được giữ; thẻ chưa có template không bị kiểm.
- [ ] MK-06: tạo template với `kitTemplateId` trùng: 409; giảm version: 400.

## 7. Pending decisions

- [x] D1: CHỐT: cờ chữ ký nằm trong body MK-03.
- [x] D2: CHỐT: thẻ giữ version đã ghim tới khi khách chọn lại.
- [x] D3: CHỐT: chỉ kiểm độ dài field thuộc template, giữ field lạ.
- [ ] D4: font và license asset của kit chưa được xác minh (README kit mục 7). Việc này thuộc FE/Product, BE không chặn.

## 8. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-10 | Phương án A | DONE | 15 template trong `memory.memory_templates` (6 ACTIVE), 15 thumbnail trong bucket `memora-memory`. Sao lưu `memora-20261210-pre-memory-kit-templates.dump`. |
| 2026-12-10 | MK-01…MK-06 | RELEASED | Commit `efbe5fce`, dev `825a9f1c`, main `a06fcfb0` (CI pass, `/health/ready` 200, Swagger production có các field mới). Migration `20261211130000_memory_kit_template_version` chạy thử trên `memora_migtest` rồi chạy trên DB thật (sao lưu `memora-20261210-pre-memory-kit-b-release.dump`); 15 template có `kit_template_id`. Portal admin thêm ô `kitTemplateId`/`templateVersion` (chưa commit trong repo portal). Chưa gọi thử API bằng tài khoản khách thật. |
| 2026-12-11 | MK-SIG | IMPLEMENTED | `npm run verify -- --build` pass hết (954 test). Test mới: use case Operations (ký URL, NOT_FOUND, UNAVAILABLE, chỉ nhận key hợp lệ); reader Experience (một thẻ có artwork, danh sách không có). |
