# Thông tin Store và toạ độ điểm giao cho shipper (SHIP-MAP) API plan

## 1. Metadata

- Branch: `feat/fulfillment-shipper-map` (tạo từ `origin/dev` khi bắt đầu làm)
- Domain: `fulfillment`
- Service: `operations-service` (Gateway `apps/api-gateway/src/modules/fulfillment/delivery/`)
- Feature: app shipper có tên, địa chỉ, số điện thoại và toạ độ Store, cùng toạ độ từng điểm giao, để vẽ bản đồ cả tuyến
- Plan status: APPROVED (Kiệt, 2026-12-11: D1–D4 theo đề xuất)
- Updated: 2026-12-11

## 2. Scope and references

- **Nguồn:** bảng đối chiếu app shipper (FE Mobile) ngày 11/12. Các dòng "API trả tên, địa chỉ, toạ độ Store", "Số điện thoại Store" và "Toạ độ từng điểm giao" đều ghi **chưa có**. BE đã kiểm và xác nhận đúng.
- **Hiện trạng:**
  - Toạ độ Store chỉ có trong env `OPERATIONS_DELIVERY_STORE_LATITUDE` và `_LONGITUDE`, dùng nội bộ cho OSRM và VietMap. Env không có tên, địa chỉ hay số điện thoại Store.
  - Toạ độ điểm giao nằm trong `fulfillment.appointments.delivery_snapshot_json`, gồm `latitude`, `longitude`, `address`, `recipientName`, `recipientPhone`. Code đọc qua `readDeliveryPoint()`. `deliveries.address_snapshot_json` thì **không** có toạ độ.
  - Read API của shipper (`shipper-delivery-queries.ts`) trả `address` (`OrderDeliveryAddress`: street/city/ward/district/wardCode), không có lat/lng. Khi chuyến `CLOSED` thì ẩn PII (`piiHidden`).
  - Hệ thống chỉ có **một Store**, nên không cần chọn Store theo bản ghi.
- **OSRM đã kiểm** (`memora-osrm`, dữ liệu TP.HCM):
  - 2026-12-07, DA-05 PASS với OSRM thật: Bến Thành 19,3 km nằm trong vùng; Củ Chi 47,7 km trả `TOO_FAR`; Vũng Tàu cách đường 14 km trả `OFF_ROAD`. Test DB 6/6 PASS.
  - 2026-12-11, chạy lại từ container Operations, tuyến Store → 72 Lê Lợi → 45 Trần Quốc Thảo → 15 Trần Quang Khải → Store: `Ok`, 43,3 km, khoảng 48 phút. Mọi điểm bám đường trong 20 m.
- **In scope:** SM-01 đến SM-03.
- **Out of scope:**
  - check-in hoặc QR đến Store, checklist;
  - tên mẫu và SKU của nhẫn;
  - trạng thái sự cố;
  - ETA theo vị trí shipper thời gian thực.

## 3. Pending decisions

- [x] **D1 · Nguồn thông tin Store:** env Operations mới `OPERATIONS_DELIVERY_STORE_NAME`, `_ADDRESS`, `_PHONE`, cạnh lat/lng đã có. *Đề xuất.* Phương án khác: cấu hình hệ thống do Admin sửa được, nhưng cấu hình này nằm ở service khác, phải thêm một lời gọi chéo service và một khoá mới.
- [x] **D2 · Toạ độ điểm giao lấy từ đâu:** toạ độ khách ghim trong lịch hẹn giao (`appointments.delivery_snapshot_json`), tức điểm đã qua kiểm vùng giao. Khi đổi địa chỉ được duyệt, snapshot được cập nhật nên toạ độ luôn mới nhất. *Đề xuất.*
- [x] **D3 · Ẩn toạ độ:** áp dụng cùng luật PII hiện có. Chuyến `CLOSED` thì không trả toạ độ điểm giao. Toạ độ Store luôn trả. *Đề xuất.*
- [x] **D4 · Đường đi trên bản đồ:** BE trả thêm `routeGeometry` (polyline mã hoá từ OSRM, theo thứ tự điểm dừng, gồm cả đường về Store) cho chuyến đang mở, để app vẽ đúng đường xe chạy. Bỏ mục này thì app chỉ nối thẳng các điểm, hoặc tự gọi dịch vụ chỉ đường. *Đề xuất: có, làm ở SM-03.* Nếu OSRM lỗi thì bỏ trường này, không trả lỗi cả API.

## 4. API inventory

| API ID | Method | Endpoint | Permission | gRPC | Status |
| --- | --- | --- | --- | --- | --- |
| SM-01 | GET | `/api/v1/fulfillment/deliveries/assigned` (dashboard shipper) và `GET /fulfillment/deliveries/{id}` | như hiện tại (`DELIVERY_ACCEPT`) | thêm field | APPROVED |
| SM-02 | GET | như SM-01: toạ độ từng điểm giao | như hiện tại | thêm field | APPROVED |
| SM-03 | GET | như SM-01: `routeGeometry` của chuyến (D4) | như hiện tại | thêm field | APPROVED |

Không thêm route mới. Proto chỉ thêm field. Không cần migration.

## 5. API checklists

### SM-01 · Thông tin Store

- Response của dashboard và chi tiết delivery có thêm `store: { name, address, phone?, latitude, longitude }`.
- Thiếu env tên hoặc địa chỉ thì `store` vắng mặt, app dùng cấu hình dự phòng như hiện tại. Thiếu số điện thoại thì bỏ trường `phone`; app ẩn nút gọi.
- Env mới được kiểm khi khởi động: số điện thoại theo dạng số Việt Nam, toạ độ đã có validate.
- Cập nhật `deploy/secrets/operations.env.example`.

### SM-02 · Toạ độ điểm giao

- `DeliveryTripStopSummary` và `OwnDeliveryStop` có thêm `location?: { latitude, longitude }`, đọc bằng `readDeliveryPoint` từ lịch hẹn giao đang `SCHEDULED` của delivery.
- Áp dụng D3: `piiHidden` thì không trả.
- Delivery không có lịch hẹn kèm toạ độ (dữ liệu cũ) thì không trả `location`.

### SM-03 · Đường đi của chuyến (D4)

- Tính khi đọc chuyến chưa đóng: gọi OSRM `route` theo thứ tự Store → các điểm dừng theo `stopSequence` → Store, với `overview=full&geometries=polyline`.
- Cache theo `(tripId, revision)`, vì thứ tự điểm chỉ đổi khi revision đổi.
- Trả `routeGeometry: { polyline, distanceMeters, durationSeconds }`. OSRM lỗi thì bỏ trường này.

Checklist chung cho mỗi API:

- [ ] Contract đã được duyệt
- [ ] Không trùng route, RPC hay DTO; không cần migration
- [ ] Operations giữ luật ẩn PII; Gateway chỉ map
- [ ] DTO và Swagger khớp
- [ ] Ghi kết quả kiểm PASS / FAIL / NOT RUN

## 6. Acceptance criteria

- [ ] Shipper thấy `store` có đủ tên, địa chỉ, số điện thoại và toạ độ khi env đủ. Thiếu số điện thoại thì không có `phone`.
- [ ] Mỗi điểm dừng của chuyến đang mở có `location` khớp toạ độ khách ghim. Chuyến `CLOSED` thì không có.
- [ ] Shipper khác không xem được delivery không phải của mình (giữ luật hiện tại).
- [ ] `routeGeometry` giải mã ra đường đi qua đúng thứ tự điểm dừng. OSRM tắt thì API vẫn 200, không có `routeGeometry`.
- [ ] Chạy lại với chuyến seed hôm nay của `gi@ohang.com` trên production sau khi release.

## 7. Implementation progress log

| Date | API ID | Result | Evidence |
| --- | --- | --- | --- |
| 2026-12-11 | SM-01…SM-03 | IMPLEMENTED | `npm run verify -- --build` pass hết (948 test). Port `DeliveryFeasibility` có thêm `store()` và `route()` (OSRM `route`, cache 300 khoá theo `tripId:revision`, timeout 3 s, lỗi thì trả undefined). Repository có thêm `findDeliveryPoints` (lịch hẹn DELIVERY mới nhất, không tính lịch CANCELLED). Gateway: dashboard trả `store`, `trips[].routeGeometry`, `stops[].location`; chi tiết delivery trả `delivery.location`, `store` (null khi không có). Test mới: use case (D3, OSRM lỗi), adapter (env, cache, lỗi). |
