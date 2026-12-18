# UC-02. Đặt lịch hẹn khám hộ khách hàng (Lễ tân)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-02](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-02-đặt-lịch-hẹn-khám-hộ-khách-hàng) · Quy tắc: BR-01, BR-02, BR-03, BR-04.
> Khác UC-01 ở 3 điểm: **Lễ tân tìm khách trước**, **chọn kênh** (Điện thoại / Tại quầy), lịch tạo ra **đã xác nhận** (`CONFIRMED`) ngay.
> Nền tảng chung: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md). Phần chọn khung giờ (`SlotPicker`) đã giải thích kỹ ở [UC-01 mục 4](UC-01_DAT_LICH_TRUC_TUYEN.md#bước-34-chọn-thú-cưng-và-ngày-hệ-thống-hiển-thị-khung-giờ-còn-trống).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/reception/appointments` → nút **+ Đặt lịch hộ khách** |
| Route | [App.js:70](../../../fe/src/App.js#L70) `reception(<ReceptionAppointmentsPage />)` |
| Khung | `StaffLayout area="reception"` |

## 2. Đi qua những file nào

| File | Vai trò |
|---|---|
| [pages/Reception/AppointmentsPage.js](../../../fe/src/pages/Reception/AppointmentsPage.js) | Trang "Quản lý lịch hẹn"; chứa component con `CreateDialog` (đặt hộ) |
| [components/shared/OwnerPetPicker.js](../../../fe/src/components/shared/OwnerPetPicker.js) | Tìm chủ nuôi theo tên / SĐT, chọn thú cưng, tạo khách / thú cưng mới ngay tại chỗ. Dùng lại ở UC-04 (khách vãng lai). |
| [components/shared/SlotPicker.js](../../../fe/src/components/shared/SlotPicker.js) | Chọn ngày + khung giờ (như UC-01) |
| [components/shared/CustomerFormDialog.js](../../../fe/src/components/shared/CustomerFormDialog.js), [PetFormDialog.js](../../../fe/src/components/shared/PetFormDialog.js) | Tạo khách / thú cưng mới (xem UC-P05, UC-P06) |
| [components/ui/index.js:87](../../../fe/src/components/ui/index.js#L87) `FormDialog` | Khung hộp thoại có form, tự hiện lỗi |
| [api/endpoints.js:25](../../../fe/src/api/endpoints.js#L25), [:72](../../../fe/src/api/endpoints.js#L72), [:87](../../../fe/src/api/endpoints.js#L87) | `usersApi.list`, `petsApi.list`, `appointmentsApi.create` |

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor LT as Lễ tân
  participant AP as AppointmentsPage
  participant CD as CreateDialog
  participant OP as OwnerPetPicker
  participant GW as Gateway
  LT->>AP: bấm "+ Đặt lịch hộ khách"
  AP->>CD: setDialog({type:'create'})
  LT->>OP: gõ "Lan" (≥ 2 ký tự)
  OP->>GW: (sau 350 ms) GET /api/v1/auth/users?role=PET_OWNER&keyword=Lan&size=6
  GW-->>OP: danh sách khách
  LT->>OP: bấm "Chọn" khách
  OP->>GW: GET /api/v1/pets?ownerId=...&size=100
  GW-->>OP: thú cưng của khách (1 bé thì tự chọn)
  LT->>CD: chọn kênh, nhập lý do, chọn ngày + khung
  LT->>CD: "Tạo lịch hẹn"
  CD->>GW: POST /api/v1/appointments {ownerId, petId, appointmentDate, startTime, reason, bookingChannel}
  GW-->>CD: lịch CONFIRMED
  CD->>AP: onDone("Đã tạo lịch APT-… (đã xác nhận)") → đóng hộp thoại, refresh danh sách
```

## 4. Đi từng bước

### Bước 1: "Lễ tân chọn chức năng Đặt lịch hộ khách"
[AppointmentsPage.js:79](../../../fe/src/pages/Reception/AppointmentsPage.js#L79): nút trên `PageHead` gọi `setDialog({ type: 'create' })`. [Dòng 105](../../../fe/src/pages/Reception/AppointmentsPage.js#L105): `dialog?.type === 'create'` thì vẽ `<CreateDialog onClose onDone={done} />`.

**Mẫu "một state `dialog` cho nhiều hộp thoại"**: trang có 5 hộp thoại (tạo, hủy, đổi, lịch sử, vắng mặt) nhưng chỉ một state `dialog = { type, appointment }`. Mỗi lúc tối đa một hộp thoại mở, code gọn.

### Bước 2–3: "Tìm kiếm chủ nuôi; hệ thống hiển thị thú cưng của khách" — `OwnerPetPicker`
[OwnerPetPicker.js:21-64](../../../fe/src/components/shared/OwnerPetPicker.js#L21-L64)

```js
const [keyword, setKeyword] = useState('');
const search = useDebounced(keyword);                                    // chờ ngừng gõ 350 ms
const owners = useAsync(() => usersApi.list({ role: 'PET_OWNER', keyword: search, size: 6 }), [search],
                        { skip: search.trim().length < 2 });             // < 2 ký tự: KHÔNG gọi API
const ownerId = value.owner?.id;
const pets = useAsync(() => petsApi.list({ ownerId, size: 100 }), [ownerId], { skip: !ownerId });   // chọn chủ xong mới tải thú cưng
```

| Kỹ thuật | Ý nghĩa |
|---|---|
| `useDebounced` | Gõ "Nguyễn Văn Lan" không bắn 14 request, chỉ 1 request sau khi ngừng gõ. |
| `skip` của useAsync | Điều kiện chưa đủ thì không gọi API (từ khóa < 2 ký tự, chưa chọn chủ). |
| **Component điều khiển** (`value`, `onChange`) | Picker không tự giữ "chủ đã chọn"; trang cha giữ `picked = { owner, pet }` ([CreateDialog dòng 15](../../../fe/src/pages/Reception/AppointmentsPage.js#L15)). Nhờ vậy UC-02 và UC-04 dùng chung một picker. |

- Danh sách kết quả: [dòng 45](../../../fe/src/components/shared/OwnerPetPicker.js#L45), bấm **Chọn** → `onChange({ owner, pet: null })`.
- Chủ chỉ có **một** thú cưng thì chọn luôn: [dòng 31-33](../../../fe/src/components/shared/OwnerPetPicker.js#L31-L33) `useEffect` (đỡ một cú bấm).
- Đã chọn chủ → hiện thẻ tên + nút **Đổi chủ nuôi** ([dòng 46-48](../../../fe/src/components/shared/OwnerPetPicker.js#L46-L48)) đặt lại `{ owner: null, pet: null }`.
- Chọn thú cưng: [dòng 51](../../../fe/src/components/shared/OwnerPetPicker.js#L51) tìm lại object thú cưng từ id của `<select>` bằng `sameId` (giá trị của `<select>` luôn là chuỗi).
- Khách chưa có tài khoản / thú cưng: nút **+ Khách hàng mới**, **+ Thêm thú cưng** mở hộp thoại. Hai hộp thoại được `createPortal` ra ngoài ([dòng 57-62](../../../fe/src/components/shared/OwnerPetPicker.js#L57-L62)) vì HTML **cấm form lồng form**: nếu hộp thoại nằm trong form của `CreateDialog`, bấm "Lưu" sẽ submit nhầm form ngoài. `onSubmit={(event) => event.stopPropagation()}` chặn sự kiện submit lan theo cây React.

**Ngoại lệ 3.1 (tài khoản khách không tồn tại / bị khóa):**
- Không tìm thấy → dòng "Không tìm thấy khách hàng. Hãy tạo khách hàng mới" ([dòng 44](../../../fe/src/components/shared/OwnerPetPicker.js#L44)).
- Khách bị khóa / ngừng hoạt động → vẫn hiện trong kết quả kèm **huy hiệu trạng thái tài khoản**, nhưng nút **Chọn** bị mờ, vì `CreateDialog` truyền prop `activeOwnerOnly` ([dòng 28](../../../fe/src/pages/Reception/AppointmentsPage.js#L28)):

```js
const inactive = (owner) => Boolean(owner.status) && owner.status !== 'ACTIVE';          // OwnerPetPicker.js:36
...
{inactive(owner) && <> <Badge map={ACCOUNT_STATUS} value={owner.status} /></>}            // luôn hiện nhãn
<Button disabled={activeOwnerOnly && inactive(owner)} onClick={...}>Chọn</Button>         // chỉ chặn khi đặt lịch hộ
```

Vì sao là **prop** chứ không chặn hẳn trong picker? UC-04 (khách vãng lai) dùng chung picker và vẫn phải tiếp nhận được thú cưng của chủ có tài khoản bị khóa, nên `activeOwnerOnly` mặc định là `false`. Nếu tài khoản bị khóa đúng lúc Lễ tân đang nhập, backend vẫn là lớp chặn cuối và `FormDialog` hiện lỗi.

### Bước 4–5: "Chọn thú cưng, kênh đặt, ngày; hệ thống hiển thị khung trống"
[CreateDialog, AppointmentsPage.js:14-35](../../../fe/src/pages/Reception/AppointmentsPage.js#L14-L35)

```js
const [channel, setChannel] = useState('PHONE');   // mặc định Qua điện thoại
const [date, setDate] = useState(todayIso());       // khác UC-01: mặc định HÔM NAY (khách đứng tại quầy)
```
- [Dòng 30](../../../fe/src/pages/Reception/AppointmentsPage.js#L30): ô "Kênh đặt" chỉ có `PHONE` và `WALK_IN` (không có `ONLINE`: kênh trực tuyến chỉ dành cho UC-01). Nhãn tiếng Việt lấy từ `BOOKING_CHANNEL` ([labels.js:18](../../../fe/src/lib/labels.js#L18)).
- [Dòng 33](../../../fe/src/pages/Reception/AppointmentsPage.js#L33): `SlotPicker` y như UC-01.

### Bước 6–8: "Xác nhận đặt lịch; hệ thống kiểm tra và ghi lịch Đã xác nhận" — `submit` của CreateDialog
[dòng 20-26](../../../fe/src/pages/Reception/AppointmentsPage.js#L20-L26)

```js
const submit = async () => {
  if (!picked.owner || !picked.pet) throw new Error('Chọn chủ nuôi và thú cưng.');
  if (!startTime) throw new Error('Chọn khung giờ còn trống.');
  if (!reason.trim()) throw new Error('Nhập lý do khám.');
  const created = await appointmentsApi.create({ ownerId: picked.owner.id, petId: picked.pet.id,
      appointmentDate: date, startTime, reason: reason.trim(), bookingChannel: channel });
  onDone(`Đã tạo lịch ${created.appointmentCode} (đã xác nhận).`);
};
```

- Kiểu kiểm tra khác UC-01: **ném lỗi** (`throw new Error`). `FormDialog` bắt lỗi và hiện trong hộp thoại ([ui/index.js:96](../../../fe/src/components/ui/index.js#L96)), hộp thoại không đóng.
- Cùng endpoint `POST /api/v1/appointments` như UC-01, nhưng có thêm `ownerId` và `bookingChannel`. Backend thấy người gọi là `RECEPTIONIST` → tạo lịch `CONFIRMED`, ghi lịch sử kèm `changedByUserId` = lễ tân.
- Thành công: `FormDialog` tự đóng (`onClose()` sau `onSubmit`), còn `onDone` của trang ([dòng 59](../../../fe/src/pages/Reception/AppointmentsPage.js#L59)) hiện thông báo xanh + `list.refresh()`.

### Bước 9: "Hiển thị mã lịch, gửi email cho chủ nuôi"
Mã lịch nằm trong thông báo "Đã tạo lịch APT-… (đã xác nhận)". Email và thông báo cho chủ nuôi do notification-service gửi khi nhận `appointment.booked` (status `CONFIRMED` → tiêu đề "Lịch hẹn đã được xác nhận").

## 5. Ngoại lệ

| Ngoại lệ | Mã | Hiển thị |
|---|---|---|
| 3.1 Khách không tồn tại | không có kết quả tìm | dòng "Không tìm thấy khách hàng…" |
| 3.1 Khách bị khóa / ngừng | chặn ngay ở FE (`activeOwnerOnly`) | huy hiệu trạng thái cạnh tên, nút "Chọn" bị mờ |
| 5.1 Ngày ngoài phạm vi | `APPT_1208` / `SYS_1001` | SlotPicker báo lỗi + nút Thử lại |
| 7.1 Thú cưng đã có lịch trong ngày | `APPT_1207` | lỗi đỏ trong hộp thoại, giữ nguyên dữ liệu đã nhập để Lễ tân sửa |
| 7.2 Khung hết sức chứa | `APPT_1203` | như trên; chọn khung khác rồi bấm lại |

## 6. Bảng hàm

| Tên | Vị trí | Làm gì |
|---|---|---|
| `CreateDialog` | [AppointmentsPage.js:14](../../../fe/src/pages/Reception/AppointmentsPage.js#L14) | Hộp thoại đặt lịch hộ |
| `picked` | [:15](../../../fe/src/pages/Reception/AppointmentsPage.js#L15) | `{ owner, pet }` đang chọn |
| `submit` | [:20](../../../fe/src/pages/Reception/AppointmentsPage.js#L20) | Kiểm tra + gọi `appointmentsApi.create` |
| `done(text)` | [:59](../../../fe/src/pages/Reception/AppointmentsPage.js#L59) | Thông báo thành công, đóng hộp thoại, làm mới danh sách |
| `OwnerPetPicker` | [OwnerPetPicker.js:21](../../../fe/src/components/shared/OwnerPetPicker.js#L21) | Tìm chủ + chọn thú cưng; `activeOwnerOnly` = không cho chọn chủ bị khóa |
| `inactive(owner)` | [OwnerPetPicker.js:36](../../../fe/src/components/shared/OwnerPetPicker.js#L36) | Tài khoản có trạng thái khác `ACTIVE` |
| `dialogHost()` | [OwnerPetPicker.js:14](../../../fe/src/components/shared/OwnerPetPicker.js#L14) | Nơi portal hộp thoại con (vỏ `.admin-shell` để giữ theme sáng/tối) |

## 7. Thử tận tay
1. `letan_hoa` → **Lịch hẹn** → **+ Đặt lịch hộ khách**; gõ `09` (SĐT) hoặc `Nam` → chọn `khach_nam`.
2. Chọn kênh "Điện thoại", khung trống → **Tạo lịch hẹn** → lịch xuất hiện ở tab "Tất cả lịch hẹn" với huy hiệu "Đã xác nhận".
3. Gõ 1 ký tự vào ô tìm: không có request nào trong tab Network (nhờ `skip`).
4. Dùng `admin` khóa một chủ nuôi (UC-P08), rồi tìm lại khách đó: thấy huy hiệu trạng thái và nút "Chọn" bị mờ. Mở tab **Khách vãng lai** (UC-04) tìm cùng khách: nút "Chọn" bấm được. Nhớ mở khóa lại sau khi thử.

## 8. Tự kiểm tra
1. Cùng một API `POST /appointments`, vì sao UC-01 ra `PENDING` còn UC-02 ra `CONFIRMED`?
2. `OwnerPetPicker` là "component điều khiển" nghĩa là gì? Lợi ích cho UC-04?
3. Vì sao hộp thoại tạo khách / thú cưng phải `createPortal`?
4. Vì sao `CreateDialog` dùng `throw new Error` thay vì `setErrors` như BookingPage?
5. `activeOwnerOnly` khác nhau thế nào giữa UC-02 và UC-04? Vì sao không chặn cứng trong picker?
