# UC-P12. Tự động quét vắng mặt và hủy lịch quá hạn (Đồng hồ hệ thống)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P12](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Định kỳ chuyển lịch **Đã xác nhận** quá giờ bắt đầu 30 phút chưa tiếp nhận → **Vắng mặt** (`NO_SHOW`); tự **hủy** lịch **Chờ xác nhận** quá giờ kết thúc khung; ghi lịch sử (tác nhân hệ thống), trả suất sức chứa, thông báo chủ nuôi. `BR-05`, `NFR-05`. Ngoại lệ liên quan: **EX-01**.
> Liên quan: [UC-03](../01_DAT_LICH_VA_TIEP_DON/UC-03_DUYET_LICH_HEN.md), [UC-04](../01_DAT_LICH_VA_TIEP_DON/UC-04_TIEP_NHAN_TAI_QUAY.md), [UC-P03](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P03_DOI_HUY_LICH_HEN.md), [UC-P04](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P04_THONG_BAO.md).

## 1. Điểm khác biệt: use case này **không có màn hình riêng**

Tác nhân chính là **đồng hồ** (Temporal Event), toàn bộ xử lý nằm ở **backend** (appointment-service). Phần FE của Linh chỉ gồm:
1. **Hiển thị kết quả**: trạng thái `NO_SHOW` / `CANCELLED` trên các danh sách lịch hẹn và lịch sử trạng thái.
2. **Nút ghi tay "Vắng mặt"** của Lễ tân (khi chắc chắn khách không tới, không chờ đủ 30 phút).
3. **Nhận thông báo** `APPOINTMENT_NO_SHOW` / `APPOINTMENT_UPDATED` (chủ nuôi).

Vẫn nên hiểu phần backend để giải thích được khi bảo vệ.

## 2. Backend chạy thế nào (để hiểu FE thấy gì)

| Job | File | Lịch chạy (giờ VN) | Điều kiện | Kết quả |
|---|---|---|---|---|
| Quét vắng mặt | `appointment-service/.../scheduler/AppointmentNoShowScheduler.java` | `0 */5 7-21 * * *` = **mỗi 5 phút**, 07:00–21:59 | `CONFIRMED` và `appointment_date + start_time` < **bây giờ − 30 phút** | `NO_SHOW` |
| Hết hạn lịch chờ | `.../scheduler/PendingAppointmentExpiryScheduler.java` | `0 5,20,35,50 7-21 * * *` = mỗi 15 phút | `PENDING` và đã qua **giờ kết thúc khung** (bắt đầu + 30 phút) | `CANCELLED` (hệ thống hủy) |

Cấu hình ở `application.yml` của appointment-service (`vetclinic.booking.no-show-cron`, `no-show-grace-minutes: 30`, `pending-expiry-cron`), có thể đổi bằng biến môi trường `BOOKING_NO_SHOW_CRON`, `BOOKING_PENDING_EXPIRY_CRON`.

Mỗi lịch xử lý riêng (lỗi một lịch không dừng cả lô); mỗi lần đổi trạng thái:
- ghi `appointment_status_histories` với `changed_by` = hệ thống, **cùng giao dịch**;
- **trả suất**: sức chứa khung = số lịch đang giữ chỗ, lịch `NO_SHOW` / `CANCELLED` không còn được đếm;
- ghi outbox `AppointmentNoShowEvent` / `AppointmentStatusChangedEvent` → notification gửi **thông báo + email** cho chủ nuôi.

Mọi mốc giờ dùng bean `Clock` múi `Asia/Ho_Chi_Minh` (JVM chạy UTC) — `LocalDateTime.now(clock)`.

## 3. Phần FE

### 3.1. Hiển thị trạng thái
- Nhãn: [lib/labels.js:16](../../../fe/src/lib/labels.js#L16) `NO_SHOW: { label: 'Vắng mặt', tone: 'red' }` (cùng bảng `APPOINTMENT_STATUS`).
- Chủ nuôi: tab **"Vắng mặt"** ở `/portal/appointments` ([Customer/AppointmentsPage.js:11](../../../fe/src/pages/Customer/AppointmentsPage.js#L11)). Lịch `NO_SHOW` / `CANCELLED` **không có** nút Đổi lịch / Hủy (chỉ `PENDING`, `CONFIRMED` có — UC-P03).
- Lễ tân: trang Lịch hẹn lọc theo trạng thái; nút **"Lịch sử"** mở `HistoryDialog` liệt kê từng lần đổi trạng thái — dòng do job tạo hiển thị người thực hiện là hệ thống.
- FE **không tự tính** "đã quá 30 phút chưa": luôn hiện đúng trạng thái backend trả về. Trong vòng tối đa 5 phút sau mốc, lịch vẫn hiện "Đã xác nhận" — đúng thiết kế (job chạy theo chu kỳ).

### 3.2. Ghi tay "Vắng mặt" (Lễ tân)

[Reception/AppointmentsPage.js:75](../../../fe/src/pages/Reception/AppointmentsPage.js#L75) và [dòng 109-110](../../../fe/src/pages/Reception/AppointmentsPage.js#L109-L110):
```js
{row.status === 'CONFIRMED' && <Button className="small" onClick={() => setDialog({ type: 'noshow', appointment: row })}>Vắng mặt</Button>}
…
{dialog?.type === 'noshow' && <ConfirmDialog title="Ghi nhận khách vắng mặt" danger confirmLabel="Ghi nhận" onClose={…}
  onConfirm={async () => { await appointmentsApi.noShow(dialog.appointment.id); done(`Đã ghi nhận ${…} vắng mặt.`); }}>
  Lịch … sẽ chuyển sang “Vắng mặt” và trả lại chỗ trống. Hệ thống cũng tự quét lịch quá giờ 30 phút.</ConfirmDialog>}
```
- Chỉ lịch `CONFIRMED` (lịch `PENDING` thì dùng "Từ chối").
- `appointmentsApi.noShow(id)` → `POST /api/v1/appointments/{id}/no-show` ([endpoints.js:91](../../../fe/src/api/endpoints.js#L91)).
- `ConfirmDialog` + `danger` (khó hoàn tác); `onConfirm` ném lỗi → hộp thoại giữ mở hiện lỗi (ví dụ job vừa chuyển trước → `APPT_1206` trạng thái không hợp lệ).
- `done` đóng hộp thoại, thông báo, `list.refresh()`.

### 3.3. Đua giữa job và Lễ tân
Khách tới lúc 09:31 (khung 09:00), job chạy 09:35 nhưng Lễ tân tiếp nhận 09:33 → lịch đã `CHECKED_IN`, job bỏ qua (chỉ xét `CONFIRMED`). Ngược lại job chạy trước → Lễ tân bấm tiếp nhận sẽ nhận `APPT_1205` (lịch không còn `CONFIRMED`); khi đó tiếp nhận như **khách vãng lai** (UC-04, EX-02). Backend dùng khóa dòng để hai thao tác không cùng thắng.

### 3.4. Thông báo
`APPOINTMENT_NO_SHOW` (mức `WARNING`) gửi tới kênh riêng của chủ nuôi → chuông + toast (UC-P04). Lịch `PENDING` bị hệ thống hủy gửi `APPOINTMENT_UPDATED`.

## 4. Bảng tóm tắt

| Thứ | Ở đâu |
|---|---|
| Job quét | backend `AppointmentNoShowScheduler`, `PendingAppointmentExpiryScheduler` |
| Nhãn trạng thái | [labels.js:16](../../../fe/src/lib/labels.js#L16) |
| Tab "Vắng mặt" của chủ nuôi | [Customer/AppointmentsPage.js:11](../../../fe/src/pages/Customer/AppointmentsPage.js#L11) |
| Nút ghi tay | [Reception/AppointmentsPage.js:75](../../../fe/src/pages/Reception/AppointmentsPage.js#L75), [109-110](../../../fe/src/pages/Reception/AppointmentsPage.js#L109-L110) |
| API | `appointmentsApi.noShow` [endpoints.js:91](../../../fe/src/api/endpoints.js#L91) |

## 5. Thử tận tay

1. Lễ tân tạo lịch hôm nay (UC-02) cho khung đã qua hơn 30 phút (hoặc đặt `BOOKING_NO_SHOW_CRON` chạy mỗi phút khi dev) → chờ lần quét → lịch thành "Vắng mặt", chủ nuôi có thông báo.
2. Lịch `CONFIRMED` khác → bấm **Vắng mặt** → Ghi nhận → mở **Lịch sử**: dòng "Đã xác nhận → Vắng mặt" kèm người thao tác.
3. Mở `/appointments/slots` của khung đó trên trang đặt lịch: số chỗ trống tăng lại 1.

## 6. Tự kiểm tra

1. Tác nhân của UC-P12 là ai? Vì sao FE gần như không có code riêng?
2. Lịch `CONFIRMED` khung 09:00 bị chuyển `NO_SHOW` sớm nhất và muộn nhất lúc mấy giờ?
3. Lịch `PENDING` quá hạn thì thành trạng thái gì? Khác `NO_SHOW` thế nào?
4. Lễ tân bấm "Tiếp nhận" đúng lúc job vừa chuyển lịch sang `NO_SHOW` thì chuyện gì xảy ra, xử lý ra sao?
5. Vì sao job dùng `LocalDateTime.now(clock)` chứ không `LocalDateTime.now()`?
