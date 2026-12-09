# FE handoff `F1FFB81` — kế hoạch xử lý

## 1. Metadata

- Nguồn: `BE_HANDOFF_OPEN_F1FFB81_2026-12-09.md` (FE, đối chiếu `dev@f1ffb81`). Phản hồi BE đã ghi vào chính file đó (3 cột cho từng mục, cùng mục 3 "Phản hồi BE").
- Quyết định: Kiệt chốt bằng câu hỏi ngày 09/12/2026.
- Plan status: AWAITING_APPROVAL (quyết định đã chốt; từng gói việc chờ lệnh làm)
- Updated: 09/12/2026

## 2. Kết quả rà soát

| Mục FE                                                | Kết luận                                                                                                                                                                                                                                                                                                                                                      | Gói việc                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| MF02-QC01 Final QC đơn FP/SW                          | Đã release `main@42c96a3`                                                                                                                                                                                                                                                                                                                                     | —                                    |
| MF04-QC01 QC claim trả phí so nhầm ID                 | Không phải lỗi: lần sản xuất của claim được tạo với `id = decisionEventId` ([prisma-work-order.repository.ts](../../../apps/operations-service/src/modules/production/work-orders/infrastructure/prisma-work-order.repository.ts) `production_attempts.create({ id: decisionEventId })`), nên `finance.decisionEventId === attemptId` khi đã trả đúng báo giá | — (tuỳ chọn: thêm spec khoá hành vi) |
| MF02-CANCEL01 Tiếp quản yêu cầu huỷ kẹt `PROCESSING`  | Lỗi thật: use case bắt `approvedCost` + `costEvidence` nhưng repository dùng quyết định đã lưu                                                                                                                                                                                                                                                                | WP-C1                                |
| MF03-PICKUP01 Nhẫn hỏng/thiếu trước bàn giao tại quầy | Thiếu thật: `RING_MISSING`/`RING_DAMAGED` chỉ có ở sự cố xuất kho của chuyến giao                                                                                                                                                                                                                                                                             | WP-C2                                |
| MF03-02 D-3 có lưu phản hồi                           | Giữ nguyên: D-3 chỉ email nhắc (Leader B4). BA sửa wording                                                                                                                                                                                                                                                                                                    | —                                    |
| DATA-01 Thực thi quyền dữ liệu                        | Chốt thực thi trong Portal                                                                                                                                                                                                                                                                                                                                    | WP-C3                                |
| CAT-GLB01 Upload GLB và mapping                       | Chốt upload trong Portal, GLB chờ áp dụng                                                                                                                                                                                                                                                                                                                     | WP-C4                                |

## 3. Gói việc

### WP-C1 — MF02-CANCEL01: route tiếp tục huỷ (Commerce ordering + Gateway)

- Hiện trạng: [order-cancellation.use-cases.ts:137-168](../../../apps/commerce-service/src/modules/ordering/ordering-core/application/order-cancellation.use-cases.ts#L137-L168) kiểm `approvedCost`/`costEvidence` trước khi `repository.begin` dùng lại quyết định đã lưu (`storedDecision`) cho yêu cầu không còn `REQUESTED`.
- Route mới `POST /admin/orders/{orderId}/cancel-requests/{requestId}/resume`, cùng guard với route `decision` hiện có (`@Roles('MANAGER')` + `ORDER_MANAGE_OPERATIONS`).
  - Chỉ nhận khi yêu cầu `PROCESSING`; trạng thái khác `409 CANCELLATION_NOT_RESUMABLE`.
  - Không nhận chi phí, minh chứng hay lý do mới; chạy `applyDecision` với quyết định đã lưu (người duyệt gốc giữ nguyên).
  - Ghi người tiếp quản và thời điểm vào lịch sử yêu cầu.
  - Bấm lại nhiều lần chỉ tạo một nghĩa vụ hoàn tiền (kiểm lại trong `finish`).
- RPC mới (additive) `ResumeOrderCancellation` trong proto ordering + contract.
- `GET /admin/orders/{orderId}/cancel-requests/{requestId}` trả thêm `costEvidence`.
- Test: resume khi `PROCESSING` chạy tiếp bằng quyết định gốc; trạng thái khác `409`; Operations lỗi lần nữa thì vẫn `PROCESSING`; bấm hai lần không tạo hai khoản hoàn.

### WP-C2 — MF03-PICKUP01: sự cố nhẫn trước bàn giao tại quầy (Operations fulfillment + Gateway)

- Route mới cho Store (quyền `PICKUP_HANDOVER`), dự kiến `POST /admin/orders/{orderId}/pickup-exceptions` `{ requestId, issueCode: RING_MISSING | RING_DAMAGED, ringItemIds[], note, evidenceIds[] }` và `GET /admin/orders/{orderId}/pickup-exceptions/{exceptionId}`.
- Điều kiện: đơn nhận tại Store, `READY_FOR_HANDOVER`, chưa hoàn tất bàn giao; nhẫn thuộc đơn.
- Hiệu ứng: huỷ phiên bàn giao và QR đang mở; mở hồ sơ phục hồi bằng đúng cơ chế sự cố xuất kho của chuyến giao ([prisma-delivery-trip.repository.ts:879-938](../../../apps/operations-service/src/modules/fulfillment/delivery/infrastructure/prisma-delivery-trip.repository.ts#L879-L938), `handover-recovery-events`, Commerce `BeginHandoverRecovery`); nhẫn đi Final QC phục hồi, nhẫn còn lại giữ nguyên lịch sử. Đơn giữ trạng thái chưa bàn giao.
- Ảnh bằng chứng: dùng lại cơ chế upload ảnh có sẵn của fulfillment (chốt khi làm).
- **Vướng đã kiểm (09/12):** hồ sơ phục hồi hiện bắt buộc `deliveryId` và `tripId` ([handover-recovery-events.ts:55-90](../../../apps/operations-service/src/modules/fulfillment/handover/infrastructure/handover-recovery-events.ts#L55-L90), `readHandoverRecoveryPayload` trả `undefined` nếu thiếu). Phải mở rộng payload cho nguồn Pickup (ví dụ `source: DISPATCH | PICKUP`, hai trường kia tuỳ chọn khi Pickup) và sửa các chỗ đọc: Final QC (`prisma-final-qc.repository.ts`, 3 chỗ) và Work Order (`prisma-work-order.repository.ts`). Phục hồi vẫn chỉ cho REWORK như luồng chuyến giao (gate G giữ nguyên).
- Test: Pickup mở được sự cố; Delivery bị từ chối (đi đường chuyến giao); QR cũ bị thu hồi; không complete được khi hồ sơ còn mở.

### WP-C3 — DATA-01: thực thi quyền dữ liệu trong Portal (Experience điều phối, IAM, Commerce, Operations)

- Quyết định đã chốt:
  - Admin duyệt (`APPROVE`) rồi bấm Thực thi (`START`). Hệ thống chạy nền theo loại, ghi từng bước vào lịch sử phiếu, tự sang `COMPLETED`/`FAILED`; `FAILED` chạy lại được.
  - `EXPORT_DATA`: ZIP JSON gồm hồ sơ, đơn, thanh toán, claim, consent, ký ức, kèm ảnh vân tay và âm thanh gốc còn lưu. Lưu storage, email link ký 7 ngày cho đúng người yêu cầu, hết hạn xoá file.
  - `DELETE_PERSONALIZATION_DATA`: nhẫn đã khoá sản xuất thì xoá ngay file gốc và bản trung gian; giữ artwork đã khoá (SVG) tới khi hết bảo hành và không còn claim mở rồi tự xoá. Nhẫn chưa khoá thì từ chối, hướng khách huỷ đơn (C2).
  - `DELETE_DIGITAL_MEMORY`: xoá nội dung và media, thu hồi mọi chia sẻ, thẻ chuyển `ERASED` (không nhập lại được; quét AR vẫn nhận nhẫn nhưng không có nội dung).
  - `REVOKE_SHARED_ACCESS`: thu hồi mọi quyền truy cập và lời mời đang chờ.
- Thiết kế dự kiến:
  - Experience (sở hữu phiếu) điều phối bằng job nền (`@app/queue`), gọi các service qua port gRPC mới: IAM xuất hồ sơ; Commerce xuất đơn, thanh toán; Operations xuất claim, consent, nguồn cá nhân hoá và xoá file nguồn; Experience tự xử lý ký ức.
  - Mỗi bước idempotent, ghi vào lịch sử phiếu.
  - Migration: thêm trạng thái thẻ `ERASED` (Experience; CHECK hiện tại chỉ có `PENDING`, `ACTIVE`, `DISABLED`, `DELETED`, nên phải thay CHECK); bảng bước thực thi phiếu nếu lịch sử hiện có không đủ; Operations lưu hạn xoá artwork theo nhẫn.
- Cần chốt khi làm: danh sách trường xuất của từng service; email người yêu cầu với guest; giới hạn dung lượng ZIP.

### WP-C4 — CAT-GLB01: upload GLB trong Portal (Commerce catalog + Gateway)

- Quyết định đã chốt:
  - API ký URL upload GLB.
  - Kiểm đầy đủ: glTF binary v2, tối đa 25 MB; đủ node cho mọi slot đá; mẫu hỗ trợ FP/SW phải có `ENGRAVE_SURFACE` kèm `memora_engrave_json`, BE đọc lại engrave spec.
  - Upload tạo bản GLB chờ áp dụng. Mẫu `ACTIVE` vẫn dùng GLB cũ tới khi Manager bấm Áp dụng; áp dụng thì tăng `mappingVersion`. Mẫu `DRAFT` áp dụng ngay.
  - Mapping slot ↔ node: BE tự đề xuất từ tên node (dữ liệu hiện có theo dạng `GEM_SLOT_MAIN_LEFT`, `GEM_SLOT_MAIN_RIGHT`…), Manager xác nhận hoặc sửa.
  - Bỏ sửa `glbAssetKey` trực tiếp qua PATCH (thay đổi phá vỡ, báo FE trước khi release).
- Thiết kế dự kiến:
  - Migration Commerce: cột hoặc bảng GLB chờ áp dụng (asset key, kết quả kiểm tra, mapping đề xuất, engrave spec đọc được, người upload); `mapping_version` lưu trên mẫu thay cho hằng `'1.0'` ở [template-query.use-cases.ts:305](../../../apps/commerce-service/src/modules/catalog/catalog-core/application/template-query.use-cases.ts#L305).
  - Đọc GLB phía server (header 12 byte + JSON chunk) không cần thư viện 3D.
  - Cache catalog (generation token) phải tăng khi áp dụng GLB.
- Cần chốt khi làm: luật ghép tên node; tên quyền (dùng `CATALOG_TEMPLATE_MANAGE` hiện có hay tách quyền áp dụng).

## 4. Thứ tự đề xuất

1. WP-C1 (nhỏ, lỗi thật).
2. WP-C2.
3. WP-C4.
4. WP-C3 (lớn nhất, nhiều service).

## 5. Nhật ký

| Ngày  | Gói     | Kết quả                                                                      |
| ----- | ------- | ---------------------------------------------------------------------------- |
| 09/12 | Rà soát | 7 mục FE: 1 đã release, 1 không phải lỗi, 1 giữ nguyên, 4 cần làm (WP-C1–C4) |
| 09/12 | Kiểm khả thi | Cả 4 gói làm được. WP-C2 cần mở rộng hồ sơ phục hồi cho Pickup; WP-C3 cần thay CHECK trạng thái thẻ |
