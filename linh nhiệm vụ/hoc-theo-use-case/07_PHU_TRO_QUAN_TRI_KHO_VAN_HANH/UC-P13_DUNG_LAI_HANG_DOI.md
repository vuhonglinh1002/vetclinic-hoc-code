# UC-P13. Dựng lại hàng đợi xếp hàng (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P13](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Khi bộ nhớ hàng đợi (Redis) gặp sự cố hoặc cần đồng bộ lại, Admin kích hoạt **dựng lại** phiếu đang chờ từ dữ liệu đợt khám, hóa đơn đã thanh toán và lịch sử phiếu, **đúng thứ tự ưu tiên** và **không trùng số phiếu** trong ngày. `BR-07`, `NFR-05`. Ngoại lệ liên quan: **EX-18** (RabbitMQ / Redis gián đoạn sau khi thu tiền).
> Đọc trước: [UC-06](../02_KHAM_VA_CAN_LAM_SANG/UC-06_KHAM_LAM_SANG_CHI_DINH.md) (hàng đợi Bác sĩ), [UC-07](../02_KHAM_VA_CAN_LAM_SANG/UC-07_XET_NGHIEM.md) (phiếu phòng), [UC-10](../03_THANH_TOAN_VA_BAN_THUOC/UC-10_THU_TIEN_HOA_DON_DICH_VU.md) ("Đang cấp số thứ tự…").

## 1. Màn hình và file

- URL `/admin/visits` ([App.js:96](../../../fe/src/App.js#L96)), file **[pages/Admin/VisitsPage.js](../../../fe/src/pages/Admin/VisitsPage.js)** — nút **"Dựng lại hàng đợi"** ở `PageHead` ([dòng 38](../../../fe/src/pages/Admin/VisitsPage.js#L38)), hộp thoại xác nhận [dòng 62-69](../../../fe/src/pages/Admin/VisitsPage.js#L62-L69).
- API: `queueTicketsApi.rebuild()` → `POST /api/v1/clinical/queue-tickets/rebuild` ([endpoints.js:138](../../../fe/src/api/endpoints.js#L138)), chỉ `ADMIN`.
- Cùng trang (không thuộc UC-P13 nhưng nên biết): danh sách mọi đợt khám, **"Mở lại"** ca `WAITING_PAYMENT` (T14, `ReopenDialog` dòng 10-17, xem UC-09; Bác sĩ phụ trách cũng mở lại được từ trang khám. Hộp thoại nói rõ: hóa đơn dịch vụ đã lập giữ nguyên, đơn thuốc khách đã thanh toán thì không sửa được) và **"Lịch sử"** trạng thái (`HistoryDialog` dòng 19-24).

## 2. Vì sao cần "dựng lại"? (bối cảnh kiến trúc)

- Phiếu xếp hàng **đang chờ / đang phục vụ** chỉ nằm trên **Redis** (ZSET + HASH, thao tác bằng script Lua), **không** lưu MySQL. Phiếu kết thúc mới ghi `queue_ticket_histories`.
- Phiếu được phát **bất đồng bộ**: thu tiền → `ServiceInvoicePaidEvent` (outbox) → `QueueIssuerListener` phát phiếu.
- Nếu Redis mất dữ liệu (khởi động lại không kịp ghi AOF) hoặc sự kiện phát phiếu vào DLQ (Redis sập quá ~3 giây), sẽ có ca **đã nộp tiền mà không có số**.

Backend có **3 lớp** tự bù:

| Cơ chế | Khi nào |
|---|---|
| `QueueRebuildJob` | lúc clinical khởi động, nếu thiếu khóa `queue:meta:{ngày}` (Redis bị xóa) |
| `QueueReconcileJob` | mỗi 60 giây, bù phiếu của sự kiện đã vào DLQ |
| **Nút Admin (UC-P13)** | khi Admin thấy bảng điều phối thiếu phiếu, muốn chạy ngay |

Cả ba gọi cùng `QueueRebuildService`: đọc MySQL (ca đã nộp phí khám, ca cấp cứu, ca `RESULTS_READY`, dịch vụ XN / CĐHA đã thu) → phát phiếu còn thiếu với **score theo giờ thu tiền** (`(2 − priority) × 10^13 + epochMillis(paidAt)`) → thứ tự đúng như khi không có sự cố; số phiếu tiếp nối số lớn nhất trong lịch sử (`ensure_seq`) → không trùng số.

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor AD as Admin
  participant VP as Admin/VisitsPage
  participant GW as Gateway → clinical-service
  participant DB as MySQL
  participant RD as Redis
  AD->>VP: "Dựng lại hàng đợi"
  VP->>VP: ConfirmDialog (giải thích hệ quả)
  AD->>VP: "Dựng lại"
  VP->>GW: POST /api/v1/clinical/queue-tickets/rebuild
  GW->>DB: ca cần phiếu hôm nay (đã thu phí khám, cấp cứu, RESULTS_READY, CLS đã thu)
  GW->>RD: ensure_seq (số tiếp nối lịch sử) + issue_ticket cho phiếu còn thiếu (dedupe theo khóa)
  GW-->>VP: { ran, doctorTickets, roomTickets, alreadyIssued }
  VP->>AD: "Đã dựng lại hàng đợi từ MySQL: bổ sung X phiếu Bác sĩ, Y phiếu phòng (Z phiếu đã có, không phát lại)."
```

## 4. Đi từng bước (FE)

[VisitsPage.js:62-69](../../../fe/src/pages/Admin/VisitsPage.js#L62-L69)
```js
{dialog?.type === 'rebuild' && <ConfirmDialog title="Dựng lại hàng đợi" confirmLabel="Dựng lại" onClose={() => setDialog(null)} onConfirm={async () => {
  const result = await queueTicketsApi.rebuild();
  done(result?.ran === false ? 'Đang có lần dựng khác chạy, thử lại sau ít giây.'
    : `Đã dựng lại hàng đợi từ MySQL: bổ sung ${result?.doctorTickets ?? 0} phiếu Bác sĩ, ${result?.roomTickets ?? 0} phiếu phòng (${result?.alreadyIssued ?? 0} phiếu đã có, không phát lại).`);
}}>
```
Giải thích kỹ:
1. **`ConfirmDialog` trước khi chạy**: nội dung nêu rõ dựng lại từ đâu, **không phát trùng**, và một hệ quả quan trọng: *"Số phiếu mới tiếp nối sau lịch sử trong ngày; khách đã cầm số cũ có thể được cấp số mới."* (số cũ đã mất cùng Redis, hệ thống không biết khách cầm số mấy).
2. **`result?.ran === false`**: backend dùng khóa để chỉ **một** lần dựng chạy tại một thời điểm (job 60 giây hoặc Admin khác đang chạy). Bị trùng thì backend trả `ran: false` (không phải lỗi) → FE báo "thử lại sau ít giây".
3. **`?.` và `?? 0`**: phòng trường hợp backend trả thiếu trường; hiển thị 0 thay vì "undefined".
4. Ba con số: phiếu **Bác sĩ** mới phát, phiếu **phòng** (XN / CĐHA) mới phát, phiếu **đã có** (bỏ qua). Lần bấm thứ hai ngay sau đó → "bổ sung 0 … (N phiếu đã có)" — chứng minh thao tác **idempotent** (bấm nhiều lần vô hại).
5. `done` dùng chung của trang: đóng hộp thoại, thông báo xanh, `list.refresh()`.
6. Lỗi (Redis vẫn đang sập → `CLIN_1318` 503) → `ConfirmDialog` giữ mở hiện lỗi.

**Sau khi dựng lại**, các màn hình hàng đợi (Bác sĩ, KTV, Lễ tân) cập nhật: mỗi phiếu mới phát gửi `TICKET_ISSUED` → `useNotificationEvents` làm mới bảng (UC-P04); nếu WebSocket không chạy thì polling định kỳ của các trang đó cũng lấy được.

## 5. Ngoại lệ

| Tình huống | Kết quả | Hiển thị |
|---|---|---|
| Đang có lần dựng khác | `ran: false` | "Đang có lần dựng khác chạy, thử lại sau ít giây." |
| Redis vẫn không truy cập được | `CLIN_1318` (503) | lỗi trong hộp thoại |
| Không thiếu phiếu nào | 0 phiếu bổ sung | thông báo xanh với số 0 |
| Không phải ADMIN | 403 | không xảy ra (route `/admin/*` đã chặn) |

## 6. Thử tận tay (máy dev, có quyền Docker)

1. Tạo vài ca, thu phí khám để có phiếu trong hàng đợi Bác sĩ (UC-04, UC-10).
2. Xóa dữ liệu Redis: `docker compose exec redis redis-cli FLUSHALL` → bảng điều phối Lễ tân trống / lỗi.
3. `admin` → **Đợt khám** → **Dựng lại hàng đợi** → Dựng lại → thông báo "bổ sung N phiếu Bác sĩ…". Bảng điều phối có lại đủ ca, **đúng thứ tự giờ thu tiền**, ca cấp cứu đứng đầu.
4. Bấm lần nữa → "bổ sung 0 … (N phiếu đã có)".
5. (Tùy chọn) Không bấm gì, chỉ `docker compose restart clinical-service` sau `FLUSHALL` → `QueueRebuildJob` tự dựng lại khi khởi động.

## 7. Tự kiểm tra

1. Vì sao phiếu đang chờ có thể bị mất mà dữ liệu nghiệp vụ không mất?
2. Ba cơ chế tự bù phiếu là gì? Nút của Admin khác hai cái kia ở điểm nào?
3. Làm sao thứ tự sau khi dựng lại vẫn đúng như trước sự cố?
4. Vì sao khách có thể được cấp số mới khác số đang cầm?
5. `ran: false` nghĩa là gì? Vì sao không coi là lỗi?
6. Bấm "Dựng lại" hai lần liên tiếp có phát trùng phiếu không? Nhờ đâu?
