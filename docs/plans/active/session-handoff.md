# Bàn giao session · MEMORA backend

> Cập nhật: **2026-12-06** (tối).
> - Người phụ trách: **Kiệt** (personalization, IAM, Experience platform/knowledge, hạ tầng, MF04 đợt 1 và 3).
> - Cộng sự: **Duy** (Commerce, production, fulfillment, after-sales đợt 2, Memory).
>
> Session mới: đọc hết file này trước, rồi đọc `CLAUDE.md` và `.claude/rules/00-memora-core.md`. File này chỉ ghi **trạng thái và quyết định**. Chi tiết API nằm trong các plan, checklist và backlog được link bên dưới.

## 1. Trạng thái nhánh (2026-12-06)

| Nhánh | Commit | Nội dung |
| --- | --- | --- |
| `origin/main` | `fa607e7` | Release gần nhất (05/12): FE review K1–K7, 1.6, 3.11 hạ tầng email, policies, guest. **Chưa có MF04.** |
| `origin/dev` | `7223662` | `main` + MF04 đợt 1, 3 + toàn bộ `DuyPQ` + gỡ route QC trùng + gộp contract claim + checklist đồng bộ đủ route và mục ràng buộc. `npm run verify`: PASS (trừ cảnh báo đặt tên `handover-follow-up.worker.ts`). **Chưa release `main`.** |
| `origin/DuyPQ` | `3067294` | **Đã merge vào `dev`.** |

Không có worktree hay nhánh tạm nào đang mở. Repo chính sạch.

## 2. Đã xong (không làm lại)

**FE review backlog**, tình trạng chi tiết ở [fe-review-be-backlog.md](../../api/fe-review-be-backlog.md):
- **Của Kiệt:** 0.6, 0.7, 0.12, 0.16, 0.17, 0.18, 1.1, 1.2, 1.3, 1.4, 1.6, 2.3, 2.9 (phần Operations), 0.14 (seed giá `SERVICE`), 4.3–4.6 (MF04 đợt 1). 3.11 mới xong phần 1 (hạ tầng email).
- **FE review K1–K7** (phản hồi file FE notes 05/12): đã merge và release.
  - K1: advisory lock guest OTP.
  - K2: `preview` ở PERSO-021.
  - K3: consent trước khi ghi.
  - K4: `SOURCE_LOCKED_BY_RING`.
  - K5, K6: Swagger.
  - K7: bằng chứng Knowledge.

**MF04 (hậu mãi):**
- **Đợt 1 (S01–S03)**, merge `dev`, plan [after-sales-claims-phase1.md](after-sales-claims-phase1.md):
  - AFTER-001..005, 007, 008, 014, 019 (huỷ), 020 (nhân viên tạo hộ), 021 (upload ảnh), 022.
  - Phân loại tự động: claim vào thẳng `DECISION_PENDING`. Mỗi nhẫn một claim mở (advisory lock).
- **Đợt 3 (S05–S09)**, merge `dev`, plan [after-sales-claims-phase3.md](after-sales-claims-phase3.md):
  - AFTER-006 (nhận nhẫn), 009 (custody), 010 (lệnh sửa claim, bỏ gọi Commerce), 011 (QC hậu mãi), 012 (đóng), 013 (timeline), 023 (cho phép hoàn tiền), 024 (QR trả nhẫn), 025 (khách/guest xem QR), route upload ảnh cho nhân viên.
  - AFTER-008 `RETURN` ghi `RETURN_APPROVED`, khớp `findReturnReceipt` của ORDER-023.
- **Đợt 2 (S04)**: plan [after-sales-claims-phase2.md](after-sales-claims-phase2.md) đã duyệt, nhưng **Duy đã tự làm trên `DuyPQ`** (mục 3). Kiệt **không code đợt 2 nữa**, chỉ review.

**Hạ tầng và công cụ:**
- RPC nội bộ `EnqueueNotification` (Experience → Resend + BullMQ). Chưa service nào gọi. Plan: [platform-notifications.md](platform-notifications.md).
- Script `prisma:commerce:seed:service-prices`: đã chạy lên DB server. Không chạy `seed.ts` đầy đủ lên server, vì nó tạo mẫu test và giá test.
- `npm run verify`, `npm run wt:new` / `wt:remove`: xem `CLAUDE.md`.
- Graphify (mục 7).

## 3. Nhánh `DuyPQ`: đang chờ merge (việc lớn nhất trước mắt)

Kiểm 06/12 trên worktree tạm (đã gỡ), bản `3067294`:
- typecheck, lint, jest (237), proto, guardrails: **PASS**.
- boundaries: **1 cảnh báo** đặt tên `fulfillment/handover/infrastructure/handover-follow-up.worker.ts`.
- **Không có route trùng** (287 route).

**Duy đã làm:**

| Commit | Nội dung |
| --- | --- |
| `349e460`, `75d11ab`, `bc3e05b` | PayOS P1/P2/P3, P2 → Lock FP/SW (1.5), worker P1 quá hạn (1.15), `expectedQuoteId` (0.11), `noticeVersion` qua `PolicyService` (2.9), huỷ quote cũ khi đổi thiết kế (1.4 phía Commerce), provision Memory kiểm nhẫn (0.5) |
| `b75365c`, `ab9eb99` | Giỏ ACTIVE, giá báo giá cuối theo bảng giá, `POLISHING_3Y` (0.13), slot/đá, gộp giỏ guest (2.1), Design Code dùng một lần |
| `8a4db7f` | Đọc Lock, route đủ điều kiện, `expectedAssignment`, laser theo gói, ảnh bằng chứng Final QC |
| `528b9e1` | Hẹn lịch nhận tại cửa hàng, QR gắn lịch, 15 phút, tách huỷ sau Lock |
| `174dbba` | **Kích hoạt gói sau bàn giao (4.1), AFTER-014..016** |
| `ea2993a`, `90f2544` | **MF04 đợt 2**: báo giá dịch vụ có version (`POST /admin/claims/:claimId/service-quotes`), từ chối (`.../decline`), PayOS cho claim gắn đúng quote, hoàn tiền có bằng chứng, **REMAKE cho claim**, seed giá dịch vụ (cùng mã với script của Kiệt) |
| `92cb899` | Giao hàng tận nhà (OSRM, chuyến, QR), phí giao lại, kích hoạt Memory, bảo mật PIN/lời mời Memory |
| `3067294` (06/12 12:51) | Khung giờ giao trước khi phát hành chuyến (Portal phải gọi `SEND_DELIVERY_WINDOW` trước `PUBLISH`), ETA, xử lý chuyến gián đoạn, ngoại lệ trước bàn giao. MF04: `findReturnReceipt` chấp nhận claim RETURN đã `CLOSED` khi có event `REFUND_AUTHORIZED` và `refundTransactionRef`, nên hoàn tiền được sau khi đóng claim. Không migration mới |

**Code MF04 đợt 1 và 3 của Kiệt được giữ làm nền.** Duy chủ yếu thêm; số dòng xoá ít (`claims.controller` −23, `claim-resolution.use-cases` −22).

**Khi merge `DuyPQ`, phải làm:**
1. **Chạy 5 migration lên DB server**, mỗi lần cần user cho phép (`npm run prisma:<svc>:migrate:status` rồi `:deploy`; IAM dùng `npx prisma migrate status --config apps/iam-service/prisma.config.ts`):
   - Commerce: `20261205090000_schedule_order_payment_actions`, `20261205140000_phase4_order_cancellation_requests`
   - Operations: `20261205140000_phase4_pickup_appointments`, `20261206090000_phase6_delivery_trips`
   - IAM: `20261205150000_iam_rbac_claim_service_quote_staff` (cấp `CLAIM_SERVICE_QUOTE_MANAGE` cho **STORE_STAFF**, **cần user duyệt**)
2. **Biến môi trường mới trên server** (theo commit message của Duy; kiểm `deploy/secrets/*.env.example` khi merge): cấu hình OSRM cho Operations, kết nối Operations → Experience (gửi thông báo), Experience → IAM gRPC, lịch Store.
3. **Thay đổi phá vỡ cho FE** (báo FE khi release):
   - `expectedQuoteId` ở ORDER-016 và ORDER-026.
   - `expectedCartId` ở cart abandon.
   - `expectedAssignment`.
   - QC FAIL cần `evidenceIds`, REWORK cần `evidenceNote`.
   - Nhận tại cửa hàng cần lịch hẹn.
   - `/cancel-requests` thành yêu cầu duyệt.
   - Memory: `X-Memory-Unlock`, OTP cho reset PIN và lời mời, `expectedRevision`.
   - Mã gói `POLISHING_3Y`.
4. **Review trước khi chấp nhận:**
   - (a) Khoảng 30 dòng Duy xoá trong code đợt 1/3: có đổi hành vi AFTER-008/012 không.
   - (b) REMAKE cho claim (Kiệt từng chốt để sau, D2).
   - (c) Quyền báo giá cho STORE_STAFF (plan đợt 2 chốt chỉ Manager; MF04 §4.6 ghi "staff lập Service Quote").
   - (d) ~~Route báo giá nằm dưới `/claims/...`~~: kiểm lại 06/12, route thật là `POST /admin/claims/:claimId/service-quotes`, đúng plan.

**06/12 chiều, đã xong:**
- Chạy 5 migration của Duy lên DB server (Commerce ×2, Operations ×2, IAM ×1 cấp `CLAIM_SERVICE_QUOTE_MANAGE` cho STORE_STAFF; user đã duyệt). **DB server khớp `dev` ở cả 4 service.**
- Gộp contract claim (`88a4d98`):
  - AFTER-006/008/009 chỉ còn contract của Duy, bỏ multipart ở intake (dùng `uploadIds` qua `POST /admin/claims/:claimId/evidence/uploads`).
  - Sửa lỗi nhận nhẫn RETURN đặt thẳng `REFUND_AUTHORIZED`; giờ là `RETURN_RECEIVED`, sau đó AFTER-023.
  - Đổi trả sau 7 ngày cần đã duyệt bảo hành và Store đang giữ nhẫn (chặt hơn quyết định cũ "ghi căn cứ").
- Còn ghi nhận, chưa sửa: 4 cặp DTO trùng tên trong Gateway (`PaginationMetaDto`, `GemstoneSelectionDto`, `DeliveryAddressDto`, `MemoryCardSummaryDto`).

**Env cần thêm trên server trước release `main`:**
- `operations.env`:
  - `EXPERIENCE_GRPC_URL` + `EXPERIENCE_INTERNAL_GRPC_SECRET` (gửi email).
  - `OPERATIONS_DELIVERY_OSRM_BASE_URL` + `OPERATIONS_DELIVERY_STORE_LATITUDE`/`LONGITUDE` (chưa có container OSRM trong compose).
  - Tuỳ chọn: `OPERATIONS_PICKUP_STORE_DAYS`/`CLOSE_TIME`, `OPERATIONS_PICKUP_MANAGER_EMAIL`, `OPERATIONS_DELIVERY_CONTACT_TIME`, `OPERATIONS_DELIVERY_PAYMENT_CUTOFF`.
- `experience.env`: `IAM_GRPC_URL` + `IAM_INTERNAL_GRPC_SECRET` (OTP reset PIN Memory).

## 4. Việc tiếp theo (thứ tự đề xuất)

**Đang dừng ở bước release (06/12 tối):**
- DB server khớp `dev` (đã chạy 5 migration của Duy).
- Env server đã đủ, user đã chép lên server:
  - bản sao `D:/1_CAPSTON/MEMORA/server-secrets/operations.env` thêm `EXPERIENCE_GRPC_URL=experience-service:50054` + `EXPERIENCE_INTERNAL_GRPC_SECRET`;
  - `experience.env` thêm `IAM_GRPC_URL=iam-service:50051` + `IAM_INTERNAL_GRPC_SECRET`;
  - đã kiểm bằng `validateOperationsEnv`/`validateExperienceEnv`: OK.
- **User đã chọn hướng (2): cài OSRM trước rồi mới release** (06/12 tối). Bối cảnh OSRM (phần mềm tính đường đi/thời gian chạy xe từ bản đồ OpenStreetMap, dùng để kiểm khung giờ và ETA giao tận nhà). Server **chưa có OSRM**, nên `PUT /orders/:orderId/delivery-appointment` và lên chuyến giao trả **503**; các luồng khác bình thường. Ba hướng:
  - (1) **release ngay, tạm tắt giao tận nhà** (đề xuất);
  - (2) cài container OSRM với bản đồ Việt Nam trước;
  - (3) OSRM công cộng: không nên.
- File này có thể chưa commit (lần commit cuối bị chặn vì chưa được phép); commit `docs(architecture): record release readiness and osrm decision in handoff` khi user cho phép.

1. **Cài OSRM trước (đã chốt hướng 2):** thêm service OSRM (image `osrm/osrm-backend`, dữ liệu OpenStreetMap Việt Nam từ Geofabrik, các bước extract/partition/customize) vào `deploy/infra/compose.yaml` trong `memora-network`; đặt `OPERATIONS_DELIVERY_OSRM_BASE_URL=http://osrm:5000` cùng `OPERATIONS_DELIVERY_STORE_LATITUDE`/`LONGITUDE` (hỏi user toạ độ Store) trong `operations.env`. Cần thao tác trên Mini PC (RAM, dung lượng đĩa) và được user cho phép từng bước.
2. **Release `dev` → `main`** sau khi OSRM chạy: `git switch main && git merge --no-ff origin/dev`, `npm run verify -- --build`, push `main` (CI build và deploy Mini PC). Quay lại nhánh `dev`.
2. **Soạn tin gửi FE:**
   - thay đổi phá vỡ và API mới, lấy từ checklist mục "Ràng buộc cần chú ý khi gọi API" và bảng "Route bổ sung chưa có mã API";
   - nếu chọn (1) thì báo tạm ẩn giao tận nhà.
3. **Thử end-to-end trên server** sau deploy:
   - bảo hành: guest OTP → claim → gửi trùng 409 → quyết định → nhận nhẫn (`uploadIds`) → lệnh sửa → QC → QR trả → đóng;
   - đổi trả: `APPROVE_RETURN` (hai Manager) → nhận nhẫn RETURN → AFTER-023 → ORDER-023 → đóng kèm `refundTransactionRef`.
   - Tick ô nghiệm thu trong plan đợt 1/3.
4. **OSRM** (nếu chọn 1): thêm service OSRM vào `deploy/infra/compose.yaml` với dữ liệu Việt Nam, đặt `OPERATIONS_DELIVERY_OSRM_BASE_URL` và toạ độ Store trong `operations.env`.
5. **Việc tồn (Kiệt):**
   - 4 cặp DTO trùng tên (`PaginationMetaDto`, `GemstoneSelectionDto`, `DeliveryAddressDto`, `MemoryCardSummaryDto`).
   - Cảnh báo đặt tên `handover-follow-up.worker.ts` (báo Duy).
   - Backlog 🟡 3.4, 4.14, 4.15, 4.16, 0.13, 0.15, 1.12; 3.9 tiền mặt tại Store chưa làm.
   - Bảng "API theo role" (chưa chốt).
   - CORS `memora-knowledge` (0.17); kiểm wavecode trùng (1.3).

## 5. Quyết định đã chốt (chưa nằm hết trong code)

- **Một Store duy nhất**: không phạm vi, quyền hay bộ lọc theo Store.
- **MF04** (ghi ở [MF04.md](../../requirements/MF04.md) §7.3):
  - 8 điều kiện gửi claim.
  - Phân loại tự động.
  - `NEED_MORE_INFO` là status.
  - `REJECTED`/`CANCELLED` là trạng thái kết thúc.
  - Khách huỷ được trước khi Manager quyết.
  - Nhận và trả nhẫn hậu mãi chỉ tại Store.
- **Đợt 2 (E1–E7)**:
  - Báo giá dịch vụ có dòng `MANUAL` (bắt buộc mô tả), không có hạn mặc định.
  - Từ chối thì trả nhẫn không cần QC.
  - Không phát hành version mới khi quote đã thanh toán.
- **Đợt 3 (D1–D9)**:
  - Chỉ claim bảo hành, sửa/làm lại.
  - Manager bấm đóng.
  - Đóng RETURN kèm `refundTransactionRef`.
  - Nhận nhẫn bắt buộc ≥ 1 ảnh.
  - QC hậu mãi quyền `FINAL_QC`.
  - Trả nhẫn quyền `PICKUP_HANDOVER`.
  - Nhắc khách và SLA để sau.
- **QC sản xuất (trả lời Duy)**: FAIL bắt buộc ghi chú và 1–5 ảnh; REWORK cần `evidenceNote`.
- **Upload file**: luôn dùng URL ký sẵn. Key do BE tạo, không trả key cho FE. Xác nhận bằng HEAD (loại file, ≤ 10 MB).
- **Policy version**: `OPERATIONS_PRIVACY_NOTICE_VERSION = v1` trên server. Văn bản do FE giữ.
- **Đường dẫn `/admin`**: không đổi tiền tố theo role, vì quyền theo permission và nhiều route dùng chung. Đề xuất tài liệu "API theo role" (chưa chốt).

**Chờ Product hoặc cả nhóm chốt:**
- Cách tính E+2 ngày giao.
- Ảnh vân tay là bắt buộc hay chỉ gợi ý.
- F-13 dữ liệu cá nhân.
- Ai làm bộ seed staging T01–T09.

## 6. Server và dữ liệu

- **DB Postgres** truy cập qua Tailscale. URL nằm trong `.env` ở gốc repo; đọc hoặc sửa phải có hook duyệt, không in URL hay mật khẩu.
- **Migration đã áp trên server:**
  - IAM: đủ.
  - Commerce: tới `20261204170000`.
  - Operations: tới `20261205120000_after_sales_claim_need_more_info`.
  - Experience: tới `20261205120000_platform_notification_delivery`.
- **Dữ liệu đã seed:** 3 giá `SERVICE` (`SERVICE_POLISH` 150.000, `SERVICE_RESIZE` 300.000, `SERVICE_STONE_TIGHTEN` 200.000/viên).
- **Bản sao env server** (không commit): `D:/1_CAPSTON/MEMORA/server-secrets/operations.env` và `experience.env`.
  - `OPERATIONS_PRIVACY_NOTICE_VERSION=v1`.
  - 3 biến email Experience (Resend lấy theo IAM; `EXPERIENCE_NOTIFICATION_WEB_BASE_URL=http://localhost:5173`, đổi khi FE có domain).
  - User xác nhận đã chép lên server trước release 05/12.
- **Deploy:** push `main` → CI publish image → deploy Mini PC có `--enable-domain-services` (Commerce, Operations, Experience).

## 7. Cách làm việc (bắt buộc)

- **Không commit, push, merge, chạy migration, seed hay deploy** khi user chưa cho phép rõ ràng trong lượt đó. Commit không thêm `Co-Authored-By`. Conventional Commits, scope theo domain.
- **Nhánh mới luôn tạo từ `origin/dev` mới nhất.**
- **Quy trình một đợt việc:**
  1. Lập plan (skill `plan-api`), user duyệt trong chat.
  2. `npm run wt:new -- <tên> <nhánh>`.
  3. Giao **agent Sonnet** (prompt nêu rõ: không commit, không đọc `.env`, không prettier cả thư mục, liệt kê spec tạo ra).
  4. Review.
  5. Chạy spec mới **rồi xoá spec** (rule core; sao lưu ở scratchpad).
  6. `npm run verify`.
  7. Commit, merge, verify lại trên `dev`.
  8. Cập nhật checklist, backlog, plan.
  9. `npm run wt:remove -- <tên> -DeleteBranch`.
- **Graphify:** tra `graphify def` / `callers` / `importers` / `query` trước khi grep. Git hook tự cập nhật graph sau commit hoặc merge (bỏ qua trong worktree). Hook nhắc nằm ở `.claude/settings.local.json` (riêng máy Kiệt). `graphify-out/` không commit.
- **Đọc `.env`:** hook hỏi duyệt từng lần. Không bao giờ in bí mật. Private key và credential JSON bị chặn hẳn.
- **Trả lời user bằng tiếng Việt, ngắn gọn.** Ghi rõ đã chạy gì, kết quả, cái gì chưa kiểm chứng.

## 8. Tài liệu chính

| Tài liệu | Dùng để |
| --- | --- |
| [main-flow-api-checklist.md](../../api/main-flow-api-checklist.md) | Mọi API theo MF01–MF04: route, role, bảng, trạng thái `dev` |
| [fe-review-be-backlog.md](../../api/fe-review-be-backlog.md) | Việc BE theo FE review, cột Hoàn thành (Kiệt/Duy) |
| `after-sales-claims-phase1/2/3.md` | Plan MF04 từng đợt, quyết định, progress log |
| [operations-personalization.md](operations-personalization.md), [mf01-mf03-completion.md](mf01-mf03-completion.md) | Plan personalization (Kiệt), plan MF01–MF03 (Duy) |
| [requirements/MF01–MF04](../../requirements/) | Requirement, các dòng "Chốt 2026-12-04/05" |
| `C:\Users\kietmn\Downloads\BE_CHECKLIST_REVIEW_FE-NOTES-FOR-BE.md` | Bản FE rà lại 05/12 (G01–G12, K1–K7 đã xử lý), không nằm trong repo |
