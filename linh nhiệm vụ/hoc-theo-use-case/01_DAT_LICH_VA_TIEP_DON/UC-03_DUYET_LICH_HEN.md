# UC-03. Duyệt lịch hẹn trực tuyến (Lễ tân)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-03](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-03-duyệt-lịch-hẹn-trực-tuyến) · Quy tắc: BR-03 (từ chối thì trả lại 1 suất).
> Nền tảng: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/reception/appointments`, tab mặc định **Chờ duyệt** |
| File | [pages/Reception/AppointmentsPage.js](../../../fe/src/pages/Reception/AppointmentsPage.js) (component `AppointmentsPage`, dòng 44-112) |
| Hộp thoại từ chối | [components/shared/AppointmentDialogs.js:10-26](../../../fe/src/components/shared/AppointmentDialogs.js#L10-L26) `CancelAppointmentDialog` với `staff` |
| API | [endpoints.js:84](../../../fe/src/api/endpoints.js#L84) `list`, [:88](../../../fe/src/api/endpoints.js#L88) `confirm`, [:89](../../../fe/src/api/endpoints.js#L89) `cancel`, [:86](../../../fe/src/api/endpoints.js#L86) `history` |

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor LT as Lễ tân
  participant AP as AppointmentsPage
  participant NC as NotificationContext
  participant GW as Gateway → appointment-service
  LT->>AP: mở /reception/appointments (tab Chờ duyệt)
  AP->>GW: GET /appointments?status=PENDING&sortBy=createdAt&ascending=true&page=0&size=20
  GW-->>AP: trang các lịch PENDING, cũ nhất trước
  Note over NC: khách đặt lịch mới → STOMP APPOINTMENT_BOOKED
  NC-->>AP: useNotificationEvents → list.refresh()
  alt Xác nhận
    LT->>AP: bấm "Xác nhận"
    AP->>GW: POST /appointments/{id}/confirm
    GW-->>AP: CONFIRMED
  else Từ chối (3.a)
    LT->>AP: bấm "Từ chối", nhập lý do
    AP->>GW: POST /appointments/{id}/cancel {reason}
    GW-->>AP: CANCELLED (trả lại suất)
  end
  alt Thành công
    AP->>AP: done() → thông báo xanh + list.refresh()
  else Lỗi (người khác đã xử lý trước)
    AP->>GW: failed() → GET /appointments/{id} lấy trạng thái mới nhất
    AP->>AP: thông báo đỏ kèm "(APT-… hiện là: …)" + list.refresh()
  end
  Note over GW: outbox appointment.status_changed → thông báo + email cho chủ nuôi
```

## 3. Đi từng bước

### Bước 1–2: "Hiển thị danh sách Chờ xác nhận theo thời gian tạo tăng dần"
[AppointmentsPage.js:45-58](../../../fe/src/pages/Reception/AppointmentsPage.js#L45-L58)

```js
const [tab, setTab] = useState('PENDING');           // mở trang là vào tab Chờ duyệt
...
const pending = tab === 'PENDING';
const list = useAsync(() => appointmentsApi.list(pending
  ? { status: 'PENDING', sortBy: 'createdAt', ascending: true, page, size: 20 }      // TAB CHỜ DUYỆT: ai gửi trước duyệt trước
  : { code: search.trim() || undefined, fromDate, toDate, status, page, size: 20 }), // TAB TẤT CẢ: lọc tự do
  [tab, page, search, fromDate, toDate, status]);
useNotificationEvents(() => list.refresh(), ['APPOINTMENT_BOOKED']);                // có lịch mới → tự làm mới
```

- `sortBy: 'createdAt', ascending: true` chính là "theo thứ tự thời gian tạo tăng dần" của bước 2 (công bằng: khách đặt trước được duyệt trước).
- **Realtime**: khi khách đặt lịch (UC-01), notification-service đẩy thông báo `APPOINTMENT_BOOKED` vào kênh `/topic/role/RECEPTIONIST`; `useNotificationEvents` nhận và gọi `list.refresh()` (tải âm thầm, không nháy màn hình). Lễ tân không phải bấm F5.
- Tab có đếm số: [dòng 83](../../../fe/src/pages/Reception/AppointmentsPage.js#L83) `count: pending ? list.data?.totalElements : undefined` → "Chờ duyệt (3)".
- Cột "Mã lịch" hiện thêm kênh + giờ gửi (`formatDateTime(row.createdAt)`, [dòng 94](../../../fe/src/pages/Reception/AppointmentsPage.js#L94)) để Lễ tân thấy thứ tự gửi.
- Cột "Khách hàng" dùng `ownerName`, `ownerPhone` là **cột snapshot** của lịch hẹn (backend không phải gọi auth-service khi liệt kê).

### Nút thao tác theo trạng thái — hàm `actions(row)`
[dòng 71-76](../../../fe/src/pages/Reception/AppointmentsPage.js#L71-L76)

| Trạng thái lịch | Nút hiện |
|---|---|
| `PENDING` | **Xác nhận**, Đổi lịch, **Từ chối**, Lịch sử |
| `CONFIRMED` | Đổi lịch, Hủy, Vắng mặt, Lịch sử |
| Khác | chỉ Lịch sử |

Ẩn nút không hợp lệ là để **dẫn đường** người dùng; nếu trạng thái đã đổi ở máy khác, backend vẫn chặn (ngoại lệ 4.1).

### Bước 3–6: "Chọn Xác nhận lịch hẹn" — hàm `confirm`
[dòng 67-69](../../../fe/src/pages/Reception/AppointmentsPage.js#L67-L69)

```js
const confirm = async (appointment) => {
  try { await appointmentsApi.confirm(appointment.id); done(`Đã xác nhận lịch ${appointment.appointmentCode}.`); }
  catch (problem) { await failed(appointment, problem); }
};
```
- Không mở hộp thoại: xác nhận là thao tác **an toàn, một bước** nên bấm là gửi `POST /appointments/{id}/confirm`.
- `done(text)` ([dòng 59](../../../fe/src/pages/Reception/AppointmentsPage.js#L59)): `setNotice` xanh, đóng hộp thoại, `list.refresh()` → lịch biến khỏi tab Chờ duyệt.
- Lỗi đi vào hàm `failed` dùng chung với hộp thoại từ chối (xem mục 4).

### Luồng rẽ nhánh 3.a: "Từ chối lịch hẹn kèm lý do"
Bấm **Từ chối** → `setDialog({ type: 'cancel', appointment: row })` → [dòng 106](../../../fe/src/pages/Reception/AppointmentsPage.js#L106) vẽ `<CancelAppointmentDialog staff ...>`.

[AppointmentDialogs.js:10-26](../../../fe/src/components/shared/AppointmentDialogs.js#L10-L26)

```js
export function CancelAppointmentDialog({ appointment, staff = false, onClose, onDone, onFailed }) {
  const [reason, setReason] = useState('');
  const submit = async () => {
    if (!reason.trim()) throw new Error('Nhập lý do.');                 // lý do BẮT BUỘC (đặc tả 3.a.1)
    try { await appointmentsApi.cancel(appointment.id, reason.trim()); } // POST /appointments/{id}/cancel {reason}
    catch (problem) {
      if (!onFailed) throw problem;    // không có onFailed: ném tiếp, FormDialog giữ hộp thoại và hiện lỗi
      await onFailed(problem);         // có onFailed: trang cha báo lỗi + tải lại danh sách
      return;                          // submit kết thúc bình thường → FormDialog tự đóng
    }
    onDone(`Đã ${staff ? 'hủy' : 'hủy'} lịch ${appointment.appointmentCode}.`);
  };
  return <FormDialog title={`${staff ? 'Từ chối / hủy' : 'Hủy'} lịch ...`} ... danger>
```
- Prop `staff`: tiêu đề "Từ chối / hủy" và **ẩn** các nút lý do gợi ý dành cho chủ nuôi (`OWNER_REASONS`). Cùng component dùng cho chủ nuôi hủy lịch ở UC-P03.
- `danger` → nút đỏ, nhắc đây là thao tác không hoàn tác.
- Prop `onFailed`: trang Lễ tân truyền `(problem) => failed(dialog.appointment, problem)`. Lỗi ở đây thường là "lịch đã được người khác xử lý", giữ hộp thoại mở cũng vô ích vì bấm lại vẫn lỗi; đóng lại và tải danh sách mới thì Lễ tân thấy ngay tình trạng thật. Trang chủ nuôi (UC-P03) không truyền `onFailed` nên giữ cách cũ: lỗi hiện trong hộp thoại.
- Backend: `PENDING → CANCELLED`, ghi lý do vào lịch sử, trả lại suất (BR-03), phát `appointment.status_changed` → chủ nuôi nhận "Lịch hẹn không được chấp nhận. Lý do: …" + email.

### Xem lịch sử trạng thái — `HistoryDialog`
[dòng 37-42](../../../fe/src/pages/Reception/AppointmentsPage.js#L37-L42): `useAsync(() => appointmentsApi.history(id))` → `GET /appointments/{id}/history`; mỗi dòng hiện `từ → đến`, người thực hiện ("Hệ thống" nếu `changedByUserId` null, ví dụ NO_SHOW tự quét), ghi chú, thời điểm. Dùng để chứng minh hậu điều kiện 2 "lịch sử thay đổi trạng thái được ghi nhận".

## 4. Ngoại lệ 4.1: lịch không còn Chờ xác nhận
Hai lễ tân cùng mở tab, người A xác nhận trước; người B bấm sau → backend trả `APPT_1206` "Trạng thái lịch hẹn không hợp lệ…". Cả **Xác nhận** lẫn **Từ chối** của B đều rơi vào hàm `failed` ([dòng 60-66](../../../fe/src/pages/Reception/AppointmentsPage.js#L60-L66)):

```js
const failed = async (appointment, problem) => {
  const latest = await appointmentsApi.get(appointment.id).catch(() => null);      // hỏi lại trạng thái thật; lỗi nữa thì bỏ qua
  const changed = latest && latest.status !== appointment.status;
  setNotice({ type: 'error', text: `${errorText(problem)}${changed ? ` (${appointment.appointmentCode} hiện là: ${labelOf(APPOINTMENT_STATUS, latest.status)})` : ''}` });
  list.refresh();                                                                  // quay lại bước 2 với dữ liệu mới
};
```

- B thấy lý do lỗi **và** trạng thái mới nhất, ví dụ "… (APT-20261218-AB12CD hiện là: Đã xác nhận)", đúng yêu cầu "hiển thị trạng thái mới nhất" của đặc tả 4.1.
- `.catch(() => null)`: lời gọi phụ này chỉ để làm rõ thông báo. Nó lỗi thì vẫn phải hiện lỗi chính, không được che mất.
- `labelOf` đổi mã `CONFIRMED` thành nhãn tiếng Việt ([labels.js](../../../fe/src/lib/labels.js)).

## 5. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `tab`, `pending` | [45](../../../fe/src/pages/Reception/AppointmentsPage.js#L45), [54](../../../fe/src/pages/Reception/AppointmentsPage.js#L54) | Đang ở tab Chờ duyệt hay Tất cả |
| `list` | [55-57](../../../fe/src/pages/Reception/AppointmentsPage.js#L55-L57) | useAsync danh sách, tham số khác nhau theo tab |
| `useNotificationEvents(..., ['APPOINTMENT_BOOKED'])` | [58](../../../fe/src/pages/Reception/AppointmentsPage.js#L58) | Tự làm mới khi có lịch mới |
| `done` | [59](../../../fe/src/pages/Reception/AppointmentsPage.js#L59) | Thông báo + đóng hộp thoại + refresh |
| `failed(appointment, problem)` | [61](../../../fe/src/pages/Reception/AppointmentsPage.js#L61) | Báo lỗi kèm trạng thái mới nhất + refresh |
| `confirm` | [67](../../../fe/src/pages/Reception/AppointmentsPage.js#L67) | Duyệt lịch |
| `actions(row)` | [71](../../../fe/src/pages/Reception/AppointmentsPage.js#L71) | Nút theo trạng thái |
| `CancelAppointmentDialog` | [AppointmentDialogs.js:10](../../../fe/src/components/shared/AppointmentDialogs.js#L10) | Từ chối / hủy có lý do |
| `HistoryDialog` | [37](../../../fe/src/pages/Reception/AppointmentsPage.js#L37) | Xem lịch sử trạng thái |

## 6. Thử tận tay
1. Tab A: `khach_lan` đặt lịch (UC-01). Tab B (ẩn danh): `letan_hoa` mở **Lịch hẹn** → lịch mới tự xuất hiện không cần F5.
2. Bấm **Xác nhận** → lịch biến mất khỏi Chờ duyệt; ở tab A, chuông có "Lịch hẹn đã được xác nhận".
3. Đặt thêm một lịch, bấm **Từ chối** để trống lý do → thấy "Nhập lý do."; nhập lý do → OK; mở Mailpit (:8025, chạy file dev) xem email kèm lý do.
4. Bấm **Lịch sử** của lịch vừa từ chối: thấy `Chờ xác nhận → Đã hủy` kèm lý do.
5. Ngoại lệ 4.1: mở hai tab Lễ tân cùng thấy một lịch Chờ duyệt. Tab 1 bấm **Xác nhận**, tab 2 bấm **Từ chối** và nhập lý do → hộp thoại đóng, thông báo đỏ có "hiện là: Đã xác nhận", danh sách tự tải lại.

## 7. Tự kiểm tra
1. Tham số nào bảo đảm "theo thứ tự thời gian tạo tăng dần"?
2. Không có WebSocket thì Lễ tân thấy lịch mới bằng cách nào?
3. Vì sao Xác nhận không có hộp thoại còn Từ chối thì có?
4. `CancelAppointmentDialog` phân biệt Lễ tân và chủ nuôi bằng gì?
5. Khi hủy lịch lỗi, vì sao hộp thoại ở trang Lễ tân đóng còn ở trang chủ nuôi thì giữ nguyên?
