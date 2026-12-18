# UC-P03. Đổi hoặc hủy lịch hẹn cá nhân (Chủ thú cưng, Lễ tân)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P03](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Chỉ lịch **Chờ xác nhận / Đã xác nhận**, chủ nuôi chỉ đổi / hủy **trước giờ hẹn ≥ 2 giờ** (`APPT_1204`), hủy bắt buộc lý do, trả lại suất của khung cũ.
> Liên quan: [UC-01](../01_DAT_LICH_VA_TIEP_DON/UC-01_DAT_LICH_TRUC_TUYEN.md) (`SlotPicker` dùng lại khi đổi lịch), [UC-03](../01_DAT_LICH_VA_TIEP_DON/UC-03_DUYET_LICH_HEN.md) (trang lịch hẹn của Lễ tân).

## 1. Màn hình

| Vai trò | URL | File | Nút |
|---|---|---|---|
| Chủ nuôi | `/portal/appointments` ([App.js:63](../../../fe/src/App.js#L63)) | [pages/Customer/AppointmentsPage.js](../../../fe/src/pages/Customer/AppointmentsPage.js) | "Đổi lịch", "Hủy" [dòng 36-38](../../../fe/src/pages/Customer/AppointmentsPage.js#L36-L38) |
| Lễ tân | `/reception/appointments` ([App.js:70](../../../fe/src/App.js#L70)) | [pages/Reception/AppointmentsPage.js](../../../fe/src/pages/Reception/AppointmentsPage.js) | "Đổi lịch", "Từ chối" / "Hủy" [dòng 71-76](../../../fe/src/pages/Reception/AppointmentsPage.js#L71-L76) |

**Hai hộp thoại dùng chung cho cả hai vai trò**: [components/shared/AppointmentDialogs.js](../../../fe/src/components/shared/AppointmentDialogs.js) — `CancelAppointmentDialog` (prop `staff`) và `RescheduleAppointmentDialog`.

API ([endpoints.js:84-91](../../../fe/src/api/endpoints.js#L84-L91)): `list`, `cancel(id, reason)` → `POST /appointments/{id}/cancel`, `reschedule(id, { newDate, newStartTime, reason })` → `POST /appointments/{id}/reschedule`, `slots(date)` (qua `SlotPicker`).

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor CN as Chủ nuôi
  participant AP as Customer/AppointmentsPage
  participant RD as RescheduleAppointmentDialog
  participant SP as SlotPicker
  participant GW as Gateway → appointment-service
  CN->>AP: mở /portal/appointments
  AP->>GW: GET /api/v1/appointments?status=&page=0&size=10
  Note over GW: PET_OWNER → chỉ lịch của chính mình
  CN->>AP: "Đổi lịch" trên một lịch CONFIRMED
  AP->>RD: mở hộp thoại (ngày mặc định = ngày hẹn cũ hoặc hôm nay)
  RD->>SP: date
  SP->>GW: GET /api/v1/appointments/slots?date=…
  CN->>SP: chọn khung còn chỗ
  CN->>RD: "Đổi lịch"
  RD->>GW: POST /appointments/{id}/reschedule {newDate, newStartTime, reason}
  Note over GW: kiểm ≥ 2 giờ (APPT_1204), khung còn chỗ (khóa tên), trả suất khung cũ, giữ nguyên trạng thái lịch, ghi history
  GW-->>RD: OK → onDone → thông báo + list.refresh()
  CN->>AP: "Hủy" → CancelAppointmentDialog → chọn lý do nhanh → "Xác nhận hủy"
  AP->>GW: POST /appointments/{id}/cancel {reason}
```

## 3. Đi từng bước

### 3.1. Danh sách lịch của chủ nuôi

[Customer/AppointmentsPage.js:11-47](../../../fe/src/pages/Customer/AppointmentsPage.js#L11-L47)

```js
const TABS = [{ key: '', label: 'Tất cả' }, { key: 'PENDING', … }, { key: 'CONFIRMED', … }, { key: 'CHECKED_IN', … }, { key: 'CANCELLED', … }, { key: 'NO_SHOW', … }];
const list = useAsync(() => appointmentsApi.list({ status, page, size: 10 }), [status, page]);
const done = (text) => { setNotice({ type: 'success', text }); setDialog(null); list.refresh(); };
```
- Tab "Tất cả" có `key: ''` → `client.js` bỏ tham số rỗng khỏi URL → backend trả mọi trạng thái.
- FE **không gửi `ownerId`**: backend tự lọc theo người đăng nhập (vai trò `PET_OWNER`).
- Đổi tab → `setPage(0)` ([dòng 26](../../../fe/src/pages/Customer/AppointmentsPage.js#L26)).
- Bảng: mã lịch + kênh đặt, thú cưng, ngày + giờ bắt đầu – kết thúc, lý do (+ lý do hủy nếu có), trạng thái.

**Khi nào có nút** [dòng 36-38](../../../fe/src/pages/Customer/AppointmentsPage.js#L36-L38):
```js
render: (row) => ['PENDING', 'CONFIRMED'].includes(row.status) && <div className="ui-actions">…Đổi lịch…Hủy…</div>
```
Chỉ lịch **Chờ xác nhận** hoặc **Đã xác nhận**. FE **không** tự kiểm "còn ≥ 2 giờ" (giờ máy người dùng có thể sai, và lịch có thể vừa đổi trạng thái): nút vẫn hiện, backend từ chối bằng `APPT_1204`. Câu nhắc "Chỉ đổi/hủy được trước giờ hẹn ít nhất 2 giờ" ở `PageHead` ([dòng 23](../../../fe/src/pages/Customer/AppointmentsPage.js#L23)).

`dialog` là object `{ type: 'cancel' | 'reschedule', appointment }` ([dòng 16](../../../fe/src/pages/Customer/AppointmentsPage.js#L16)): **một state** quyết định đang mở hộp thoại nào cho lịch nào ([dòng 44-45](../../../fe/src/pages/Customer/AppointmentsPage.js#L44-L45)).

### 3.2. Hủy lịch — `CancelAppointmentDialog`

[AppointmentDialogs.js:8-26](../../../fe/src/components/shared/AppointmentDialogs.js#L8-L26)

```js
const OWNER_REASONS = ['Bận việc đột xuất', 'Thú cưng đã khỏi', 'Đổi cơ sở khác'];
export function CancelAppointmentDialog({ appointment, staff = false, onClose, onDone, onFailed }) {
  const [reason, setReason] = useState('');
  const submit = async () => {
    if (!reason.trim()) throw new Error('Nhập lý do.');
    try { await appointmentsApi.cancel(appointment.id, reason.trim()); } catch (problem) {
      if (!onFailed) throw problem;                 // chủ nuôi: hộp thoại giữ mở, hiện lỗi
      await onFailed(problem); return;              // Lễ tân: trang cha báo lỗi + tải lại, hộp thoại đóng
    }
    onDone(`Đã hủy lịch ${appointment.appointmentCode}.`);
  };
  …{!staff && <div className="ui-actions">{OWNER_REASONS.map((text) => <Button … onClick={() => setReason(text)}>{text}</Button>)}</div>}
```
- **Lý do bắt buộc** (backend cũng bắt buộc). Trống → `throw` → `FormDialog` giữ mở + lỗi đỏ.
- **Chủ nuôi** (`staff = false`): có 3 nút **lý do nhanh**, bấm là điền sẵn vào ô (vẫn sửa được).
- **Lễ tân** (`staff`, [Reception/AppointmentsPage.js:106](../../../fe/src/pages/Reception/AppointmentsPage.js#L106)): không có lý do nhanh, tiêu đề "Từ chối / hủy". Trên trang Lễ tân, nút đổi chữ thành **"Từ chối"** khi lịch còn `PENDING` ([dòng 74](../../../fe/src/pages/Reception/AppointmentsPage.js#L74)) — cùng một API `cancel`.
- **Lỗi từ máy chủ xử lý khác nhau theo trang** nhờ prop tùy chọn `onFailed`: trang chủ nuôi không truyền nên lỗi (ví dụ `APPT_1204` "còn dưới 2 giờ") hiện ngay trong hộp thoại; trang Lễ tân truyền `onFailed` để đóng hộp thoại, báo trạng thái mới nhất của lịch và tải lại danh sách (giải thích ở [UC-03 mục 4](../01_DAT_LICH_VA_TIEP_DON/UC-03_DUYET_LICH_HEN.md)).
- Câu xác nhận nói rõ "sẽ bị hủy **và trả lại chỗ trống**" (sức chứa khung được hoàn lại ở backend).

### 3.3. Đổi lịch — `RescheduleAppointmentDialog`

[AppointmentDialogs.js:28-42](../../../fe/src/components/shared/AppointmentDialogs.js#L28-L42)

```js
const [date, setDate] = useState(appointment.appointmentDate >= todayIso() ? appointment.appointmentDate : todayIso());
const [startTime, setStartTime] = useState('');
const [reason, setReason] = useState('');
const submit = async () => {
  if (!date || !startTime) throw new Error('Chọn ngày và khung giờ mới.');
  await appointmentsApi.reschedule(appointment.id, { newDate: date, newStartTime: startTime, reason: reason.trim() || null });
  onDone(`Đã đổi lịch ${appointment.appointmentCode} sang ${formatDate(date)} lúc ${startTime}.`);
};
…<SlotPicker date={date} onDateChange={(value) => { setDate(value); setStartTime(''); }} value={startTime} onChange={setStartTime} />
```
Giải thích kỹ:
1. **Ngày mặc định**: ngày hẹn cũ nếu chưa qua, không thì hôm nay. So sánh chuỗi `YYYY-MM-DD` với `todayIso()` (giờ phòng khám).
2. **`SlotPicker`** (đã học ở [UC-01](../01_DAT_LICH_VA_TIEP_DON/UC-01_DAT_LICH_TRUC_TUYEN.md)): tải 14 khung của ngày, khung hết chỗ / đã qua bị khóa. **Đổi ngày thì xóa khung đã chọn** (`setStartTime('')`) — khung "09:00" của ngày cũ không còn ý nghĩa với ngày mới.
3. Lý do đổi lịch **không bắt buộc** (`|| null`).
4. Hộp thoại rộng (`wide`) để lưới khung giờ đủ chỗ.
5. **Trạng thái lịch giữ nguyên** sau khi đổi (câu [dòng 38](../../../fe/src/components/shared/AppointmentDialogs.js#L38)): lịch `CONFIRMED` đổi xong vẫn `CONFIRMED`.
6. Lễ tân dùng **đúng hộp thoại này** ([Reception/AppointmentsPage.js:107](../../../fe/src/pages/Reception/AppointmentsPage.js#L107)); quy tắc 2 giờ chỉ áp cho chủ nuôi (backend phân biệt theo vai trò).
7. Khung vừa hết chỗ giữa lúc chọn và lúc bấm (người khác đặt trước) → `APPT_1203`; FE hiện lỗi trong hộp thoại, chọn khung khác.

### 3.4. Phía Lễ tân: các nút khác trên cùng dòng
[Reception/AppointmentsPage.js:71-76](../../../fe/src/pages/Reception/AppointmentsPage.js#L71-L76): "Xác nhận" (UC-03), "Đổi lịch", "Từ chối/Hủy" (UC-P03), "Vắng mặt" (ghi tay NO_SHOW — xem [UC-P12](../07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P12_TU_DONG_QUET_VANG_MAT.md)), "Lịch sử" (`HistoryDialog`: mọi lần đổi trạng thái, ai đổi, lý do — bước "ghi lịch sử trạng thái" của đặc tả).

## 4. Ngoại lệ

| Tình huống | Mã | FE hiển thị |
|---|---|---|
| Còn dưới 2 giờ tới giờ hẹn (chủ nuôi) | `APPT_1204` | lỗi đỏ trong hộp thoại |
| Lịch đã đổi trạng thái (đã tiếp nhận / đã hủy ở nơi khác) | `APPT_1206` | **Chủ nuôi**: lỗi đỏ trong hộp thoại, danh sách còn trạng thái cũ cho tới lần tải lại. **Lễ tân** khi hủy: hộp thoại đóng, thông báo "(APT-… hiện là: …)" và danh sách tự tải lại. Đổi lịch: lỗi đỏ trong hộp thoại ở cả hai trang (`RescheduleAppointmentDialog` không có `onFailed`) |
| Khung mới hết chỗ | `APPT_1203` | lỗi đỏ, chọn khung khác |
| Khung không hợp lệ / đã qua | `APPT_1208` | lỗi đỏ |
| Thú cưng đã có lịch khác cùng ngày | `APPT_1207` | lỗi đỏ |
| Thiếu lý do hủy / chưa chọn khung | FE | "Nhập lý do." / "Chọn ngày và khung giờ mới." |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `TABS` | [Customer/AppointmentsPage.js:11](../../../fe/src/pages/Customer/AppointmentsPage.js#L11) | Lọc theo trạng thái |
| `AppointmentsPage` (`list`, `done`) | [Customer/AppointmentsPage.js:13](../../../fe/src/pages/Customer/AppointmentsPage.js#L13) | Danh sách + mở hộp thoại |
| `OWNER_REASONS` | [AppointmentDialogs.js:8](../../../fe/src/components/shared/AppointmentDialogs.js#L8) | Lý do nhanh cho chủ nuôi |
| `CancelAppointmentDialog` | [AppointmentDialogs.js:10](../../../fe/src/components/shared/AppointmentDialogs.js#L10) | Hủy / từ chối |
| `RescheduleAppointmentDialog` | [AppointmentDialogs.js:28](../../../fe/src/components/shared/AppointmentDialogs.js#L28) | Đổi ngày + khung |
| `SlotPicker` | [SlotPicker.js](../../../fe/src/components/shared/SlotPicker.js) | Lưới khung giờ còn chỗ |

## 6. Thử tận tay

1. `khach_lan` đặt lịch ngày mai (UC-01). Vào **Lịch hẹn của tôi** → **Đổi lịch** → chọn ngày khác: lưới khung giờ tải lại, khung đã chọn bị xóa → chọn khung → Đổi lịch.
2. **Hủy** → bấm "Thú cưng đã khỏi" → ô lý do được điền → Xác nhận hủy → lịch sang tab "Đã hủy" kèm lý do.
3. Đặt một lịch hôm nay cho khung cách giờ hiện tại < 2 giờ (nhờ Lễ tân tạo hộ) → chủ nuôi bấm Hủy → `APPT_1204`.
4. `letan_hoa` → Lịch hẹn → lịch `PENDING`: nút "Từ chối"; bấm → hộp thoại không có lý do nhanh.

## 7. Tự kiểm tra

1. Vì sao FE không tự ẩn nút "Hủy" khi còn dưới 2 giờ?
2. Prop `staff` thay đổi những gì trong `CancelAppointmentDialog`? Còn `onFailed`?
3. Vì sao đổi ngày trong `RescheduleAppointmentDialog` phải xóa `startTime`?
4. Chủ nuôi xem lịch hẹn không gửi `ownerId`. Backend dựa vào đâu để chỉ trả lịch của họ?
5. Đổi lịch có đổi trạng thái lịch không?
