# UC-P02. Cập nhật hồ sơ và đổi mật khẩu cá nhân (Người dùng đã đăng nhập)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P02](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · NFR-01. Đọc [UC-P01](UC-P01_DANG_KY_DANG_NHAP.md) trước (`AuthContext`, `session.js`).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/portal/profile` |
| Route | [App.js:59](../../../fe/src/App.js#L59): `<RequireAuth>` (**mọi vai trò**, không chỉ chủ nuôi) |
| File | [pages/Customer/ProfilePage.js](../../../fe/src/pages/Customer/ProfilePage.js) (78 dòng): `ProfileForm`, `PasswordForm`, `ProfilePage` |
| Vào từ | menu tài khoản Portal; với nhân viên: bấm tên / ảnh đại diện trên thanh trên ([StaffLayout.js:42](../../../fe/src/layouts/StaffLayout.js#L42)) |
| API | `authApi.updateMe` (`PUT /auth/me`), `authApi.changePassword` (`POST /auth/change-password`) — [endpoints.js:16-17](../../../fe/src/api/endpoints.js#L16-L17) |

Trang dùng `CustomerLayout` cho mọi vai trò (một trang tài khoản chung). Hai form **độc lập**, mỗi form một `useAction` (thông báo, trạng thái bận riêng).

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant PF as ProfileForm
  participant AC as AuthContext.updateProfile
  participant GW as Gateway → auth-service
  participant MQ as RabbitMQ
  U->>PF: sửa họ tên / SĐT / email / địa chỉ → "Lưu thay đổi"
  PF->>PF: kiểm họ tên, SĐT 10 số
  PF->>AC: updateProfile({...})
  AC->>GW: PUT /api/v1/auth/me
  Note over GW: lưu user_profiles + outbox UserProfileUpdatedEvent (cùng giao dịch)
  GW-->>AC: user mới
  AC->>AC: patchSession({user}) + setUser → tên trên thanh trên đổi ngay
  GW-)MQ: user.profile_updated → appointment / clinical / reporting / notification cập nhật bản chụp tên, SĐT
  U->>PF: PasswordForm: mật khẩu cũ + mới + nhập lại → "Đổi mật khẩu"
  PF->>GW: POST /api/v1/auth/change-password {currentPassword, newPassword}
  Note over GW: AUTH_1111 nếu sai mật khẩu cũ; thành công → thu hồi mọi refresh token khác
```

## 3. Đi từng bước

### 3.1. Cập nhật hồ sơ — `ProfileForm`

[ProfilePage.js:13-41](../../../fe/src/pages/Customer/ProfilePage.js#L13-L41)

```js
const { user, updateProfile } = useAuth();
const [form, setForm] = useState({ fullName: user.fullName || '', phoneNumber: user.phoneNumber || '', email: user.email || '', address: user.address || '' });
…
if (!form.fullName.trim()) found.fullName = 'Nhập họ tên.';
if (!/^0\d{9}$/.test(form.phoneNumber.trim())) found.phoneNumber = 'Số điện thoại gồm đúng 10 số, bắt đầu bằng 0.';
…
const saved = await action.run(() => updateProfile({ fullName: …trim(), phoneNumber: …trim(), email: blankToNull(form.email), address: blankToNull(form.address) })
                      .catch((problem) => { setErrors(mapFieldErrors(problem)); throw problem; }), 'Đã cập nhật thông tin cá nhân.');
if (saved) setErrors({});
```
Giải thích:
1. Form khởi tạo từ `user` trong `AuthContext` (đã có sẵn, không cần gọi API để đọc).
2. Kiểm ở FE: họ tên bắt buộc; SĐT đúng 10 số bắt đầu bằng 0 (`/^0\d{9}$/`). Email / địa chỉ để trống → `null`.
3. Gọi **`updateProfile` của context** chứ không gọi thẳng `authApi.updateMe`. Lý do: `updateProfile` ([AuthContext.js:43-48](../../../fe/src/contexts/AuthContext.js#L43-L48)) còn **cập nhật phiên** (`patchSession({ user: fresh })`) và `setUser` → tên trên thanh trên, menu tài khoản, chữ cái đầu ảnh đại diện **đổi ngay**, F5 vẫn đúng.
4. Mẫu `.catch(… setErrors(mapFieldErrors(problem)); throw problem;)`: lỗi theo trường (`SYS_1001`) hiện dưới đúng ô; vẫn ném lại để `useAction` hiện thông báo chung.
5. Phụ đề panel ([dòng 29](../../../fe/src/pages/Customer/ProfilePage.js#L29)) hiện **vai trò** (`ROLES[user.role].label`) và **số phòng** nếu là nhân viên có phòng.
6. **Chủ nuôi đổi SĐT không đổi tên đăng nhập** (gợi ý dưới ô, [dòng 34](../../../fe/src/pages/Customer/ProfilePage.js#L34)): vẫn đăng nhập bằng SĐT cũ.
7. **Đồng bộ bản chụp** (đặc tả: "tự động đồng bộ sang lịch hẹn, hồ sơ thú cưng, báo cáo"): hoàn toàn ở backend qua sự kiện `user.profile_updated`. Các danh sách lịch hẹn / thú cưng dùng **cột snapshot** (tên, SĐT chủ nuôi), nên chúng đổi sau vài trăm ms. FE không làm gì thêm.

### 3.2. Đổi mật khẩu — `PasswordForm`

[ProfilePage.js:43-70](../../../fe/src/pages/Customer/ProfilePage.js#L43-L70)

```js
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;                 // dòng 11, giống trang Đăng ký
if (!form.currentPassword) found.currentPassword = 'Nhập mật khẩu hiện tại.';
if (!PASSWORD_RULE.test(form.newPassword)) found.newPassword = 'Mật khẩu mới 8–72 ký tự, có cả chữ và số.';
if (form.confirm !== form.newPassword) found.confirm = 'Mật khẩu nhập lại chưa khớp.';
…
const done = await action.run(() => authApi.changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword }),
                              'Đã đổi mật khẩu. Các phiên đăng nhập khác sẽ phải đăng nhập lại.');
if (done) setForm({ currentPassword: '', newPassword: '', confirm: '' });
```
- **Yêu cầu mật khẩu cũ** (đặc tả): backend kiểm, sai → `AUTH_1111` "Mật khẩu hiện tại không chính xác".
- Ô "Nhập lại" chỉ kiểm ở FE, **không gửi** lên máy chủ.
- `autoComplete="current-password"` / `"new-password"` giúp trình quản lý mật khẩu của trình duyệt điền đúng ô và gợi ý mật khẩu mạnh.
- Thành công → **xóa trắng** cả 3 ô (không để mật khẩu nằm trong state). Backend thu hồi refresh token của các phiên khác → thiết bị khác bị đăng xuất khi token 30 phút hết hạn.

## 4. Ngoại lệ

| Tình huống | Mã | FE hiển thị |
|---|---|---|
| Họ tên trống / SĐT sai dạng | FE | dưới ô tương ứng |
| SĐT đã thuộc tài khoản khác | `AUTH_1102` | thông báo đỏ (và dưới ô nếu backend gửi theo trường) |
| Email sai dạng | `SYS_1001` | dưới ô Email (`mapFieldErrors`) |
| Sai mật khẩu hiện tại | `AUTH_1111` | thông báo đỏ của `PasswordForm` |
| Mật khẩu mới yếu / không khớp | FE | dưới ô |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `PASSWORD_RULE` | [ProfilePage.js:11](../../../fe/src/pages/Customer/ProfilePage.js#L11) | Quy tắc mật khẩu |
| `ProfileForm` | [ProfilePage.js:13](../../../fe/src/pages/Customer/ProfilePage.js#L13) | Sửa thông tin liên hệ |
| `PasswordForm` | [ProfilePage.js:43](../../../fe/src/pages/Customer/ProfilePage.js#L43) | Đổi mật khẩu |
| `updateProfile` | [AuthContext.js:43](../../../fe/src/contexts/AuthContext.js#L43) | Gọi API + cập nhật phiên và `user` |

## 6. Thử tận tay

1. `khach_lan` → **Thông tin cá nhân** → đổi họ tên → Lưu: tên trên thanh trên đổi ngay.
2. `letan_hoa` → Lịch hẹn: các lịch của `khach_lan` hiện tên mới (sau ~1 giây, qua sự kiện).
3. Đổi SĐT thành SĐT của `khach_nam` → `AUTH_1102`.
4. Đổi mật khẩu với mật khẩu cũ sai → `AUTH_1111`; đúng → 3 ô xóa trắng, đăng xuất rồi đăng nhập bằng mật khẩu mới.

## 7. Tự kiểm tra

1. Vì sao `ProfileForm` gọi `updateProfile` của `AuthContext` thay vì `authApi.updateMe` trực tiếp?
2. Đổi họ tên thì lịch hẹn cũ có hiện tên mới không? Cơ chế nào làm việc đó?
3. Ô "Nhập lại mật khẩu mới" có được gửi lên máy chủ không?
4. Nhân viên (Bác sĩ, Lễ tân) có vào được trang này không? Nhờ route guard nào?
