# MEMORA — Phụ lục BM04: phần schema hiện hành vượt baseline

## 1. Mục đích và phạm vi

- Tài liệu này ghi lại mọi thứ schema đang chạy **có thêm so với baseline BM04** (`MEMORA_BM04_PostgreSQL_74_tables.sql`). File baseline SQL **giữ nguyên, không sửa** (đó là bản nộp BM04). Mọi thay đổi sau baseline nằm trong các migration của từng service.
- Ngày tổng hợp và đối chiếu: **09/12/2026**.
- Số bảng: baseline **74** → hiện hành **86** (thêm 12 bảng, không bỏ bảng nào, 12 schema không đổi).
- Nguồn đối chiếu: `apps/*/prisma/schema.prisma` (cột) và `apps/*/prisma/migrations/*/migration.sql` (CHECK, index, default). Việc so khớp cột được chạy bằng script đối chiếu tạm (đã xóa); không có cột nào bị xóa, đổi tên hoặc đổi kiểu so với baseline.
- Không tính là khác biệt: các FK xuyên service đã được bỏ có chủ đích bằng `MEMORA_BM04_Drop_Cross_Service_FKs.sql` (xem mục 5).
- Tổng kết: **12 bảng mới**, **24 cột mới** trên 10 bảng BM04, **1 cột đổi nullability**, **8 CHECK trạng thái bị thêm hoặc đổi** (ring_item_versions.status, capture_attempts x2, claims.status, claim_events.event_type, change_requests.status, lightrag x2), cộng 5 CHECK mới khác và 1 partial unique index đổi điều kiện.
- Các migration `0_baseline` của từng service tương ứng baseline `db/`, không ghi lại ở đây. Các migration IAM RBAC v1.1 / v1.2 / v1.3 / claim-service-quote-staff chỉ là dữ liệu (seed permission/grant), không có DDL.

## 2. Bảng mới (12)

| # | Bảng | Service | Migration |
|---|------|---------|-----------|
| 1 | `after_sales.business_holidays` | operations | `20261209090000_claim_sla` |
| 2 | `after_sales.claim_sla_milestones` | operations | `20261209090000_claim_sla` |
| 3 | `fulfillment.appointments` | operations | `20261205140000_phase4_pickup_appointments` (+2 cột ở `20261206090000_phase6_delivery_trips`) |
| 4 | `fulfillment.delivery_trip_stops` | operations | `20261206090000_phase6_delivery_trips` |
| 5 | `fulfillment.delivery_trips` | operations | `20261206090000_phase6_delivery_trips` |
| 6 | `fulfillment.fulfillment_events` | operations | `20261205140000_phase4_pickup_appointments` |
| 7 | `iam.rbac_bootstrap_executions` | iam | `20261015100000_iam_rbac_bootstrap_executions` |
| 8 | `iam.security_audit_events` | iam | `20261019020000_iam_security_audit_events` |
| 9 | `ordering.order_cancellation_requests` | commerce | `20261205140000_phase4_order_cancellation_requests` |
| 10 | `ordering.sales_document_jobs` | commerce | `20261130130000_sales_document_jobs` |
| 11 | `personalization.capture_device_messages` | operations | `20261202090000_capture_device_messages` |
| 12 | `personalization.capture_device_presence` | operations | `20261202120000_capture_device_presence` |

### 2.1 `after_sales.business_holidays`
- Mục đích: danh sách ngày nghỉ của cửa hàng, dùng khi tính hạn SLA theo ngày làm việc.
- Cột chính: `holiday_date` DATE, `name` VARCHAR(150), `created_by_user_id` UUID (tham chiếu logic sang IAM), `created_at`.
- Ràng buộc/index: UNIQUE `holiday_date`.
- Nguồn nghiệp vụ: MF04 §5.3 SLA (BR29, BR30).

### 2.2 `after_sales.claim_sla_milestones`
- Mục đích: mỗi mốc SLA (TRIAGE, DECISION, INSPECTION, QUOTE, COMPLETION) của một claim, gồm hạn, thời điểm đạt, tạm dừng và thông báo quá hạn.
- Cột chính: `claim_id` (FK `after_sales.claims`), `milestone`, `started_at`, `due_at`, `met_at`, `overdue_at`, `paused_at`, `paused_total_ms`, `pause_reason`, `paused_by_user_id`, `owner_notified_at`, `managers_notified_at`.
- Ràng buộc/index: CHECK `milestone` IN (5 giá trị trên); CHECK `paused_total_ms >= 0`; CHECK `pause_reason` bắt buộc (1..500 ký tự) khi `paused_at` có giá trị; UNIQUE `(claim_id, milestone)`; partial index `(due_at) WHERE met_at IS NULL` cho scan và hàng đợi Manager.
- Nguồn nghiệp vụ: MF04 §5.3 SLA (BR29, BR30). Event `SLA_PAUSED`/`SLA_RESUMED` đã có sẵn trong CHECK `claim_events` của baseline.

### 2.3 `fulfillment.appointments`
- Mục đích: lịch hẹn nhận hàng tại cửa hàng (PICKUP) hoặc giao hàng (DELIVERY) của một đơn.
- Cột chính: `order_id` (logic, không FK), `mode`, `scheduled_date`, `status` (mặc định SCHEDULED), `payment_deadline_at`, `delivery_snapshot_json`, `created_by_user_id`, `created_by_customer_identity_id`, `created_at`.
- Ràng buộc/index: CHECK `mode` IN (PICKUP, DELIVERY); CHECK `status` IN (SCHEDULED, SUPERSEDED, CANCELLED, COMPLETED); partial UNIQUE `(order_id) WHERE status='SCHEDULED'` (mỗi đơn một lịch đang hiệu lực); index `(order_id, created_at)`.
- Nguồn nghiệp vụ: MF03 lịch hẹn nhận hàng / chưa nhận (phase 4 pickup appointments); hai cột `payment_deadline_at`, `delivery_snapshot_json` thêm ở phase 6 (giao hàng).

### 2.4 `fulfillment.fulfillment_events`
- Mục đích: sự kiện/bộ hẹn giờ của giai đoạn giao nhận (nhắc hạn, xử lý khi quá hạn), khử trùng bằng `dedupe_key`.
- Cột chính: `order_id`, `appointment_id` (FK `appointments`), `delivery_id` (FK `fulfillment.deliveries`), `event_type` VARCHAR(60), `dedupe_key` VARCHAR(160), `payload_json` JSONB, `due_at`, `processed_at`, `created_at`.
- Ràng buộc/index: UNIQUE `dedupe_key`; CHECK `num_nonnulls(appointment_id, delivery_id) <= 1`; partial index `(due_at) WHERE processed_at IS NULL AND due_at IS NOT NULL`; index `(order_id, event_type)`.
- Nguồn nghiệp vụ: MF03 (phase 4 pickup appointments). Danh sách `event_type` cụ thể: chưa xác định trong migration (không có CHECK, do code quyết định).

### 2.5 `fulfillment.delivery_trips`
- Mục đích: chuyến giao hàng trong ngày của một shipper.
- Cột chính: `trip_date`, `shipper_user_id`, `capacity` SMALLINT, `status` (mặc định DRAFT), `revision`, `created_by_user_id`, `published_at`, `started_at`, `closed_at`, `cancelled_at`, `created_at`, `updated_at`.
- Ràng buộc/index: CHECK `capacity` 2..5; CHECK `status` IN (DRAFT, PUBLISHED, IN_PROGRESS, CLOSED, CANCELLED); CHECK `revision > 0`; partial UNIQUE `(shipper_user_id, trip_date) WHERE status <> 'CANCELLED'`; index `(trip_date)`.
- Nguồn nghiệp vụ: MF03 giao hàng (phase 6 delivery trips).

### 2.6 `fulfillment.delivery_trip_stops`
- Mục đích: điểm dừng (một delivery) trong chuyến, kèm khung giờ, mã gói và mã niêm phong.
- Cột chính: `trip_id` (FK `delivery_trips`), `delivery_id` (FK `fulfillment.deliveries`), `stop_sequence` SMALLINT, `window_start`, `window_end`, `package_code`, `seal_code`, `removed_at`, `created_at`.
- Ràng buộc/index: CHECK `stop_sequence > 0`; CHECK khung giờ hoặc cùng NULL hoặc `window_start < window_end`; ba partial UNIQUE (chỉ tính dòng `removed_at IS NULL`): `(delivery_id)`, `(trip_id, stop_sequence)`, `(trip_id, package_code)`.
- Nguồn nghiệp vụ: MF03 giao hàng (phase 6 delivery trips).

### 2.7 `iam.rbac_bootstrap_executions`
- Mục đích: dấu vết một lần của việc nạp grant RBAC v1, để chạy lại cùng key/checksum không tạo lại các mapping đã bị thu hồi.
- Cột chính: `key` VARCHAR(80) (PK), `grants_checksum` VARCHAR(64), `grants_inserted` INTEGER, `applied_at`, `applied_by` VARCHAR(200).
- Ràng buộc/index: PK `key`; bảng này không có cột `id` kiểu UUID như quy ước BM04.
- Nguồn nghiệp vụ: IAM RBAC v1 bootstrap (không gắn MF cụ thể).

### 2.8 `iam.security_audit_events`
- Mục đích: nhật ký bảo mật chỉ ghi thêm (append-only) cho các thay đổi liên kết tài khoản.
- Cột chính: `user_id` (FK `iam.users`), `action` VARCHAR(80), `outcome` VARCHAR(20), `metadata` JSONB (mặc định `{}`), `created_at`.
- Ràng buộc/index: index `(user_id, created_at)`; không có CHECK cho `action`/`outcome`.
- Nguồn nghiệp vụ: IAM audit (liên kết tài khoản, IAM-014).

### 2.9 `ordering.order_cancellation_requests`
- Mục đích: yêu cầu hủy đơn của khách và quyết định của nhân viên (chi phí được duyệt, khấu trừ, hoàn tiền).
- Cột chính: `order_id` (FK `ordering.orders`), `requester_customer_identity_id`, `reason` TEXT, `status` (mặc định REQUESTED), `requested_at`, `requested_snapshot` JSONB, `decided_by_user_id`, `decided_at`, `decision_reason`, `approved_cost`, `cost_evidence`, `decision_snapshot`, `payment_credit`, `deduction_amount`, `refund_amount`.
- Ràng buộc/index: CHECK `reason` 1..1000 ký tự sau trim; CHECK `status` IN (REQUESTED, PROCESSING, REFUND_PENDING, REJECTED, CANCELLED); CHECK các số tiền `>= 0`; partial UNIQUE `(order_id) WHERE status IN (REQUESTED, PROCESSING, REFUND_PENDING)` (một yêu cầu mở mỗi đơn); index `(order_id, requested_at)`.
- Nguồn nghiệp vụ: phase 4 order cancellation requests (luồng hủy đơn/hoàn tiền; mã MF cụ thể chưa xác định trong migration).

### 2.10 `ordering.sales_document_jobs`
- Mục đích: hàng đợi (outbox) phát hành biên lai theo giao dịch (RECEIPT) và hóa đơn theo đơn (INVOICE) sau thanh toán.
- Cột chính: `document_kind` VARCHAR(10), `order_id` (FK `ordering.orders`), `transaction_id` (FK `ordering.payment_transactions`), `run_at`, `lease_id`, `attempt_count`, `published_at`, `snapshot` JSONB.
- Ràng buộc/index: CHECK RECEIPT bắt buộc có `transaction_id`, INVOICE bắt buộc không có; CHECK `published_at` và `snapshot` cùng có hoặc cùng NULL, đã phát hành thì `lease_id` NULL; UNIQUE `(transaction_id)`; partial UNIQUE `(order_id) WHERE document_kind='INVOICE'`; partial index `(run_at, id) WHERE published_at IS NULL`.
- Nguồn nghiệp vụ: ORDER-019 (webhook PayOS), ORDER-020 (đối soát), ORDER-022 (hóa đơn) trong `docs/api/main-flow-api-checklist.md`; migration không có comment mô tả riêng.

### 2.11 `personalization.capture_device_messages`
- Mục đích: hộp thư bền (outbox) cho lệnh và kết quả gửi tới máy lấy vân tay qua cầu USB, trình duyệt nhân viên kéo bằng long-poll.
- Cột chính: `seq` BIGSERIAL (PK), `device_code` VARCHAR(80), `kind` VARCHAR(16), `payload` JSONB, `session_id` UUID, `created_at`.
- Ràng buộc/index: CHECK `kind` IN ('commands','results'); index `(device_code, seq)` và `(created_at)`. Dòng bị xóa sau max(2 x TTL phiên, 24 giờ). Bảng không dùng khóa UUID.
- Nguồn nghiệp vụ: PERSO-044, PERSO-045, PERSO-046 (cầu USB cho máy lấy vân tay).

### 2.12 `personalization.capture_device_presence`
- Mục đích: trạng thái online/bận của từng máy lấy vân tay (một dòng mỗi `device_code`), cập nhật từ MQTT `status` và mọi tín hiệu MQTT/USB; trạng thái hiển thị ONLINE/OFFLINE/UNKNOWN tính lúc đọc, không lưu.
- Cột chính: `device_code` VARCHAR(80) (PK), `mqtt_online`, `mqtt_status_at`, `last_seen_at`, `last_transport` VARCHAR(8), `firmware_version` VARCHAR(40), `updated_at`.
- Ràng buộc/index: CHECK `last_transport` IS NULL hoặc IN ('MQTT','USB'). Bảng không dùng khóa UUID.
- Nguồn nghiệp vụ: PERSO-047, PERSO-044..046.

## 3. Cột mới / thay đổi trên bảng BM04 (24 cột mới, 1 đổi nullability)

### catalog (commerce)
| Bảng | Cột | Kiểu / ràng buộc | Migration | Lý do |
|------|-----|------------------|-----------|-------|
| `catalog.ring_templates` | `engrave_spec_json` | JSONB, nullable | `20261126120000_catalog_ring_template_engrave_spec` | D-P-15 (26/11/2026): lưu toàn bộ template khắc để phục vụ `GetTemplateEngravingSpec` (hệ tọa độ khắc v1); mẫu trơn không có |
| `catalog.ring_templates` | `gallery_images` | JSONB NOT NULL DEFAULT `'[]'`; CHECK `jsonb_typeof = 'array'` | `20261208090000_template_gallery_images` | G08.4a: thư viện ảnh mẫu, chỉ lưu asset key |
| `catalog.template_variants` | `collection_codes` | `text[]` NOT NULL DEFAULT `'{}'`; CHECK `<@ ARRAY['AURELIA','ROSERAIE','NOCTURNE','LUMIERE']`; GIN index | `20261208120000_template_variant_collection_codes` | MOB-CAT-02: bộ sưu tập bán lẻ; tên và thứ tự nằm trong code |

### ordering (commerce)
| Bảng | Cột | Kiểu / ràng buộc | Migration | Lý do |
|------|-----|------------------|-----------|-------|
| `ordering.orders` | `payment_action_run_at` | TIMESTAMPTZ(6), nullable | `20261205090000_schedule_order_payment_actions` | Lập lịch hành động thanh toán (hết hạn P1/P2) |
| `ordering.orders` | `payment_action_claim_id` | UUID, nullable | như trên | Khóa nhận việc cho worker |
| `ordering.orders` | `payment_action_retry_count` | INTEGER NOT NULL DEFAULT 0 | như trên | Đếm số lần thử lại |
| `ordering.orders` | `payment_attention_reason` | VARCHAR(64), nullable | như trên | Lý do cần nhân viên xử lý. Kèm partial index `(payment_action_run_at, id) WHERE status IN ('AWAITING_P1','AWAITING_P2') AND payment_action_run_at IS NOT NULL` |
| `ordering.quotes` | `rejection_reason` | TEXT, nullable | `20261207090000_quote_rejection_reason` | G06.3b: lưu lý do khách từ chối Final Quote |
| `ordering.quotes` | `rejected_at` | TIMESTAMPTZ, nullable | như trên | Thời điểm từ chối |
| `ordering.quotes` | `rejected_by_customer_identity_id` | UUID, nullable | như trên | Người từ chối (tham chiếu logic sang IAM) |
| `ordering.ring_item_version_gemstones` | `certified_gemstone_id` | UUID, nullable; FK `inventory.certified_gemstones` (cùng service commerce) | `20261127000100_snapshot_certified_gemstone` | Snapshot viên đá chứng nhận gắn với phiên bản nhẫn (liên quan quyết định D31, vẫn OPEN theo README) |
| `ordering.ring_item_versions` | `revision_kind` | VARCHAR(20) NOT NULL DEFAULT 'INITIAL'; CHECK IN (INITIAL, CUSTOMER_EDIT, MANAGER_REQUESTED) | `20261209100000_ring_item_design_revisions` | MF02 design review V1/V2: phân loại bản chỉnh sửa; backfill: version_no = 1 là INITIAL, còn lại MANAGER_REQUESTED |
| `ordering.ring_item_versions` | `submitted_at` | TIMESTAMPTZ(6), nullable | như trên | Thời điểm gửi duyệt |
| `ordering.ring_item_versions` | `customer_confirmed_at` | TIMESTAMPTZ(6), nullable | như trên | Khách xác nhận thiết kế; backfill `now()` cho bản MANAGER_APPROVED của đơn đã qua giai đoạn thiết kế, để không chặn cổng Final Quote (bắt buộc với FINGERPRINT/SOUNDWAVE) |

### fulfillment (operations)
| Bảng | Cột | Kiểu / ràng buộc | Migration | Lý do |
|------|-----|------------------|-----------|-------|
| `fulfillment.handover_sessions` | `appointment_id` | UUID, nullable; FK `fulfillment.appointments`; index `(appointment_id)` | `20261205140000_phase4_pickup_appointments` | Gắn phiên bàn giao với lịch hẹn nhận hàng (MF03) |

### personalization (operations)
| Bảng | Cột | Kiểu / ràng buộc | Migration | Lý do |
|------|-----|------------------|-----------|-------|
| `personalization.personalization_placements` | `surface_id` | VARCHAR(64), nullable | `20261130090000_placement_surface_frame` | D-P-15, PERSO-015..019: vị trí lưu trong khung 2D mm của bề mặt khắc |
| `personalization.personalization_placements` | `surface_type` | VARCHAR(20), nullable; CHECK IN (PLANE, CYLINDER, UNROLLED_ARC) | như trên | Loại bề mặt; dòng cũ được đánh dấu CYLINDER |
| `personalization.personalization_placements` | `center_u_mm` | NUMERIC(8,3), nullable | như trên | Tọa độ u cho PLANE / UNROLLED_ARC |
| `personalization.personalization_placements` | `constraints_hash` | VARCHAR(64), nullable | như trên | Hash ràng buộc tại thời điểm lưu (ý nghĩa chi tiết: chưa xác định trong migration) |
| `personalization.personalization_placements` | `updated_at` | TIMESTAMPTZ(6) NOT NULL DEFAULT now() | như trên | Theo dõi cập nhật |
| `personalization.personalization_placements` | `wave_style` | VARCHAR(20), nullable | `20261205090000_personalization_placement_wave_style` | Backlog 1.3: kiểu sóng âm theo từng nhẫn (đơn SoundWave dùng chung nguồn âm nhưng mỗi nhẫn có đoạn 3 giây, kiểu sóng và artwork riêng); FINGERPRINT để NULL |
| `personalization.personalization_placements` | `center_angle_deg` (đổi) | từ `NOT NULL` thành nullable | `20261130090000_placement_surface_frame` | Chỉ bắt buộc khi `surface_type = 'CYLINDER'` (CHECK `personalization_personalization_placements_cylinder_angle_ck`); CHECK `0 <= center_angle_deg < 360` của baseline giữ nguyên |

### memory (experience)
| Bảng | Cột | Kiểu / ràng buộc | Migration | Lý do |
|------|-----|------------------|-----------|-------|
| `memory.access_grants` | `session_token_hash` | VARCHAR(64), nullable; UNIQUE index `memory_access_grants_session_token_hash_uq` | `20261126000000_memory_access_sessions` | Phiên truy cập Memory: lưu hash token phiên (không lưu token thô) |

### platform (experience)
| Bảng | Cột | Kiểu / ràng buộc | Migration | Lý do |
|------|-----|------------------|-----------|-------|
| `platform.notifications` | `dedupe_key` | VARCHAR(160), nullable; partial UNIQUE `WHERE dedupe_key IS NOT NULL` | `20261205120000_platform_notification_delivery` | Backlog 3.11 phase 1: chống gửi trùng thông báo email |
| `platform.notifications` | `attempt_count` | INTEGER NOT NULL DEFAULT 0 | như trên | Đếm số lần thử gửi. Kèm partial index `(status, scheduled_at) WHERE status='PENDING'` cho vòng quét |

## 4. Ràng buộc trạng thái / CHECK thay đổi

### 4.1 CHECK trạng thái thay đổi (8 ràng buộc, 7 dòng)

| # | Bảng.cột | Baseline | Hiện hành | Migration |
|---|----------|----------|-----------|-----------|
| 1 | `ordering.ring_item_versions.status` | Không có CHECK (cột VARCHAR(25) DEFAULT 'DRAFT') | `DRAFT`, `READY_FOR_REVIEW`, `SUBMITTED`, `IN_REVIEW`, `MANAGER_APPROVED`, `CHANGES_REQUESTED`, `REVIEW_NOT_REQUIRED`, `WITHDRAWN`, `DISCARDED`, `SUPERSEDED`, `CANCELLED` | Thêm CHECK (7 giá trị) ở `20261126120100_ordering_ring_item_version_status` (D-P-20); thêm `REVIEW_NOT_REQUIRED` ở `20261204170000_allow_review_not_required_ring_item_version` (MF01-S08, MF02-S02: bản NONE không cần duyệt thiết kế); thêm `IN_REVIEW`, `WITHDRAWN`, `DISCARDED` ở `20261209100000_ring_item_design_revisions` |
| 2 | `personalization.capture_attempts.result` (`..._c6dc848f_ck`) | `ACCEPTED`, `REJECTED`, `ERROR` | thêm `PENDING_REVIEW` | `20261115120000_capture_attempt_pending_review` (D-P-11: nhân viên quyết định chấp nhận/từ chối ảnh) |
| 3 | `personalization.capture_attempts` (`..._14e4bca0_ck`, quy tắc theo `result`) | ACCEPTED bắt buộc có `quality_score`, `quality_threshold_snapshot` và `quality_score >= quality_threshold_snapshot`, không có `failure_reason` | ACCEPTED chỉ cần `quality_score` và không có `failure_reason` (nhân viên được chấp nhận ảnh dưới ngưỡng); PENDING_REVIEW không có `failure_reason`; REJECTED/ERROR bắt buộc có `failure_reason` | như dòng 2 |
| 4 | `after_sales.claims.status` | 10 giá trị, không có `NEED_MORE_INFO` | thêm `NEED_MORE_INFO` (giữa `DECISION_PENDING` và `RESOLUTION_IN_PROGRESS`) | `20261205120000_after_sales_claim_need_more_info` (P5) |
| 5 | `after_sales.claim_events.event_type` | `STATUS_CHANGED`, `MANAGER_DECISION`, `SLA_PAUSED`, `SLA_RESUMED`, `RESOLUTION` | thêm `EVIDENCE_ADDED` | `20261201120000_after_sales_claim_evidence_events` |
| 6 | `personalization.change_requests.status` | `SUBMITTED`, `APPLIED`, `REJECTED` | thêm `APPROVING` (trạng thái trung gian khi Manager duyệt, trước khi gọi Commerce; `created_version_id` vẫn NULL) | `20261207090000_change_request_approving_status` (G05.2b) |
| 7 | `platform.lightrag_knowledge_documents.status` / `.ingestion_status` | `status`: `OBSOLETE`; `ingestion_status`: `PROCESSING` | đổi tên giá trị: `OBSOLETE` → `SUPERSEDED`, `PROCESSING` → `INDEXING` (dữ liệu cũ được cập nhật theo) | `20261126090000_platform_knowledge_status_names` (D-AI-03). Gồm 2 CHECK (`..._ca45e10a_ck`, `..._02ed286e_ck`) |

Ghi chú: dòng 2 và 3 là hai CHECK trên cùng bảng `capture_attempts`; dòng 7 gồm hai CHECK; tổng 8 ràng buộc.

### 4.2 CHECK / index mới khác trên bảng BM04
| Bảng | Ràng buộc | Migration |
|------|-----------|-----------|
| `ordering.ring_item_versions` | CHECK `revision_kind` IN (INITIAL, CUSTOMER_EDIT, MANAGER_REQUESTED) | `20261209100000_ring_item_design_revisions` |
| `personalization.personalization_placements` | CHECK `surface_type`; CHECK `cylinder_angle` (CYLINDER thì phải có `center_angle_deg`) | `20261130090000_placement_surface_frame` |
| `catalog.ring_templates` | CHECK `gallery_images` là mảng JSON | `20261208090000_template_gallery_images` |
| `catalog.template_variants` | CHECK `collection_codes <@ (4 mã bộ sưu tập)` | `20261208120000_template_variant_collection_codes` |
| `personalization.change_requests` | Partial UNIQUE `personalization_change_requests_ring_item_id_78559ac_uq` đổi điều kiện từ `WHERE status='SUBMITTED'` thành `WHERE status IN ('SUBMITTED','APPROVING')` (một yêu cầu mở mỗi ring item, kể cả khi đang APPROVING) | `20261207090000_change_request_approving_status` |

## 5. Ghi chú

- **Không có FK xuyên service (có chủ đích).** Các cột như `*_user_id`, `*_customer_identity_id`, `order_id` ở bảng của Operations là tham chiếu logic; service sở hữu kiểm tra tồn tại qua contract (xem `MEMORA_BM04_Drop_Cross_Service_FKs.sql`). Các FK mới trong phụ lục này đều nằm trong cùng một service (ví dụ `ordering.ring_item_version_gemstones.certified_gemstone_id` trong Commerce, `fulfillment.*` trong Operations).
- **Dấu † trong `docs/api/main-flow-api-checklist.md`** đánh dấu bảng không thuộc 74 bảng BM04, tức các bảng mới ở mục 2 (ví dụ `ordering.sales_document_jobs†`, `iam.security_audit_events†`, `personalization.capture_device_presence†`, `personalization.capture_device_messages†`).
- **Quy ước khác baseline:** `iam.rbac_bootstrap_executions` (PK `key`), `personalization.capture_device_presence` (PK `device_code`) và `personalization.capture_device_messages` (PK `seq` BIGSERIAL) không dùng `id UUID`.
- **Cách đối chiếu:** Prisma schema được coi là nguồn cột; migration là nguồn CHECK, index và default. Việc phục hồi (rollback) từng thay đổi nằm trong comment của migration tương ứng ở những file có ghi.
- **Chưa xác định:** danh sách `event_type` của `fulfillment.fulfillment_events`; ý nghĩa chi tiết của `constraints_hash`; mã MF cụ thể cho phase 4 hủy đơn và phase 4 / phase 6 giao nhận (migration chỉ ghi "phase 4/6"); `sales_document_jobs` không có comment mô tả trong migration, mô tả ở mục 2.10 suy ra từ cấu trúc và checklist API.
