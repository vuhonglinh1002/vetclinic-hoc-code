# UC-P07. Quản lý nhân sự, phòng làm việc và phân quyền (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P07](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Tạo / sửa tài khoản nhân viên (hồ sơ cá nhân + hồ sơ nhân sự + **số phòng cố định** cho Bác sĩ, KTV), gán **một hoặc nhiều** vai trò; Bác sĩ **bắt buộc** hồ sơ chuyên môn (số CCHN duy nhất, ngày cấp, nơi cấp, học vị). Khóa / mở khóa / ngừng (xóa mềm); khóa Bác sĩ → phiếu chờ của Bác sĩ đó tự về "chờ phân công" và báo Lễ tân (EX-17). `NFR-02`.
> Liên quan: [UC-05](../01_DAT_LICH_VA_TIEP_DON/UC-05_PHAN_CONG_BAC_SI.md) (phân công lại sau khi khóa), [UC-P04](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P04_THONG_BAO.md) (`USER_STATUS_CHANGED`), [UC-P05](../06_PHU_TRO_KHACH_HANG_THU_CUNG/UC-P05_HO_SO_KHACH_HANG.md) (mẫu mật khẩu tạm dùng lại ở đây).

## 1. Màn hình và file

- URL `/admin/users` ([App.js:95](../../../fe/src/App.js#L95)), file **[pages/Admin/UsersPage.js](../../../fe/src/pages/Admin/UsersPage.js)** (259 dòng, 1 trang + 6 hộp thoại).
- Hằng số vai trò: [constants/accessPolicy.js](../../../fe/src/constants/accessPolicy.js) — `ACCOUNT_STATUSES` (dòng 11), `STAFF_ROLES` (dòng 17: Bác sĩ, Lễ tân, KTV XN, KTV CĐHA), `ROOM_ROLES` (dòng 19: Bác sĩ, KTV XN, KTV CĐHA — các vai trò **có phòng cố định**).

API ([endpoints.js:24-44](../../../fe/src/api/endpoints.js#L24-L44)):

| Hàm | HTTP | Dùng ở |
|---|---|---|
| `staffApi.list({ role, status, keyword, page, size })` | `GET /api/v1/staff` | danh sách |
| `staffApi.create(body)` | `POST /api/v1/staff` | `CreateDialog` (tài khoản + nhân sự + chuyên môn trong **một** request) |
| `usersApi.updateProfile(id, body)` | `PUT /api/v1/users/{id}/profile` | `EditDialog` (hồ sơ cá nhân) |
| `staffApi.update(id, body)` | `PUT /api/v1/staff/{id}` | `EditDialog` (hồ sơ nhân sự: phòng, chức danh, bộ phận) |
| `staffApi.saveVetProfile(id, body)` | `PUT /api/v1/staff/{id}/vet-profile` | `VetProfileDialog` |
| `usersApi.setRoles(id, roleCodes)` | `PUT /api/v1/users/{id}/roles` | `RoleDialog` |
| `usersApi.lock / unlock / deactivate(id)` | `POST /api/v1/users/{id}/lock|unlock|deactivate` | `StatusDialog` |
| `usersApi.resetPassword(id, pw)` | `POST /api/v1/auth/users/{id}/reset-password` | `ResetDialog` |

## 2. Sơ đồ tuần tự (khóa Bác sĩ đang có ca chờ — EX-17)

```mermaid
sequenceDiagram
  actor AD as Admin
  participant UP as UsersPage / StatusDialog
  participant AU as auth-service
  participant CL as clinical-service
  participant NO as notification-service
  participant LT as Lễ tân (QueuePage)
  AD->>UP: dòng bs_an → "Khóa"
  UP->>UP: StatusDialog status=LOCKED (câu cảnh báo sức chứa)
  AD->>UP: "Xác nhận"
  UP->>AU: POST /api/v1/users/{id}/lock
  Note over AU: status=LOCKED, thu hồi mọi Refresh Token, outbox UserStatusChangedEvent (cùng giao dịch)
  AU-->>UP: OK → done(): đóng, thông báo, list.refresh()
  AU-->>CL: user.status_changed
  Note over CL: ca WAITING của bs_an: gỡ doctor_id, phiếu sang hàng UNASSIGNED (giữ số, giữ thứ tự)
  AU-->>NO: user.status_changed → kênh vai trò Lễ tân
  NO-->>LT: USER_STATUS_CHANGED (toast) → useNotificationEvents → board.refresh()
```

## 3. Đi từng bước

### 3.1. Danh sách — `UsersPage`

[UsersPage.js:204-259](../../../fe/src/pages/Admin/UsersPage.js#L204-L259)
```js
const list = useAsync(() => staffApi.list({ role, status, keyword: search.trim() || undefined, page, size: 15 }), [role, status, search, page]);
const done = (text) => { setDialog(null); setNotice({ type: 'success', text }); list.refresh(); };
const reset = (setter) => (event) => { setter(event.target.value); setPage(0); };
```
- **3 bộ lọc**: ô tìm (tên, SĐT, tên đăng nhập, mã NV, phòng), vai trò, trạng thái. Đổi lọc → về trang 0 (`reset` là hàm "bậc cao": nhận `setter`, trả về hàm xử lý sự kiện).
- `done` dùng chung cho mọi hộp thoại: đóng + thông báo xanh + tải lại danh sách.
- Cột "Chức danh" hiện **số CCHN** nếu là Bác sĩ, ngược lại hiện bộ phận.

**Nút theo dòng** [dòng 237-247](../../../fe/src/pages/Admin/UsersPage.js#L237-L247):
```js
const self = sameId(row.id, me.id);
```
| Nút | Điều kiện hiện |
|---|---|
| Sửa | luôn |
| Chuyên môn | dòng có vai trò `VETERINARIAN` |
| Vai trò, Đặt lại MK | **không phải chính mình** |
| Khóa | không phải mình, đang `ACTIVE` |
| Kích hoạt | không phải mình, đang `LOCKED` hoặc `INACTIVE` |
| Ngừng | không phải mình, chưa `INACTIVE` |

Ẩn nút với chính mình để Admin không **tự khóa mình / tự bỏ vai trò Admin** (mất quyền quản trị). Backend vẫn chặn lần nữa: `AUTH_1114`. `sameId` so sánh id dạng chuỗi an toàn (id có thể là chuỗi hoặc số tùy nguồn).

### 3.2. Các hàm nhỏ dùng chung trong file

- `PASSWORD_RULE` [dòng 17](../../../fe/src/pages/Admin/UsersPage.js#L17): 8–72 ký tự, có chữ và số (backend còn kiểm tra theo **byte**).
- `ASSIGNABLE_ROLES = ['ADMIN', ...STAFF_ROLES]` [dòng 19](../../../fe/src/pages/Admin/UsersPage.js#L19): không có `PET_OWNER` (chủ nuôi do Lễ tân tạo hoặc tự đăng ký).
- `flatErrors` [dòng 23](../../../fe/src/pages/Admin/UsersPage.js#L23): lỗi trường lồng của backend có tên `vetProfile.licenseNumber`; ô nhập chỉ biết `licenseNumber` → lấy phần sau dấu chấm cuối (`split('.').pop()`).
- `roleLabels` [dòng 25](../../../fe/src/pages/Admin/UsersPage.js#L25): `['VETERINARIAN','ADMIN']` → "Bác sĩ thú y, Quản trị viên".
- `RolePicker` [dòng 28-33](../../../fe/src/pages/Admin/UsersPage.js#L28-L33): nhóm checkbox; `toggle` thêm / bỏ mã khỏi mảng (không sửa mảng cũ, tạo mảng mới → React thấy thay đổi).
- `VetFields` [dòng 36-47](../../../fe/src/pages/Admin/UsersPage.js#L36-L47): 8 ô hồ sơ chuyên môn; dùng chung cho tạo mới và `VetProfileDialog`.
- `vetFormOf` [dòng 49](../../../fe/src/pages/Admin/UsersPage.js#L49): đổi hồ sơ backend (có `null`) thành form (chuỗi rỗng). `vetBodyOf` [dòng 50-54](../../../fe/src/pages/Admin/UsersPage.js#L50-L54): chiều ngược lại — rỗng → `null`, năm → `Number`.
- `validateVet` [dòng 56-64](../../../fe/src/pages/Admin/UsersPage.js#L56-L64): bắt buộc số CCHN, cơ quan cấp, ngày cấp, học vị; ngày hết hạn (nếu có) phải **sau** ngày cấp (so chuỗi `YYYY-MM-DD` được vì cùng định dạng).

### 3.3. Thêm nhân sự — `CreateDialog`

[UsersPage.js:66-108](../../../fe/src/pages/Admin/UsersPage.js#L66-L108)
```js
const [roles, setRoles] = useState(['VETERINARIAN']);      // mặc định Bác sĩ (trường hợp hay gặp nhất)
const isVet = roles.includes('VETERINARIAN');
const needsRoom = roles.some((code) => ROOM_ROLES.includes(code));
```
- **Form thay đổi theo vai trò được tích**: có Bác sĩ → hiện phần "Hồ sơ chuyên môn thú y"; có vai trò cần phòng → hiện ô "Số phòng làm việc *". Đây là **giá trị suy ra** (tính lại mỗi lần render), không lưu state riêng → không bao giờ lệch với `roles`.
- Kiểm tra [dòng 77-85](../../../fe/src/pages/Admin/UsersPage.js#L77-L85): ít nhất một vai trò, họ tên, SĐT 10 số, mật khẩu theo `PASSWORD_RULE`, số phòng nếu cần, hồ sơ chuyên môn nếu là Bác sĩ (`Object.assign(found, validateVet(vet))` gộp lỗi).
- Body [dòng 86-90](../../../fe/src/pages/Admin/UsersPage.js#L86-L90): `username` rỗng → `null` (backend dùng SĐT làm tên đăng nhập); `roomNumber` chỉ gửi khi cần; `vetProfile` chỉ gửi khi là Bác sĩ. **Một request duy nhất** → backend tạo `users`, `user_roles`, `user_profiles`, `staff_profiles`, `veterinarian_profiles` trong **một giao dịch** (không có tình trạng tạo tài khoản xong mà thiếu hồ sơ chuyên môn).
- Nút **"Tạo ngẫu nhiên"** [dòng 104](../../../fe/src/pages/Admin/UsersPage.js#L104): điền `temporaryPassword()` (xem UC-P05). Khác UC-P05: ở đây mật khẩu nằm sẵn trong ô nhập nên Admin tự chép trước khi bấm tạo; hộp thoại đóng sau khi tạo.
- Thông báo thành công kèm **mã nhân viên** do backend sinh: "Đã tạo nhân sự … (NV…)" [dòng 252](../../../fe/src/pages/Admin/UsersPage.js#L252).

### 3.4. Sửa nhân sự — `EditDialog`

[UsersPage.js:110-143](../../../fe/src/pages/Admin/UsersPage.js#L110-L143)
```js
await usersApi.updateProfile(user.id, { fullName, phoneNumber, email, address });
const saved = await staffApi.update(user.id, { roomNumber: needsRoom ? form.roomNumber.trim() : '', positionTitle, department });
```
- **Hai request nối tiếp** vì backend tách hai tài nguyên: hồ sơ cá nhân (`user_profiles`) và hồ sơ nhân sự (`staff_profiles`) (docs v4.0 Task 2.4).
- Hệ quả cần biết: nếu request 1 thành công mà request 2 lỗi (ví dụ **trùng số phòng** `AUTH_1113`), họ tên / SĐT **đã được lưu**, chỉ phần phòng chưa. Hộp thoại vẫn mở với lỗi; sửa số phòng rồi bấm lại là xong (request 1 gửi lại cùng dữ liệu, vô hại).
- `roomNumber: ''` khi không cần phòng (chuỗi rỗng = xóa số phòng, cùng quy ước "null giữ nguyên, rỗng là xóa").
- Chức danh bắt buộc khi sửa (lúc tạo thì để trống được: backend lấy theo vai trò chính).

### 3.5. Hồ sơ chuyên môn — `VetProfileDialog`
[UsersPage.js:145-158](../../../fe/src/pages/Admin/UsersPage.js#L145-L158): `vetFormOf(user.vetProfile)` → `VetFields` → `validateVet` → `staffApi.saveVetProfile`. Trùng số CCHN với người khác → backend `SYS_1001` "Số chứng chỉ hành nghề đã được dùng cho nhân sự khác".

### 3.6. Vai trò — `RoleDialog`

[UsersPage.js:160-173](../../../fe/src/pages/Admin/UsersPage.js#L160-L173)
```js
const same = roles.length === (user.roles || []).length && roles.every((code) => (user.roles || []).includes(code));
```
- `same`: so sánh **tập hợp** (không quan tâm thứ tự) → chưa đổi gì thì báo "Danh sách vai trò chưa thay đổi." thay vì gửi request vô ích (vì đổi vai trò **đăng xuất mọi phiên** của người đó).
- Câu giải thích trong hộp thoại nêu đủ hệ quả backend: thu hồi phiên, xóa số phòng nếu không còn vai trò có phòng, thêm Bác sĩ cần có hồ sơ chuyên môn (`AUTH_1108` nếu thiếu — khi đó mở "Chuyên môn" lưu hồ sơ trước, rồi mới gán vai trò). Ngược lại thì nút "Chuyên môn" chỉ hiện với dòng đã có vai trò Bác sĩ — tức là thứ tự đúng là: tạo nhân sự **có tích Bác sĩ ngay từ đầu** (hồ sơ chuyên môn nhập cùng lúc).

### 3.7. Trạng thái tài khoản — `StatusDialog`

[UsersPage.js:175-188](../../../fe/src/pages/Admin/UsersPage.js#L175-L188)
```js
const STATUS_ACTIONS = { LOCKED: usersApi.lock, ACTIVE: usersApi.unlock, INACTIVE: usersApi.deactivate };
…onSubmit={async () => { await STATUS_ACTIONS[status](user.id); onSaved(…); }}
```
- **Bảng tra hàm** thay cho `if/else`: trạng thái đích → hàm API. Một hộp thoại cho cả ba thao tác.
- Câu cảnh báo theo trạng thái: khóa → "mọi phiên bị thu hồi, Bác sĩ bị khóa làm **giảm sức chứa đặt lịch** ngay" (sức chứa = số Bác sĩ `ACTIVE` × 2, UC-01); ngừng → "xóa mềm, dữ liệu và lịch sử khám vẫn giữ, có thể kích hoạt lại".
- `danger` (nút đỏ) cho khóa / ngừng.
- **EX-17** (backend, sơ đồ ở mục 2): ca `WAITING` của Bác sĩ bị khóa chuyển sang "chờ phân công", ca `IN_PROGRESS` không bị ngắt. FE của Lễ tân tự làm mới nhờ `USER_STATUS_CHANGED` ([Reception/QueuePage.js:75](../../../fe/src/pages/Reception/QueuePage.js#L75)).

### 3.8. Đặt lại mật khẩu — `ResetDialog`
[UsersPage.js:190-202](../../../fe/src/pages/Admin/UsersPage.js#L190-L202): giống hệt `ResetPasswordDialog` của Lễ tân (UC-P05 mục 3.5) — mật khẩu sinh một lần bằng `useState(temporaryPassword)`, `Modal` + `useAction` để giữ hộp thoại sau khi thành công. Khác: Admin đặt lại được cho **mọi** tài khoản (trừ chính mình — nút bị ẩn).

## 4. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| SĐT đã dùng | `AUTH_1102` | lỗi trong hộp thoại |
| Tên đăng nhập trùng | `AUTH_1109` | lỗi trong hộp thoại |
| Gán vai trò Bác sĩ khi chưa có hồ sơ chuyên môn | `AUTH_1108` | lỗi trong `RoleDialog` |
| Số phòng đã gán cho người khác | `AUTH_1113` (409) | lỗi dưới ô "Số phòng" |
| Số CCHN trùng | `SYS_1001` + thông điệp | lỗi trong hộp thoại |
| Tự khóa / đổi vai trò chính mình | `AUTH_1114` | không xảy ra qua giao diện (nút ẩn) |
| Thiếu trường / sai định dạng | FE | lỗi đỏ dưới ô |

## 5. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `flatErrors` | [23](../../../fe/src/pages/Admin/UsersPage.js#L23) | Lỗi trường lồng → tên ô |
| `RolePicker` | [28](../../../fe/src/pages/Admin/UsersPage.js#L28) | Chọn nhiều vai trò |
| `VetFields` / `vetFormOf` / `vetBodyOf` / `validateVet` | [36](../../../fe/src/pages/Admin/UsersPage.js#L36) / [49](../../../fe/src/pages/Admin/UsersPage.js#L49) / [50](../../../fe/src/pages/Admin/UsersPage.js#L50) / [56](../../../fe/src/pages/Admin/UsersPage.js#L56) | Hồ sơ chuyên môn |
| `CreateDialog` | [66](../../../fe/src/pages/Admin/UsersPage.js#L66) | Tạo nhân sự (1 request) |
| `EditDialog` | [110](../../../fe/src/pages/Admin/UsersPage.js#L110) | Sửa (2 request) |
| `VetProfileDialog` | [145](../../../fe/src/pages/Admin/UsersPage.js#L145) | Lưu hồ sơ chuyên môn |
| `RoleDialog` | [160](../../../fe/src/pages/Admin/UsersPage.js#L160) | Đổi vai trò |
| `STATUS_ACTIONS` + `StatusDialog` | [175](../../../fe/src/pages/Admin/UsersPage.js#L175) | Khóa / mở / ngừng |
| `ResetDialog` | [190](../../../fe/src/pages/Admin/UsersPage.js#L190) | Mật khẩu tạm |
| `UsersPage` | [204](../../../fe/src/pages/Admin/UsersPage.js#L204) | Danh sách + lọc + nút theo dòng |

## 6. Thử tận tay

1. `admin` → **Tài khoản & nhân sự** → lọc vai trò "Bác sĩ thú y" → thấy bs_tien (P101), bs_an (P102), bs_mai (P103). Dòng của chính `admin` không có nút Khóa / Vai trò.
2. **+ Thêm nhân sự** → bỏ tích Bác sĩ, tích Lễ tân → ô số phòng và phần chuyên môn biến mất. Tích lại KTV XN → ô số phòng hiện lại.
3. Tạo Bác sĩ mới với phòng `P101` → `AUTH_1113`. Đổi `P104` → tạo được, thông báo có mã NV.
4. Lễ tân gán một ca chờ cho `bs_an` (UC-05). Admin **Khóa** bs_an → màn Lễ tân hiện toast, ca chuyển về "chờ phân công" với số phiếu giữ nguyên.
5. **Vai trò** → không đổi gì bấm Lưu → "Danh sách vai trò chưa thay đổi."

## 7. Tự kiểm tra

1. Vì sao `isVet`, `needsRoom` không cần `useState`?
2. `EditDialog` gọi hai API. Nếu API thứ hai lỗi thì dữ liệu đang ở trạng thái nào?
3. `flatErrors` giải quyết vấn đề gì?
4. `STATUS_ACTIONS` thay thế đoạn code nào? Lợi ích?
5. Khóa một Bác sĩ ảnh hưởng tới đặt lịch (UC-01) và hàng đợi (UC-05) như thế nào?
