# UC-01. Đặt lịch hẹn khám trực tuyến (Chủ thú cưng)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-01](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-01-đặt-lịch-hẹn-khám-trực-tuyến) · Quy tắc: BR-01 (14 khung 30 phút), BR-02 (≤ 60 ngày, không quá khứ), BR-03 (sức chứa = số Bác sĩ hoạt động × 2), BR-04 (1 lịch / thú cưng / ngày).
> Nền tảng chung (useAsync, useAction, client.js…): đọc [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md) trước.

## 1. Màn hình và đường dẫn

| Mục | Giá trị |
|---|---|
| URL | `/portal/booking` (có thể kèm `?petId=...` khi bấm "Đặt lịch" từ trang chi tiết thú cưng) |
| Khai báo route | [App.js:62](../../../fe/src/App.js#L62) → `owner(<BookingPage />)` (chỉ vai trò `PET_OWNER`) |
| Khung trang | [CustomerLayout.js](../../../fe/src/layouts/CustomerLayout.js#L8-L17): Header + menu cổng khách + nội dung + Footer |
| Menu dẫn tới | [navigation.js:5](../../../fe/src/constants/navigation.js#L5) "Đặt lịch khám" |

## 2. Đi qua những file nào

| File | Vai trò trong UC-01 |
|---|---|
| [pages/Customer/BookingPage.js](../../../fe/src/pages/Customer/BookingPage.js) | Trang chính: form chọn thú cưng, lý do, gọi API tạo lịch, màn hình "Đã gửi yêu cầu". |
| [components/shared/SlotPicker.js](../../../fe/src/components/shared/SlotPicker.js) | Ô chọn ngày + lưới 14 khung giờ, tự tải khung trống theo ngày. Dùng lại ở UC-02 và UC-P03. |
| [components/shared/PetFormDialog.js](../../../fe/src/components/shared/PetFormDialog.js) | Hộp thoại thêm thú cưng ngay trên trang đặt lịch (khi khách chưa có thú cưng). Chi tiết ở [UC-P06](../06_PHU_TRO_KHACH_HANG_THU_CUNG/UC-P06_QUAN_LY_THU_CUNG.md). |
| [api/endpoints.js:72](../../../fe/src/api/endpoints.js#L72), [:83](../../../fe/src/api/endpoints.js#L83), [:87](../../../fe/src/api/endpoints.js#L87) | `petsApi.list`, `appointmentsApi.slots`, `appointmentsApi.create` |
| [lib/format.js](../../../fe/src/lib/format.js#L33-L35) | `todayIso(1)` = ngày mai (giờ VN) làm ngày mặc định; `formatTime`, `formatDate` |
| [lib/labels.js:11-17](../../../fe/src/lib/labels.js#L11-L17) | `APPOINTMENT_STATUS` để tô huy hiệu "Chờ xác nhận" |

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor KH as Chủ thú cưng
  participant BP as BookingPage
  participant SP as SlotPicker
  participant API as endpoints.js / client.js
  participant GW as Gateway :8080
  participant AP as appointment-service
  KH->>BP: mở /portal/booking
  BP->>API: petsApi.list({size:100})
  API->>GW: GET /api/v1/pets?size=100 (Bearer token)
  GW-->>BP: PageResponse các thú cưng của tôi
  BP->>SP: render với date = ngày mai
  SP->>API: appointmentsApi.slots(date) (auth:false)
  API->>GW: GET /api/v1/appointments/slots?date=...
  GW->>AP: (công khai) tính sức chứa từng khung
  AP-->>SP: [{startTime, capacity, remaining, available, past}]
  KH->>SP: bấm khung 09:00
  KH->>BP: nhập lý do, bấm "Gửi yêu cầu đặt lịch"
  BP->>BP: kiểm tra form (petId, date, startTime, reason)
  BP->>API: appointmentsApi.create({petId, appointmentDate, startTime, reason})
  API->>GW: POST /api/v1/appointments
  GW->>AP: tạo lịch PENDING (khóa khung giờ, kiểm BR-03, BR-04)
  AP-->>BP: AppointmentResponse (appointmentCode, status=PENDING)
  BP->>KH: màn hình "Đã gửi yêu cầu đặt lịch" + mã lịch
  Note over AP: outbox → appointment.booked → notification-service gửi thông báo + email
```

## 4. Đi từng bước của use case ↔ code

### Bước 1–2: "Chủ thú cưng chọn chức năng Đặt lịch; hệ thống hiển thị danh sách thú cưng"
[BookingPage.js:17-29](../../../fe/src/pages/Customer/BookingPage.js#L17-L29)

```js
const [params] = useSearchParams();
const pets = useAsync(() => petsApi.list({ size: 100 }), []);   // tải 1 lần khi vào trang
const [petId, setPetId] = useState(params.get('petId') || '');  // chọn sẵn nếu URL có ?petId=
const [date, setDate] = useState(todayIso(1));                   // mặc định NGÀY MAI theo giờ VN
const [startTime, setStartTime] = useState('');                  // "HH:mm" khung được chọn
const [reason, setReason] = useState('');
const [errors, setErrors] = useState({});                        // lỗi theo ô: { petId, date, startTime, reason }
const [created, setCreated] = useState(null);                    // lịch vừa tạo → đổi sang màn hình thành công
const [addingPet, setAddingPet] = useState(false);               // mở hộp thoại thêm thú cưng
const action = useAction();
const items = pets.data?.items || [];                            // backend trả PageResponse → lấy .items
const selectedPet = items.find((pet) => sameId(pet.id, petId));  // so sánh id bằng sameId (chuỗi UUID)
```

Giải thích:
- `useSearchParams()` đọc query `?petId=`. Từ trang chi tiết thú cưng bấm "Đặt lịch" sẽ chọn sẵn bé đó.
- `petsApi.list` gọi `GET /api/v1/pets`. Backend (clinical-service) **tự lọc theo chủ đang đăng nhập** khi vai trò là `PET_OWNER`, nên FE không phải truyền `ownerId`.
- Không có thú cưng nào → [BookingPage.js:54-55](../../../fe/src/pages/Customer/BookingPage.js#L54-L55): `AsyncView` với `isEmpty={(data) => data.items.length === 0}` hiện câu "Bạn cần có hồ sơ thú cưng trước khi đặt lịch" kèm nút **Thêm thú cưng mới** (điều kiện tiên quyết 2 của UC-01).
- Thêm thú cưng xong: [dòng 73](../../../fe/src/pages/Customer/BookingPage.js#L73) `onSaved={(saved) => { pets.refresh(); setPetId(String(saved.id)); }}` tải lại danh sách và **chọn luôn** bé vừa tạo.

### Bước 3–4: "Chọn thú cưng và ngày; hệ thống hiển thị khung giờ còn trống"
Ô chọn thú cưng: [dòng 60](../../../fe/src/pages/Customer/BookingPage.js#L60) (mỗi `<option>` hiện `tên (loài)`).

Chọn ngày + khung giờ do `SlotPicker` đảm nhận: [SlotPicker.js:11-36](../../../fe/src/components/shared/SlotPicker.js#L11-L36)

```js
const state = useAsync(() => (date ? appointmentsApi.slots(date) : Promise.resolve([])), [date]);   // đổi ngày → tải lại
const slots = useMemo(() => state.data || [], [state.data]);
...
useEffect(() => {   // khung đang chọn không còn hợp lệ (hết chỗ / đã qua) thì bỏ chọn
  if (value && slots.length && !slots.some((slot) => formatTime(slot.startTime) === value && slot.available && !slot.past)) onChangeRef.current('');
}, [slots, value]);
const full = slots.length > 0 && slots.every((slot) => !slot.available || slot.past);   // cả ngày kín
```

| Chi tiết | Giải thích |
|---|---|
| `appointmentsApi.slots(date)` | [endpoints.js:83](../../../fe/src/api/endpoints.js#L83) gọi `GET /api/v1/appointments/slots?date=` với `{ auth: false }`: API **công khai** (Gateway cho qua không cần token) nên trang chủ cũng xem được khung trống. |
| Dữ liệu một khung | `{ startTime, endTime, capacity, remaining, available, past }`. `capacity` = số Bác sĩ `ACTIVE` × 2 (BR-03, backend tính). |
| `useAsync(..., [date])` | Đổi ngày là tải lại. Nhờ `ticket` trong useAsync, đổi ngày nhanh liên tục cũng không hiện nhầm khung của ngày cũ. |
| `useEffect` bỏ chọn | Ví dụ khách chọn 09:00 rồi tải lại thấy 09:00 hết chỗ → tự bỏ chọn, buộc chọn khung khác. `onChangeRef` giữ hàm `onChange` mới nhất mà không đưa vào deps (tránh effect chạy vô hạn). |
| Nút khung giờ ([dòng 25-31](../../../fe/src/components/shared/SlotPicker.js#L25-L31)) | `disabled` khi `!slot.available || slot.past`; dòng nhỏ hiện "Đã qua" / "Còn 3/6" / "Hết chỗ"; `aria-pressed` đánh dấu khung đang chọn (hỗ trợ trình đọc màn hình). |
| `<Input type="date" min={todayIso()}>` | Chặn chọn ngày quá khứ ngay trên giao diện (một nửa BR-02). Giới hạn 60 ngày do backend kiểm tra. |
| `full` | Mọi khung đều kín / đã qua → cảnh báo "Ngày này đã hết khung giờ trống". |

Trong BookingPage, khi đổi ngày: [dòng 67](../../../fe/src/pages/Customer/BookingPage.js#L67) `onDateChange={(value) => { setDate(value); setStartTime(''); }}` — đổi ngày thì **xóa khung đã chọn** (khung 09:00 của ngày khác là một khung khác).

### Bước 5: "Chọn khung giờ, nhập lý do, xác nhận đặt lịch"
- Ô lý do: [dòng 62](../../../fe/src/pages/Customer/BookingPage.js#L62), `maxLength={1000}`.
- Gợi ý nhanh: [dòng 15](../../../fe/src/pages/Customer/BookingPage.js#L15) mảng `SUGGESTIONS`, [dòng 63](../../../fe/src/pages/Customer/BookingPage.js#L63) bấm là điền vào ô lý do (UX: khách không phải gõ).
- Nút gửi: [dòng 68](../../../fe/src/pages/Customer/BookingPage.js#L68) `busy={action.busy}` → khi đang gửi nút hiện "Đang xử lý…" và bị khóa.

### Bước 6–7: "Hệ thống kiểm tra và ghi nhận lịch hẹn" — hàm `submit`
[BookingPage.js:31-42](../../../fe/src/pages/Customer/BookingPage.js#L31-L42)

```js
const submit = async (event) => {
  event.preventDefault();                                   // chặn trình duyệt tải lại trang khi submit form
  const found = {};
  if (!petId) found.petId = 'Chọn thú cưng cần khám.';
  if (!date) found.date = 'Chọn ngày khám.';
  if (!startTime) found.startTime = 'Chọn một khung giờ còn trống.';
  if (!reason.trim()) found.reason = 'Mô tả ngắn lý do khám hoặc triệu chứng.';
  setErrors(found);
  if (Object.keys(found).length) return;                    // (1) kiểm tra phía FE: thiếu thì dừng, KHÔNG gọi API
  const result = await action.run(() => appointmentsApi.create({ petId, appointmentDate: date, startTime, reason: reason.trim() })
    .catch((problem) => { setErrors(mapFieldErrors(problem, { appointmentDate: 'date' })); throw problem; }));   // (2)
  if (result) { setCreated(result); setStartTime(''); setReason(''); }   // (3)
};
```

1. **Kiểm tra phía giao diện** (form validation): báo lỗi ngay dưới từng ô, tiết kiệm một lượt gọi mạng. Đây không thay cho kiểm tra ở backend.
2. **Gọi API qua `useAction`**: body `{ petId, appointmentDate, startTime, reason }` gửi `POST /api/v1/appointments` ([endpoints.js:87](../../../fe/src/api/endpoints.js#L87)).
   - `.catch(...)` chen vào **trước** khi `useAction` bắt lỗi: nếu backend trả `SYS_1001` kèm lỗi theo trường, `mapFieldErrors` đổi tên `appointmentDate` → `date` để lỗi hiện dưới ô ngày. Sau đó `throw problem` lại để `useAction` vẫn hiện thông báo chung.
   - Không gửi `bookingChannel` và không chọn Bác sĩ: backend tự đặt kênh `ONLINE`, trạng thái `PENDING` vì người gọi là `PET_OWNER` (đúng mô tả UC-01: "khách không chọn Bác sĩ").
3. **Thành công** (`result` là `AppointmentResponse`): lưu vào `created` → component vẽ nhánh màn hình thành công; xóa khung và lý do để lần đặt sau sạch.

Phía backend (để trả lời hội đồng, không phải code của Linh): appointment-service khóa theo khung giờ + theo thú cưng / ngày, hỏi auth-service số Bác sĩ `ACTIVE` để tính sức chứa, ghi lịch `PENDING` + lịch sử trạng thái + dòng outbox `appointment.booked` trong cùng giao dịch.

### Bước 8: "Hiển thị mã lịch hẹn và gửi email"
[BookingPage.js:44-50](../../../fe/src/pages/Customer/BookingPage.js#L44-L50)

```js
if (created) return <CustomerLayout>
  <PageHead ... title="Đã gửi yêu cầu đặt lịch">...</PageHead>
  <Panel title={created.appointmentCode} actions={<Badge map={APPOINTMENT_STATUS} value={created.status} />}>
    <Facts items={[['Thú cưng', selectedPet?.name || created.petName], ['Ngày khám', formatDate(created.appointmentDate)],
                   ['Khung giờ', `${created.startTime.slice(0, 5)} – ${created.endTime.slice(0, 5)}`], ['Lý do khám', created.reason]]} />
```

- Đây là kỹ thuật **render có điều kiện** (early return): cùng một component, có `created` thì vẽ màn hình kết quả, không thì vẽ form.
- `created.startTime.slice(0, 5)`: backend trả `LocalTime` dạng `"09:00:00"`, cắt còn `"09:00"`.
- Badge "Chờ xác nhận" màu vàng (`APPOINTMENT_STATUS.PENDING.tone = 'amber'`).
- Nút "Xem lịch hẹn của tôi" dẫn `/portal/appointments` (UC-P03); "Đặt thêm lịch khác" → `setCreated(null)` quay lại form.
- **Email** không do FE gửi: notification-service nhận sự kiện `appointment.booked` và gửi. Đồng thời khách nhận thông báo trong chuông (xem [UC-P04](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P04_THONG_BAO.md)).

## 5. Ngoại lệ của UC-01 trên giao diện

| Ngoại lệ (đặc tả) | Backend trả | Giao diện hiển thị |
|---|---|---|
| 4.1 Ngày ngoài phạm vi (BR-02) | Ô date chặn ngày quá khứ (`min`); quá 60 ngày → `GET /slots` lỗi `APPT_1208` / `SYS_1001` | SlotPicker hiện hộp đỏ lỗi + nút **Thử lại** ([SlotPicker.js:23](../../../fe/src/components/shared/SlotPicker.js#L23)) |
| 6.1 Thú cưng đã có lịch trong ngày (BR-04) | `APPT_1207` (409) | `Notice` đỏ trên form: "Thú cưng này đã có lịch hẹn khác trong ngày". Khách đổi ngày / bé khác (quay lại bước 3). |
| 6.2 Khung giờ hết chỗ (BR-03) | `APPT_1203` | `Notice` đỏ "Khung giờ khám đã kín chỗ…". Hai khách bấm cùng lúc vào chỗ cuối: một người thành công, người kia nhận lỗi này. |
| Hai yêu cầu cùng khung đang xử lý | `APPT_1209` | "Hệ thống đang xử lý một yêu cầu đặt lịch khác…, thử lại sau vài giây". |
| 6.3 Không xác minh được thú cưng / danh sách Bác sĩ | `SYS_1004` (503: auth-service hoặc clinical-service không phản hồi) | `Notice` đỏ "Dịch vụ liên quan hiện không phản hồi…"; không có lịch nào được tạo. |
| Hết phiên giữa chừng | 401 | `client.js` tự refresh rồi gửi lại; refresh hỏng → về trang đăng nhập. |

Tất cả lỗi đi qua `useAction` → `errorText(problem)` ([labels.js:98](../../../fe/src/lib/labels.js#L98)).

## 6. Bảng tóm tắt các hàm / biến

| Tên | File:dòng | Làm gì |
|---|---|---|
| `BookingPage` | [BookingPage.js:17](../../../fe/src/pages/Customer/BookingPage.js#L17) | Component trang đặt lịch |
| `SUGGESTIONS` | [:15](../../../fe/src/pages/Customer/BookingPage.js#L15) | Lý do khám gợi ý |
| `pets` (useAsync) | [:19](../../../fe/src/pages/Customer/BookingPage.js#L19) | Danh sách thú cưng của chủ |
| `submit(event)` | [:31](../../../fe/src/pages/Customer/BookingPage.js#L31) | Kiểm tra form → gọi `appointmentsApi.create` → lưu `created` |
| `created` | [:25](../../../fe/src/pages/Customer/BookingPage.js#L25) | Lịch vừa tạo; khác null thì vẽ màn hình thành công |
| `SlotPicker` | [SlotPicker.js:11](../../../fe/src/components/shared/SlotPicker.js#L11) | Chọn ngày + khung; props `date, onDateChange, value, onChange, error` |
| `full` | [SlotPicker.js:19](../../../fe/src/components/shared/SlotPicker.js#L19) | Cả ngày không còn khung trống |
| `appointmentsApi.slots` / `.create` | [endpoints.js:83](../../../fe/src/api/endpoints.js#L83), [:87](../../../fe/src/api/endpoints.js#L87) | `GET /appointments/slots`, `POST /appointments` |

## 7. Thử tận tay
1. Đăng nhập `khach_lan` / `Admin@123` → menu **Đặt lịch khám**.
2. Chọn "Lu", ngày mai, khung 09:00, bấm gợi ý "Tiêm phòng" → **Gửi**. Thấy mã `APT-yyyyMMdd-xxxxxx`, huy hiệu "Chờ xác nhận".
3. Bấm "Đặt thêm lịch khác", chọn lại Lu cùng ngày → gửi → thấy lỗi BR-04.
4. Mở DevTools → tab Network: xem request `slots?date=...` **không** có header `Authorization`, còn `POST /appointments` thì có.
5. Đăng nhập `letan_hoa` ở tab ẩn danh: chuông thông báo có "Lịch hẹn mới chờ duyệt" (dẫn sang UC-03).

## 8. Tự kiểm tra
1. Vì sao trang đặt lịch không gửi `ownerId` lên backend? Ai quyết định lịch là `PENDING`?
2. Khách chọn 09:00 ngày 15, đổi sang ngày 16: code nào đảm bảo 09:00 bị bỏ chọn?
3. Kiểm tra form ở `submit` có thay được kiểm tra BR-03 / BR-04 ở backend không? Vì sao?
4. `.catch(...)` trong `submit` làm gì, vì sao phải `throw problem` lại?
5. Vì sao API khung giờ gửi `auth: false`?
