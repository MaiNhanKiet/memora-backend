# Mobile Tech Lead handoff (09/12) — kế hoạch BE

## 1. Metadata

- Nguồn: `BE_HANDOFF_TECHLEAD_MOBILE_ALL_APPS_OPEN_ISSUES.md` (Tech Lead Mobile, đối chiếu `dev@71f6f15`, `main@42c96a3`). Bản này lọc backlog cũ, chưa tính release `main@fa78914`.
- Hiện trạng code rà ở `dev@dc2a020` (sau release `fa78914`).
- Plan status: APPROVED (Kiệt chốt bằng câu hỏi 09/12/2026: toàn bộ mục 5 theo đề xuất). M5 chờ Mobile báo `redirectUri` thật.
- Updated: 09/12/2026

## 2. Phân loại

| ID                                                                          | Kết luận                                                                                        | Gói |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --- |
| C-02                                                                        | **Đã xong** ở `fa78914` (primary identity khi đăng nhập). Khách cần đăng nhập lại.              | —   |
| C-12 (Final QC Sales FP/SW)                                                 | **Đã xong** ở `42c96a3`. Còn QC Claim chưa kiểm khắc.                                           | M8  |
| C-01                                                                        | Cấu hình: bản build dùng `memoramobile`, allowlist chỉ có `exp://*,memora://auth`.              | M5  |
| D-R1                                                                        | Cần BE (P0-R).                                                                                  | M1  |
| J-R01–03                                                                    | Cần BE (P0-R).                                                                                  | M2  |
| C-04                                                                        | Cần BE (P0-W): lệch Swagger và **lỗi thật** `memoryEnabled:false` / `targetSize:0` bị bỏ qua.   | M3  |
| C-08                                                                        | Cần BE (P0-W): khách không thấy lý do đơn đã trả mà chưa khoá; return URL custom scheme bị 400. | M4  |
| D-R4                                                                        | Cần BE (P1): inbox chỉ cho Delivery Staff, thiếu unread count / mark-all.                       | M6  |
| J-W*, J-T02–03, D-S1–S8 (X-RECOVERY)                                        | Cần BE theo từng lệnh (P0-W). Khối lớn nhất.                                                    | M7  |
| C-03, C-05, C-06, C-07, C-09, C-10, C-11, C-13                              | Product/BA/QA quyết hoặc cung cấp dữ liệu; BE chỉ hỗ trợ payload/fixture.                       | —   |
| D-R2, D-R3, J-R04, J-R05, J-R07, J-W03, J-W04, J-W06, J-T01, J-T04–07, D-S6 | Phụ thuộc quyết định mục 5; làm sau khi chốt.                                                   | Sau |

## 3. Hiện trạng đã rà (dev)

- **D-R1** `GET /fulfillment/deliveries/assigned` ([delivery.controller.ts:282-302](../../../apps/api-gateway/src/modules/fulfillment/delivery/controllers/delivery.controller.ts#L282-L302)) gọi song song `ListAssignedDeliveries` và `ListOwnDeliveryTrips` (hôm nay + 6 ngày), trả hai mảng không ghép.
  - `deliveries[]` loại `DELIVERED`, `RETURNED_TO_STORE` và delivery của claim ([prisma-delivery.repository.ts:451-484](../../../apps/operations-service/src/modules/fulfillment/delivery/infrastructure/prisma-delivery.repository.ts#L451-L484)); query chỉ nhận `status=ASSIGNED`, bỏ trống thì lấy tập rộng (ngầm).
  - `trips[]` có `tripId, date, shipperId, capacity, status, revision, stops[]`; **trả cả chuyến DRAFT và CLOSED** cho shipper; `published_at`, `started_at`, `closed_at` có trong DB nhưng không trả.
- **J-R01–03** list `GET /production/work-orders/assigned` và detail `GET /production/work-orders/:id`: không trả mã WO/đơn, tên nhẫn, vật liệu, gói cá nhân hoá, loại việc, `assignedAt`, mã phân công, tiến độ. Scope lệch: list đòi assignment ACTIVE + (Sales: package CURRENT + lock ACTIVE / Claim: không kiểm), detail chỉ đòi assignment ACTIVE ([prisma-work-order.repository.ts:1385-1438](../../../apps/operations-service/src/modules/production/work-orders/infrastructure/prisma-work-order.repository.ts#L1385-L1438)).
- **C-04** ORDER-008/009 trả thẳng gRPC. Swagger ghi `versionId/versionNumber/isCurrent/newVersionId`, wire là `id/versionNo/…`; không có `isCurrent`. Proto3 bỏ `false`, nên `memoryEnabled:false` vắng khi đọc; request `bool memory_enabled = 6` không optional nên PATCH `false` thành `undefined` và Commerce bỏ qua ([prisma-ordering-ring-items.delegate.ts:379-380](../../../apps/commerce-service/src/modules/ordering/ordering-core/infrastructure/prisma-ordering-ring-items.delegate.ts#L379-L380)).
- **C-08** khách `GET /orders/:orderId` không có lý do chờ; staff có `attentionReason`, `stockShortages`, route retry (R54). `returnUrl/cancelUrl` dùng `@IsUrl` mặc định nên `memora://…` trả 400.
- **D-R4** `/notifications` chỉ cho `DELIVERY_ACCEPT`; có list và mark-read từng mục; không unread count, mark-all, lọc chưa đọc.

## 4. Gói việc

### M1 — D-R1 Deliverer: bản đọc chuyến được giao (Operations fulfillment + Gateway)

- Trip trả thêm `publishedAt`, `startedAt`, `closedAt` (ISO có offset, nullable); không dùng `updatedAt` thay.
- Shipper chỉ thấy chuyến `PUBLISHED`, `IN_PROGRESS`, `CLOSED` (DRAFT theo quyết định Q05).
- `stops[]` có đủ `deliveryId, orderId, attemptNo, status` của từng điểm, **kể cả điểm đã giao/đã hoàn** trong chuyến; mỗi stop ghép theo `deliveryId`, không theo `orderId`.
- Đọc nhất quán: một RPC mới `GetOwnDeliveryDashboard` đọc trips + deliveries trong cùng transaction (hoặc trả `asOf` + `revision` từng chuyến để client tự đọc lại). Đề xuất RPC gộp, giữ route cũ.
- Query `status` có mặc định rõ ràng trong DTO và Swagger.
- Không migration.

### M2 — J-R01–03 Jeweler: list/detail Work Order được giao (Operations production + Gateway, Commerce hỗ trợ metadata)

- Trả thêm: `workOrderNo`, `orderNo` (từ Commerce context hoặc snapshot đã lưu), `ringName`/`templateName`, `materialName`, `personalizationPackage` (theo snapshot của lock/package, không lấy catalog hiện tại), `targetSize` kèm đơn vị, `workType` (`SALES` | `REWORK` | `REMAKE` | `CLAIM` + `claimServiceCode`), `currentStep` và `progress` (`completedSteps/totalSteps`), `assignedAt`, `assignmentId` (mỗi lần giao là một id mới, nhận ra A → B → A).
- Thống nhất scope list = detail: Sales cần assignment ACTIVE + package CURRENT + lock ACTIVE; Claim cần assignment ACTIVE (giữ nhánh package gốc). Detail ngoài scope trả 404 không lộ tồn tại.
- Paging ổn định: sort `assigned_at desc, id`.
- Không migration (`work_order_assignments.assigned_at` đã có).

### M3 — C-04 ORDER-008/009 (Commerce + Gateway)

- Sửa lỗi: proto request PATCH đổi `memory_enabled` và `target_size` sang `optional` (wire tương thích); Commerce phân biệt `false`/`0` với vắng. Response GET đặt `memoryEnabled` luôn có mặt (`optional bool` hoặc map tường minh ở Gateway).
- Gateway thêm mapper và DTO khớp wire thật; thêm `isCurrent` (so với `current_version_id` của ring item). Giữ tên field wire hiện có (`id`, `versionNo`), sửa Swagger theo wire, không đổi tên để khỏi phá client.
- Chốt (CQ04): khi nào được đổi riêng `memoryEnabled`, có tính lượt sửa V2 không, ảnh hưởng quote và thẻ Memory.

### M4 — C-08 đơn đã trả mà chưa khoá + return URL (Commerce + Gateway)

- `GET /orders/:orderId` trả thêm `productionWait` cho khách: `{ state: WAITING_LOCK | RETRYING | NEEDS_STORE_ACTION, reasonCode }` ánh xạ từ `payment_attention_reason` sang mã an toàn cho khách (không lộ chi tiết tồn kho, không cấp quyền R54).
- `returnUrl/cancelUrl` nhận custom scheme nằm trong allowlist (dùng lại `MOBILE_REDIRECT_URIS` hoặc biến riêng `PAYMENT_RETURN_URI_ALLOWLIST`); ngoài danh sách vẫn 400. Chốt CQ01.
- Không migration.

### M5 — C-01 cấu hình scheme (không code)

- Chốt với Mobile `redirectUri` thật của bản build; thêm đúng URI (ví dụ `memoramobile://auth`) vào `MOBILE_REDIRECT_URIS` của `gateway.env`, hoặc Mobile đổi scheme về `memora`.

### M6 — D-R4 inbox (Experience + Gateway)

- Thêm `unreadCount` vào list, lọc `unread=true`, `POST /notifications/read-all`. Mở inbox cho các vai trò staff khác khi có event (chốt Q09 event nào bắt buộc).

### M7 — X-RECOVERY đọc lại sau thao tác ghi (Operations + Gateway)

- Làm theo từng lệnh, ưu tiên mở rộng GET hiện có: mỗi lệnh ghi trả hoặc đọc lại được `requestId`, kết quả, actor/time, revision; gửi lại cùng `requestId` trả kết quả cũ; khác payload trả 409 mã ổn định.
- Thứ tự: Deliverer QR verify / complete / failed → nhận kiện (STAFF_RECEIVE) → Jeweler start / complete step / submit QC → laser authorize / execution → các lệnh còn lại.
- Lập plan con chi tiết từng lệnh sau khi M1, M2 xong.

### M8 — C-12 QC Claim kiểm khắc (nếu Q10 chốt cần)

- Claim QC cho nhẫn FP/SW có REMAKE/RE_ENGRAVING: nhận và bắt buộc `checklist.engraving` như Final QC Sales.

## 5. Quyết định đã chốt (Kiệt, 09/12/2026, theo đề xuất)

| ID   | Câu hỏi                                   | Đề xuất                                                                                         |
| ---- | ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| CQ01 | Scheme bản build; PayOS return/cancel URL | Giữ scheme hiện có và thêm vào allowlist; return URL custom scheme qua allowlist (M4).          |
| CQ04 | `memoryEnabled` trong chỉnh version       | Đổi riêng được trước Final Confirmation, không tính lượt V2.                                    |
| CQ06 | AR bắt buộc trong release?                | Nếu có: deploy worker 1.1.0 rồi bật 2 cờ.                                                       |
| Q01  | Hạn của Jeweler                           | Hiển thị theo ngày giao việc (`assignedAt`), không có deadline riêng.                           |
| Q02  | Lịch sử sau reassign                      | Release đầu chỉ current assignment.                                                             |
| Q03  | Bằng chứng giao/giao hụt/hoàn             | Dùng QR/receipt/custody/reason hiện có; chưa bắt ảnh.                                           |
| Q04  | Điểm quét QR                              | Quét từ chi tiết điểm giao.                                                                     |
| Q05  | Shipper thấy chuyến DRAFT?                | Không; chỉ PUBLISHED trở đi.                                                                    |
| Q09  | Notification                              | Inbox + unread count + mark-all; event bắt buộc: phát hành chuyến, đổi lịch, thu hồi phân công. |
| Q10  | Kiểm khắc ở QC Claim                      | Có, cho Claim có khắc lại (M8).                                                                 |
| Q11  | Một hay nhiều kiện mỗi điểm               | Một kiện mỗi điểm giao (khớp `packageCode` hiện tại).                                           |
| Q12  | Shipper đề xuất ngày                      | Không; chỉ xem kết quả.                                                                         |
| Q14  | Phạm vi app nhân viên                     | Đọc trước, mở thao tác khi M7 của lệnh đó xong.                                                 |

## 6. Thứ tự đề xuất

1. M5 (cấu hình), M3 (lỗi thật), M1, M2 — P0.
2. M4, M6.
3. M7 theo từng lệnh; M8 nếu Q10 chốt.

## 7. Nhật ký

| Ngày  | Việc                                    | Kết quả                                        |
| ----- | --------------------------------------- | ---------------------------------------------- |
| 09/12 | Rà file Tech Lead và code `dev@dc2a020` | Lập plan M1–M8; C-02 và Final QC Sales đã đóng |
| 09/12 | Làm M1, M2, M3, M4, M6, M8 | Đã merge `dev`, verify kèm build PASS (352 thao tác). M5: Mobile dùng scheme `memora`, không cần sửa env. M7 chưa làm. |
