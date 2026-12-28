# Catalog gemstone layout (CAT-LAYOUT) API plan

## 1. Metadata

- Branch: `feat/catalog-gemstone-layout`
- Domain: `catalog`
- Service: `commerce-service` (Gateway `apps/api-gateway/src/modules/catalog/`)
- Feature: khai báo nhóm đá và slot cho template, đọc layout và danh sách đá ở mọi trạng thái, lỗi kho ảnh trả 503
- Plan status: APPROVED (Kiệt, 2026-12-10: "chốt các quyết định rồi làm 1 lần luôn", theo D1–D4 dưới đây)
- Updated: 2026-12-10

## 2. Scope and references

- Nguồn: đề xuất FE `docs/plans/active/product-setup-portal-handoff.md`, mục 01, 02 và 09, cùng phần đối chiếu code ngày 10/12.
- **In scope:**
  - **01:** `PUT /admin/catalog/templates/{id}/gemstone-layout`;
  - **02:** `GET /admin/catalog/templates/{id}/gemstone-layout`. Lệnh `PUT /admin/catalog/compatibilities` đã chạy được với template nháp; thêm kiểm nhóm đá thuộc đúng template của variant;
  - **09 (phần còn lại):** lỗi kho lưu trữ khác 404 trả `503 STORAGE_UNREACHABLE`. Phần endpoint nội bộ đã release trong `c7ae0e13`.
- **Out of scope:**
  - gợi ý layout mới từ GLB. Response GLB đã trả `nodeNames`, FE tự lọc `GEM_SLOT_*`;
  - các mục 03–08 và 10–13 của đề xuất FE.

## 3. Decisions

- **D1 · Payload theo DB.**
  - Nhóm: `code` (`A-Z0-9_`, 2–60, duy nhất trong template), `name?` (≤ 120 ký tự), `isRequired` (mặc định false), `sequenceNo?` (mặc định theo vị trí).
  - Slot: `slotIndex?` (mặc định theo vị trí, duy nhất trong nhóm), `code?`, `glbNodeName?`.
  - `selection_mode` luôn là `INDEPENDENT`, giá trị duy nhất code đang dùng. Không có `slotType`, vì DB không có cột này.
  - Tối đa 20 nhóm và 50 slot.
- **D2 · Template ACTIVE** chỉ được đổi `glbNodeName`. Mọi thay đổi khác (thêm/bớt nhóm hoặc slot, đổi code, index, `isRequired`, `sequenceNo`, `name`) trả `409 GEMSTONE_LAYOUT_LOCKED`.
  - Lý do: `ordering.ring_item_version_gemstones` có FK tới slot.
  - Template ARCHIVED trả `409 TEMPLATE_ARCHIVED`.
- **D3 · Giá trị mặc định khi chưa có GLB:**
  - slot `code` = `GEM_SLOT_<GROUP>_<slotIndex>`, là tên mà bước kiểm GLB đang đoán;
  - `glbNodeName` = slot `code`;
  - `glbNodeName` duy nhất trong template.
- **D4 · Template DRAFT** thay cả layout:
  - nhóm khớp theo `code`; nhóm giữ lại thì giữ danh sách đá tương thích;
  - slot khớp theo `slotIndex`;
  - nhóm bị bỏ thì xoá luôn danh sách đá tương thích, slot và nhóm.
  - Nếu một slot bị xoá đã có đơn dùng: `409 GEMSTONE_SLOT_IN_USE`.
- **Chống ghi đè:** `revision` là sha256 rút gọn 16 ký tự của layout. Gửi lại dưới dạng `expectedRevision`; nếu không khớp thì trả `409 GEMSTONE_LAYOUT_CHANGED:<revision>`. Ghi dưới khoá dòng template (`FOR UPDATE`).

## 4. API

| API | Quyền | Kết quả |
| --- | --- | --- |
| `GET /admin/catalog/templates/{id}/gemstone-layout` | `CATALOG_TEMPLATE_MANAGE` | `{ templateId, templateStatus, revision, groups[{ id, code, name, isRequired, selectionMode, sequenceNo, slots[{ id, code, slotIndex, glbNodeName }] }], compatibilities[{ templateVariantId, gemstoneGroupId, gemstoneOptionIds, revision }] }`. `compatibilities` gồm mọi variant (mọi trạng thái) × mọi nhóm, kể cả tập rỗng. `revision` của từng cặp dùng cho `PUT compatibilities`. |
| `PUT /admin/catalog/templates/{id}/gemstone-layout` | `CATALOG_TEMPLATE_MANAGE` | Body `{ expectedRevision, groups[] }`, trả về như GET. Lỗi: 400 `GEMSTONE_LAYOUT_INVALID:<field>`; 404; 409 như D2–D4. Sau khi ghi thì làm mới cache catalog công khai. |
| `PUT /admin/catalog/compatibilities` (đã có) | `CATALOG_OPTION_MANAGE` | Thêm `404 GEMSTONE_GROUP_NOT_IN_TEMPLATE` khi nhóm thuộc template khác. |
| `PUT /admin/catalog/templates/{id}/gallery` và đăng ký GLB (đã có) | không đổi | Kho lưu trữ không trả lời được thì trả `503 STORAGE_UNREACHABLE` thay cho 500. |

gRPC thêm hai RPC: `CatalogService.GetAdminGemstoneLayout` và `ReplaceGemstoneLayout`. Proto chỉ thêm, không đổi gì cũ.

## 5. Acceptance criteria

- [x] DRAFT: tạo layout từ rỗng; giá trị mặc định đúng D3.
- [x] DRAFT: bỏ một nhóm thì xoá danh sách đá, slot và nhóm (D4); slot đã có đơn trả 409 `GEMSTONE_SLOT_IN_USE`.
- [x] ACTIVE: đổi node được; thêm slot hoặc đổi `isRequired` trả 409 `GEMSTONE_LAYOUT_LOCKED`.
- [x] `expectedRevision` cũ trả 409 `GEMSTONE_LAYOUT_CHANGED:<revision>`; ARCHIVED trả 409.
- [x] GET trả layout ở mọi trạng thái, đủ mọi variant × nhóm, revision khớp với `PUT compatibilities`.
- [x] `PUT compatibilities` với nhóm của template khác trả 404.
- [x] Kho lưu trữ trả 403 hoặc timeout thì báo 503 `STORAGE_UNREACHABLE`; object không tồn tại vẫn xử lý như trước.

## 6. Implementation progress log

| Date | Scope | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-10 | 01, 02, 09 | IMPLEMENTED (chưa commit) | `npm run verify` pass hết (921 test, Gateway boot 384 operation), build pass. Test mới: rule thuần, use case, repository (mock tx), kiểm nhóm compatibilities, adapter 503. Không cần migration. Chưa chạy thật với DB và portal. |
