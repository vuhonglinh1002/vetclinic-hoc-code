# UC-P05. Quản lý hồ sơ khách hàng tại quầy (Lễ tân, Admin khi cấp lại mật khẩu)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P05](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Tìm khách theo họ tên / SĐT, tạo tài khoản + hồ sơ Chủ thú cưng cho khách lần đầu, sửa thông tin liên hệ, cấp lại mật khẩu khi khách quên. SĐT phải duy nhất, thay đổi được đồng bộ sang các phân hệ khác. `NFR-02`.
> Liên quan: [UC-P01](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P01_DANG_KY_DANG_NHAP.md) (khách tự đăng ký), [UC-P02](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P02_HO_SO_VA_DOI_MAT_KHAU.md) (khách tự sửa hồ sơ), [UC-P06](UC-P06_QUAN_LY_THU_CUNG.md) (thêm thú cưng ngay trên hồ sơ khách), [UC-02](../01_DAT_LICH_VA_TIEP_DON/UC-02_DAT_LICH_HO_KHACH.md) / [UC-04](../01_DAT_LICH_VA_TIEP_DON/UC-04_TIEP_NHAN_TAI_QUAY.md) (dùng hồ sơ khách để đặt lịch / tiếp nhận).

## 1. Màn hình và file

| URL | File | Nội dung |
|---|---|---|
| `/reception/customers` ([App.js:73](../../../fe/src/App.js#L73)) | [pages/Reception/CustomersPage.js](../../../fe/src/pages/Reception/CustomersPage.js) | Tìm + danh sách + nút "Thêm khách hàng" |
| `/reception/customers/:customerId` ([App.js:74](../../../fe/src/App.js#L74)) | [pages/Reception/CustomerDetailPage.js](../../../fe/src/pages/Reception/CustomerDetailPage.js) | Thông tin liên hệ, danh sách thú cưng, Sửa, Đặt lại mật khẩu |
| (hộp thoại dùng chung) | [components/shared/CustomerFormDialog.js](../../../fe/src/components/shared/CustomerFormDialog.js) | Tạo mới / sửa khách; hiện mật khẩu tạm **một lần** |
| (hàm tiện ích) | [api/normalize.js:10-15](../../../fe/src/api/normalize.js#L10-L15) | `temporaryPassword()` sinh mật khẩu tạm |

API ([endpoints.js:24-34](../../../fe/src/api/endpoints.js#L24-L34), `AUTH = /api/v1/auth`, `USERS = /api/v1/users`):

| Hàm | HTTP | Quyền (backend) |
|---|---|---|
| `usersApi.list({ role, keyword, page, size })` | `GET /api/v1/auth/users` | ADMIN, RECEPTIONIST (Lễ tân bị **ép** lọc `PET_OWNER`) |
| `usersApi.get(id)` | `GET /api/v1/auth/users/{id}` | nhân viên |
| `usersApi.create(body)` | `POST /api/v1/auth/users` | ADMIN, RECEPTIONIST — chỉ tạo **khách hàng**; nhân sự tạo ở `/staff` (UC-P07) |
| `usersApi.updateProfile(id, body)` | `PUT /api/v1/users/{id}/profile` | Admin sửa mọi tài khoản, Lễ tân chỉ sửa khách |
| `usersApi.resetPassword(id, newPassword)` | `POST /api/v1/auth/users/{id}/reset-password` | Admin mọi tài khoản, Lễ tân chỉ chủ nuôi |
| `petsApi.list({ ownerId, size: 100 })` | `GET /api/v1/pets` | thú cưng của khách này |

## 2. Sơ đồ tuần tự (tạo khách mới)

```mermaid
sequenceDiagram
  actor LT as Lễ tân
  participant CP as CustomersPage
  participant CF as CustomerFormDialog
  participant GW as Gateway → auth-service
  LT->>CP: gõ "0912…" vào ô tìm
  CP->>GW: (sau 350 ms) GET /auth/users?role=PET_OWNER&keyword=0912…&page=0&size=15
  GW-->>CP: không có → "Không tìm thấy khách hàng nào."
  LT->>CP: "+ Thêm khách hàng"
  CP->>CF: mở (không có customer → chế độ tạo)
  LT->>CF: nhập họ tên, SĐT, email, địa chỉ → "Tạo tài khoản"
  CF->>CF: kiểm tra (tên bắt buộc, SĐT ^0\d{9}$), sinh temporaryPassword()
  CF->>GW: POST /auth/users {fullName, phoneNumber, email, address, password, roleCode: PET_OWNER}
  Note over GW: SĐT duy nhất (AUTH_1102), username = SĐT, BCrypt mật khẩu
  GW-->>CF: UserResponse
  CF->>CF: keepOpen = true, setIssued → đổi sang Modal "Đã tạo tài khoản" hiện username + mật khẩu tạm
  CF->>CP: onSaved → thông báo xanh + list.refresh()
  LT->>CF: đọc mật khẩu cho khách → "Đã ghi lại" → đóng
```

## 3. Đi từng bước

### 3.1. Danh sách và tìm kiếm — `CustomersPage`

[CustomersPage.js:12-41](../../../fe/src/pages/Reception/CustomersPage.js#L12-L41)
```js
const search = useDebounced(keyword);
const list = useAsync(() => usersApi.list({ role: 'PET_OWNER', keyword: search.trim() || undefined, page, size: 15 }), [search, page]);
```
- `useDebounced` (350 ms): gõ "0912345678" không bắn 10 request, chỉ bắn 1 khi ngừng gõ.
- `keyword` **một ô cho cả họ tên lẫn SĐT**: backend tìm trên cả hai cột. `|| undefined` để ô trống không gửi `keyword=`.
- Gõ ký tự → `setPage(0)` ([dòng 24](../../../fe/src/pages/Reception/CustomersPage.js#L24)): kết quả tìm mới luôn bắt đầu từ trang 1 (đang ở trang 3 mà kết quả mới chỉ có 1 trang thì sẽ thấy trang trống).
- Gửi `role: 'PET_OWNER'` cho rõ ý; dù FE có quên thì backend cũng **ép** Lễ tân chỉ thấy chủ nuôi (bảo mật nằm ở backend, FE chỉ là giao diện).
- Cột: tên (link sang chi tiết), SĐT + email, địa chỉ, ngày tạo, trạng thái tài khoản (`ACCOUNT_STATUS`: Đang hoạt động / Đã khóa / Ngừng sử dụng).

### 3.2. Hộp thoại tạo / sửa — `CustomerFormDialog`

[CustomerFormDialog.js:13-59](../../../fe/src/components/shared/CustomerFormDialog.js#L13-L59). Một component, hai chế độ: **có `customer` = sửa**, không có = tạo.

**Kiểm tra phía FE** [dòng 22-27](../../../fe/src/components/shared/CustomerFormDialog.js#L22-L27):
```js
if (!form.fullName.trim()) found.fullName = 'Nhập họ tên khách hàng.';
if (!/^0\d{9}$/.test(form.phoneNumber.trim())) found.phoneNumber = 'Số điện thoại gồm đúng 10 số, bắt đầu bằng 0.';
setErrors(found);
if (Object.keys(found).length) throw new Error('Vui lòng kiểm tra lại các trường được đánh dấu.');
```
`throw` để `FormDialog` **không đóng** và hiện câu lỗi chung; còn lỗi từng ô nằm trong `errors` → `Field error=…` hiện chữ đỏ dưới ô.

**Body** [dòng 28](../../../fe/src/components/shared/CustomerFormDialog.js#L28): `blankToNull(email)` — ô email để trống gửi `null` chứ không gửi `""` (backend kiểm tra định dạng email sẽ từ chối chuỗi rỗng).

**Sửa** [dòng 30-32](../../../fe/src/components/shared/CustomerFormDialog.js#L30-L32): `usersApi.updateProfile` → `onSaved(saved)` → `FormDialog` tự đóng. Ở backend, đổi họ tên / SĐT → phát `UserProfileUpdatedEvent` (outbox) → appointment, clinical, reporting cập nhật **cột snapshot** (tên chủ trên lịch hẹn, hồ sơ thú cưng, báo cáo). FE không phải làm gì thêm; chỉ là trên các màn hình kia tên mới hiện **sau vài trăm mili giây** (bất đồng bộ).

**Tạo mới** [dòng 33-39](../../../fe/src/components/shared/CustomerFormDialog.js#L33-L39):
```js
const password = temporaryPassword();
const saved = await usersApi.create({ ...body, password, roleCode: 'PET_OWNER' });
keepOpen.current = true;
setIssued({ user: saved, password });
onSaved(saved, { keepOpen: true });
```
Đây là chỗ **khéo** nhất của file, đọc kỹ:
1. Mật khẩu tạm **sinh ở FE** rồi gửi lên (backend chỉ băm BCrypt, không trả mật khẩu về). Vì vậy FE là nơi duy nhất còn biết mật khẩu gốc → phải hiện ngay cho Lễ tân.
2. Nhưng `FormDialog` có quy tắc: `onSubmit` thành công → **tự gọi `onClose`**. Nếu để vậy, hộp thoại đóng mất và mật khẩu biến mất vĩnh viễn.
3. Giải pháp: truyền cho `FormDialog` một `onClose` giả là `closeForm` ([dòng 19](../../../fe/src/components/shared/CustomerFormDialog.js#L19)):
   ```js
   const keepOpen = useRef(false);
   const closeForm = () => { if (!keepOpen.current) onClose(); };
   ```
   Sau khi tạo thành công, `keepOpen.current = true` → `FormDialog` gọi `closeForm` nhưng **không có gì xảy ra**.
4. `setIssued(...)` làm component render lại và **trả về một Modal khác** ([dòng 43-49](../../../fe/src/components/shared/CustomerFormDialog.js#L43-L49)): hiện tên đăng nhập (= SĐT) và mật khẩu tạm, chỉ có nút "Đã ghi lại" gọi `onClose` **thật**.
5. Dùng `useRef` chứ không `useState` cho `keepOpen` vì cần giá trị **đổi ngay lập tức** trong cùng lượt xử lý (state chỉ đổi ở lần render sau, lúc đó `FormDialog` đã gọi `closeForm` rồi).

**Lỗi backend** [dòng 40](../../../fe/src/components/shared/CustomerFormDialog.js#L40): `setErrors(mapFieldErrors(problem)); throw problem;` — lỗi kiểm tra từng trường của backend (`SYS_1001` có `fieldErrors`) hiện đúng dưới ô; rồi ném tiếp để hộp thoại giữ mở + hiện thông báo chung (ví dụ `AUTH_1102` "Số điện thoại đã được đăng ký").

### 3.3. `temporaryPassword()` — sinh mật khẩu tạm

[normalize.js:10-15](../../../fe/src/api/normalize.js#L10-L15)
```js
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const bytes = new Uint32Array(8);
window.crypto.getRandomValues(bytes);
return `Pc${Array.from(bytes, (v) => alphabet[v % alphabet.length]).join('')}@${bytes[0] % 90 + 10}`;
```
- `crypto.getRandomValues` (ngẫu nhiên mật mã), **không** dùng `Math.random` (đoán được).
- Bảng chữ **bỏ ký tự dễ nhầm** khi đọc cho khách: `I`, `L`, `O`, `i`, `l`, `o`, `0`, `1`.
- Kết quả dạng `Pc` + 8 ký tự + `@` + 2 chữ số = 13 ký tự, luôn có chữ hoa, chữ thường, số, ký hiệu → qua quy tắc mật khẩu 8–72 ký tự của backend.

### 3.4. Chi tiết khách — `CustomerDetailPage`

[CustomerDetailPage.js:31-63](../../../fe/src/pages/Reception/CustomerDetailPage.js#L31-L63)
```js
const customer = useAsync(() => usersApi.get(customerId), [customerId]);
const pets = useAsync(() => petsApi.list({ ownerId: customerId, size: 100 }), [customerId]);
const [dialog, setDialog] = useState(null);   // { type: 'edit' | 'reset' | 'pet', pet? }
```
- **Hai request song song**: thông tin khách (auth-service) và thú cưng (clinical-service). Hai `AsyncView` riêng → clinical lỗi thì phần thú cưng báo lỗi, phần liên hệ vẫn hiện.
- Header: "Tên đăng nhập: {username}" — để Lễ tân nhắc khách khi khách quên tên đăng nhập.
- Nút trên dòng thú cưng: "Sửa" (mở `PetFormDialog` với `pet`), "Bệnh án" → `/reception/history?petId=…` (UC-13).
- "+ Thêm thú cưng" mở `PetFormDialog` **không có `pet` nhưng có `ownerId={c.id}`** ([dòng 59](../../../fe/src/pages/Reception/CustomerDetailPage.js#L59)) → thú cưng gắn đúng chủ. Đó là lý do trang thú cưng của Lễ tân không có nút "Thêm": phải thêm từ hồ sơ chủ (xem UC-P06).
- Sửa khách xong → `customer.refresh()` (tải lại phần liên hệ, không tải lại thú cưng).

### 3.5. Đặt lại mật khẩu — `ResetPasswordDialog`

[CustomerDetailPage.js:15-29](../../../fe/src/pages/Reception/CustomerDetailPage.js#L15-L29)
```js
const [password] = useState(temporaryPassword);        // truyền HÀM: chỉ sinh một lần khi mount
const [done, setDone] = useState(false);
const action = useAction();
const apply = async () => { if (await action.run(() => usersApi.resetPassword(customer.id, password))) setDone(true); };
```
- `useState(temporaryPassword)` (không có `()`): React gọi hàm **một lần** lúc khởi tạo. Viết `useState(temporaryPassword())` thì mỗi lần render đều sinh mật khẩu mới (dù bỏ đi), phí và dễ gây nhầm.
- Mật khẩu hiện **trước** khi bấm, trong ô `readOnly`; `onFocus` tự bôi đen để copy nhanh.
- Dùng `Modal` + `useAction` thay vì `FormDialog`: sau khi thành công phải **giữ hộp thoại** (đổi sang thông báo "Đã đặt mật khẩu tạm. Mọi phiên đăng nhập cũ của khách đã bị đăng xuất.") để Lễ tân còn đọc mật khẩu. Nút đổi từ "Hủy" sang "Đóng".
- Backend thu hồi **mọi Refresh Token** của khách khi đặt lại → mọi thiết bị đang đăng nhập bị đăng xuất ở lần làm mới phiên kế tiếp.

## 4. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| Thiếu họ tên / SĐT sai định dạng | FE | lỗi đỏ dưới ô + "Vui lòng kiểm tra lại…" |
| SĐT đã có tài khoản | `AUTH_1102` (409) | lỗi trong hộp thoại; tìm lại khách cũ bằng SĐT đó |
| Tên đăng nhập trùng | `AUTH_1109` | lỗi trong hộp thoại |
| Lễ tân sửa / đặt lại mật khẩu tài khoản nhân viên | `SYS_1003` (403) | lỗi (không xảy ra qua giao diện vì danh sách chỉ có khách) |
| auth-service sập | `SYS_1004` / lỗi mạng | `AsyncView` báo lỗi + nút thử lại |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `CustomersPage` | [CustomersPage.js:12](../../../fe/src/pages/Reception/CustomersPage.js#L12) | Tìm (debounce) + phân trang 15 |
| `CustomerFormDialog` | [CustomerFormDialog.js:13](../../../fe/src/components/shared/CustomerFormDialog.js#L13) | Tạo / sửa khách |
| `closeForm` + `keepOpen` | [CustomerFormDialog.js:18-19](../../../fe/src/components/shared/CustomerFormDialog.js#L18-L19) | Chặn `FormDialog` tự đóng sau khi tạo |
| `submit` | [CustomerFormDialog.js:22](../../../fe/src/components/shared/CustomerFormDialog.js#L22) | Kiểm tra, gọi API, bắt lỗi từng trường |
| `temporaryPassword` | [normalize.js:10](../../../fe/src/api/normalize.js#L10) | Mật khẩu tạm 13 ký tự |
| `CustomerDetailPage` | [CustomerDetailPage.js:31](../../../fe/src/pages/Reception/CustomerDetailPage.js#L31) | Hồ sơ + thú cưng + 3 hộp thoại |
| `ResetPasswordDialog` | [CustomerDetailPage.js:15](../../../fe/src/pages/Reception/CustomerDetailPage.js#L15) | Đặt mật khẩu tạm |

## 6. Thử tận tay

1. `letan_hoa` → **Khách hàng** → gõ `khach` → thấy các khách seed; gõ một SĐT chưa có → trống.
2. **+ Thêm khách hàng** → SĐT `0123` → lỗi đỏ dưới ô. Sửa đúng 10 số → **Tạo tài khoản** → hộp thoại đổi sang "Đã tạo tài khoản" có mật khẩu tạm.
3. Mở cửa sổ ẩn danh, đăng nhập bằng SĐT + mật khẩu tạm → vào Portal được. Đổi mật khẩu ở `/portal/profile` (UC-P02).
4. Tạo lại khách với **cùng SĐT** → `AUTH_1102`.
5. Vào hồ sơ khách → **Đặt lại mật khẩu** → cửa sổ ẩn danh đang đăng nhập sẽ bị đăng xuất khi phiên cần làm mới.
6. Sửa họ tên khách → mở **Lịch hẹn** của Lễ tân: lịch của khách hiện tên mới (sau vài giây, nhờ sự kiện `user.profile_updated`).

## 7. Tự kiểm tra

1. Vì sao mật khẩu tạm được sinh ở FE mà không để backend sinh và trả về?
2. `keepOpen` là `useRef`. Nếu đổi thành `useState` thì lỗi gì xảy ra?
3. `useState(temporaryPassword)` khác `useState(temporaryPassword())` thế nào?
4. Lễ tân có xem được danh sách nhân viên qua `GET /auth/users` không? Ai chặn?
5. Sửa SĐT khách thì các lịch hẹn cũ có cập nhật SĐT không? Theo cơ chế nào?
