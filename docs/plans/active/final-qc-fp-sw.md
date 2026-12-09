# Mở Final QC và các bước sau cho đơn có nhẫn FP/SW

- **Phát hiện ngày 09/12/2026** khi seed dữ liệu cho FE: đơn có nhẫn FINGERPRINT hoặc SOUNDWAVE không ghi được Final QC, nên không lên `READY_FOR_HANDOVER` và không bàn giao được.
- **Trạng thái:** APPROVED. Kiệt chốt trong chat ngày 09/12/2026 và yêu cầu làm cả P1 lẫn P2.
- **Nhánh:** `feat/production-final-qc-fp-sw`.
- **Yêu cầu nghiệp vụ:**
  - SR-02 (`requirements/MEMORA_BM04_Review2_Commitment.md:1066`): "ALL Ring Items must pass independent Manager Final QC before READY_FOR_HANDOVER".
  - MF02-S09 (`requirements/MF02.md:283`): Final QC kiểm cả phần khắc. Nhẫn FP phải đúng transform đã duyệt; nhẫn SW phải đúng segment và đúng geometry cố định của template.
  - MF02-BR21: cùng nội dung với MF02-S09.
- **Không có tài liệu nào duyệt việc Final QC chỉ cho đơn All-NONE.** Ghi chú ở `plans/archive/mf01-mf03-completion.md:814` là trạng thái cũ ngày 05/12. Commit `528b9e1` và `92cb899` đã mở bước nhận tại Store và hoàn tất đơn cho FP/SW, nhưng bỏ sót Final QC.

## 1. Những chỗ còn chặn (rà ở `dev@fa2fb9e`)

| #   | Vị trí                                                                       | Chặn gì                                                                    | Gỡ đi là đủ?                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | `operations/.../final-qc/application/final-qc.use-cases.ts` `getLockedOrder` | Ghi Final QC (cả PASS lẫn FAIL), tải ảnh bằng chứng, REWORK, REMAKE, SCRAP | Đủ cho đường PASS. Phía sau (proof → `markReady` → P3 → nhận hoặc giao → `complete`) không còn kiểm All-NONE. Riêng đơn giao hàng: đường FAIL hiện cũng bị chặn ngay cả với đơn All-NONE.          |
| B   | `operations/.../work-order-execution.use-cases.ts:53-69`                     | Bắt đầu Work Order sửa (làm lại hoặc làm mới)                              | Cần gỡ, nhưng còn vướng E–G.                                                                                                                                                                       |
| C   | `commerce/.../prisma-inventory.repository.ts:349-386`                        | Cấp vật tư để làm mới sau khi huỷ nhẫn                                     | Chỉ nhận đơn PICKUP và nhẫn NONE.                                                                                                                                                                  |
| D   | Cùng file, `:1046-1083` (`writeOffProductionMaterials`)                      | Ghi xuất huỷ vật tư khi Final QC chọn SCRAP                                | Chỉ nhận đơn PICKUP, và nhẫn NONE (trừ claim).                                                                                                                                                     |
| E   | `operations/.../prisma-work-order.repository.ts:624-634` (`prepareRemake`)   | Mọi lần REMAKE                                                             | Chặn mọi tuyến có bước LASER hoặc ENGRAV. Gỡ thôi không đủ: cần dựng lại gói khắc đã khoá cùng checksum SVG, laser binding và bước `LASER_ENGRAVE`. Có thể theo mẫu remake của claim (`:519-533`). |
| F   | `prisma-final-qc.repository.ts` `eligibleSteps`                              | REWORK sau khi FAIL                                                        | Không cho làm lại bước khắc laser.                                                                                                                                                                 |
| G   | `prisma-final-qc.repository.ts:1748, 1896`                                   | Làm mới hoặc huỷ nhẫn trong lúc phục hồi sau sự cố bàn giao                | Luôn từ chối; không riêng cho FP/SW.                                                                                                                                                               |

**Còn thiếu ở Final QC cho nhẫn có khắc:**

- Checklist chỉ có `design`, `gemstone`, `size`, `finishing`, `safety`; chưa có mục kiểm phần khắc.
- Hàng đợi QC và bằng chứng (proof) không kèm artwork đã khoá, cũng không kèm kết quả chạy laser.

**Phía sau đã sẵn sàng cho FP/SW:**

- Hoá đơn, P3, nhận tại Store hoặc giao hàng, `complete`.
- Kích hoạt Memory và gói bảo dưỡng sau bàn giao.
- Bảo hành.
- Claim hậu mãi.

## 2. Đề xuất giai đoạn

- **P1 (mở đường PASS):**
  - Bỏ điều kiện All-NONE cho đường PASS ở chỗ A.
  - Thêm mục kiểm `engraving` vào checklist: bắt buộc với nhẫn FP/SW, bỏ qua với nhẫn NONE.
  - Hàng đợi và chi tiết QC trả artwork đã khoá (URL ký) cùng kết quả chạy laser (độ sâu, trạng thái).
  - Đơn có cả nhẫn NONE lẫn nhẫn FP/SW: xét từng nhẫn theo loại của nó.
- **P2 (đường FAIL):**
  - Mở REWORK, REMAKE, SCRAP cho FP/SW (chỗ B–F) theo câu trả lời ở mục 4.
  - REMAKE của nhẫn có khắc phải dựng lại bước khắc từ đúng artwork đã khoá.
  - Mở đường FAIL cho đơn giao hàng nếu được chốt.
- **Không đổi:** quy tắc huỷ đơn sau Lock (chỉ đơn All-NONE), tắt tiền mặt, và quyết định "chỉ gia hạn" cho case khách không đến nhận đơn FP/SW.

## 3. Kiểm thử dự kiến

- Đơn chỉ có nhẫn FP, đơn chỉ có nhẫn SW, đơn có cả NONE lẫn FP/SW:
  1. Final QC PASS (có mục `engraving`).
  2. `READY_FOR_HANDOVER`.
  3. P3.
  4. Nhận tại Store hoặc giao hàng.
  5. `COMPLETED`.
  6. Thẻ Memory được kích hoạt.
- Đơn All-NONE: hồi quy, không đổi hành vi.
- P2: FAIL rồi REWORK (không gồm bước khắc), FAIL rồi REMAKE (có bước khắc lại từ artwork đã khoá), SCRAP.

## 4. Quyết định đã chốt (09/12)

| #   | Chủ đề                      | Quyết định                                                                                                                                                                                                            |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Kiểm phần khắc              | Thêm mục `engraving` vào checklist: bắt buộc với nhẫn FP/SW, không áp dụng với nhẫn NONE. Hàng đợi và chi tiết QC trả artwork đã khoá (URL ký) cùng kết quả chạy laser (độ sâu, trạng thái). PASS không bắt chụp ảnh. |
| F2  | Lỗi khắc                    | Chỉ làm mới: dùng phôi mới, khắc lại từ đúng artwork đã khoá, cần uỷ quyền laser mới, AR target được tạo lại. REWORK chỉ áp dụng cho các bước không khắc (giữ cách `eligibleSteps` đang loại bước LASER và ENGRAV).   |
| F3  | Huỷ nhẫn FP/SW              | Cho phép. Ghi xuất huỷ phôi và đá như nhẫn NONE. Dữ liệu vân tay, sóng âm và artwork đã khoá giữ nguyên để làm mới.                                                                                                   |
| F4  | Đơn giao hàng               | Mở đường FAIL (REWORK, REMAKE, SCRAP) như đơn nhận tại Store.                                                                                                                                                         |
| F5  | Đơn có cả NONE lẫn FP/SW    | Xét từng nhẫn theo loại của nó. Đơn lên `READY_FOR_HANDOVER` khi mọi nhẫn đã PASS.                                                                                                                                    |
| F6  | Phục hồi sau sự cố bàn giao | Giữ nguyên. Lỗi khắc phát hiện lúc bàn giao đi qua claim hậu mãi, nơi đã có remake kèm khắc lại.                                                                                                                      |
| F7  | Triển khai                  | Làm P1 và P2, rồi merge vào `dev`. Release khi Kiệt yêu cầu.                                                                                                                                                          |

## Nhật ký

| Ngày  | Phần           | Kết quả                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 09/12 | Rà soát        | Đã tìm ra các chỗ chặn A–G. Không có test nào đang khoá hành vi "chỉ All-NONE".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 09/12 | P1 + P2 (code) | Gỡ A–F: Final QC và Work Order sửa nhận mọi đơn PICKUP/DELIVERY (G và phục hồi bàn giao giữ nguyên). Checklist thêm `engraving`: nhẫn FP/SW bắt buộc (`400 FINAL_QC_ENGRAVING_REQUIRED`), nhẫn NONE và QC claim không được gửi (`400 FINAL_QC_ENGRAVING_NOT_APPLICABLE`), PASS không cần ảnh. Hàng đợi QC và `GET attempts/:attemptId/qc` trả `engraving` (URL SVG ký 300 giây) và `laserExecution`. REWORK khi lỗi khắc trả `409 FINAL_QC_ENGRAVING_REMAKE_ONLY`. REMAKE nhẫn FP/SW giữ bước `LASER_ENGRAVE` trên đúng package đã khoá (kiểm lại checksum SVG và laser profile, cần uỷ quyền laser mới), xong thì dựng lại AR target. Commerce: ghi xuất huỷ và cấp vật tư làm mới sau huỷ nhận nhẫn FP/SW và đơn DELIVERY. Proto chỉ thêm trường. tsc 3 app, eslint, proto:check, jest (27 test tạm, đã xoá) đều qua; chưa chạy E2E với DB. |
