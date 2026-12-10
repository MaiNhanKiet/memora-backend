# Ngừng bán / bán lại một variant (CAT-VARIANT-STATUS) API plan

## 1. Metadata

- Branch: `feat/catalog-variant-status` (tạo từ `origin/dev` khi bắt đầu làm)
- Domain: `catalog`, phần Final Quote nằm trong `ordering`
- Service: `commerce-service` (Gateway `apps/api-gateway/src/modules/catalog/`)
- Feature: ngừng bán một variant (template × chất liệu × size chuẩn) và bán lại sau, không ảnh hưởng đơn đã tạo
- Plan status: APPROVED. Kiệt chốt Q1–Q6 ngày 2026-12-11 tại phiên Staff Portal (`Downloads/message/2026-12-11_FE-to-BE_variant-stop-selling-decisions.md`): Q1–Q4 và Q6 theo đề xuất; Q5 làm luôn (template `PAUSED`); thêm chặn `PUT resize-policies` khi template ARCHIVED.
- Updated: 2026-12-11

## 2. Scope and references

- Nguồn: `C:\Users\kietmn\Downloads\message\2026-12-11_FE-to-BE_variant-stop-selling.md` (đề xuất của FE, chưa phải quyết định).
- **Đối chiếu code** (`origin/main@8a4a6701`), có ba chỗ khác với file của FE:
  1. **Đã đổi được `status` hôm nay, nhưng không có luật nào chặn:**
     - proto `UpdateVariantRequest` đã có `optional string status = 10`;
     - `UpdateVariantBodyDto.status` chỉ kiểm `@IsString()`;
     - `UpdateVariantUseCase` truyền thẳng giá trị xuống repository.

     Vì vậy hiện có thể ghi bất kỳ chuỗi nào, tắt variant cuối cùng của template đang bán, hay đổi variant của template ARCHIVED. Production hiện có 52 variant, tất cả `ACTIVE`.
  2. **R6 của FE sai so với code.** Final Quote gọi `estimatePriceInTransaction` → `snapshot`. Hàm này từ chối variant khác `ACTIVE` (`estimate-price.use-case.ts:36-43`); `allowInactiveTemplate` chỉ nới điều kiện cho template (`prisma-final-quote-price-lines.ts:112-122`). Hệ quả: đơn đã có P1 nhưng chưa chốt Final Quote sẽ không chốt được giá nếu variant bị tắt.
  3. Các truy vấn trong ordering (đọc đơn, ring item, production authorization) join `template_variants` **không lọc status**, nên không bị ảnh hưởng.
- **In scope:** VS-01 đến VS-04 ở mục 4.
- **Out of scope:**
  - tạm ngừng cả mẫu (Q5);
  - tắt chất liệu: `findVariantById` của pricing còn đòi `materials.status = ACTIVE`, là rủi ro tương tự R6 nhưng có từ trước.

## 3. Pending decisions (Kiệt chốt bên Staff Portal)

- [x] **Q1 · Giá trị `status`:** chỉ nhận `ACTIVE` | `INACTIVE`, giá trị khác trả `400`. Swagger hiện ghi `DRAFT, ACTIVE, ARCHIVED`, nhưng không có dữ liệu nào ở các giá trị đó. *Đề xuất: đồng ý.*
- [x] **Q2 · Luật R1–R5:**
  - R1: template ARCHIVED trả `409 TEMPLATE_ARCHIVED`.
  - R2: template ACTIVE phải còn ít nhất một variant `ACTIVE` có giá VND đang hiệu lực, cùng luật với publish; nếu không trả `409 VARIANT_LAST_ACTIVE`.
  - R3: bật lại cần chất liệu `ACTIVE`, nếu không trả `409 MATERIAL_INACTIVE`.
  - R4: template DRAFT đổi tự do.
  - R5: gửi đúng status đang có thì trả 200 và không đổi `updatedAt`.

  *Đề xuất: đồng ý.*
- [x] **Q3 · Đơn đã tạo trước khi tắt variant** vẫn chạy hết luồng (Final Quote, thanh toán, giữ phôi, sản xuất). Chỉ chặn báo giá, giỏ hàng và checkout mới. Giỏ hàng đang chứa variant bị tắt sẽ báo lỗi ở bước checkout như hiện tại. *Đề xuất: đồng ý.*
- [x] **Q4 · Tạo trùng variant** trả `409 VARIANT_EXISTS:<variantId>:<status>`. *Đề xuất: đồng ý.*
- [x] **Q5 · Tạm ngừng cả mẫu:** làm luôn. Template có thêm trạng thái `PAUSED`, xem VS-05.
- [x] **Q6 · Thu hẹp khoảng resize với đơn đã tạo.**
  - Hiện trạng: `PUT /admin/catalog/resize-policies` không kiểm trạng thái template (cho cả DRAFT, ACTIVE và cả ARCHIVED). Final Quote lại kiểm lại `targetSize` theo `maxUpDelta` / `maxDownDelta` **hiện tại** (`estimate-price.use-case.ts`, trả 422).
  - Vấn đề: FE định tự thu hẹp khoảng resize của các variant cùng chất liệu khi ngừng bán một size. Đơn đã có P1 với size đích nằm ngoài khoảng mới sẽ **không chốt được Final Quote**, cùng loại lỗi với R6.
  - *Đề xuất:* gộp vào VS-02. Final Quote của đơn đã tạo bỏ qua kiểm khoảng resize, vì size đích đã được kiểm lúc đặt hàng. Báo giá, giỏ hàng và checkout mới vẫn kiểm.

## 4. API inventory

| API ID | Method | Endpoint | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- |
| VS-01 | PATCH | `/api/v1/admin/catalog/variants/{variantId}` (`status`) | `CATALOG_VARIANT_MANAGE` | `UpdateVariant` (đã có field) | APPROVED |
| VS-02 | — | Final Quote và bước tính giá của đơn đã tồn tại | — | nội bộ | APPROVED |
| VS-03 | POST | `/api/v1/admin/catalog/variants` (lỗi trùng) | `CATALOG_VARIANT_MANAGE` | `CreateVariant` | APPROVED |
| VS-04 | GET, PUT | `/api/v1/admin/catalog/resize-policies` (GET thêm `status`; PUT chặn ARCHIVED) | như hiện tại | `GetResizePolicies` (thêm field) | APPROVED |
| VS-05 | POST | `/api/v1/admin/catalog/templates/{id}/pause`, `/resume` | `CATALOG_TEMPLATE_MANAGE` | `PauseTemplate`, `ResumeTemplate` (mới) | APPROVED |

## 5. API checklists

### VS-01 · Đổi status variant

- **Request:** body giữ nguyên các trường cũ; `status` chỉ nhận `ACTIVE` | `INACTIVE` (Q1). FE luôn gửi `expectedUpdatedAt`; lệch thì `409 VARIANT_CHANGED:<current>` như hiện tại.
- **Luật:** R1–R5 (Q2). Kiểm trong use case và kiểm lại dưới khoá dòng template trong repository, để hai Manager không cùng tắt hai variant cuối.
- **Sau khi ghi:** làm mới cache catalog (đã có).
- **Response:** variant sau khi cập nhật.

### VS-02 · Đơn đã tồn tại không bị chặn (Q3)

- Thêm tuỳ chọn `allowInactiveVariant` cho `estimatePriceInTransaction`, chỉ bật ở Final Quote (`prisma-final-quote-price-lines.ts`), giống `allowInactiveTemplate`.
- Báo giá mới, giỏ hàng, checkout tạo đơn (`prisma-ordering-orders.delegate.ts:99`) giữ nguyên, tức vẫn chặn variant `INACTIVE`.
- Nếu Q6 được chốt, Final Quote của đơn đã tạo cũng bỏ qua kiểm khoảng resize theo giá trị hiện tại của variant.
- Khi làm: rà lại mọi nơi gọi `estimatePriceInTransaction` và `findVariantById` cho đơn đã có (đổi thiết kế sau khi đặt, tạo ring item version mới) để không sót.

### VS-03 · Tạo trùng variant

- Kiểm trước khi tạo theo `(template, material, standard_size)`: trùng thì trả `409 VARIANT_EXISTS:<variantId>:<status>` (Q4).
- Bắt thêm `P2002` để không lọt thành 500 khi hai lệnh tạo chạy đồng thời.

### VS-04 · Resize policies có status

- `ResizePolicyItem` thêm `status` (proto chỉ thêm field mới), cả trong DTO và Swagger.

Mỗi API dùng chung checklist:

- [ ] Method, path, request, response, quyền đã được duyệt
- [ ] Không trùng route, RPC, DTO hay migration (không cần migration)
- [ ] Commerce giữ luật; Gateway chỉ kiểm dạng dữ liệu
- [ ] DTO, map lỗi và Swagger khớp contract
- [ ] Ghi kết quả kiểm PASS / FAIL / NOT RUN

### VS-05 · Tạm ngừng cả mẫu (Q5)

- `POST …/pause`:
  - ACTIVE → PAUSED;
  - đang PAUSED thì trả template, không đổi gì;
  - DRAFT trả `409 TEMPLATE_NOT_ACTIVE`; ARCHIVED trả `409 TEMPLATE_ARCHIVED`.
- `POST …/resume`:
  - PAUSED → ACTIVE, không cần publish lại, nhưng phải đạt luật publish (`firstPublishBlocker`);
  - không đạt thì trả `409` kèm mã: `TEMPLATE_NO_SELLABLE_VARIANT`, `TEMPLATE_ASSET_REQUIRED`, `TEMPLATE_ASSET_UNAVAILABLE:<url>`, `TEMPLATE_PRIMARY_IMAGE_REQUIRED`;
  - đang ACTIVE thì trả template, không đổi gì;
  - DRAFT trả `409 TEMPLATE_NOT_PAUSED`; ARCHIVED trả `409 TEMPLATE_ARCHIVED`.
- Cả hai lệnh nhận `{ expectedUpdatedAt? }`; lệch thì `409 TEMPLATE_CHANGED:<iso>`.
- Publish một template PAUSED trả `409 TEMPLATE_PAUSED` (phải dùng resume).
- Catalog công khai, báo giá, giỏ hàng và checkout đều đã chỉ nhận template `ACTIVE`, nên template PAUSED tự bị ẩn và bị chặn.
- Final Quote của đơn đã tạo nhận được template PAUSED (VS-02).
- Layout đá của template PAUSED theo luật của template ACTIVE (`GEMSTONE_LAYOUT_LOCKED`). Ảnh bìa vẫn bắt buộc như với ACTIVE.
- R2 (`VARIANT_LAST_ACTIVE`) chỉ áp dụng khi template ACTIVE.
- `GET /admin/catalog/templates?status=PAUSED` lọc được.

## 6. Acceptance criteria

Theo mục 4 trong file của FE, cộng thêm:

- [ ] `status` khác `ACTIVE` / `INACTIVE` trả 400.
- [ ] Đơn có P1, variant bị tắt, Final Quote vẫn chốt được (VS-02).
- [ ] Báo giá, thêm vào giỏ, checkout với variant `INACTIVE` bị chặn như hiện tại.
- [ ] Hai lệnh tắt hai variant cuối chạy đồng thời: chỉ một lệnh thành công.

## 7. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-11 | VS-01…VS-05 | IMPLEMENTED (chưa commit) | `npm run verify -- --build` pass hết (942 test, Gateway boot 386 operation). Test mới: estimate cho đơn đã tạo, repository R1–R5 và Q4 (mock tx), pause/resume/publish, status không hợp lệ, resize khi template ARCHIVED. Không cần migration. Chưa chạy thật với DB. |
