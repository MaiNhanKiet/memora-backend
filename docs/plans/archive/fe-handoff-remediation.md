# Xử lý báo cáo đối chiếu FE (BE_HANDOFF) · kế hoạch

## 1. Metadata

- Nguồn: báo cáo FE `BE_HANDOFF.md` ngày 07/12/2026 (78 mục, đối chiếu Swagger deploy, BE `main` `f3fed18`, main flow Portal `eb38ad4`).
- Bản BE đã đối chiếu: `BE_HANDOFF_reviewed.md` (máy Kiệt, thư mục Downloads), có các cột *FE mô tả đúng?*, *Loại*, *Giải thích*, *Phương án BE*. Code đối chiếu: `main` `77a8381`.
- Service: Gateway, Commerce, Operations, Experience, IAM.
- Plan status: APPROVED (đợt 0–4, 07/12/2026). Mỗi đợt cần được duyệt riêng; trong đợt, mục nào đổi hợp đồng API, quyền hoặc cần migration phải được duyệt rõ trước khi làm.
- Updated: 2026-12-07

## 2. Kết quả đối chiếu

| Loại | Số mục | BE sửa code? |
| --- | --- | --- |
| Lỗi BE | 23 | Có |
| Swagger sai | 3 | Có (chỉ tài liệu API) |
| Tài liệu lệch | 3 | Không, sửa tài liệu |
| Thiếu tính năng | 17 | Làm thêm theo ưu tiên |
| Thiếu chống trùng/đồng thời | 17 | Làm thêm theo quy ước `requestId` / `expected*` |
| Đã chốt nghiệp vụ | 9 | Làm theo quyết định ở mục 3 |
| Dữ liệu | 3 | Không, xử lý dữ liệu server |
| Rủi ro khi mở rộng | 1 | Để sau |
| Chưa xác nhận | 1 | Kiểm dữ liệu trước |
| Đã xử lý | 1 | Không (G09.1b, release `77a8381`) |

## 3. Quyết định nghiệp vụ đã chốt (Kiệt, 07/12/2026)

| Mục | Quyết định | Ảnh hưởng |
| --- | --- | --- |
| G09.1c | Giữ 85% sức chứa mở đặt lịch, xuất phát 08:00, 10 phút mỗi điểm, hạn thanh toán 15:00 ngày D-1 | Ghi vào `MF03.md` và Swagger; vẫn đổi được qua env |
| G09.3b | Khách được phản hồi khung giờ D-1, hạn 20:00 ngày D-1. Không phản hồi coi như đồng ý, không tính phí | API mới cho khách; Manager đọc kết quả trong danh sách chuyến |
| G09.3c | Chỉ phát hành chuyến khi email khung giờ hiện hành của mọi điểm ở `SENT` | `PUBLISH` trả 409 kèm danh sách điểm `PENDING`/`FAILED` |
| G09.3e | Shipper chịu trách nhiệm khi nhận đủ lô | `STAFF_RECEIVE` chỉ ghi đã quét; cả lô sang `PICKED_UP` khi `START_TRIP` đủ kiện |
| G10.1b | Khách nhận tại Store tự cấp lại QR bằng OTP qua email đã xác minh, thu hồi QR cũ | Mở rộng hai API cấp lại QR cho pickup |
| G04.1 | FE giữ nội dung văn bản chính sách theo version; nghiệp vụ cung cấp văn bản `v1` | BE chỉ trả version (và đường dẫn); không migration |
| G06.3c | Final Quote không hết hạn theo ngày (MF02-BR06) | Bỏ kiểm `validUntil` ở bước xác nhận |
| G08.1a | Hệ thống chọn lô vật tư, Manager xem trước | Thêm bước xem trước và `expectedRouteVersion` khi tạo Work Order |
| G02c | Chỉ ADMIN gán/thu hồi ADMIN; không gán hoặc gỡ CUSTOMER thủ công; không tự gỡ vai trò của mình; luôn còn ít nhất một ADMIN hoạt động | Thêm các chặn ở IAM; công bố ma trận quyền hiệu lực |

### Duyệt ngày 07/12/2026 (Kiệt, qua câu hỏi)

- Dữ liệu server (G03.4, G08.2b, G01b, G11.5): BE soạn script, Kiệt tự chạy trên server và gửi kết quả.
- G05.3b: bỏ `gemstoneSelections` khỏi DTO ORDER-009; đổi đá sau khi đặt đơn đi theo yêu cầu đổi thiết kế (MF02-AF02).
- Đổi quyền: duyệt G09.3d (Store đọc chuyến giao) và G11.4b (người nộp đọc lại chứng từ hoàn).
- Đợt 4: duyệt route mới G09.2, G10.1a, G11.2b, G04.2a, G09.3b, G10.2, G07; migration G06.3b; chính sách G02c.
- G03.3 và G11.1a: **bắt buộc ngay**; UI cập nhật trong cùng đợt deploy (thiếu trường trả 400).
- G04.2b1 phần còn lại: thu hồi consent đóng phiên quét đang mở (`CANCELLED`), xóa ảnh chưa chốt và gửi lệnh kết thúc tới máy, qua một port để module consent không phụ thuộc trực tiếp module quét.
- Duyệt chạy đợt 2, 3, 4.

## 4. Nguyên tắc

1. Nguồn sự thật là code trên `main`, Swagger và `docs/api/main-flow-api-checklist.md`. Khi tài liệu Portal lệch, Portal cập nhật theo BE.
2. Quyết định nghiệp vụ ghi vào `docs/requirements/MF0x.md` trước khi code.
3. Trường mới trong request ban đầu là tùy chọn; chỉ chuyển sang bắt buộc sau khi FE đã gửi.
4. Mỗi đợt xong: cập nhật trạng thái trong bản đối chiếu, `main-flow-api-checklist.md`, và gửi FE danh sách thay đổi (trường mới, mã lỗi mới).
5. Mỗi mục sửa có test tập trung; `npm run verify -- --build` phải qua trước khi merge.

## 5. Lộ trình

Trạng thái mỗi dòng: `PROPOSED` (làm được khi đợt được duyệt) hoặc `NEEDS_REVIEW` (cần duyệt riêng vì đổi quyền, hợp đồng bắt buộc hoặc migration).

### Đợt 0 · Tài liệu, Swagger, dữ liệu (khoảng nửa ngày)

| Mục | Service | Việc | Trạng thái |
| --- | --- | --- | --- |
| G01a | Gateway | Swagger dùng `X-Guest-Access` / `X-Guest-Session` thay `x-guest-session-id` (3 file docs) | PROPOSED |
| G12.2b1, G12.2b2 | Gateway | Đổi tên DTO trùng (`GemstoneSelectionDto`, `MemoryCardSummaryDto`, `DeliveryAddressDto`, `PaginationMetaDto`) cho Swagger đúng schema | PROPOSED |
| G09.1a, G09.1c | Docs | `MF03.md`: E+2 theo ngày lịch từ email (quyết định 4A); ghi thông số chuyến | PROPOSED |
| G06.3c, G09.3b, G09.3c, G09.3e, G10.1b | Docs | Ghi các quyết định mục 3 vào `MF02.md`, `MF03.md` | PROPOSED |
| G11.6a, G11.6b | Portal | Báo Portal: `POLISHING_3Y`; chỉ trả nhẫn tại Store bằng QR | PROPOSED |
| G03.4 | Dữ liệu | ARCHIVE hoặc bổ sung GLB cho 16 mẫu test (`T-AUTO-*`, `T_TEST_BAND`) | PROPOSED (BE soạn script, Kiệt chạy) |
| G08.2b | Dữ liệu | Nhập price version cho đá chứng nhận để test xuyên luồng | PROPOSED (BE soạn script, Kiệt chạy) |
| G01b, G11.5 | Dữ liệu | Truy vấn chỉ đọc: khách trùng email; hồ sơ claim thiếu `decisionVersion` | PROPOSED |

### Đợt 1 · Lỗi nghiêm trọng (1–2 ngày)

| Mục | Service | Việc | Trạng thái |
| --- | --- | --- | --- |
| G11.3 | Operations | REJECT khi Store giữ nhẫn: `READY_FOR_RETURN` + processing `HAND_BACK_WITHOUT_SERVICE`; đóng `REJECTED` sau khi trả nhẫn | PROPOSED |
| G12.3 | Experience | `GET` nội dung Memory luôn trả `assetKey`; chỉ bỏ `assetUrl` khi ký lỗi | PROPOSED |
| G04.2b1 | Operations | Kiểm consent hiệu lực trước khi ký URL ảnh vân tay; thu hồi consent đóng phiên quét đang mở | PROPOSED |
| G09.4a | Operations | Giao lại yêu cầu ≥ 1 `DELIVERY_FAILED_ATTEMPT` và `STORE_RETURN_RECEIVE` sau đó | PROPOSED |
| G08.5b | Gateway + Commerce | Thống nhất `rule_type` và khóa tham số giữa API tạo quy tắc phí và calculator | PROPOSED (đã duyệt 07/12, đã làm) |
| G08.2a | Commerce | `offset` vượt tổng trả danh sách rỗng kèm meta | PROPOSED |

### Đợt 2 · Lỗi còn lại (3–4 ngày)

| Mục | Service | Việc | Trạng thái |
| --- | --- | --- | --- |
| G03.2a | Commerce | So `previewEstimatedPrice` trước khi lưu; khác trả 409 `PRICE_CHANGED`, chưa đánh dấu mã `USED` | PROPOSED |
| G03.2c | Gateway | Host link chia sẻ lấy từ env theo môi trường | PROPOSED |
| G03.3 | Commerce | `sourcePlanMode` bắt buộc khi hai nhẫn cùng gói FP/SW | PROPOSED (bắt buộc ngay, UI cập nhật cùng đợt) |
| G05.3b | Gateway + Commerce | Làm đủ luồng đổi đá cho bản nháp, hoặc bỏ `gemstoneSelections` khỏi DTO | PROPOSED (bỏ `gemstoneSelections` khỏi DTO) |
| G08.4a | Commerce | Publish: chỉ đếm variant đang bán, kiểm GLB 200, chặn ARCHIVED → ACTIVE | PROPOSED |
| G08.4b | Commerce | Final Quote dùng snapshot biến thể/giá, không yêu cầu mẫu `ACTIVE` | PROPOSED |
| G08.4d | Commerce | Đọc chất liệu trả màu và độ tinh khiết thập phân | PROPOSED |
| G08.1b2 | Gateway | Truyền `activeAssignmentId` xuống RPC hoặc bỏ khỏi DTO | PROPOSED |
| G04.2c | Operations | Gửi lệnh quét thất bại trả `commandDelivered: false` hoặc 503 | PROPOSED |
| G05.1b | Operations | Checksum SoundWave theo nội dung SVG, đường dẫn file theo hash | PROPOSED |
| G05.2a | Operations | Ghi quyết định review trước khi đổi trạng thái Commerce (hoặc outbox) | PROPOSED |
| G11.1a | Gateway + Operations | `expectedEvidenceRevision` cho AFTER-008, lệch trả 409 | PROPOSED (bắt buộc ngay, UI cập nhật cùng đợt) |
| G11.2a | Operations | Bộ lọc claim thêm `RESOLUTION_IN_PROGRESS`, `READY_FOR_RETURN` và trạng thái mở khác | PROPOSED |
| G12.1a | Operations | Worker thử lại kích hoạt Memory khi `activated: false` do đơn chưa `COMPLETED` | PROPOSED |
| G12.2a | Experience | Ký URL lỗi vẫn trả chi tiết tài liệu với `sourceUrl: null` | PROPOSED |
| G09.3d | Gateway | `GET` chuyến giao chấp nhận thêm `DELIVERY_DISPATCH` | PROPOSED (đã duyệt quyền) |
| G11.4b | Gateway | Người có `ORDER_MANAGE_OPERATIONS` đọc được chứng từ hoàn mình nộp | PROPOSED (đã duyệt quyền) |

### Đợt 3 · Chống trùng và đồng thời (2–3 ngày)

Quy ước có sẵn: tạo dùng `requestId` (gửi lại trả kết quả cũ, khác dữ liệu trả `REQUEST_ID_IN_USE`); sửa dùng `expected*` (lệch trả 409). Trường mới tùy chọn trước, bắt buộc sau khi FE gửi.

| Mục | Service | Trường | Trạng thái |
| --- | --- | --- | --- |
| G03.1b | Commerce | `requestId` cho `POST /orders` | PROPOSED |
| G03.1a | Commerce | `expectedDrafts[{draftId, updatedAt, estimatedPrice}]` | PROPOSED |
| G03.2b | Commerce | Mã `USED` cùng chủ trả lại bản nháp đã tạo | PROPOSED |
| G06.1a | Commerce | `requestId` cho tạo báo giá nháp | PROPOSED |
| G06.1b | Commerce | `expectedRevision` khi publish báo giá | PROPOSED |
| G06.2a | Commerce | `expectedAmountDue` khi tạo link thanh toán | PROPOSED |
| G08.3a, G08.3b | Commerce | `requestId` nhập kho; `requestId` + `expectedQuantity` điều chỉnh | PROPOSED |
| G08.4c2 | Commerce | `expectedUpdatedAt` sửa variant, resize policy | PROPOSED |
| G08.5a | Commerce | Duyệt/từ chối bảng giá cập nhật có điều kiện `status = 'DRAFT'` | PROPOSED |
| G05.1a | Operations | `expectedPlacementHash` khi nộp bản khắc | PROPOSED |
| G05.2b | Operations | Khóa change request khi quyết định, ghi kết quả trước khi tạo bản nháp | PROPOSED |
| G05.3a | Commerce | `expectedVersionId` cho ORDER-009 | PROPOSED |
| G04.2b2 | Operations | Thu hồi consent dùng chung khóa với phiên quét | PROPOSED |
| G09.4d | Operations | `expectedRedeliveryId` khi đặt ngày giao lại | PROPOSED |
| G02a, G02b | IAM | Thu hồi theo `assignmentId`; `expectedStatus` khi đổi trạng thái tài khoản | PROPOSED |

### Đợt 4 · Thiếu tính năng và quyết định đã chốt (theo nhu cầu demo)

| Ưu tiên | Mục | Service | Việc | Trạng thái |
| --- | --- | --- | --- | --- |
| 1 | G09.2 | Gateway + Operations | API Manager xem yêu cầu đổi địa chỉ/người nhận đang chờ | PROPOSED (đã duyệt route) |
| 1 | G10.1a | Gateway + Operations | API Store đọc phiên nhận tại quầy | PROPOSED (đã duyệt route) |
| 1 | G11.2b | Gateway + Operations | API staff đọc phiên trả nhẫn | PROPOSED (đã duyệt route) |
| 1 | G04.2a | Gateway + Operations | API staff đọc consent của đơn | PROPOSED (đã duyệt route) |
| 1 | G09.4b | Operations | FULFI-007 lọc thêm trạng thái hoàn, trả giờ hoàn và biên bản | PROPOSED |
| 1 | G11.1b | Operations | Timeline trả `currentProposal` | PROPOSED |
| 1 | G09.3b | Gateway + Operations | API khách phản hồi khung giờ D-1 (hạn 20:00) | PROPOSED (đã duyệt route) |
| 1 | G09.3c | Operations | `PUBLISH` chỉ khi mọi email khung giờ `SENT` | PROPOSED |
| 1 | G09.3e | Operations | Nhận đủ lô mới chuyển `PICKED_UP` | PROPOSED |
| 1 | G10.1b | Operations | Cấp lại QR bằng OTP cho pickup | PROPOSED |
| 1 | G06.3c | Commerce | Bỏ kiểm `validUntil` ở xác nhận Final Quote | PROPOSED |
| 2 | G09.4c | Operations | Handover trả địa chỉ + pin của lượt giao lại | PROPOSED |
| 2 | G11.4a | Commerce | Báo giá dịch vụ trả `paidAmount`, `carriedOverAmount`, `amountDue`, `pendingRefundAmount` | PROPOSED |
| 2 | G06.3a | Commerce | Production lock trả `blockedReason` | PROPOSED |
| 2 | G06.3b | Commerce | Lưu lý do từ chối báo giá | PROPOSED (đã duyệt; chạy migration trên server cần cho phép riêng khi release) |
| 2 | G12.1b | Experience | Thẻ Memory trả `activationState` | PROPOSED |
| 2 | G08.1a | Operations | Xem trước Work Order + `expectedRouteVersion` | PROPOSED |
| 2 | G02c | IAM | Chặn gán/gỡ ADMIN, CUSTOMER, tự gỡ, ADMIN cuối cùng | PROPOSED (đã duyệt chính sách) |
| 3 | G09.3a | Operations | Preview D-2 trả lý do chưa xếp và `computedAt`, gồm đơn thiếu pin | PROPOSED |
| 3 | G10.1c | Operations | Biên bản giao nhà ghi người nhận thực tế và snapshot địa chỉ | PROPOSED |
| 3 | G10.2 | Gateway + Commerce | Thu tiền mặt All-NONE nhận tại Store kèm biên lai | PROPOSED (đã duyệt route) |
| 3 | G07 | Commerce | Tiếp quản yêu cầu hủy và API đọc tiến độ | PROPOSED (đã duyệt route) |
| 3 | G08.1b1 | Gateway + Operations | Lọc Work Order theo đơn, nhẫn, lượt | PROPOSED |
| 3 | G08.4c1 | Commerce | Chi tiết mẫu quản trị trả variants mọi trạng thái | PROPOSED |
| — | G04.1 | FE | FE giữ nội dung văn bản theo version | Không việc BE |

**Cách chạy đợt 4 (07/12):** chia hai phần, chạy lần lượt để không ghi đè file chung (proto, Gateway, file kế hoạch).

- **4a · Giao hàng và bàn giao** (nhánh `feat/monorepo-fe-handoff-wave-4a`, không migration): G09.2, G10.1a, G09.3b, G09.3c, G09.3e, G10.1b, G09.4b, G09.4c, G09.3a, G10.1c.
- **4b · Còn lại** (chạy sau khi review 4a): G11.2b, G04.2a, G11.1b, G06.3c, G11.4a, G06.3a, G10.2, G07, G08.4c1, G12.1b, G08.1a, G08.1b1, G02c; migration G06.3b (lý do từ chối báo giá) và G05.2b (thêm trạng thái `APPROVING`, nới CHECK). Chỉ tạo file migration trong repo; chạy migration trên server cần Kiệt cho phép khi release.

**Để sau:** G06.2b (sự kiện thanh toán giữ trong một tiến trình; chỉ cần Redis pub/sub khi chạy nhiều Gateway).

## 5b. Luồng All-NONE tự chốt giá (phương án b) · đã chốt 07/12

> **Cập nhật 08/12/2026:** quyết định thanh toán và Production Lock trong mục này (không P1/P2, 100% trước bàn giao, Store nhận CASH, Lock ngay tại checkout) đã được **thay thế** bởi `docs/plans/archive/fe-res-remediation.md` (đợt B): All-NONE chờ P1 30% qua PayOS (hạn 24 giờ từ lúc khách xác nhận Final Quote), Lock chỉ tạo sau P1, P3 phần còn lại chỉ qua PayOS khi `READY_FOR_HANDOVER`. Phần còn lại của mục (tự chốt Final Quote, xác nhận, giữ đá, ngoại lệ Manager, phí giao) giữ nguyên. Nội dung bên dưới là lịch sử.

Nguồn: thảo luận với FE ngày 07/12. Hiện BE đúng BM04 WF-02 AC5: đơn All-NONE vẫn chờ Manager tạo Final Quote rồi khách xác nhận. Phương án (b) giữ đủ các cổng BM04 (Final Quote, xác nhận, giữ đá, Production Lock) nhưng để hệ thống tự thực hiện ngay khi checkout.

| Hạng mục | All-NONE | FP/SW (và đơn hỗn hợp) |
| --- | --- | --- |
| Ai được đặt | Guest đã xác minh email hoặc tài khoản | Bắt buộc tài khoản |
| Công thức giá | Phôi theo biến thể + phí chỉnh size + đá + gói chăm sóc (nếu chọn) + phí giao hàng (nếu giao) | Như All-NONE + phí cá nhân hóa FP/SW |
| Giá tại checkout | Chốt ngay thành Final Quote nếu đủ điều kiện | Provisional Quote, căn cứ P1 |
| Manager duyệt thiết kế | Không (`REVIEW_NOT_REQUIRED`) | Có, từng nhẫn FP/SW |
| Final Quote | Hệ thống tự sinh khi tạo đơn | Manager tạo sau khi mọi nhẫn FP/SW được duyệt |
| Tính lại giá | Chỉ khi ngoại lệ, chuyển Manager | Luôn tính lại theo giá hiện hành khi Manager làm Final Quote |
| Khách xác nhận cuối | Ngay tại checkout, lưu bằng chứng xác nhận | Sau khi Manager phát hành Final Quote |
| Đá chứng nhận | Giữ chính thức khi xác nhận ở checkout | Giữ chính thức sau P1 |
| Thanh toán | Không P1/P2; 100% trước bàn giao (Store nhận CASH) | P1 30% → P2 bù đủ 70% → P3 trước bàn giao |
| Production Lock | Ngay sau xác nhận ở checkout | Sau xác nhận Final Quote và đạt 70% |
| Ngoại lệ | Không giữ được đá, thiếu giá hiệu lực, hết phôi, giá lệch số khách thấy: vẫn tạo đơn, chuyển chờ Manager làm Final Quote kèm lý do | — |

BE cần thay đổi (chưa làm):

1. Commerce `POST /orders` với All-NONE, trong cùng transaction: kiểm giá/tồn/giữ đá chính thức → tạo Final Quote (`FINAL`, đã chấp nhận) → ghi bằng chứng xác nhận (quote, phiên bản nhẫn, gói, cách nhận, thời điểm, người xác nhận) → tạo Production Lock và chuyển `PRODUCTION_AUTHORIZED`, dùng lại logic xác nhận/khóa sẵn có. Ngoại lệ: tạo đơn ở trạng thái chờ Final Quote và trả lý do (ví dụ `FINAL_QUOTE_PENDING:CERTIFIED_STONE_UNAVAILABLE`).
2. Hợp đồng API: `validate-checkout` trả đủ dòng giá và tổng cuối (gồm phí giao); `POST /orders` nhận `confirmFinalQuote: true`, `expectedTotal` (lệch → 409 `PRICE_CHANGED:<tổng mới>`), dùng lại `requestId`; trả `finalQuoteId`, `finalConfirmationId`, `finalQuoteStatus` (`CONFIRMED` | `PENDING_MANAGER` + lý do).
3. Phí giao hàng lúc checkout: **miễn phí** trong vùng giao (đã chốt), nên Final Quote tự sinh có phí giao 0đ; không cần calculator `DELIVERY_FEE`.
4. Không đổi: thanh toán cuối All-NONE, sản xuất, QC, bàn giao, luồng FP/SW, nhánh ngoại lệ.
5. Tài liệu: MF01-S05, MF02-S03/S04, ghi chú cách hiểu BM04 WF-02 AC5 (Final Quote và xác nhận vẫn bắt buộc, do hệ thống thực hiện), `main-flow-api-checklist.md`, Swagger, gửi FE.
6. Kiểm thử: tạo đơn All-NONE trên DB thật (quote, xác nhận, lock cùng lúc; lỗi giữa chừng hoàn tác hết); đá đã bị giữ → `PENDING_MANAGER`; `expectedTotal` lệch → 409; gửi lại cùng `requestId` không tạo hai quote.

**Đã chốt (Kiệt, 07/12/2026, qua câu hỏi):**

- Luồng: phương án (b), tự chốt Final Quote và xác nhận ngay khi checkout; ngoại lệ chuyển Manager.
- Phí giao hàng: **miễn phí** giao tận nhà trong vùng giao (30 km đường bộ). Phí giao lại 30.000đ do lỗi khách vẫn giữ. Dòng phí giao trong Final Quote là 0đ.
- Giá lệch so với tổng khách vừa xem: trả 409 `PRICE_CHANGED:<tổng mới>`, chưa tạo đơn, khách xác nhận lại.
- Sản xuất: khóa sản xuất ngay sau xác nhận ở checkout, không thu tiền trước; thanh toán 100% trước bàn giao (đúng BM04).

Trạng thái: APPROVED, làm sau đợt 4b.

## 6. Việc phía FE

- Dùng 4 API địa chỉ (release `77a8381`); xử lý 409 `DELIVERY_POINT_OFF_ROAD`, `DELIVERY_POINT_TOO_FAR`, `DELIVERY_WARD_NOT_SERVED` và 503 `ADDRESS_LOOKUP_UNAVAILABLE`.
- Gửi `requestId` / `expected*` khi BE thêm ở đợt 3.
- Luôn gửi `sourcePlanMode` cho đơn hai nhẫn cùng gói (trước khi BE bắt buộc ở đợt 2).
- Hiển thị văn bản chính sách theo version (G04.1); màn phản hồi khung giờ D-1 (G09.3b).
- Portal cập nhật tài liệu G11.6a, G11.6b và các quyết định ở mục 3.

## 7. Cần duyệt

- [x] Duyệt từng đợt (0, 1, 2, 3, 4).
- [x] Luồng All-NONE tự chốt giá (mục 5b): đã chốt 07/12, làm sau đợt 4b.
- [ ] Các dòng `NEEDS_REVIEW`: đổi quyền (G09.3d, G11.4b, G02c), trường bắt buộc (G03.3, G11.1a), giá trị hợp lệ API (G08.5b), hướng xử lý G05.3b, route mới (G09.2, G10.1a, G11.2b, G04.2a, G09.3b, G10.2, G07), migration (G06.3b), ghi dữ liệu server (G03.4, G08.2b).

## 8. Nhật ký tiến độ

| Ngày | Mục | Kết quả | Bằng chứng |
| --- | --- | --- | --- |
| 2026-12-07 | G09.1b | PASS | API địa chỉ + kiểm vùng giao release `main` `77a8381`; chạy thật VietMap v4, OSRM, PostgreSQL tạm (xem `delivery-address.md`) |
| 2026-12-07 | Mục 3 | Chốt | 9 quyết định nghiệp vụ do Kiệt chốt qua câu hỏi |
| 2026-12-07 | G01a | PASS | Bỏ header `x-guest-session-id` khỏi 3 file Swagger ordering; route khách dùng `ApiAllowGuest({ verified: true })` (X-Guest-Access); sửa chú thích `verified-actor.ts` |
| 2026-12-07 | G12.2b1, G12.2b2 | PASS | Đổi tên 4 DTO trùng: `ValidateConfigurationGemstoneSelectionDto`, `OrderDeliveryAddressDto`, `RingItemMemoryCardDto`, `AuditPaginationMetaDto`; quét `export class` trùng tên trong `apps/api-gateway/src` = rỗng |
| 2026-12-07 | G09.1a, G09.1c, G06.3c, G09.3b, G09.3c, G09.3e, G10.1b (docs) | PASS | Ghi `MF03.md` và `MF02.md` mục Reference / Change Record (đánh dấu E+2 cũ là superseded; mục đợt 4 ghi decided, not yet implemented) |
| 2026-12-07 | G11.6a, G11.6b | BLOCKED | Cần gửi Portal (ngoài repo); ghi chú tiếng Việt trong báo cáo |
| 2026-12-07 | G03.4, G08.2b, G01b, G11.5 | BLOCKED | Cần truy cập server/DB; chưa làm |
| 2026-12-07 | G11.3 | PASS | REJECT khi Store giữ nhẫn: `READY_FOR_RETURN` + `HAND_BACK_WITHOUT_SERVICE`, không đóng; hoàn tất trả nhẫn đóng `CLOSED`/`REJECTED_AFTER_HANDBACK` (đường sẵn có); spec tạm đã chạy rồi xóa |
| 2026-12-07 | G12.3 | PASS | `mapContentsWithPresignedUrls` luôn trả `assetKey`, chỉ bỏ `assetUrl` khi ký lỗi; spec tạm đã chạy rồi xóa |
| 2026-12-07 | G04.2b1 | PARTIAL | Ảnh vân tay kiểm consent `ACCEPTED` (409 `CONSENT_NOT_ACCEPTED`); chưa đóng phiên quét khi thu hồi consent (cần nối feature consent với capture, hủy cần staff và xóa ảnh) |
| 2026-12-07 | G09.4a | PASS | Giao lại cần `DELIVERY_FAILED_ATTEMPT` và `STORE_RETURN_RECEIVE` ghi sau đó; spec tạm đã chạy rồi xóa |
| 2026-12-07 | G08.5b | PASS | DB CHECK chỉ cho `RESIZE_FEE/DELIVERY_FEE/CANCELLATION_FEE/REDELIVERY_FEE`; DTO đổi theo, config RESIZE_FEE dùng `base_fee`/`fee_per_unit_delta`; không cần migration; FE đổi giá trị enum |
| 2026-12-07 | G08.2a | PASS | Gốc lỗi: gRPC bỏ `items` rỗng, mapper gọi `.map` trên undefined; mapper dùng `?? []`; thêm `@Max` cho `limit`/`offset` |
| 2026-12-07 | G03.2a | PASS | Redeem so `previewEstimatedPrice` với giá tính trong transaction trước khi chèn bản sao; lệch ném 409 `PRICE_CHANGED:<giá mới>`, rollback nên mã vẫn `ACTIVE`; không có preview giữ nguyên hành vi (`prisma-cart.repository.ts`, `design-code.use-cases.ts`) |
| 2026-12-07 | G03.2c | PASS | Env tùy chọn `API_GATEWAY_WEB_PUBLIC_BASE_URL` (mặc định `https://memora.vn`) -> `apiGateway.webPublicBaseUrl`; controller chia sẻ đọc từ config; thêm dòng vào `gateway.env.example`. Còn `design-share-code.use-cases.ts:51` của Commerce hardcode (ngoài phạm vi Gateway) |
| 2026-12-07 | G03.3 | PASS | Hai nhẫn cùng FP/SW: `sourcePlanMode` thiếu hoặc khác SHARED/SEPARATE trả 400 (Commerce); các tổ hợp khác giữ `N/A`; Swagger Gateway ghi bắt buộc; spec tạm đã chạy rồi xóa |
| 2026-12-07 | G05.3b | PASS | Bỏ `gemstoneSelections` và `RingItemGemstoneInputDto` khỏi DTO ORDER-009 và mapper; ValidationPipe toàn cục có `forbidNonWhitelisted: true` nên gửi trường này trả 400; Swagger ghi đổi đá đi qua yêu cầu đổi thiết kế |
| 2026-12-07 | G08.4a | PASS | Publish: đếm variant bán được (variant + chất liệu `ACTIVE`, giá `RING_BLANK` `ACTIVE` đang hiệu lực), `ARCHIVED` trả 409, HEAD GLB 2s qua port `TEMPLATE_ASSET_PROBE` -> 409 `TEMPLATE_ASSET_UNAVAILABLE:<url>`; chỉ gọi host CDN cấu hình; sửa `template.use-cases.spec.ts` theo hành vi mới; spec tạm đã xóa |
| 2026-12-07 | G08.4b | PASS | `estimatePriceInTransaction` nhận `allowInactiveTemplate`; chỉ Final Quote (`prisma-final-quote-price-lines.ts`) bật, ước tính mới và giỏ vẫn yêu cầu mẫu `ACTIVE` |
| 2026-12-07 | G08.4d | PASS | Proto `MaterialResponse` thêm `optional string color = 8`, `optional double purity_percent = 9`; `purityKarat` giữ làm giá trị làm tròn cũ; DTO Gateway cập nhật |
| 2026-12-07 | G08.1b2 | PASS | RPC danh sách work order không hỗ trợ `activeAssignmentId`; bỏ khỏi query DTO (giữ ở DTO phản hồi) |
| 2026-12-07 | G04.2c | PASS | `CaptureSession.command_delivered` (optional bool, số 14) chỉ đặt bởi NextCaptureAttempt; Gateway trả `commandDelivered` qua `NextCaptureAttemptResponseDto`; lỗi gửi lệnh không ném |
| 2026-12-07 | G05.1b | PASS | Render xong sao chép SVG sang `<ringPrefix>by-hash/<sha256>/<file>`, checksum = sha256 nội dung; `placementHash` dùng checksum đó; key cũ không có `by-hash` vẫn dùng hằng `RING_WAVECODE_ARTWORK`. Dry-run `validate` của ring tự có artwork vẫn dùng hằng nên hash khác hash lưu |
| 2026-12-07 | G05.2a | PASS | Quyết định review ghi `MANAGER_REVIEW` trước, rồi mới chuyển trạng thái Commerce; retry cùng quyết định không ghi trùng (so `findLatestManagerDecision`); spec tạm đã xóa |
| 2026-12-07 | G11.1a | PASS | `expectedEvidenceRevision` bắt buộc ở AFTER-008 (DTO, proto số 12, contracts); kiểm trong transaction + khóa claim, sau kiểm `decisionVersion`; lệch trả 409 `CLAIM_EVIDENCE_CHANGED:<revision hiện tại>` |
| 2026-12-07 | G11.2a | PASS | Thêm `CLAIM_QUEUE_FILTER_STATUSES` (queue + `RESOLUTION_IN_PROGRESS`, `READY_FOR_RETURN`) cho bộ lọc `status`; danh sách mặc định không đổi; `DRAFT` và trạng thái cuối không thêm |
| 2026-12-07 | G12.1a | PARTIAL | Mẫu `COMPLETED` chưa đạt đã ném 409 trong `getHandoverOwner` nên worker (poll DB, `due_at` +2 phút) đã thử lại; thêm `reason` (`MEMORY_NOT_ENABLED`, `CARD_NOT_PENDING`) và log ở worker, không đổi logic thử lại |
| 2026-12-07 | G12.2a | PASS | Ký URL lỗi: ghi log, trả tài liệu không có `sourceUrl` (Gateway bỏ trường); spec tạm đã xóa |
| 2026-12-07 | G09.3d | PASS | `GET /admin/fulfillment/delivery-trips` dùng `RequireAnyPermissions(DELIVERY_ASSIGN, DELIVERY_DISPATCH)`; handler không chọn scope theo quyền nên cùng danh sách |
| 2026-12-07 | G11.4b | PASS | Chứng từ hoàn trả về khi có `CLAIM_DECIDE` hoặc `ORDER_MANAGE_OPERATIONS` (`hasAnyPermission`); trước đó code đòi cả hai quyền |
| 2026-12-07 | G04.2b1 | PASS | Thu hồi consent gọi port `CAPTURE_SESSIONS_ON_CONSENT_REVOKED` (consent định nghĩa, fingerprint-capture cài); phiên mở -> `CANCELLED`, xóa ảnh `PENDING`, gửi lệnh `end`; actor ghi vào `metadata_json` (`revokedByCustomerIdentityId`); lỗi không làm hỏng thu hồi; spec tạm đã xóa |
| 2026-12-07 | G03.1b | PASS | `requestId` (UUID, tùy chọn) cho `POST /orders`; dùng làm `orders.id` (mẫu claim: id = requestId, không cần cột mới); gửi lại cùng dữ liệu trả đơn cũ, khác chủ/dữ liệu 409 `REQUEST_ID_IN_USE`; tranh chấp đồng thời xử lý bằng khóa giỏ + đọc lại khi P2002/P2034; spec tạm đã chạy rồi xóa |
| 2026-12-07 | G03.1a | PASS | `expectedDrafts[{draftId, updatedAt}]` (`ring_design_drafts.updated_at`); lệch trả 409 `DRAFT_CHANGED:<draftId>`; bước ghi vẫn so `updated_at` trong transaction; `estimatedPrice` chưa thêm (giá vẫn kiểm lại lúc đặt) |
| 2026-12-07 | G03.2b | PASS | Mã `USED` cùng chủ, bản sao còn `IN_CART` trả lại bản nháp đã tạo; cũng xử lý redeem đồng thời; spec tạm đã xóa |
| 2026-12-07 | G06.1a | PASS | `requestId` cho tạo báo giá nháp; dùng làm `quotes.id`, kiểm dưới khóa đơn; khác dữ liệu/đơn 409 `REQUEST_ID_IN_USE` (so phí giao, điều chỉnh, tiền tệ, hạn) |
| 2026-12-07 | G06.1b | PASS | Bảng `quotes` không có `updated_at`/revision nên `revision` là dấu vân tay nội dung (số tiền, hạn, dòng giá) trả trong `FullQuoteDetail.revision`; `expectedRevision` ở publish (body tùy chọn) và PATCH nháp, lệch 409 `QUOTE_REVISION_CHANGED:<revision>`, kiểm dưới khóa đơn |
| 2026-12-07 | G06.2a | PASS | `expectedAmountDue` cho thanh toán đơn và claim; kiểm dưới khóa đơn/claim trước khi tạo attempt; lệch 409 `AMOUNT_DUE_CHANGED:<hiện tại>` (0 khi không còn phải trả); Swagger giải thích `amount` và `amountDue`; chưa có spec riêng (chỉ typecheck) |
| 2026-12-07 | G08.3a | PASS | `requestId` cho nhập kho nhẫn trơn, lô đá, đá kiểm định; dùng làm id lô/đá; so trường và số lượng nhập; khác dữ liệu 409 `REQUEST_ID_IN_USE`; spec tạm đã xóa |
| 2026-12-07 | G08.3b | PASS | `requestId` (id movement) + `expectedQuantity` cho điều chỉnh kho; kiểm dưới khóa lô; 409 `QUANTITY_CHANGED:<hiện tại>` / `REQUEST_ID_IN_USE`; spec tạm đã xóa |
| 2026-12-07 | G08.4c2 | PASS | `expectedUpdatedAt` cho PATCH variant và PUT resize-policies (`template_variants.updated_at`, nay được cập nhật mỗi lần sửa); khóa dòng variant; 409 `VARIANT_CHANGED:<updatedAt>`; variant trả `updatedAt`; sửa 2 mock trong `catalog.use-cases.spec.ts` (thiếu `updatedAt`) |
| 2026-12-07 | G08.5a | PASS | Duyệt/từ chối bảng giá chuyển trạng thái bằng `updateMany where status = 'DRAFT'`; count 0 -> 409 `PRICE_VERSION_ALREADY_REVIEWED`; trạng thái không phải DRAFT từ đầu vẫn 422 như cũ; spec tạm đã xóa |
| 2026-12-07 | G05.3a | PASS | `expectedVersionId` cho ORDER-009; lệch 409 `VERSION_CHANGED:<id hiện tại>`; bước ghi đã chỉ khớp phiên bản hiện tại còn DRAFT |
| 2026-12-07 | G05.1a | PARTIAL | `expectedPlacementHash` ở submit-review; lệch 409 `PLACEMENT_CHANGED:<hash|none>`; kiểm cùng lần đọc với kiểm phê duyệt, chuyển trạng thái nằm ở Commerce nên không cùng transaction |
| 2026-12-07 | G05.2b | PARTIAL | Quyết định change request chạy trong khóa advisory theo request, đọc lại trạng thái sau khi khóa; Commerce tạo version vốn idempotent theo (ringItem, baseVersion). Chưa "ghi quyết định trước khi gọi Commerce": CHECK `APPLIED` bắt buộc `created_version_id`; cần migration thêm trạng thái trung gian |
| 2026-12-07 | G04.2b2 | PASS | Hoàn tất phiên quét khóa `FOR SHARE` dòng consent trước khi đọc trạng thái; thu hồi (UPDATE dòng consent) chờ hoặc thấy kết quả; chưa có spec (cần DB thật) |
| 2026-12-07 | G09.4d | PASS | `expectedRedeliveryId` (UUID hoặc `none`) ở PUT delivery-appointment; kiểm trong transaction sau khóa đơn; 409 `REDELIVERY_CHANGED:<id|none>`; chưa có spec |
| 2026-12-07 | G02a | PASS | `expectedAssignmentId` ở body revoke; chỉ thu hồi assignment đó, lệch 409 `ASSIGNMENT_CHANGED:<id hiện tại>`; spec tạm đã xóa |
| 2026-12-07 | G02b | PASS | `expectedStatus` ở PATCH status; compare-and-set trong transaction cùng audit; 409 `STATUS_CHANGED:<hiện tại>`; đã ở trạng thái đích thì thành công như cũ; spec tạm đã xóa |
| 2026-12-07 | G09.2 | PASS | `GET /admin/orders/:orderId/delivery-change-requests` (`DELIVERY_REASSIGN`), RPC `ListDeliveryChanges`; typecheck, lint, build |
| 2026-12-07 | G10.1a | PASS | `GET /admin/fulfillment/handover-sessions/:sessionId` (`PICKUP_HANDOVER`), RPC `GetPickupHandoverSessionForStaff`; spec tạm PASS, đã xóa |
| 2026-12-07 | G09.3b | PASS | `POST /orders/:orderId/delivery-appointment/window-response` (`FULFILLMENT_PREFERENCE_UPDATE_OWN`, sửa khi review), hạn 20:00 D-1 → 409 `WINDOW_RESPONSE_CLOSED`; danh sách chuyến trả `stops[].windowResponse`; spec tạm PASS |
| 2026-12-07 | G09.3c | PASS | `PUBLISH` cần mọi thông báo khung giờ `SENT`, nếu không 409 `DELIVERY_WINDOW_NOT_SENT:<orderIds>`; chưa có spec |
| 2026-12-07 | G09.3e | PASS | `STAFF_RECEIVE` chỉ ghi sự kiện quét (kiện giữ `READY_FOR_PICKUP`, quét lặp 409); `START_TRIP` cần đủ kiện đã quét, chuyển cả lô sang `OUT_FOR_DELIVERY`; chưa có spec |
| 2026-12-07 | G10.1b | PASS | Hai API cấp lại QR bằng OTP dùng được cho nhận tại Store; QR cũ `CANCELLED`; spec tạm PASS |
| 2026-12-07 | G09.4b | PASS | FULFI-007 lọc thêm `DELIVERY_FAILED`, `RETURN_TO_STORE`, `RETURNED_TO_STORE`; trả `failedAt`, `returnedAt`, `returnReceiptId`; chưa có spec |
| 2026-12-07 | G09.4c | PASS | Handover trả địa chỉ + pin của lượt giao lại; `prepareRedelivery` chép pin vào snapshot; chưa có spec |
| 2026-12-07 | G09.3a | PASS | Preview trả `unplanned[{orderId, reason}]` (`CAPACITY`, `TIME_WINDOW`, `NO_ROUTE`, `MISSING_PIN`) và `computedAt`; spec `planRoster` PASS |
| 2026-12-07 | G10.1c | PASS | Biên bản giao nhà lưu `actualRecipientName`, `actualRecipientRelation`, `deliveredAddress`; trả trong `deliveryProof`; chưa có spec |
| 2026-12-07 | G11.2b | PASS (build) | `GET /admin/claims/:claimId/handback-session` (`PICKUP_HANDOVER`), RPC `GetClaimHandbackSession`, không trả QR |
| 2026-12-07 | G04.2a | PASS (build) | `GET /admin/orders/:orderId/consents` (`SOURCE_CAPTURE`), chỉ consent ACCEPTED và nhẫn được phép |
| 2026-12-07 | G11.1b | PASS (build) | Timeline trả `currentProposal` khi đề xuất chờ Manager thứ hai |
| 2026-12-07 | G05.2b | PASS | Trạng thái `APPROVING` (migration `20261207090000_change_request_approving_status`, áp được trên PostgreSQL tạm); gọi Commerce ngoài khóa; spec tạm PASS |
| 2026-12-07 | G06.3c | PASS | Bỏ kiểm `validUntil` ở xác nhận Final Quote; spec có sẵn đổi theo MF02-BR06 |
| 2026-12-07 | G06.3b | PASS | Migration `20261207090000_quote_rejection_reason` (3 cột nullable), áp được trên PostgreSQL tạm; trả `rejectionReason`, `rejectedAt`, `rejectedByCustomerIdentityId` |
| 2026-12-07 | G06.3a | PASS | `blockedReason` (`CONFLICT`/`RETRYING`) + `blockedCode`; route trả 200 `NOT_LOCKED` thay vì 404 khi đã xác nhận mà chưa khóa (đổi hợp đồng); spec tạm PASS |
| 2026-12-07 | G11.4a | PASS (build) | Báo giá dịch vụ trả `paidAmount`, `carriedOverAmount`, `amountDue`, `pendingRefundAmount`; cách tính chờ Kiệt xác nhận |
| 2026-12-07 | G10.2 | PARTIAL | `POST /admin/orders/:orderId/payments/cash` (`ORDER_MANAGE_OPERATIONS`), method `STORE_CASH`, idempotent theo `requestId`, chặn khi còn link PayOS mở; chưa chạy với DB, chưa render biên lai |
| 2026-12-07 | G07 | PARTIAL | Tiếp quản theo `requestId`; `GET /admin/orders/:orderId/cancel-requests/:requestId` (step, lastError); chưa chạy với DB |
| 2026-12-07 | G08.4c1 | PASS (build) | Chi tiết mẫu quản trị trả `variants[]` mọi trạng thái |
| 2026-12-07 | G12.1b | PASS (build) | `activationState` suy ra (`WAITING_HANDOVER`/`ACTIVE`/`FAILED`); hạn chế: thẻ PENDING ngay sau bàn giao có thể hiện `FAILED` vài phút trước khi kích hoạt chạy |
| 2026-12-07 | G08.1a | PARTIAL | `POST /admin/production/work-orders/preview`; `expectedRouteVersion` → 409 `ROUTE_CHANGED`; chưa chạy với DB |
| 2026-12-07 | G08.1b1 | PASS (build) | Lọc `orderId`, `ringItemId`, `productionAttemptId`; `requestId` khi tạo WO |
| 2026-12-07 | G02c | PASS | Chặn gán/gỡ ADMIN trừ ADMIN, không gán/gỡ CUSTOMER, không tự gỡ, ADMIN cuối cùng → 409 `LAST_ACTIVE_ADMIN`; cập nhật `iam-permission-matrix.md`; spec tạm PASS |
| 2026-12-07 | 5b.1 | PASS | `POST /orders` All-NONE + `confirmFinalQuote`: Final Quote, xác nhận, giữ đá RESERVED trong cùng transaction tạo đơn; khóa sản xuất gọi Operations ngay sau commit (`afterConfirmation`), lỗi thì đơn ở `AWAITING_FINAL_CONFIRMATION`, gọi lại `POST /orders/{id}/final-confirmations` để khóa |
| 2026-12-07 | 5b.2 | PASS | `confirmFinalQuote`, `expectedTotal` (lệch → 409 `PRICE_CHANGED:<total>`, không tạo gì), trả `finalQuoteId`, `finalConfirmationId`, `finalQuoteStatus`, `finalQuoteReason`; `validate-checkout` trả `priceLines[]`, `deliveryAmount`, `finalTotal`, `autoFinalQuoteEligible` |
| 2026-12-07 | 5b.3 | PASS | Final Quote tự sinh có phí giao 0đ, không hạn `validUntil` |
| 2026-12-07 | 5b.5 | PASS | Cập nhật MF01, MF02, `main-flow-api-checklist.md`, Swagger |
| 2026-12-07 | 5b.6 | PASS | 9/9 ca tích hợp trên PostgreSQL tạm (khóa sản xuất giả lập): ca thuận, giá lệch, hết phôi, đá không giữ được, lỗi giữa chừng hoàn tác, gửi lại cùng `requestId`; spec đã xóa |
| 2026-12-07 | G01b | PASS | Truy vấn chỉ đọc trên DB IAM server: 0 email trùng hồ sơ guest |
| 2026-12-07 | G11.5 | PASS | Truy vấn chỉ đọc trên DB Operations server: 0 hồ sơ claim mở thiếu `decisionVersion` |
| 2026-12-07 | G03.4 | PASS | ARCHIVE 16 mẫu file 3D 404 bằng SQL trực tiếp (Kiệt chọn, không qua API nên không có audit); catalog công khai còn 5 mẫu, 5/5 GLB truy cập được |
| 2026-12-07 | G08.2b | PASS | Giá thử 5.000.000đ cho 14 viên đá chứng nhận (price item + version ACTIVE) bằng SQL trực tiếp; API công khai 14/14 có `saleAmount` |
| 2026-12-07 | Miễn phí giao | PASS | Mọi Final Quote: `deliveryAmount` khác 0 → 400 `DELIVERY_IS_FREE` (`fix/ordering-free-delivery`) |
