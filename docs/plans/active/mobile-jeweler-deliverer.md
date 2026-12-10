# Plan C · App thợ (Jeweler) và app shipper (Deliverer): đọc theo phân công, khôi phục, lịch sử

## 1. Thông tin

- Nguồn:
  - Bản đầu: `MEMORA_BE_HANDOFF_JEWELER_DELIVERER.md` (Mobile rà `main@d10a650`).
  - Bản hợp nhất 3 app: `C:\Users\kietmn\Downloads\fix\MEMORA_BE_FULL_INTEGRATION_3_APPS.md` (Mobile rà `main@fcaeb2c`, `dev@2aee2c4`, ngày 10/12/2026).
- Service: Operations (production, fulfillment, after-sales), Commerce (đọc vật tư, nhẫn, trạng thái phí, chế độ nhận hàng qua port), Gateway.
- Trạng thái: **APPROVED**, đã triển khai và release `main@3f57c92` (10/12/2026). Còn lại: file phản hồi cho Mobile (mục 2.2 "Tài liệu").
- Nguyên tắc:
  - Chỉ thêm API **đọc** theo phân công của chính thợ hoặc shipper.
  - Không mở quyền Manager, Store hay Finance cho Mobile.
  - Không đổi cơ chế ghi hiện có. Ngoại lệ duy nhất là sửa điều kiện đóng chuyến (D-S7/S8).
- Plan D (B1/B2/B7, XC3) đã lên production `main@bc72cb4`. File Mobile vẫn ghi "chưa triển khai", BE sẽ đính chính trong file phản hồi.

## 2. Quyết định đã chốt

### 2.1 Bản đầu (10/12/2026)

| Mã | Quyết định |
|---|---|
| J-01 | Thợ được giao xem **vật tư của lệnh** theo lần sản xuất hiện tại, gồm: kế hoạch, đã cấp (kể cả cấp thêm), đã tiêu hao, còn thiếu, các báo thiếu kèm kết quả xử lý. Thợ không thấy tồn kho. Báo thiếu không tự cấp thêm: Manager xử lý sự cố rồi cấp bằng thao tác hiện có. |
| J-02 | Hồ sơ chế tác gốc: lệnh REWORK/REMAKE cùng đơn dùng bản khoá của đơn; lệnh hậu mãi dùng bản của lần sản xuất hoàn thành gần nhất (như code). Thợ đọc kèm số phiên bản, URL ký 300 giây. Export GLB/DXF/PDF hoãn. |
| J-03 | Mở **lịch sử chỉ đọc**: thợ xem lại lệnh mình đã làm hoặc bị thu hồi, gồm các bước mình hoàn thành, kết quả QC từng vòng, lệnh làm lại nối tiếp. Không có quyền ghi; không thấy phần thợ khác làm sau khi đổi phân công. Thay Q02 ngày 09/12. |
| J-04 | Lệnh claim trả thêm: loại claim, dịch vụ, size mục tiêu (chỉnh cỡ), người đang giữ nhẫn, báo giá đã thanh toán chưa (chỉ có/không, không số tiền), danh sách lý do chưa thể bắt đầu hoặc hoàn thành. Giữ nguyên ai được làm gì. |
| J-05 | Bổ sung phần đọc lại: biên nhận hoàn thành lệnh (thời điểm, vòng QC), trạng thái đơn đồng bộ, sự cố đã xử lý (kết quả, thời điểm, có được tiếp tục không). |
| D-S6 | Shipper thấy: lượt giao thứ mấy, lượt trước (mã, kết quả, lý do thất bại), lịch hẹn hiện tại, phí giao lại ở dạng **Miễn phí / Đã thanh toán / Chưa thanh toán** (chưa thanh toán thì không giao). Không thấy số tiền hay giao dịch. |
| D-S7/S8 | Shipper đọc được: trạng thái chờ hoàn hay đã nhận, biên nhận hoàn (mã, thời điểm) theo từng kiện và lượt, tổng hợp đối soát chuyến và thời điểm đóng. Shipper không xác nhận hoàn và không đóng chuyến. **Sửa lỗi:** điều kiện đóng chuyến phải kiểm biên nhận hoàn của đúng chuyến. |
| D-R3 | Lịch sử 30 ngày các chuyến của chính shipper, phân trang, gồm chuyến đã đóng hoặc huỷ, điểm bị rút, lượt cũ. Khi hết phân công hoặc chuyến đã đóng: ẩn tên, SĐT, địa chỉ chi tiết; giữ quận/phường, mã đơn, kết quả. |
| D-QR | Phần đọc phiên QR thêm `verificationExpiresAt` và `canComplete`. |

### 2.2 Bổ sung theo file hợp nhất 3 app (10/12/2026)

| Mã | Quyết định |
|---|---|
| J-03 | Lịch sử lệnh của thợ giữ **90 ngày**. |
| D-RING | Chi tiết đơn của shipper trả danh sách nhẫn của kiện: **mã nhẫn, số thứ tự, chất liệu, size**. Dùng để chọn nhẫn khi báo thiếu hoặc hỏng nhẫn (`ringItemIds`). Không trả giá hay nội dung khắc. |
| D-OPEN | Danh sách chuyến của shipper **luôn trả kèm các chuyến ngày trước còn PUBLISHED hoặc IN_PROGRESS**, có cờ quá ngày. Chỉ để xem và mang kiện về Store, không mở lại thao tác giao. |
| D-PRIV | Việc ẩn thông tin khách (D-R3) áp dụng cho **mọi chỗ đọc**: lịch sử, chi tiết đơn, danh sách chuyến, tọa độ. Không chỉ áp cho route lịch sử. |
| D-B1 | Chi tiết đơn của shipper trả `fulfillmentModeChange` giống phía khách và admin. |
| C-ETA | Chi tiết claim của khách trả **ngày dự kiến xong**, lấy từ `targetCompletionAt` (chỉ ngày, giờ VN). Giá trị là null khi chưa đặt hoặc claim đã xong. Không lộ SLA nội bộ. |
| QA-01 | **Bỏ.** File Mobile ghi rõ tài khoản QA, dữ liệu mẫu và nghiệm thu không thuộc đợt BE này. |
| Tách plan | Phần gửi bù thông báo của Commerce (outbox, gửi lại, chống trùng) làm **plan riêng sau Plan C**. Phần tạo lại ảnh nhận diện AR làm **plan AR riêng**, cùng Python khi đã chọn engine. |
| AR-PIN | Giữ hành vi hiện tại: chủ thẻ đã đăng nhập lấy được ảnh nhận diện mà không cần PIN; nội dung Memory vẫn cần PIN. |
| Tài liệu | Sau khi release, BE viết file phản hồi theo mẫu mục 10.2 của file Mobile, cho từng mã X/C/J/D/AR. Kèm các bảng: đọc lại sau ghi, sự kiện thông báo, ma trận dịch vụ claim (J-04), ma trận loại bước (J-06). Các mục Q-01…Q-11 do người khác chốt thì ghi `BLOCKED_DECISION` kèm người chịu trách nhiệm. |

## 3. Việc cần làm

### 3.1 App thợ (Operations production + Gateway, quyền `PRODUCTION_STEP_EXECUTE`)

| # | Việc | Ghi chú kỹ thuật (từ rà code) |
|---|---|---|
| J-01 | Route đọc mới `GET /production/work-orders/{workOrderId}/materials`, theo lần sản xuất hiện tại, chỉ cho phân công ACTIVE. | Vật tư nằm ở Commerce (`inventory.allocations`, `inventory_movements` theo `production_attempt_id`). Operations đọc qua port Commerce, không SQL chéo. Kế hoạch lấy từ `step_snapshot_json` (`readStepMaterials`). Báo thiếu là sự cố `MATERIAL_SHORTAGE` của lệnh. Commerce lỗi thì trả lỗi rõ ràng, không trả danh sách rỗng. |
| J-02 | Thêm vào bản đọc hồ sơ gốc cho thợ: `originalPackage { packageId, packageVersion, ringItemVersionId, lockId, source: LOCK\|LATEST_COMPLETED_ATTEMPT, engraving.svgUrl (300 s) }`. Báo lỗi rõ khi không có hồ sơ gốc. | `detail()` chỉ thêm `packageVersion` khi managed. Claim tìm gói ở `prisma-claim-work-order.repository.ts` (`ORIGINAL_PACKAGE_MISSING`). Nhẫn NONE không có engraving là hợp lệ. |
| J-03 | Route `GET /production/work-orders/history` (lệnh có phân công của mình, ACTIVE hoặc ENDED, trong **90 ngày**) và `GET /production/work-orders/{id}/history-detail`, chỉ đọc. | Phân công có `unassigned_at`. QC nằm ở `qc_results`. Dòng dõi lệnh qua `parent_attempt_id`, `attempt_type`, tiền tố `WO-RW-`/`WO-RM-`. Chỉ trả bước do chính thợ hoàn thành; ẩn phần sau khi bị thu hồi. Phân biệt vòng QC khi REWORK dùng lại attempt. |
| J-04 | Thêm `claimContext { claimType, serviceCode, targetSize?, custodyHolder, holderIsMe, quotePaid?, blockers[] }` vào chi tiết lệnh claim. | Điều kiện hiện có ở `requireClaimWork` (`work-order-execution.use-cases.ts`): claim `RESOLUTION_IN_PROGRESS`, người giữ JEWELER là thợ này, báo giá đã trả khi cần. `blockers` dùng mã ổn định. |
| J-05a | Chi tiết lệnh trả `completedAt` cấp lệnh và `qcRound` (lần sản xuất + trạng thái chờ QC). | `complete()` đã ghi `completed_at`; attempt chuyển `AWAITING_QC`. |
| J-05b | Chi tiết lệnh trả `orderStatus` hiện tại, đọc từ Commerce. Commerce không trả lời thì ghi rõ trạng thái là chưa biết. | Hiện chỉ có trong response của `start`. |
| J-05c | `incidents[]` trả cả sự cố đã xử lý: `status`, `resolution`, `resolvedAt`, `canContinue`. | Hiện query lọc `OPEN_INCIDENTS = PENDING`. Phải bỏ bộ lọc này, không chỉ thêm trường. |

### 3.2 App shipper (Operations fulfillment + Gateway, quyền `DELIVERY_ACCEPT`)

| # | Việc | Ghi chú kỹ thuật |
|---|---|---|
| D-S6 | `OwnDeliveryDetail` thêm `previousAttempt { deliveryId, attemptNo, status, failureReason }`, `nextDeliveryId?`, `appointment { appointmentId, date, window, status }`, `redeliveryFee: FREE\|PAID\|UNPAID`. | `parent_delivery_id`, `adjustment_amount` có sẵn. Trạng thái thanh toán suy từ sự kiện tài chính `PAID_IN_TIME`. |
| D-S7/S8 | Thêm `returnReceipt { receiptId, receivedAt }` cho mỗi kiện/lượt. Dashboard thêm tổng hợp đối soát (`deliveredCount`, `returnedReceivedCount`, `pendingCount`, `closeReady`). **Sửa** CLOSE để kiểm biên nhận hoàn theo đúng chuyến. | Biên nhận là sự kiện `STORE_RETURN_RECEIVE`. Khi đóng chuyến, kiểm `tripId` trong payload. Ghi rõ mỗi số đếm tính trên tập kiện nào và cách xử lý điểm bị rút. |
| D-R3 | Route `GET /fulfillment/deliveries/history?from&to&page&limit`, lùi tối đa 30 ngày. | Bắt đầu từ chuyến của shipper; không lọc điểm bị rút mà đánh dấu `removed`. Ẩn PII theo D-PRIV. |
| D-QR | `OwnDeliveryHandoverSession` thêm `verificationExpiresAt`, `canComplete`. | Luồng khách đã tính `verificationExpiresAt` (`delivery-handover.use-cases.ts`). `canComplete` chỉ để hiển thị; thao tác hoàn tất vẫn tự kiểm. |
| D-RING | Chi tiết đơn của shipper thêm `rings[] { ringItemId, itemNo, materialName, size }` của đúng kiện. | Dùng lại cách đọc nhẫn của dispatch-manifest (đọc Commerce), nhưng **không** mở route `dispatch-manifest` (cần `DELIVERY_DISPATCH`) cho shipper. Báo ngoại lệ vẫn kiểm `ringItemIds` thuộc đơn. |
| D-OPEN | Danh sách chuyến của shipper (`listWith` trong `prisma-delivery-trip.repository.ts`, hiện lọc `trip_date` theo khoảng ngày) thêm các chuyến ngày trước của chính shipper còn PUBLISHED/IN_PROGRESS, kèm cờ `overdue: true`. | Không đổi quy tắc START_TRIP (chỉ đúng ngày). Danh sách đơn đang giữ (`listAssignedDeliveries`) đã lọc theo trạng thái, không cần sửa. |
| D-PRIV | Ẩn tên, SĐT, địa chỉ chi tiết, tọa độ ở chi tiết đơn, danh sách chuyến và lịch sử khi chuyến CLOSED hoặc phân công đã hết. | Hiện chi tiết đơn của chuyến CLOSED vẫn trả người nhận và địa chỉ (`shipper-delivery-queries.ts`). |
| D-B1 | Chi tiết đơn của shipper thêm `fulfillmentModeChange { originalMode, changedAt, reason } \| null`. | Đọc từ Commerce (trường Plan D đã có trên chi tiết đơn). Commerce lỗi thì trả null kèm trạng thái chưa biết, không làm hỏng cả bản đọc. |

### 3.3 App khách (Operations after-sales + Gateway)

| # | Việc | Ghi chú kỹ thuật |
|---|---|---|
| C-ETA | `OwnClaimDetailsDto` thêm `estimatedCompletionDate` (YYYY-MM-DD, giờ VN). Giá trị là null khi chưa đặt `targetCompletionAt` hoặc claim đã READY_FOR_RETURN/CLOSED/CANCELLED. | Nguồn là `targetCompletionAt` (Manager đặt qua `PUT /admin/claims/{claimId}/target-completion`). Không trả hạn SLA nội bộ. |

## 4. Thứ tự

1. P0: J-05a/b/c, D-S7/S8 (kèm sửa lỗi đóng chuyến), D-QR, J-01, D-RING, D-OPEN, D-PRIV.
2. P1: J-04, D-S6, D-B1, J-02, J-03, D-R3, C-ETA.
3. Sau release: viết file phản hồi cho Mobile (mục 2.2 "Tài liệu").
4. Plan riêng, sau Plan C: outbox thông báo Commerce; tạo lại ảnh nhận diện AR.

## 5. Test chính

- [ ] Thợ ngoài phân công không đọc được vật tư, hồ sơ, claim của lệnh. Lịch sử không lộ phần thợ khác làm, không trả lệnh quá 90 ngày.
- [ ] J-05: mất response sau start, complete step, complete lệnh hoặc laser thì đọc lại xác nhận được đã ghi. Sự cố đã xử lý hiển thị kết quả.
- [ ] D-S7/S8: kiện bị xếp lại sang chuyến mới thì biên nhận của chuyến cũ không làm chuyến mới đóng được.
- [ ] D-R3/D-PRIV: chuyến trước hôm nay, điểm bị rút; PII bị ẩn ở cả chi tiết đơn và danh sách chuyến sau khi đóng chuyến hoặc hết phân công.
- [ ] D-QR: đã quét QR quá 15 phút thì `canComplete=false`.
- [ ] D-RING: chỉ trả nhẫn của đúng kiện; báo ngoại lệ với nhẫn ngoài đơn vẫn 409.
- [ ] D-OPEN: chuyến hôm qua còn IN_PROGRESS hiện trong danh sách hôm nay với `overdue`; START_TRIP chuyến đó vẫn bị chặn.
- [ ] C-ETA: khách chỉ thấy ngày dự kiến của claim của mình; null sau khi claim xong.

## 6. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Rà code + chốt | Chốt 12 mục; chưa mục nào được sửa trước đó | Chat; báo cáo 2 subagent |
| 10/12/2026 | Hợp nhất file 3 app | Thêm D-RING, D-OPEN, D-PRIV, D-B1, C-ETA; J-03 chốt 90 ngày; bỏ QA-01; tách outbox thông báo và AR thành plan riêng | Chat; `MEMORA_BE_FULL_INTEGRATION_3_APPS.md` |
| 10/12/2026 | Triển khai + release | 2 agent Opus (2 worktree); verify 817 test, boot 381 thao tác; release `main@3f57c92`, không migration | Commit `5eab5bb`, `7eac692` |

## 7. Chi tiết đã chọn khi triển khai

- **J-01:** Commerce có thêm RPC chỉ đọc `ListProductionAttemptMaterials`. Dòng vật tư có `source` là `PLANNED` hoặc `ADDITIONAL`. Phần còn thiếu = max(kế hoạch − đã cấp, 0). Kế hoạch lấy từ snapshot bước của mọi lệnh cùng lần sản xuất. Commerce lỗi thì trả 503.
- **J-02:** `originalPackage.source` là `LATEST_COMPLETED_ATTEMPT` cho lệnh claim, `LOCK` cho các lệnh khác. Lệnh không có hồ sơ trả 409 `ORIGINAL_PACKAGE_MISSING`; thực tế không xảy ra vì danh sách lệnh đang giao chỉ gồm lệnh đã có hồ sơ.
- **J-03:**
  - Một lệnh nằm trong lịch sử nếu thợ có phân công ACTIVE hoặc ENDED trên lệnh đó, và phân công bắt đầu, kết thúc hoặc lệnh hoàn thành trong 90 ngày.
  - Khi phân công đã kết thúc, mọi thứ sau `unassigned_at` bị ẩn.
  - Lịch sử sắp theo thời điểm tạo lệnh.
- **J-04:** mã chặn là `CLAIM_NOT_IN_RESOLUTION`, `RING_NOT_HELD_BY_ME`, `SERVICE_QUOTE_UNPAID`, `SERVICE_QUOTE_STATUS_UNKNOWN`. `quotePaid` chỉ có khi claim đang `WAITING_SERVICE_QUOTE`.
- **J-05:** `orderStatus` là `UNKNOWN` khi Commerce không trả lời. `canContinue` = sự cố đã RESOLVED và cùng bước không còn sự cố PENDING khác.
- **D-S6:** `redeliveryFee` là null ở lượt đầu; phí 0đ là `FREE`; `PAID` khi có `PAID_IN_TIME`.
- **D-S7/S8:** số đối soát chỉ tính các điểm còn trên chuyến. CLOSE chỉ tính biên nhận `STORE_RETURN_RECEIVE` của cùng `tripId`.
- **D-R3:**
  - Ngày theo giờ VN, mặc định 30 ngày gần nhất. `limit` mặc định 20, tối đa 50.
  - Chuyến CANCELLED chỉ hiện nếu đã từng phát hành.
  - Điểm bị gỡ lúc chuyến còn DRAFT không hiện. Điểm bị gỡ sau khi phát hành hiện với `removed: true`.
- **D-PRIV:**
  - Chuyến CLOSED thì chi tiết đơn ẩn tên, SĐT, địa chỉ chi tiết, chỉ giữ `area` và có cờ `piiHidden`.
  - Lịch sử không bao giờ trả thông tin liên hệ.
  - Đơn đã hết phân công trả 404 trên route chi tiết.
- **D-B1:** có thêm `fulfillmentModeChangeStatus` (`KNOWN` hoặc `UNKNOWN`). Trường được đọc qua `GetPickupOrderContext` của Commerce. RPC này có khoá dòng đơn trong một giao dịch đọc ngắn; đây là hành vi có sẵn từ trước, chưa sửa.
- **C-ETA:** `estimatedCompletionDate` là null cả khi claim REJECTED.
