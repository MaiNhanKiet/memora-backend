# Cache API đọc catalog (thay cho kế hoạch "tích hợp Valkey")

- Nguồn: yêu cầu "tích hợp Valkey để cache các api" của Kiệt (08/12/2026). Bản kế hoạch Valkey viết ngày 09/12 đã được thay bằng bản này.
- Trạng thái: APPROVED. Kiệt chốt trong chat ngày 09/12/2026.
- Nhánh: `feat/catalog-read-cache`.

## Quyết định

| # | Chủ đề | Quyết định |
|---|---|---|
| C1 | Engine | Dùng **Redis**, không dùng Valkey. Lý do: hai engine tương đương về kỹ thuật với MEMORA, nên giữ một loại phần mềm cho đơn giản. Valkey không đọc được dữ liệu của Redis 7.4 đang chạy trên server, nên chuyển sang Valkey sẽ đăng xuất mọi người và mất giỏ hàng guest. Redis hiện tại cho IAM và BullMQ giữ nguyên. |
| C2 | Instance | Thêm container `memora-redis-cache` riêng: `allkeys-lru`, 128 MB, không lưu đĩa, không mở cổng ra host, mật khẩu riêng `CACHE_REDIS_PASSWORD`. Cache đầy không ảnh hưởng tới IAM hay hàng đợi. |
| C3 | Phạm vi | 11 GET catalog công khai, cache trong Commerce. Không cache ở Gateway, không cache đường đọc admin, không cache xác thực IAM. |
| C4 | `inStock` | Không cache. Phần tĩnh lấy từ cache, còn tồn kho tính lại ở mỗi request. |
| C5 | Bỏ cache | Mỗi thay đổi admin catalog thành công thì ghi một "thế hệ" mới. TTL 10 phút là lưới an toàn cho các thay đổi bằng SQL trực tiếp, hoặc khi cache lỗi đúng lúc ghi. |
| C6 | Bàn giao | Commit và merge vào `dev`. Release và bật trên server khi Kiệt yêu cầu. |

## Bật trên server (Kiệt tự làm, vì mình không đọc được secret)

1. Tạo mật khẩu bằng `openssl rand -hex 24`. Thêm `CACHE_REDIS_PASSWORD=<giá trị>` vào env của stack infra (`/opt/memora/secrets/infra.env` hoặc env của Arcane).
2. Cập nhật compose infra trên host bằng `install-deploy-helper.sh` hoặc dán lại vào Arcane. Sau đó chạy `memora-deploy bootstrap-infra`. Lệnh này dùng `up -d --no-recreate`, nên chỉ tạo `memora-redis-cache` và không đụng tới các container đang chạy.
3. Thêm vào `/opt/memora/secrets/commerce.env`:

   ```
   CACHE_REDIS_HOST=redis-cache
   CACHE_REDIS_PORT=6379
   CACHE_REDIS_DB=0
   CACHE_REDIS_PASSWORD=<cùng giá trị>
   ```

4. Tạo lại container Commerce (lần deploy sau, hoặc recreate). Log khởi động phải có dòng `Cache Redis connected namespace=catalog db=0`.
5. Kiểm tra: gọi `GET /api/v1/catalog/templates` hai lần, rồi chạy `INFO stats` trên `memora-redis-cache` và xem `keyspace_hits` có tăng không.

**Trên laptop:** thêm `CACHE_REDIS_PASSWORD` vào `deploy/infra/.env`, nếu không thì compose infra local sẽ báo thiếu biến. Muốn bật cache khi chạy Commerce local thì đặt `CACHE_REDIS_*` trỏ tới `127.0.0.1:6380`, DB 0.

## Nhật ký

| Ngày | Phần | Kết quả |
|---|---|---|
| 09/12 | Khảo sát | Server chạy Redis 7.4.12. `libs/cache` đã có nhưng chưa service nào dùng. Valkey không đọc được RDB 7.4. |
| 09/12 | Code | Xem chi tiết bên dưới. |

**`libs/cache`**
- Ở chế độ `optional`, client tự kết nối lại với backoff tối đa 10 giây, thay vì bỏ hẳn khi mất kết nối.
- Có listener cho sự kiện `error`.
- Log lỗi tối đa một lần mỗi phút.

**Commerce**
- Env: thêm `catalogCache`, chỉ đọc khi có `CACHE_REDIS_HOST`.
- Port `CATALOG_READ_CACHE`, có hai adapter: `RedisCatalogReadCache` (thế hệ là token ngẫu nhiên) và `UncachedCatalogReads`.
- 11 use case đọc được bọc cache. Variants và configuration options ghép `inStock` sau khi lấy từ cache.
- 12 use case ghi gọi `invalidate()` sau khi ghi thành công.

**Hạ tầng và tài liệu**
- Compose infra có thêm `redis-cache`. Thiếu mật khẩu thì compose báo lỗi. Trên laptop, cache nằm ở cổng 6380.
- `memora-deploy.sh` chờ `memora-redis-cache` healthy.
- Cập nhật env mẫu và tài liệu `redis-cache-queue.md`, `how-it-works.md`, `infrastructure-bootstrap.md`.

**Kiểm tra**
- `docker compose config` hợp lệ; thiếu biến thì báo lỗi rõ ràng.
- Test riêng cho đợt này đã chạy pass rồi xoá theo quy tắc repo:
  - Hit, miss, bỏ cache, cache lỗi.
  - `inStock` luôn tính mới.
  - `invalidate` chỉ chạy sau khi ghi thành công.
  - Tự kết nối lại với ioredis thật trên server RESP giả.
