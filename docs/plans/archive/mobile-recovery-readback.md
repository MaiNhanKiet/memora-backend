# M7 — Đọc lại sau thao tác ghi (Jeweler, Deliverer)

## 1. Metadata

- Plan cha: `docs/plans/archive/mobile-techlead-open-issues.md`, gói M7 (X-RECOVERY).
- Hiện trạng rà ở `dev@3168cdb` (09/12/2026).
- Plan status: APPROVED (Kiệt chốt 4 quyết định ở mục 3 ngày 09/12/2026). Chưa code.

## 2. Hiện trạng

| Lệnh                         | Chống gửi trùng hôm nay                         | Đọc lại được bằng                            | Thiếu                                                      |
| ---------------------------- | ----------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| Jeweler bắt đầu WO           | Theo trạng thái (không `requestId`)             | Chi tiết WO: `status`, `startedAt`           | —                                                          |
| Jeweler hoàn tất công đoạn   | Theo trạng thái + ghi chú                       | Chi tiết WO: `steps[].status`                | `completedAt`, ghi chú, người làm của từng công đoạn       |
| Jeweler báo sự cố            | `requestId` = `exceptionId`                     | Chi tiết WO: `incidents[]`                   | Lỗi trùng là câu chữ, không phải mã                        |
| Jeweler hoàn tất WO          | Theo trạng thái                                 | Chi tiết WO: `status`                        | —                                                          |
| Laser authorize              | Dùng lại authorization còn hạn                  | Không có                                     | Authorization đang hiệu lực trên chi tiết WO               |
| Laser ghi kết quả            | `authorizationId`                               | Chi tiết WO: bước laser / incident           | Lần chạy, kết quả, độ sâu trên chi tiết WO                 |
| Deliverer quét nhận kiện     | `requestId` (dedupe trong `fulfillment_events`) | Không có                                     | Trạng thái đã quét; gửi lại mất `exceptionId`/`recoveryId` |
| Bắt đầu chuyến / trễ / sự cố | `requestId`                                     | Dashboard: `trips[]`                         | Lỗi trùng là câu chữ                                       |
| Xác minh QR                  | `requestId`                                     | Không có                                     | Trạng thái phiên `VERIFIED`, hạn 15 phút                   |
| Hoàn tất giao (POD)          | `requestId`, chỉ so phiên và người làm          | Dashboard: `status`                          | `handoverRecordId`; không so tên/quan hệ người nhận        |
| Giao hụt                     | `requestId`                                     | Dashboard: `status`, `failedAt`, `attemptNo` | Lỗi trùng là câu chữ                                       |
| Store nhận hàng hoàn         | `requestId`                                     | Manifest của Store                           | Gửi lại mất chi tiết                                       |

## 3. Quyết định đã chốt

1. Mọi lệnh ghi của Jeweler và Deliverer: gửi lại cùng `requestId` (hoặc khoá tương đương) mà dữ liệu khác trả `409 REQUEST_ID_IN_USE`, thống nhất một mã.
2. Jeweler bắt đầu WO, hoàn tất công đoạn, hoàn tất WO **giữ chống trùng theo trạng thái**, không thêm `requestId`; bù bằng dữ liệu đọc lại trên chi tiết WO.
3. Deliverer đọc lại bằng route mới `GET /fulfillment/deliveries/{deliveryId}` cho shipper đang được giao; dashboard chỉ thêm cờ tóm tắt.
4. Gửi lại cùng `requestId` trả **đúng kết quả lần đầu** (kể cả `exceptionId`, `recoveryId`, `productionExceptionIds` của quét kiện). POD so cả tên và quan hệ người nhận.

## 4. Gói việc

### R1 — Mã lỗi thống nhất (Operations)

- Thay các câu "…has different data", "…already in use", "…already has a different result" ở fulfillment và production bằng `ConflictException('REQUEST_ID_IN_USE')` (cùng cách `createWorkOrder` đang dùng). Swagger ghi rõ ở từng route.
- Không đổi HTTP status (vẫn 409).

### R2 — Gửi lại trả kết quả gốc (Operations fulfillment)

- Quét kiện (`/dispatch`, mọi action): lưu response đầy đủ vào payload của dedupe event; gửi lại trả nguyên bản.
- POD (`/complete`): so `sessionId`, người làm, `actualRecipientName`, `actualRecipientRelation`; khác thì `REQUEST_ID_IN_USE`. Biên nhận đã có mà khác `requestId` thì vẫn trả biên nhận (giữ hành vi), nhưng ghi rõ trong Swagger.
- Trip action: giữ trả chuyến hiện tại, thêm `appliedAt` của lần ghi gốc.

### R3 — Đọc chi tiết điểm giao cho shipper (Operations fulfillment + Gateway)

- `GET /fulfillment/deliveries/{deliveryId}` (quyền `DELIVERY_ACCEPT`; chỉ shipper đang được giao, ngoài phạm vi 404):
  - `delivery`: `status`, `attemptNo`, `orderId`, `tripId`, `stopSequence`, khung giờ, người nhận và địa chỉ (như dashboard).
  - `custody`: `scannedAt`, `packageCode`, `sealCode`, `condition`, `exceptionId?`, `recoveryId?`.
  - `handoverSession`: `sessionId`, `status` (`CREATED`/`VERIFIED`/`COMPLETED`/`CANCELLED`/`EXPIRED`), `verifiedAt`, `expiresAt`.
  - `handover`: `handoverRecordId`, `completedAt`, `actualRecipientName`, `actualRecipientRelation`.
  - `failure`: `failedAt`, `reasonCode`, `note`.
  - `appliedRequests`: danh sách `{ action, requestId, appliedAt }` của shipper cho điểm giao này (để app biết lệnh nào đã vào).
- Dashboard: stop thêm `scanned`, `sessionVerified`, `hasHandoverRecord`.

### R4 — Chi tiết Work Order đủ để đọc lại (Operations production + Gateway)

- `steps[]` thêm `completedAt`, `completedByUserId` (chỉ của chính thợ hoặc ẩn nếu người khác), `note`, `result`.
- Bước laser thêm `laser`: `activeAuthorization { authorizationId, expiresAt }` (chỉ của chính thợ), `executions[] { executionId, result, executedAt, measuredDepthMm, depthMeasurementMethod }`.
- Không đổi lệnh ghi.

## 5. Thứ tự

1. R1 (nhỏ, áp cho mọi lệnh).
2. R3 + R2 (Deliverer; cùng vùng code).
3. R4 (Jeweler).

## 6. Kiểm thử chính

- Mỗi lệnh: gửi lại cùng key và cùng dữ liệu → kết quả lần đầu; cùng key khác dữ liệu → `409 REQUEST_ID_IN_USE`; mất response sau commit → đọc lại thấy đã ghi.
- R3: shipper A/B, đổi phân công, phiên QR hết hạn, đã giao, giao hụt.
- R4: hai vòng REWORK, laser SUCCESS/FAILED, authorization hết hạn.

## 7. Nhật ký

| Ngày  | Việc                              | Kết quả                   |
| ----- | --------------------------------- | ------------------------- |
| 09/12 | Rà 11 lệnh ghi, chốt 4 quyết định | Lập plan R1–R4, chưa code |
| 09/12 | Làm R1–R4 | Merge `dev`, verify kèm build PASS (353 thao tác), release cùng đợt này |
