# Review FE: báo giá hậu mãi, thu vân tay, preview hình khắc, sửa mẫu · kế hoạch

- Nguồn: `BE_REVIEW_SERVICE_QUOTES_FINGERPRINT.md` và `BE_REVIEW_ADDENDUM_CATALOG_PLACEMENT.md` của FE (08/12/2026, rà trên `main@340a61b` và `e3383af`).
- Plan status: APPROVED (Kiệt, 08/12/2026, qua câu hỏi). Làm trong nhánh `fix/after-sales-fe-review-quotes-fp`, gộp release với thay đổi `select_account` đang ở `dev`.
- Updated: 2026-12-08

## 1. Kết luận đối chiếu

| Mục | Kết luận | Quyết định |
| --- | --- | --- |
| SQ-01 Xem trước báo giá dịch vụ | Thiếu tính năng | Route mới `POST /admin/claims/{claimId}/service-quotes/preview` (cùng body ISSUE/REVISE, quyền như route phát hành, không ghi gì) trả nhẫn, quyết định áp dụng, dịch vụ, cỡ khi resize, các dòng giá, số lượng, tổng VND, tiền đã trả được cấn trừ, phần còn thiếu/dư và `previewToken`. ISSUE/REVISE nhận `expectedPreviewToken` tùy chọn; giá hoặc quyết định đã đổi thì 409 `QUOTE_PREVIEW_CHANGED:<token mới>`. |
| SQ-02 Quyết định đang hiệu lực | Thiếu trường | `GET /admin/claims/{claimId}/timeline` thêm `activeDecision` (decisionEventId, decisionVersion, mã quyết định, serviceCode, cỡ yêu cầu, số tiền đã duyệt, người và thời điểm). Chỉ thêm trường. |
| SQ-03 Đổi phạm vi khi đã có tiền/Work Order | Cần chốt | Giữ cách xử lý tiền hiện tại (REVISE: khách chấp nhận bản mới thì trả thêm phần chênh hoặc BE ghi khoản hoàn dư; VOID: hoàn ngay phần đã trả; Work Order chỉ bắt đầu/hoàn tất khi báo giá hiện hành đã trả đủ). Thêm: khi Work Order của claim đang `IN_PROGRESS`, REVISE và VOID trả 409 `WORK_ORDER_IN_PROGRESS`. Ghi rõ hành vi cho FE. |
| SQ-04 Swagger báo giá | Một nửa đã sửa (mảng rỗng trả `[]` từ `e3383af`) | Sửa Swagger: GET trả `data: { quotes: [...] }`; POST service-quotes có schema body và các mã lỗi 409. Không đổi hành vi. |
| FP-01 Phạm vi Store | Không áp dụng | Hệ thống chỉ có một Store; không thêm phạm vi Store. Trả lời FE. |
| FP-02 Consent khi ra lệnh quét | Lỗi BE | `next-attempt` và bước gửi lại `start` khi máy kết nối lại kiểm consent `ACCEPTED`; đã rút thì 409 `CONSENT_REVOKED`, không phát lệnh và hủy phiên. Mẫu gửi về sau khi consent rút không được xử lý. |
| FP-03 Lệnh đang chờ, gửi lại an toàn | Thiếu tính năng | Mở phiên và `next-attempt` nhận `requestId` tùy chọn; gửi lại cùng mã trả đúng phiên/lượt, không phát lệnh mới. Phiên có `pendingCommand { attemptNo, status: PUBLISHED, DELIVERED hoặc SAMPLE_RECEIVED, issuedAt }`. `next-attempt` khi lượt trước còn chờ mẫu thì 409 `ATTEMPT_PENDING`. |
| PV-01 Preview hình khắc cho khách | Thiếu trường | GET/PUT placement của khách thêm `preview { svgUrl (URL ký ngắn hạn), expiresInSeconds, ringItemVersionId, placementHash }` từ file đã lưu của đúng phiên bản nhẫn; chỉ chủ đơn; áp dụng kiểm consent như PERSO-01. |
| CAT-01 Sửa mô tả mẫu bị ghi đè | Lỗi BE | `PATCH /admin/catalog/templates/{templateId}` nhận `expectedUpdatedAt` tùy chọn, so trong transaction; lệch thì 409 `TEMPLATE_CHANGED:<iso>`. |

## 2. Nhật ký

| Ngày | Mục | Kết quả | Bằng chứng |
| --- | --- | --- | --- |
| 2026-12-08 | CAT-01 | PASS | `UpdateTemplateRequest.expected_updated_at = 8` (proto), contract, DTO `@IsDateString`, mapper, use case nối vào nhánh khóa dòng có sẵn của repository (409 `TEMPLATE_CHANGED:<iso>`); Swagger PATCH thêm 409. 4 test thêm vào `template.use-cases.spec.ts` (19/19 PASS). |
| 2026-12-08 | SQ-01..04 | PASS | Route `POST /admin/claims/{claimId}/service-quotes/preview` (RPC `PreviewClaimServiceQuote`), tính giá dùng chung `claim-service-pricing.ts` với lệnh ghi; `expected_preview_token = 9`, 409 `QUOTE_PREVIEW_CHANGED`. `ClaimTimeline.active_decision = 9`. `ClaimExecutionContext.work_order_in_progress = 23`, REVISE/VOID 409 `WORK_ORDER_IN_PROGRESS` (còn khe hở nhỏ giữa lúc đọc ngữ cảnh và lúc ghi). Swagger GET quotes `data: { quotes }`, POST có schema và 409. |
| 2026-12-08 | FP-02, FP-03, PV-01 | PASS | Next-attempt và hello kiểm consent, rút thì hủy phiên và 409 `CONSENT_REVOKED`; mẫu về sau khi rút bị từ chối (khóa FOR SHARE trên consent). `requestId` cho mở phiên (`= 5`) và next-attempt (`= 3`), lưu trong nhật ký lệnh `capture_device_messages`; `pendingCommand` (`= 15`), `DELIVERED` chưa có vì máy không gửi xác nhận; 409 `ATTEMPT_PENDING`. Placement thêm `preview` (`= 9`) và `previewUnavailableReason` (`= 10`), URL ký 300 giây. Firmware ArduinoJson bỏ qua trường `requestId` thừa. |
| 2026-12-08 | Đợt | PASS | `npm run verify -- --build` PASS (271 test, boot 312 thao tác). Không có migration. Chưa chạy với máy quét thật, PayOS và DB thật. |
