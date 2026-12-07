# Delivery address API plan

## 1. Metadata

- Branch: `dev` (khi được duyệt, tạo nhánh `feat/fulfillment-delivery-address` từ `origin/dev` mới nhất)
- Domain: `fulfillment` (chính), `ordering` (trường địa chỉ lúc tạo đơn)
- Service: `operations-service` + API Gateway; `commerce-service` cho DA-06
- Feature: địa chỉ giao tận nhà theo địa giới 2 cấp sau sáp nhập 2025, gợi ý địa chỉ VietMap qua BE, kiểm tra vùng giao
- Plan status: AWAITING_APPROVAL
- Updated: 2026-12-06

## 2. Scope and references

**Bối cảnh.** OSRM đã chạy trên server (`memora-osrm`, dữ liệu TP.HCM cũ, bbox `106.35,10.35,107.05,11.20`). Khách đặt lịch giao bằng tọa độ ghim, còn địa chỉ chữ nhập lúc tạo đơn ở Commerce. Sau sáp nhập 2025, TP.HCM có 168 phường/xã/đặc khu và không còn cấp quận. FE cần chọn Tỉnh → Phường, gợi ý địa chỉ và điền ngược từ ghim. Key VietMap phải giữ ở backend.

- In scope:
  - BE trung gian gọi VietMap v4: Autocomplete, Place, Reverse, key đặt trong env server.
  - Danh mục 168 phường TP.HCM (file JSON tĩnh, không bảng, không migration).
  - Kiểm tra vùng giao khi đặt lịch giao và khi yêu cầu đổi địa chỉ: trong TP.HCM, quãng đường bộ từ Store ≤ 30 km, khoảng cách nối đường OSRM ≤ 500 m, `wardCode` thuộc danh mục.
  - Thêm `wardCode` vào địa chỉ giao lúc tạo đơn và lúc đổi địa chỉ; bỏ dần `district`.
- Out of scope:
  - Tự host Nominatim/Photon/PostGIS, ranh giới (polygon) 168 phường, kiểm tra ghim nằm trong đúng phường ở BE.
  - Bản đồ nền VietMap, chỉ đường từng chặng cho app Shipper.
  - Dựng lại dữ liệu OSRM: không cần, vì vùng 30 km đường bộ quanh FPTU nằm trong bbox hiện tại.
  - Chuyển đổi địa chỉ cũ của các đơn đã tạo (VietMap Address Migration API).
- Read:
  - `apps/api-gateway/src/modules/fulfillment/appointments/controllers/pickup-appointments.controller.ts` (route đặt lịch và đổi địa chỉ, `@AllowGuest({ verified: true })`).
  - `apps/api-gateway/src/modules/fulfillment/appointments/dto/pickup-appointment.dto.ts` (`SetDeliveryAppointmentDto`, `DeliveryChangeAddressDto`, `RequestDeliveryChangeDto`).
  - `apps/api-gateway/src/modules/fulfillment/delivery/dto/delivery.dto.ts` (`DeliveryAddressDto`: `street`, `city`, `ward?`, `district?`).
  - `apps/api-gateway/src/modules/ordering/checkout-orders/dto/create-order.request.dto.ts` (`deliveryAddress` lúc tạo đơn).
  - `apps/operations-service/src/modules/fulfillment/appointments/infrastructure/osrm-delivery-feasibility.adapter.ts` (`plan`, `canFit`, `canFollow`, `estimate`; chưa kiểm tra khoảng cách nối đường).
  - `apps/operations-service/src/modules/fulfillment/appointments/infrastructure/prisma-delivery-appointment.repository.ts` (snapshot `delivery_snapshot_json` gồm tọa độ, `address`, người nhận).
  - `apps/operations-service/src/modules/fulfillment/appointments/application/delivery-appointment.use-cases.ts` (địa chỉ lấy từ đổi địa chỉ đã duyệt hoặc `order.deliveryAddress`).
  - `libs/config/src/env/operations.env.ts` (biến `OPERATIONS_DELIVERY_*`).
  - `docs/requirements/MF01.md` (MF01-S04, MF01-S05), `docs/requirements/MF03.md` (MF03-S05).
  - Tài liệu VietMap (đọc 2026-12-06): Autocomplete v4, Place v4, Reverse v4, trang tạo key và giới hạn sử dụng, giấy phép bộ dữ liệu `vietmap-company/vietnam_administrative_address`.
  - `admin_new/ward.json` của VietMap: 3.321 phường, TP.HCM (`parent_code` `12`) có 168; mã phường trùng `ward_id`/`boundaries[].id` của API (ví dụ Phường Chợ Quán `18700`).
- Not found (NEEDS_REVIEW):
  - Văn bản Điều khoản sử dụng VietMap (link "Điều khoản dịch vụ" dẫn tới Chính sách quyền riêng tư). Chưa rõ quy định lưu kết quả lâu dài và ghi nguồn.
  - Không có mã RBAC cho các API tra địa chỉ; dùng `@Public`/`@AllowGuest()` theo D-6 đã chốt.

## 3. API inventory

| API ID | Method | Endpoint | Flow | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- | --- |
| EXIST-1 | PUT | `/api/v1/orders/:orderId/delivery-appointment` | MF03-S05 | `@AllowGuest({ verified: true })` (chủ đơn) | Operations hiện có | EXISTING |
| EXIST-2 | POST | `/api/v1/orders/:orderId/delivery-appointment/change-requests` | MF03-S05 | `@AllowGuest({ verified: true })` (chủ đơn) | Operations hiện có | EXISTING |
| EXIST-3 | POST | `/api/v1/orders` (`deliveryAddress`) | MF01-S05 | hiện có | Commerce hiện có | EXISTING |
| DA-01 | GET | `/api/v1/delivery-areas/wards` | MF01-S04, MF03-S05 | `@Public` (D-6) | `ListDeliveryWards` (mới) | IMPLEMENTED |
| DA-02 | GET | `/api/v1/delivery-addresses/suggestions` | MF01-S04, MF03-S05 | `@AllowGuest()` (D-6) | `SuggestDeliveryAddresses` (mới) | PARTIAL |
| DA-03 | GET | `/api/v1/delivery-addresses/places/:refId` | MF01-S04, MF03-S05 | `@AllowGuest()` (D-6) | `GetDeliveryPlace` (mới) | PARTIAL |
| DA-04 | GET | `/api/v1/delivery-addresses/reverse` | MF01-S04, MF03-S05 | `@AllowGuest()` (D-6) | `ReverseDeliveryAddress` (mới) | PARTIAL |
| DA-05 | PUT/POST | Sửa EXIST-1, EXIST-2: kiểm tra vùng giao và `wardCode` | MF03-S05 | giữ nguyên | sửa RPC hiện có (thêm field) | PARTIAL |
| DA-06 | POST | Sửa EXIST-3: `deliveryAddress.wardCode`, bỏ dần `district` | MF01-S05 | giữ nguyên | sửa `CreateOrder` (thêm field) | IMPLEMENTED |

## 4. Dependencies and order

1. DA-01: danh mục phường là nền cho mọi bước kiểm tra `wardCode` và cho dropdown FE.
2. DA-05: kiểm tra vùng giao chỉ cần OSRM (đã chạy) và DA-01; sửa lỗ hổng hiện có (điểm ghim ngoài vùng vẫn được nhận), nên làm sớm.
3. DA-02, DA-03, DA-04: trung gian VietMap, cần key trong env server và quyết định quyền truy cập.
4. DA-06: thêm `wardCode` lúc tạo đơn ở Commerce, cần đồng bộ FE checkout, làm sau cùng.

## 5. API checklists

### DA-01 — GET `/api/v1/delivery-areas/wards`

- Status: IMPLEMENTED (D-1 phần dữ liệu đã chốt)
- Domain / Feature / Service: fulfillment / delivery-address / operations-service
- Main Flow: MF01-S04 (nhập địa chỉ khi checkout), MF03-S05 (đặt lịch, đổi địa chỉ giao)
- Purpose: trả danh sách phường mà Store đang giao, cho dropdown Tỉnh → Phường trên Web và Mobile.
- Actor: Customer, Guest, khách chưa đăng nhập.
- Permission: route công khai (`@Public`), chỉ đọc, không có dữ liệu cá nhân (D-6 đã chốt).
- Request:
  - Params: không.
  - Query: không (một Store, một tỉnh).
  - Body: không.
- Response:
  - Success 200: `{ provinceCode: "12", province: "Thành phố Hồ Chí Minh", version: "<ngày dữ liệu>", wards: [{ code: "4620", name: "Tăng Nhơn Phú", nameWithType: "Phường Tăng Nhơn Phú", type: "phuong" }] }`, header `Cache-Control: public, max-age=86400`.
  - Errors: 503 khi Operations không phản hồi.
- Validation and business rules:
  - Dữ liệu là file JSON trong `operations-service`, sinh từ `admin_new/ward.json` của VietMap, lọc `parent_code = 12`: đủ 168 phường (D-2). Giữ nguyên dữ liệu, kèm `LICENSE` gốc và ghi nguồn "Administrative data provided by VietMap".
  - Danh sách không lọc theo bán kính. Phường nằm xa hơn 30 km vẫn hiển thị; BE báo ngoài vùng giao khi khách ghim hoặc đặt lịch (DA-03, DA-04, DA-05).
  - `code` là mã VietMap (trùng `ward_id` của API), không phải mã đơn vị hành chính Nhà nước.
- Tables: không.
- gRPC method: `ListDeliveryWards` trên service fulfillment của Operations (mới, proto + `libs/contracts`).
- Existing code: không có.
- Dependencies: file `hcm-wards.json` (168 đơn vị: 113 phường, 54 xã, 1 đặc khu) sinh từ `admin_new/ward.json` + `province.json` ngày 2026-12-06, kèm `LICENSE` gốc.

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### DA-02 — GET `/api/v1/delivery-addresses/suggestions`

- Status: IMPLEMENTED (D-1b, D-4, D-7 đã chốt)
- Domain / Feature / Service: fulfillment / delivery-address / operations-service (adapter gọi VietMap)
- Main Flow: MF01-S04, MF03-S05
- Purpose: gợi ý địa chỉ khi khách gõ, giới hạn trong phường đã chọn.
- Actor: Customer, Guest đã xác minh, khách đang checkout.
- Permission: `@AllowGuest()` (D-6 đã chốt), tránh route công khai bị dùng tốn quota.
- Request:
  - Query: `text` (bắt buộc, 3–200 ký tự), `wardCode` (tùy chọn, phải thuộc DA-01).
- Response:
  - Success 200: `{ items: [{ refId, display, name, wardCode, ward, provinceCode, province, oldDisplay? }] }`, tối đa 10.
  - Errors: 400 sai `text`/`wardCode`; 401 chưa có phiên; 429 vượt giới hạn tần suất; 503 VietMap lỗi, hết quota (423) hoặc chưa cấu hình key.
- Validation and business rules:
  - Gọi `GET https://maps.vietmap.vn/api/autocomplete/v4` với `display_type=1` (địa giới mới), `cityId=12`, `admin_new=true`, `wardId` khi có, `focus` = tọa độ Store.
  - Key đọc từ env, không bao giờ trả về FE hay ghi log.
  - Giới hạn tần suất: `@Throttle({ default: { limit: 30, ttl: 60_000 } })` trên route Gateway, dùng `GatewayThrottlerGuard` sẵn có (đếm theo IP client, không theo phiên).
  - VietMap trả 423 (hết quota) → 503 `ADDRESS_LOOKUP_UNAVAILABLE`; FE chuyển sang chọn phường từ DA-01, gõ tay địa chỉ và kéo ghim.
  - Chưa cache ở giai đoạn này (D-7).
  - Lọc bỏ kết quả ngoài tỉnh `12` hoặc ngoài danh mục DA-01.
  - Timeout ngắn (≤ 2 giây), không retry tự động.
- Tables: không.
- gRPC method: `SuggestDeliveryAddresses` (mới).
- Existing code: không có.
- Dependencies: DA-01, biến env mới `OPERATIONS_VIETMAP_API_KEY` (D-4), D-1.

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### DA-03 — GET `/api/v1/delivery-addresses/places/:refId`

- Status: IMPLEMENTED (như DA-02)
- Domain / Feature / Service: fulfillment / delivery-address / operations-service
- Main Flow: MF01-S04, MF03-S05
- Purpose: lấy tọa độ và địa chỉ chuẩn của gợi ý khách đã chọn.
- Actor / Permission: như DA-02.
- Request:
  - Params: `refId` (chuỗi từ DA-02, giữ nguyên tiền tố, giới hạn độ dài).
- Response:
  - Success 200: `{ display, houseNumber, street, wardCode, ward, provinceCode, province, latitude, longitude, inServiceArea, outOfAreaReason?, roadDistanceKm, snapDistanceMeters }`.
  - Errors: 400 `refId` sai; 404 VietMap không tìm thấy; 401; 429; 503.
- Validation and business rules:
  - Gọi `GET https://maps.vietmap.vn/api/place/v4` với `refid`.
  - Tính `inServiceArea` bằng cùng quy tắc DA-05 để FE báo sớm.
  - Lỗi 423 xử lý như DA-02. Chưa cache (D-7).
- Tables: không.
- gRPC method: `GetDeliveryPlace` (mới).
- Existing code: không có.
- Dependencies: DA-02, DA-05 (quy tắc vùng giao dùng chung).

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### DA-04 — GET `/api/v1/delivery-addresses/reverse`

- Status: IMPLEMENTED (như DA-02)
- Domain / Feature / Service: fulfillment / delivery-address / operations-service
- Main Flow: MF01-S04, MF03-S05
- Purpose: khách thả ghim, BE trả địa chỉ và phường của điểm ghim để FE điền sẵn hoặc cảnh báo khác phường.
- Actor / Permission: như DA-02.
- Request:
  - Query: `latitude` (-90..90), `longitude` (-180..180).
- Response:
  - Success 200: `{ display, name, wardCode, ward, provinceCode, province, oldDisplay?, inServiceArea, outOfAreaReason?, roadDistanceKm, snapDistanceMeters }`.
  - Errors: 400 tọa độ sai; 404 không tìm thấy địa chỉ; 401; 429; 503.
- Validation and business rules:
  - Gọi `GET https://maps.vietmap.vn/api/reverse/v4` với `display_type=5` (địa giới mới, kèm địa chỉ cũ trong `data_old`).
  - FE chỉ gọi khi thả ghim, không gọi khi đang kéo.
  - So sánh phường bằng `wardCode`, không so tên.
  - Lỗi 423 xử lý như DA-02. Chưa cache (D-7).
- Tables: không.
- gRPC method: `ReverseDeliveryAddress` (mới).
- Existing code: không có.
- Dependencies: DA-01, DA-05.

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### DA-05 — Kiểm tra vùng giao trong EXIST-1 và EXIST-2

- Status: IMPLEMENTED (D-2, D-3 đã chốt)
- Domain / Feature / Service: fulfillment / delivery-address / operations-service
- Main Flow: MF03-S05
- Purpose: từ chối điểm ghim nằm ngoài vùng giao. Hiện OSRM nối mọi điểm vào con đường gần nhất trong vùng dữ liệu, dù cách xa hàng chục km, nên thời gian sai mà lịch vẫn được nhận.
- Actor: chủ đơn (Customer, Guest đã xác minh). Không đổi quyền.
- Permission: giữ nguyên `@AllowGuest({ verified: true })`.
- Request:
  - EXIST-1 `PUT /orders/:orderId/delivery-appointment`: body giữ nguyên.
  - EXIST-2 `POST .../change-requests`: `address` thêm `wardCode` (tùy chọn trong giai đoạn chuyển tiếp, bắt buộc sau khi FE cập nhật).
- Response:
  - Success: giữ nguyên.
  - Errors mới (mã HTTP theo quy ước lỗi hiện có của Operations khi triển khai):
    - `DELIVERY_POINT_OFF_ROAD:<snapDistanceMeters>`: điểm ghim cách đường gần nhất quá 500 m.
    - `DELIVERY_POINT_TOO_FAR:<roadDistanceKm>`: quãng đường bộ từ Store quá 30 km.
    - `DELIVERY_WARD_NOT_SERVED`: `wardCode` không thuộc danh mục 168 phường TP.HCM.
- Validation and business rules:
  - Thêm vào `DeliveryFeasibility` một bước `checkServiceArea(point)` gọi OSRM `table` từ Store tới điểm ghim với `annotations=duration,distance`:
    - `destinations[1].distance` (khoảng cách nối đường) ≤ `OPERATIONS_DELIVERY_MAX_SNAP_METERS` (mặc định 500).
    - `distances[0][1]` (quãng đường bộ từ Store) ≤ `OPERATIONS_DELIVERY_MAX_ROAD_KM` (mặc định 30).
  - Vùng 30 km đường bộ quanh FPTU nằm trong bbox dữ liệu OSRM hiện tại (`106.35,10.35,107.05,11.20`), không cần dựng lại.
  - Kiểm tra chạy trước `canFit`, áp dụng cho cả đặt lịch và duyệt đổi địa chỉ (`prisma-delivery-change.repository.ts`).
  - Không làm thay đổi hành vi khi OSRM chưa cấu hình (vẫn trả 503 như hiện tại).
- Tables: không đổi (snapshot JSON lưu thêm `wardCode` nếu có).
- gRPC method: sửa RPC đặt lịch và yêu cầu đổi địa chỉ hiện có (thêm field `ward_code`, đánh số field mới).
- Existing code: `osrm-delivery-feasibility.adapter.ts`, `prisma-delivery-appointment.repository.ts`, `prisma-delivery-change.repository.ts`.
- Dependencies: DA-01 (cho kiểm tra `wardCode`; kiểm tra khoảng cách làm được độc lập).

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

### DA-06 — `wardCode` trong `deliveryAddress` lúc tạo đơn (EXIST-3)

- Status: IMPLEMENTED (D-5 đã chốt; `delivery_address_json` là JSON nên không cần migration)
- Domain / Feature / Service: ordering / checkout-orders / commerce-service (Gateway DTO dùng chung với fulfillment)
- Main Flow: MF01-S05
- Purpose: lưu phường theo mã ngay từ lúc tạo đơn để in phiếu giao và đối chiếu với điểm ghim.
- Actor / Permission: giữ nguyên của tạo đơn.
- Request:
  - Body `deliveryAddress`: thêm `wardCode` (tùy chọn giai đoạn chuyển tiếp), giữ `street`, `ward`, `city`; `district` đánh dấu deprecated trong Swagger, vẫn nhận để không làm hỏng FE cũ.
- Response: giữ nguyên, trả thêm `wardCode` ở nơi đang trả `deliveryAddress`.
- Validation and business rules:
  - Commerce không giữ danh mục phường. Nếu cần kiểm tra `wardCode` lúc tạo đơn, Commerce gọi Operations qua gRPC hoặc để kiểm tra ở DA-05 khi đặt lịch (đề xuất: kiểm tra ở DA-05, Commerce chỉ lưu).
- Tables: không đổi nếu địa chỉ lưu dạng JSON; cần xác nhận cột lưu `deliveryAddress` trong schema Commerce khi triển khai.
- gRPC method: sửa `CreateOrder` (thêm field).
- Existing code: `create-order.request.dto.ts`, `delivery.dto.ts`.
- Dependencies: DA-01, D-5.

#### implement-api checklist

- [x] Approved method, path, request, response, and permission confirmed
- [x] No duplicate route, RPC, DTO, or migration
- [x] Owning service enforces rules and data ownership
- [x] Gateway DTO, auth, error mapping, and Swagger match the contract
- [ ] Checks recorded with PASS/FAIL/NOT RUN

## 6. Acceptance criteria and test cases

### DA-01

- [ ] Trả đủ 168 phường TP.HCM, mỗi phần tử có `code`, `name`, `nameWithType`, `type`.
- [ ] Có header cache; gọi không cần đăng nhập (nếu D-6 duyệt công khai).
- [ ] Operations không phản hồi → 503.

### DA-02

- [ ] `text` < 3 ký tự hoặc `wardCode` không thuộc danh mục → 400.
- [ ] Không có phiên → 401.
- [ ] Vượt 30 lượt/phút từ cùng IP → 429.
- [ ] VietMap trả 423 → 503 `ADDRESS_LOOKUP_UNAVAILABLE`.
- [ ] VietMap trả 401/423 hoặc timeout → 503, không lộ key trong phản hồi hay log.
- [ ] Kết quả ngoài tỉnh `12` bị lọc.

### DA-03

- [ ] `refId` hợp lệ → có tọa độ, `wardCode`, `inServiceArea`.
- [ ] `refId` sai → 400; VietMap không tìm thấy → 404.

### DA-04

- [ ] Tọa độ trong nội thành → địa chỉ mới 2 cấp, `wardCode` trùng mã trong DA-01.
- [ ] Tọa độ ngoài vùng → `inServiceArea: false`.
- [ ] Tọa độ sai miền giá trị → 400.

### DA-05

- [ ] Điểm ghim cách đường ≤ ngưỡng → đặt lịch như hiện tại.
- [ ] Điểm ghim ngoài vùng dữ liệu OSRM (ví dụ Vũng Tàu) → lỗi `DELIVERY_POINT_OFF_ROAD`, không tạo lịch.
- [ ] Điểm ghim trong TP.HCM nhưng quãng đường bộ > 30 km (ví dụ Củ Chi, Cần Giờ) → `DELIVERY_POINT_TOO_FAR`.
- [ ] Điểm ghim nội thành (ví dụ Bến Thành, khoảng 17 km) → đặt lịch được.
- [ ] `wardCode` không thuộc danh mục → `DELIVERY_WARD_NOT_SERVED`.
- [ ] Duyệt đổi địa chỉ áp dụng cùng quy tắc.
- [ ] OSRM chưa cấu hình → vẫn 503 như cũ.
- [ ] Các test hiện có của đặt lịch, đổi địa chỉ, xếp chuyến vẫn pass.

### DA-06

- [ ] Tạo đơn có `wardCode` → lưu và trả lại đúng.
- [ ] Tạo đơn không có `wardCode`, có `district` (FE cũ) → vẫn tạo được.

## 7. Pending decisions

- [x] D-1a · Bộ dữ liệu phường (chốt 2026-12-06): dùng `admin_new` của VietMap, giữ nguyên dữ liệu, kèm `LICENSE` và dòng "Administrative data provided by VietMap".
- [x] D-1b · Điều khoản API VietMap (chốt 2026-12-06): dùng VietMap **chỉ cho mục đích học tập** (đồ án tốt nghiệp, không thương mại). Chưa có văn bản Điều khoản sử dụng; nếu đưa vào vận hành thương mại phải hỏi lại `maps.info@vietmap.vn` về lưu kết quả lâu dài và ghi nguồn.
- [x] D-2 · Vùng giao (chốt 2026-12-06): trong TP.HCM và quãng đường bộ từ Store ≤ 30 km. Danh sách DA-01 hiển thị đủ 168 phường; BE kiểm tra khoảng cách khi ghim và đặt lịch. Không dựng lại OSRM.
- [x] D-3 · Ngưỡng khoảng cách nối đường (chốt 2026-12-06): 500 m. Mã HTTP chọn theo quy ước lỗi hiện có khi triển khai.
- [x] D-4 · Biến env (chốt 2026-12-06) trong `operations.env`: `OPERATIONS_VIETMAP_API_KEY` (chỉ đặt trên server, không vào FE/Mobile/repo), `OPERATIONS_DELIVERY_MAX_SNAP_METERS=500`, `OPERATIONS_DELIVERY_MAX_ROAD_KM=30`. Thiếu key → DA-02..DA-04 trả 503 `ADDRESS_LOOKUP_UNAVAILABLE`.
- [x] D-5 · Hợp đồng FE ↔ BE (chốt 2026-12-06): 4 route mới DA-01..DA-04; thêm `wardCode` (tùy chọn giai đoạn chuyển tiếp) vào `deliveryAddress` lúc tạo đơn và `address` lúc đổi địa chỉ; `district` deprecated nhưng vẫn nhận; FE xử lý 3 mã lỗi mới của DA-05.
- [x] D-6 · Quyền truy cập (chốt 2026-12-06): DA-01 công khai; DA-02..DA-04 dùng `@AllowGuest()`. Không thêm mã RBAC mới.
- [x] D-7 · Quota VietMap (chốt 2026-12-06). Console: tài khoản **Trial**, tổng 60.000 transactions (đã dùng 14), có giới hạn request theo ngày (tài liệu ghi 500 lượt/ngày, 100–200 lượt/phút mỗi API). Áp dụng: FE chờ 400 ms và tối thiểu 3 ký tự mới gọi gợi ý; chỉ reverse khi thả ghim; tối đa 30 lượt gợi ý/phút (Gateway throttler sẵn có, đếm theo IP); VietMap trả 423 → BE trả 503 `ADDRESS_LOOKUP_UNAVAILABLE`, FE chuyển sang chọn phường + gõ tay + kéo ghim, đặt lịch vẫn chạy nhờ DA-05. **Cache Redis hoãn sang giai đoạn sau.**
- [x] D-8 · Ownership (chốt 2026-12-06): Operations (fulfillment) sở hữu danh mục phường, adapter VietMap và kiểm tra vùng giao. Commerce chỉ lưu `wardCode` lúc tạo đơn.

## 8. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-06 | DA-01 | PASS | `GET /delivery-areas/wards` (`@Public`, `Cache-Control: public, max-age=86400`) → `ListDeliveryWards` (proto `DeliveryAreaService`); 168 wards from `delivery-areas/domain/data/hcm-wards.data.ts` + `VIETMAP-LICENSE.txt`, `vi` collation; unit test (168 wards, sorted, ward guard) PASS; typecheck/lint/jest/proto/build PASS. Chưa gọi live. |
| 2026-12-06 | DA-02 | PARTIAL | `GET /delivery-addresses/suggestions` (`@AllowGuest()`, `@Throttle` 30/phút) → `SuggestDeliveryAddresses`; adapter VietMap (timeout 2s, `redirect: error`, 401/423/lỗi mạng/thiếu key → 503 `ADDRESS_LOOKUP_UNAVAILABLE`); unit test PASS với `fetch` giả. NOT RUN: gọi VietMap thật (cần key), 429 thực tế. |
| 2026-12-06 | DA-03 | PARTIAL | `GET /delivery-addresses/places/:refId` → `GetDeliveryPlace`; verdict dùng `checkServiceArea` (OSRM mất → `inServiceArea:false`, `outOfAreaReason: ROUTING_UNAVAILABLE`, không lỗi); unit test PASS với `fetch` giả. NOT RUN: VietMap/OSRM thật. |
| 2026-12-06 | DA-04 | PARTIAL | `GET /delivery-addresses/reverse` → `ReverseDeliveryAddress`; mảng rỗng → 404; ngoài tỉnh 12 → `OUTSIDE_PROVINCE`; unit test PASS với `fetch` giả. NOT RUN: VietMap/OSRM thật. |
| 2026-12-06 | DA-05 | PARTIAL | `DeliveryFeasibility.checkServiceArea` (OSRM `table`, `annotations=duration,distance`) chạy trước `canFit` ở đặt lịch và duyệt đổi địa chỉ; 409 `DELIVERY_POINT_OFF_ROAD:<m>`, `DELIVERY_POINT_TOO_FAR:<km>`, `DELIVERY_WARD_NOT_SERVED`; `wardCode` thêm vào proto/contract/DTO và snapshot; unit test PASS (adapter, assert, catalog); OSRM chưa cấu hình vẫn 503. NOT RUN: OSRM thật, test DB cho repository đặt lịch/đổi địa chỉ. |
| 2026-12-06 | DA-06 | PASS | `deliveryAddress.wardCode?` (Gateway DTO, `district` đánh dấu deprecated); cột `delivery_address_json` là JSON nên không cần migration; `wardCode` được giữ trong context đơn giao Commerce → Operations (proto `OrderDeliveryAddress.ward_code = 5`). typecheck/lint/jest/build PASS. |
| 2026-12-07 | DA-01..04 | PASS | Review: `@AllowGuest()` → `@AllowGuest({ session: true, verified: true })` cho DA-02..04 (khách checkout và khách đã xác minh). HTTP test (supertest, Nest app thật, client gRPC giả): `Cache-Control: public, max-age=86400`; 30 lượt/phút/IP, lượt 31 → 429; 503 trả `ADDRESS_LOOKUP_UNAVAILABLE`. VietMap v4 thật (key Trial): gợi ý trả phường mới 2 cấp + `wardCode` thuộc danh mục; lọc `wardId=4620` chỉ trả kết quả Phường Tăng Nhơn Phú; place có tọa độ, `inServiceArea`; reverse FPTU → Phường Tăng Nhơn Phú (`oldDisplay` Phường Long Thạnh Mỹ, TP Thủ Đức); reverse Củ Chi → Xã Nhuận Đức, `TOO_FAR` 47,7 km; key sai → `ADDRESS_LOOKUP_UNAVAILABLE`. Test tạm đã xóa. |
| 2026-12-07 | DA-05 | PASS | Bước kiểm tra vùng giao chuyển ra ngoài transaction: đặt lịch kiểm ở `DeliveryAppointmentUseCases` trước `schedule`; đổi địa chỉ kiểm lúc khách gửi yêu cầu (`DeliveryChangeUseCases.request`), duyệt dùng lại điểm đã kiểm. OSRM thật (server qua Tailscale): Bến Thành 19,3 km/55 m trong vùng; Củ Chi 47,7 km `TOO_FAR`; Vũng Tàu cách đường 14.087 m `OFF_ROAD`. Test DB (PostgreSQL 17 tạm, 11 migration Operations, repository thật + OSRM thật, Commerce giả): 6/6 PASS (đặt lịch lưu `wardCode`; xa/ngoài đường/mã phường sai bị từ chối, không ghi DB; đổi địa chỉ xa bị chặn trước khi ghi, gần được duyệt và cập nhật snapshot). `npm run verify -- --build`: tất cả PASS trừ boundaries (cảnh báo cũ `handover-follow-up.worker.ts`). Test tạm đã xóa, container đã gỡ. |
