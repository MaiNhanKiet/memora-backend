# Plan C · App thợ (Jeweler) và app shipper (Deliverer): đọc theo phân công, khôi phục, lịch sử

## 1. Thông tin

- Nguồn: `C:\Users\kietmn\Downloads\fix\MEMORA_BE_HANDOFF_JEWELER_DELIVERER.md` (Mobile rà `main@d10a650`).
- Service: Operations (production, fulfillment), Commerce (đọc vật tư, trạng thái phí qua port), IAM (tài khoản QA), Gateway.
- Trạng thái plan: APPROVED (Kiệt chốt từng mục trong chat 10/12/2026). Chưa triển khai.
- Nguyên tắc: chỉ thêm API **đọc** theo phân công của chính thợ/shipper; không mở quyền Manager, Store hay Finance cho Mobile; không đổi cơ chế ghi hiện có.
- Đã rà code (2 subagent haiku, `dev@00987b0`): không mục nào trong file Mobile đã được sửa trước đó.

## 2. Quyết định đã chốt (10/12/2026)

| Mã | Quyết định |
|---|---|
| J-01 | Thợ được giao xem **vật tư của lệnh** theo lần sản xuất hiện tại: kế hoạch, đã cấp (kể cả cấp thêm), đã tiêu hao, còn thiếu, các báo thiếu kèm kết quả xử lý. Không thấy tồn kho. Báo thiếu không tự cấp thêm: Manager xử lý sự cố rồi cấp bằng thao tác hiện có. |
| J-02 | Hồ sơ chế tác gốc: REWORK/REMAKE cùng đơn dùng bản khoá của đơn; hậu mãi dùng bản của lần sản xuất hoàn thành gần nhất (như code). Thợ đọc kèm số phiên bản, URL ký 300 giây. Export GLB/DXF/PDF hoãn. |
| J-03 | Mở **lịch sử chỉ đọc**: thợ xem lại lệnh mình đã làm hoặc bị thu hồi: các bước mình hoàn thành, kết quả QC từng vòng, lệnh làm lại nối tiếp. Không quyền ghi; không thấy phần thợ khác làm sau khi đổi phân công. (Thay Q02 ngày 09/12.) |
| J-04 | Lệnh claim trả thêm: loại claim, dịch vụ, size mục tiêu (chỉnh cỡ), người đang giữ nhẫn, báo giá đã thanh toán chưa (có/không, không số tiền), danh sách lý do chưa thể bắt đầu/hoàn thành. Giữ nguyên ai được làm gì. |
| J-05 | Bổ sung readback: biên nhận hoàn thành lệnh (thời điểm, vòng QC), trạng thái đơn đồng bộ, sự cố đã xử lý (kết quả, thời điểm, có được tiếp tục không). Không cần quyết định thêm. |
| D-S6 | Shipper thấy: lượt thứ mấy, lượt trước (mã, kết quả, lý do thất bại), lịch hẹn hiện tại, phí: **Miễn phí / Đã thanh toán / Chưa thanh toán** (chưa thanh toán thì không giao). Không thấy số tiền hay giao dịch. |
| D-S7/S8 | Shipper đọc được trạng thái chờ hoàn/đã nhận, biên nhận hoàn (mã, thời điểm) theo từng kiện và lượt, tổng hợp đối soát chuyến và thời điểm đóng. Shipper không xác nhận hoàn hay đóng chuyến. **Sửa lỗi:** điều kiện đóng chuyến phải kiểm biên nhận hoàn đúng chuyến (hiện kiểm theo kiện, biên nhận chuyến cũ có thể được tính sau khi xếp lại). |
| D-R3 | Lịch sử 30 ngày các chuyến của chính shipper, phân trang, gồm chuyến đã đóng/huỷ, điểm bị rút, lượt cũ. Khi hết phân công hoặc chuyến đã đóng: ẩn tên, SĐT, địa chỉ chi tiết (giữ quận/phường, mã đơn, kết quả). |
| D-QR | Readback phiên QR thêm `verificationExpiresAt` và `canComplete` (đã quét nhưng quá 15 phút thì không hoàn tất được). Không cần quyết định thêm. |
| QA-01 | BE tạo thêm 1 shipper và 1 thợ gắn nhãn `[QA-MOBILE]` trên production qua API quản trị (có audit); dữ liệu tạo qua luồng API thật, không thanh toán tiền thật; ca sau thanh toán chờ đơn thật. Mật khẩu gửi kênh riêng. Có bảng mã fixture và kết quả mong đợi. |

## 3. Việc cần làm

### 3.1 App thợ (Operations production + Gateway, quyền `PRODUCTION_STEP_EXECUTE`)

| # | Việc | Ghi chú kỹ thuật (từ rà code) |
|---|---|---|
| J-01 | Route đọc mới `GET /production/work-orders/{workOrderId}/materials` (lần sản xuất hiện tại; phạm vi phân công ACTIVE) | Vật tư nằm ở Commerce (`inventory.allocations`, `inventory_movements` theo `production_attempt_id`); Operations đọc qua port Commerce, không SQL chéo. Kế hoạch lấy từ `step_snapshot_json` (`readStepMaterials`). Báo thiếu = sự cố `MATERIAL_SHORTAGE` của lệnh. |
| J-02 | Bản đọc hồ sơ gốc cho thợ: `originalPackage { packageId, packageVersion, ringItemVersionId, lockId, source: LOCK|LATEST_COMPLETED_ATTEMPT, engraving.svgUrl (300 s) }`; lỗi rõ khi không có hồ sơ gốc | `detail()` chỉ thêm `packageVersion` khi managed; claim tìm gói ở `prisma-claim-work-order.repository.ts` (`ORIGINAL_PACKAGE_MISSING`). |
| J-03 | Route lịch sử `GET /production/work-orders/history` (lệnh có phân công của mình, ACTIVE hoặc ENDED) và `GET /production/work-orders/{id}/history-detail` chỉ đọc | Phân công có `unassigned_at`; QC ở `qc_results`; dòng dõi qua `parent_attempt_id`, `attempt_type`, tiền tố `WO-RW-`/`WO-RM-`. Chỉ trả bước do chính thợ hoàn thành; ẩn phần sau khi bị thu hồi. Thời gian giữ: chốt khi làm (đề xuất 90 ngày). |
| J-04 | Thêm `claimContext { claimType, serviceCode, targetSize?, custodyHolder, holderIsMe, quotePaid?, blockers[] }` vào chi tiết lệnh claim | Điều kiện hiện có ở `requireClaimWork` (`work-order-execution.use-cases.ts`): claim `RESOLUTION_IN_PROGRESS`, người giữ JEWELER = thợ, báo giá đã trả khi cần. `blockers` dùng mã ổn định. |
| J-05a | Chi tiết lệnh trả `completedAt` cấp lệnh và `qcRound` (lần sản xuất + trạng thái chờ QC) | `complete()` đã ghi `completed_at`, attempt `AWAITING_QC`. |
| J-05b | Chi tiết lệnh trả `orderStatus` hiện tại (đọc từ Commerce) | Hiện chỉ có trong response của `start`. |
| J-05c | `incidents[]` trả cả sự cố đã xử lý: `status`, `resolution`, `resolvedAt`, `canContinue` | Hiện lọc `OPEN_INCIDENTS = PENDING`. |

### 3.2 App shipper (Operations fulfillment + Gateway, quyền `DELIVERY_ACCEPT`)

| # | Việc | Ghi chú kỹ thuật |
|---|---|---|
| D-S6 | `OwnDeliveryDetail` thêm `previousAttempt { deliveryId, attemptNo, status, failureReason }`, `nextDeliveryId?`, `appointment`, `redeliveryFee: FREE|PAID|UNPAID` | `parent_delivery_id`, `adjustment_amount` có sẵn; trạng thái thanh toán suy từ sự kiện tài chính `PAID_IN_TIME`. |
| D-S7/S8 | Thêm `returnReceipt { receiptId, receivedAt }` mỗi kiện/lượt; dashboard thêm tổng hợp đối soát (`deliveredCount`, `returnedReceivedCount`, `pendingCount`, `closeReady`); **sửa** CLOSE kiểm biên nhận hoàn theo đúng chuyến | Biên nhận = sự kiện `STORE_RETURN_RECEIVE`; kiểm `tripId` trong payload khi đóng chuyến. |
| D-R3 | Route `GET /fulfillment/deliveries/history?from&to&page&limit` (tối đa 30 ngày lùi) | Bắt đầu từ chuyến của shipper (không lọc điểm bị rút, đánh dấu `removed`); ẩn PII theo quyết định. |
| D-QR | `OwnDeliveryHandoverSession` thêm `verificationExpiresAt`, `canComplete` | Luồng khách đã tính `verificationExpiresAt` (`delivery-handover.use-cases.ts`). |

### 3.3 Dữ liệu nghiệm thu (QA-01)

- Tạo qua API quản trị IAM: `qa-mobile-shipper-b@…`, `qa-mobile-jeweler-b@…` (vai trò DELIVERY_STAFF, JEWELER), nhãn `[QA-MOBILE]` trong tên.
- Tạo dữ liệu qua luồng API thật (không SQL), không giao dịch PayOS thật; ghi bảng mã fixture (workOrderId, attemptId, claimId, deliveryId, tripId) và kết quả mong đợi vào file gửi Mobile.
- Cần Kiệt duyệt trước khi tạo tài khoản trên production.

## 4. Thứ tự

1. Ưu tiên P0: J-05a/b/c, D-S7/S8 (kèm sửa lỗi đóng chuyến), D-QR, J-01.
2. P1: J-04, D-S6, J-02, J-03, D-R3.
3. QA-01 sau khi code release.

## 5. Test chính

- [ ] Thợ ngoài phân công không đọc được vật tư, hồ sơ, claim của lệnh; lịch sử không lộ phần thợ khác.
- [ ] J-05: mất response sau start/complete step/complete lệnh/laser → đọc lại xác nhận đã ghi; sự cố đã xử lý hiển thị kết quả.
- [ ] D-S7/S8: xếp lại kiện → biên nhận chuyến cũ không làm chuyến mới đóng được.
- [ ] D-R3: chuyến trước hôm nay, điểm bị rút; PII ẩn sau khi hết phân công.
- [ ] D-QR: đã quét quá 15 phút → `canComplete=false`.

## 6. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
|---|---|---|---|
| 10/12/2026 | Rà code + chốt | 12 mục chốt; chưa mục nào đã sửa trước đó | Chat; báo cáo 2 subagent |
