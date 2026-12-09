# Design Review V1/V2 (MF02) và tạm bỏ tiền mặt

- Nguồn: `MEMORA_Approved_Review_V2_All_NONE_Payment_2026-12-07.md` (quyết định nội bộ 07/12), ảnh `v1v2.png`, FE handoff 09/12 (V2-01..05, POLICY-03).
- Trạng thái: APPROVED (Kiệt chốt trong chat 09/12/2026, gồm duyệt migration Commerce và chạy luôn). Nhánh `feat/personalization-design-review-v2`.

## 1. Quyết định đã chốt (09/12)

| # | Chủ đề | Quyết định |
|---|---|---|
| D1 | Lượt sửa | Mỗi Ring Item FP/SW có **1 lượt khách tự sửa** (`CUSTOMER_EDIT`), chỉ tính khi Submit bản đó thành công. Manager Request Changes ở bất kỳ bản nào thì khách sửa lại thành bản mới (`MANAGER_REQUESTED`) **không tốn lượt, không giới hạn vòng** (V3, V4…). Khác tài liệu 07/12 (V2 không đạt → ngoại lệ): Kiệt chốt theo vòng lặp. |
| D2 | Start Review | Có `IN_REVIEW`. `POST /admin/design/reviews/{reviewId}/start` (quyền `DESIGN_REVIEW`). Decide nhận `SUBMITTED` hoặc `IN_REVIEW`; nếu còn `SUBMITTED` thì tự Start trong cùng thao tác. Khách rút/sửa chỉ được khi `SUBMITTED`; loại trừ bằng cập nhật có điều kiện trên cùng bản ghi version. |
| D3 | Khách chốt | Bản `MANAGER_APPROVED` phải được khách **Confirm** mới vào Final Quote. Còn lượt: FE hiện Confirm hoặc Sửa; hết lượt: chỉ Confirm. Confirm rồi thì không sửa nữa. |
| D4 | Ticket cũ | Xóa hẳn PERSO-023/024/025 (route Gateway, RPC, use case). Bảng `change_requests` giữ nguyên dữ liệu. |
| D5 | Migration | Commerce, chỉ thêm: trạng thái `IN_REVIEW`, `WITHDRAWN`, `DISCARDED`; cột `revision_kind`, `submitted_at`, `customer_confirmed_at`. Chạy trên server ngay sau khi xong (sao lưu trước). |
| D6 | Tiền mặt | Tạm bỏ toàn bộ thu tiền mặt tại Store: `POST /admin/orders/{orderId}/payments/cash` (và mọi đường thu tiền mặt khác) trả `409 CASH_NOT_ALLOWED`. Chỉ PayOS. Giữ route để bật lại sau. |
| D7 | Thanh toán khác | Giữ BE 08/12: phí hủy sau Lock theo chi phí thực tế (G07), hạn P1 All-NONE 24 giờ từ lúc khách xác nhận Final Quote. |

## 2. Thiết kế

**Trạng thái version (Commerce `ordering.ring_item_versions`)**: `DRAFT → READY_FOR_REVIEW → SUBMITTED → IN_REVIEW → MANAGER_APPROVED | CHANGES_REQUESTED`, thêm `WITHDRAWN` (V cũ bị rút khi khách sửa lúc còn `SUBMITTED`), `DISCARDED` (nháp bị bỏ), `SUPERSEDED` (bản cũ khi bản mới Submit thành công), `CANCELLED`, `REVIEW_NOT_REQUIRED` (NONE).

**Cột mới**: `revision_kind` (`INITIAL` | `CUSTOMER_EDIT` | `MANAGER_REQUESTED`, bản cũ coi là `INITIAL` nếu `version_no = 1`, còn lại `MANAGER_REQUESTED`), `submitted_at` (lần chuyển sang `SUBMITTED`), `customer_confirmed_at`.

**Mở nháp** (`POST /orders/{orderId}/items/{ringItemId}/versions/draft`, chủ đơn, RPC `OpenRingItemDesignDraft`):
- Bản hiện hành `SUBMITTED` (chưa `IN_REVIEW`) hoặc `MANAGER_APPROVED` chưa Confirm → nháp `CUSTOMER_EDIT`, cần lượt còn (chưa có bản `CUSTOMER_EDIT` nào có `submitted_at`). Bản `SUBMITTED` chuyển `WITHDRAWN` (rời hàng đợi Manager); bản `MANAGER_APPROVED` giữ nguyên trạng thái.
- Bản hiện hành `CHANGES_REQUESTED` → nháp `MANAGER_REQUESTED`, không cần lượt (lưu placement sau feedback vẫn tự mở như hiện nay, gửi `revisionKind = MANAGER_REQUESTED`).
- Chỉ khi đơn chưa có Final Quote/Lock (trạng thái thiết kế), không có nháp đang mở. Con trỏ `current_version_id` chuyển sang nháp (giữ cách các luồng placement, ORDER-009 đang làm), bản cũ không bị đánh `SUPERSEDED` lúc mở.
- Sai trạng thái hoặc hết lượt `409` với mã ổn định (`DESIGN_EDIT_NOT_ALLOWED`, `DESIGN_EDIT_QUOTA_USED`, `DESIGN_IN_REVIEW`, `VERSION_CHANGED:<id>`).

**Bỏ nháp** (`DELETE /orders/{orderId}/items/{ringItemId}/versions/draft?expectedDraftVersionId=`, RPC `DiscardRingItemDesignDraft`): chỉ nháp chưa Submit (`DRAFT`/`READY_FOR_REVIEW`). Nháp → `DISCARDED`; con trỏ về bản cha; bản cha `WITHDRAWN` → `SUBMITTED` (vào lại hàng đợi), trạng thái khác giữ nguyên. Không tốn lượt.

**Submit** (PERSO-019, `READY_FOR_REVIEW → SUBMITTED`): ghi `submitted_at`; bản cha (`WITHDRAWN`, `MANAGER_APPROVED`, `CHANGES_REQUESTED`) → `SUPERSEDED`. Bản `CUSTOMER_EDIT` Submit xong là hết lượt.

**Confirm** (`POST /orders/{orderId}/items/{ringItemId}/design-confirmation`, RPC `ConfirmRingItemDesign`, body `expectedVersionId`): bản hiện hành `MANAGER_APPROVED`, ghi `customer_confirmed_at`, lặp lại idempotent.

**Gate Final Quote**: mọi nhẫn FP/SW có bản hiện hành `MANAGER_APPROVED` và `customer_confirmed_at`; NONE `REVIEW_NOT_REQUIRED`. Không còn nháp, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`.

**Đọc**: `GET /orders/{orderId}/items/{ringItemId}/versions` trả `revisionKind`, `submittedAt`, `customerConfirmedAt`, `parentVersionId` mỗi version và `designEdit` (lượt, nút được bấm). Hàng đợi Manager (PERSO-020/021) trả `versionStatus` (`SUBMITTED`/`IN_REVIEW`), `versionNo`, `revisionKind`.

**Sửa nháp** (ORDER-009): cho đổi `gemstoneSelections` với đá thường cùng slot/group, không đổi viên chứng nhận, số lượng/vị trí đá; cỡ trong giới hạn mẫu. Không kiểm tồn kho ở bước này (Manager kiểm khi phân bổ). Memory không thuộc lượt V2 (giữ chốt 04/12).

## 3. Nhật ký

| Ngày | Phần | Kết quả |
|---|---|---|
| 09/12 | Proto/contracts chung | `START_REVIEW = 6`; RPC `OpenRingItemDesignDraft`, `DiscardRingItemDesignDraft`, `ConfirmRingItemDesign`; `RingItemDesignEditState`; trường version/context mới; `StartDesignReview`. `proto:check` OK |
| 09/12 | Commerce | Migration `20261209100000_ring_item_design_revisions` (3 trạng thái, 3 cột, ghi sẵn Confirm cho đơn đã qua thiết kế). Transition có điều kiện, mở/bỏ nháp, Confirm, gate Final Quote, ORDER-009 đổi đá thường, tắt tiền mặt (`STORE_CASH_ENABLED = false`). |
| 09/12 | Operations + Gateway | `StartDesignReview` (PERSO-022A), decide tự Start, hàng đợi gồm `IN_REVIEW`, placement gửi `MANAGER_REQUESTED`, khóa thu hồi consent khi `IN_REVIEW`; gỡ PERSO-023/024/025. |
| 09/12 | Kiểm tra | `npm run verify -- --build` PASS (276 test, boot 330 ops). Migration chạy thử trong transaction rồi rollback trên server (28 version → `INITIAL`), sau đó `migrate deploy` thật; sao lưu `memora-20261209-pre-design-v2.dump`. |
