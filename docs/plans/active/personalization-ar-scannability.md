# Chấm khả năng quét AR và tạo AR target cho nhẫn (worker 1.1.0)

- Nguồn: bản bàn giao của phía Python service (worker `memora-python-services`, nhánh `feat/worker-ar-scannability`, commit `d404a75`, version 1.1.0). Kiệt chốt trong chat ngày 09/12/2026.
- Trạng thái: APPROVED cho G1, G2, G3. G4 (luật cắt vân tay qua `render-placement`, laser dùng `engraved.svg`) hoãn tới khi nhóm duyệt luật.
- Nhánh nền: `feat/personalization-ar-scannability`. Nhánh này chứa hợp đồng gRPC chung giữa Experience và Operations.
- Mục tiêu: đóng dòng MF03-BR36 trong checklist, tức ảnh nhận diện AR do BE tự sinh từ artwork của nhẫn.

## Worker 1.1.0 (hợp đồng, xem `docs/api/personalization/processing-worker.md`)

- **`POST /v1/ar/check`**
  - Request: `{sourceId, outputPrefix, artworkKey (nằm dưới outputPrefix), artworkSizeMm? [w,h], includeSizeSweep?, context?}`.
  - Response: `{verdict TOT|DAT|YEU|KHONG_QUET_DUOC, label, passed, total, features, inkRatio, cases[], artwork {key, sha256}, checkerVersion, outputs.report, reused}`.
  - Cùng một hình gửi lại thì worker dùng lại kết quả cũ (`reused: true`).
- **`POST /v1/ar/target`**
  - Request: `{orderId, ringItemId, kind FINGERPRINT|SOUNDWAVE, templateCode, artworkKey, artworkSizeMm, sourceId?, context?}`.
  - Worker ghi `personalization/ar/{orderId}/{ringItemId}/target.png` và `target.json`.
  - Response: `{targetPrefix, referenceSizeMm, arCheck {...}, outputs {targetPng, targetJson}}`.
- **`POST /v1/fingerprint/render-placement`:** thuộc G4, chưa gọi ở đợt này. Chỉ ghi vào hợp đồng.
- **Mã lỗi mới (422):** `PLACEMENT_TOO_SMALL`, `PLACEMENT_MOSTLY_OUTSIDE`, `ARTWORK_EMPTY`.
- **WAVECODE geometry v2:** HAIRLINE 0,14 mm, OSCILLOSCOPE 0,13 mm. Response có thêm `geometryVersion`. Adapter BE chỉ đọc các trường nó cần nên tương thích ngược.

## Quyết định

| # | Chủ đề | Quyết định |
|---|---|---|
| A1 | Nhẫn được chấm | Mọi placement vân tay và sóng âm, có hay không có Memory. AR target tạo cho mọi nhẫn có placement. Key chỉ được ghi vào thẻ Memory khi thẻ tồn tại. |
| A2 | Thời điểm chấm | Chấm đồng bộ ngay sau khi lưu placement thành công, chờ tối đa 5 giây. Quá hạn hoặc lỗi thì lưu `PENDING`; thao tác thiết kế vẫn thành công. Khi khách gửi duyệt, chấm lại những nhẫn còn `PENDING` hoặc có kết quả đã cũ (artwork đổi, `checkerVersion` khác). Lần chấm lại này cũng không chặn. |
| A3 | Ảnh dùng để chấm | Sóng âm: `alphaPng` của style đã chọn. Vân tay: `alphaPng` của phiên bản đã chấp nhận (G4 chưa bật nên chưa có `engraved_alpha.png`). `artworkSizeMm` là `[width_mm, height_mm]` của placement. |
| A4 | Lưu kết quả | Migration nullable trên `personalization.personalization_placements`: `ar_verdict` (varchar 20: TOT, DAT, YEU, KHONG_QUET_DUOC, PENDING), `ar_artwork_sha256`, `ar_checker_version`, `ar_checked_at`. Kiệt duyệt chạy luôn trên server. |
| A5 | Cảnh báo | Chỉ cảnh báo, không chặn, không bắt xác nhận. Response có `arCheck { verdict, label?, passed?, total?, checkedAt? }` và `arWarning { verdict, suggestion }` khi kết quả là YEU hoặc KHONG_QUET_DUOC. `suggestion` là CHANGE_STYLE hoặc CHOOSE_ANOTHER_SEGMENT cho sóng âm, ENLARGE hoặc CHOOSE_ANOTHER_VERSION cho vân tay. Manager thấy kết quả trong hàng đợi duyệt và chi tiết review. |
| A6 | AR target | Tạo khi lập Work Order của nhẫn có placement, từ artwork đã khoá. Làm lại hoặc làm mới nhẫn thì tạo lại, ghi đè cùng key. Lỗi tạo target chỉ ghi log và thử lại ở lần sau, không chặn việc lập Work Order. Tạo xong, Operations gọi `MemoryService.SetCardArTarget` (Experience) với key `target.png`; nhẫn chưa có thẻ thì bỏ qua. |
| A7 | Phát file cho WebAR | Experience kiểm quyền xem thẻ như hiện tại, rồi gọi `ArTargetService.GetArTargetUrls` (Operations) để lấy URL ký (900 giây) cho `target.png` và `target.json`. Kết quả trả trong `MemoryCardDetailResponse.ar_target` và `GetMemoryBySessionResponse.ar_target`. Ký URL lỗi thì bỏ trường, không làm hỏng response. |
| A8 | Công tắc | `OPERATIONS_AR_CHECK_ENABLED` và `OPERATIONS_AR_TARGET_ENABLED`, mặc định tắt. Chỉ bật sau khi worker 1.1.0 đã deploy. |

## Nhật ký

| Ngày | Phần | Kết quả |
|---|---|---|
| 09/12 | Hợp đồng chung | `memory.proto` có thêm `SetCardArTarget`, `ArTargetUrls` và trường `ar_target`. `personalization.proto` có thêm `ArTargetService.GetArTargetUrls`. Contracts viết tay đã khớp với proto. |
| 09/12 | Operations và Experience | Hai agent làm song song. Mình review: lệnh tạo AR target không chặn Work Order (bọc try/catch, chỉ ghi log); `SetCardArTarget` nằm sau guard nội bộ; `GetArTargetUrls` chỉ nhận key `personalization/ar/{uuid}/{uuid}/target.png`. `npm run verify -- --build` PASS (334 thao tác). Migration `20261209130000_placement_ar_check` đã chạy trên server, sau khi sao lưu `memora-20261209-pre-ar-check.dump` và chạy thử trong transaction rồi rollback. Còn lại: `label`, `passed` và `total` không được lưu (bản đọc chỉ có `verdict` và `checkedAt`); `EXPECTED_AR_CHECKER_VERSION = 'ar-sift-1'` phải sửa khi worker đổi phiên bản bộ chấm; nhẫn sóng âm đã lưu trước bản này sẽ `PENDING` cho tới khi được lưu lại; AR target chỉ thử lại ở lần lập hoặc làm lại Work Order kế tiếp. |
