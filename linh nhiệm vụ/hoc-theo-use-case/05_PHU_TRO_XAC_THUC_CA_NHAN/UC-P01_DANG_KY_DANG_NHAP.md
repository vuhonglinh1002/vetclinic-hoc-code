# UC-P01. Đăng ký tài khoản và đăng nhập hệ thống (Khách vãng lai, Người dùng)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P01](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) (mục 3, đặc tả rút gọn) · NFR-01 (bảo mật), NFR-02.
> Nền tảng: [00_NEN_TANG_CHUNG.md mục 3.2 và 3.4](../00_NEN_TANG_CHUNG.md#32-clientjs-trái-tim-của-mọi-request) (client.js, session.js). File này đi trọn vòng đời của **phiên đăng nhập**: đăng ký → đăng nhập → gọi API → hết hạn token → làm mới → đăng xuất.

## 1. Màn hình và file

| Mục | File | Ghi chú |
|---|---|---|
| Đăng nhập `/auth/login` | [pages/Auth/LoginPage.js](../../../fe/src/pages/Auth/LoginPage.js) | Route [App.js:56](../../../fe/src/App.js#L56), công khai |
| Đăng ký `/auth/register` | [pages/Auth/RegisterPage.js](../../../fe/src/pages/Auth/RegisterPage.js) | Route [App.js:57](../../../fe/src/App.js#L57), công khai |
| Trạng thái đăng nhập toàn app | [contexts/AuthContext.js](../../../fe/src/contexts/AuthContext.js) | `login`, `register`, `logout`, `updateProfile`, `user` |
| Lưu phiên | [api/session.js](../../../fe/src/api/session.js) | `localStorage` / `sessionStorage`, khóa `vetclinic_session` |
| Gửi request + làm mới token | [api/client.js](../../../fe/src/api/client.js) | `request`, `refreshAccessToken` |
| Chuẩn hóa user | [api/normalize.js](../../../fe/src/api/normalize.js) | `normalizeUser` |
| Chặn trang | [components/auth/RequireAuth.js](../../../fe/src/components/auth/RequireAuth.js), [RequireRole.js](../../../fe/src/components/auth/RequireRole.js) | |
| Trang chủ theo vai trò | [constants/accessPolicy.js](../../../fe/src/constants/accessPolicy.js) | `ROLES[x].home`, `getRoleHome`, `rolesOf` |
| API | [endpoints.js:11-18](../../../fe/src/api/endpoints.js#L11-L18) `authApi` | `login`, `register`, `logout` gửi `auth: false` |

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant LP as LoginPage
  participant AC as AuthContext
  participant SS as session.js (localStorage / sessionStorage)
  participant CL as client.js
  participant GW as Gateway → auth-service
  U->>LP: nhập tên đăng nhập / SĐT + mật khẩu (+ Ghi nhớ)
  LP->>AC: login(identifier, password, remember)
  AC->>GW: POST /api/v1/auth/login (không gắn token)
  GW-->>AC: {accessToken 30', refreshToken 7 ngày, user}
  AC->>SS: setSession(..., remember)
  AC->>AC: setUser(normalizeUser(user))
  AC-->>LP: {success, user}
  LP->>LP: navigate(returnTo hợp lệ hoặc trang chủ vai trò)
  Note over CL,GW: … 30 phút sau, một API bất kỳ …
  CL->>GW: GET … (Authorization: Bearer cũ)
  GW-->>CL: 401 SYS_1002
  CL->>GW: POST /auth/refresh {refreshToken} (MỘT lời gọi dùng chung)
  GW-->>CL: token mới (refresh token cũ bị thu hồi)
  CL->>SS: patchSession(tokens)
  CL->>GW: gửi lại request ban đầu
  U->>AC: "Đăng xuất"
  AC->>SS: clearSession()
  AC->>GW: POST /auth/logout {refreshToken}
```

## 3. Đi từng luồng

### 3.1. Đăng ký — `RegisterPage`

[RegisterPage.js:9-43](../../../fe/src/pages/Auth/RegisterPage.js#L9-L43)

```js
if (password !== confirmation) { setError('Mật khẩu xác nhận chưa khớp.'); return; }
if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(password)) { setError('Mật khẩu dài 8-72 ký tự, gồm ít nhất 1 chữ cái và 1 chữ số.'); return; }
const form = new FormData(event.currentTarget);
const result = await register({
  fullName: form.get('name').trim(),
  phoneNumber: form.get('phone').replace(/\s/g, ''),                    // "0901 234 567" → "0901234567"
  email: form.get('email').trim().toLowerCase() || undefined,          // rỗng → không gửi
}, password);
if (result?.success === false) throw new Error(result.message);
navigate('/portal/profile', { replace: true });
```
Giải thích kỹ:
1. **Hai kiểu đọc form trong cùng một trang**: mật khẩu là ô **có điều khiển** (`useState`, vì cần so sánh với ô xác nhận), còn họ tên / SĐT / email là ô **không điều khiển**, đọc một lần lúc gửi bằng `new FormData(event.currentTarget)` + thuộc tính `name`.
2. **Regex mật khẩu**: `(?=.*[A-Za-z])` (lookahead: có ít nhất một chữ), `(?=.*\d)` (có ít nhất một số), `.{8,72}` (8–72 ký tự). Giới hạn 72 vì BCrypt chỉ dùng 72 byte đầu (backend kiểm theo **byte**, ký tự có dấu chiếm 2–3 byte nên backend có thể vẫn từ chối dù FE cho qua).
3. SĐT: `pattern="0[0-9 ]{9,12}"` trên ô nhập (trình duyệt kiểm), bỏ khoảng trắng trước khi gửi. **Tên đăng nhập của chủ nuôi chính là SĐT**.
4. Ô "Tôi đồng ý với Điều khoản" có `required` → trình duyệt chặn gửi nếu chưa tích.
5. **`register` trong `AuthContext`** ([AuthContext.js:38-41](../../../fe/src/contexts/AuthContext.js#L38-L41)): gọi `POST /auth/register` rồi **tự đăng nhập luôn** bằng SĐT + mật khẩu vừa tạo (`login(profile.phoneNumber, password, true)`). Người dùng không phải gõ lại.
6. `register` có thể **ném lỗi** (đăng ký hỏng, vd. `AUTH_1102` SĐT đã có) hoặc **trả `{success: false}`** (đăng ký được nhưng đăng nhập tự động hỏng) → trang gộp hai trường hợp bằng `throw new Error(result.message)` và một `catch`.
7. Thành công → về `/portal/profile`.

### 3.2. Đăng nhập — `LoginPage` + `AuthContext.login`

**`login` trong context** [AuthContext.js:28-36](../../../fe/src/contexts/AuthContext.js#L28-L36)
```js
const login = useCallback(async (username, password, remember = true) => {
  try {
    const data = await authApi.login(username.trim(), password);
    setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user }, remember);
    const normalized = normalizeUser(data.user);
    setUser(normalized);
    return { success: true, user: normalized };
  } catch (problem) { return failure(problem); }                      // KHÔNG ném: trả { success:false, message }
}, []);
```
- `authApi.login` gửi `auth: false` (không gắn token, không thử refresh khi 401 — sai mật khẩu cũng trả 401).
- **"Ghi nhớ đăng nhập"** → `remember`:

| `remember` | Lưu ở | Đóng tab / trình duyệt |
|---|---|---|
| tích | `localStorage` | còn phiên |
| không tích | `sessionStorage` | mất phiên |

  `setSession` ([session.js:20-26](../../../fe/src/api/session.js#L20-L26)) xóa ở nơi kia trước, nên **chỉ một nơi** giữ phiên tại một thời điểm.
- `normalizeUser` ([normalize.js:3-7](../../../fe/src/api/normalize.js#L3-L7)): `id` luôn là **chuỗi**, `roles` luôn là **mảng** (lùi về `[role]` với dữ liệu cũ), thêm bí danh `phone`, `email`, `roomNumber` không bao giờ `undefined`.

**Chuyển trang sau khi đăng nhập** [LoginPage.js:18-36](../../../fe/src/pages/Auth/LoginPage.js#L18-L36)
```js
const returnTo = location.state?.from;                                  // RequireAuth gửi kèm trang định vào
const areas = { '/admin/': 'ADMIN', '/reception/': 'RECEPTIONIST', '/vet/': 'VETERINARIAN', '/lab/': 'LAB_TECHNICIAN', '/imaging/': 'IMAGING_TECHNICIAN' };
const area = typeof returnTo === 'string' ? Object.keys(areas).find((prefix) => returnTo.startsWith(prefix)) : null;
const allowedReturn = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//')
  && (area ? roles.includes(areas[area]) : returnTo === '/portal/profile' || !returnTo.startsWith('/portal/') || roles.includes('PET_OWNER'));
navigate(allowedReturn ? returnTo : getRoleHome(role), { replace: true });
```
1. `RequireAuth` ([RequireAuth.js:4-13](../../../fe/src/components/auth/RequireAuth.js#L4-L13)) chuyển người chưa đăng nhập về `/auth/login` kèm `state={{ from: location.pathname }}`. Đăng nhập xong thì **quay lại đúng trang định vào**.
2. Chỉ quay lại khi **hợp lệ**: là đường dẫn nội bộ (`/…`, không phải `//evil.com` — chống chuyển hướng ra trang ngoài), và vai trò được vào khu vực đó (Lễ tân không bị đưa vào `/admin/...` rồi gặp trang 403). `/portal/profile` ai cũng vào được.
3. Không hợp lệ → **trang chủ của vai trò** (`getRoleHome`): Admin `/admin/dashboard`, Lễ tân `/reception/queue`, Bác sĩ `/vet/today`, KTV `/lab/queue` · `/imaging/queue`, chủ nuôi `/portal/profile` ([accessPolicy.js:2-9](../../../fe/src/constants/accessPolicy.js#L2-L9)).
4. `replace: true`: nút Back không quay lại trang đăng nhập.
5. Lỗi: `setError(result.message)` hiện dưới ô mật khẩu. Đây là **câu của backend** (`AUTH_1103` "Tên đăng nhập hoặc mật khẩu không chính xác", `AUTH_1112` "Đăng nhập sai quá nhiều lần…", `AUTH_1107` tài khoản bị khóa).

### 3.3. Mở lại trang khi đã có phiên

[AuthContext.js:12-26](../../../fe/src/contexts/AuthContext.js#L12-L26)
```js
const [user, setUser] = useState(() => normalizeUser(getSession()?.user));   // đọc phiên cũ ngay lần vẽ đầu
useEffect(() => {
  const sync = () => setUser(normalizeUser(getSession()?.user));
  window.addEventListener(SESSION_EXPIRED, sync);                           // refresh hỏng → user = null
  window.addEventListener('storage', sync);                                 // đăng nhập / xuất ở TAB KHÁC
  …
}, []);
useEffect(() => {
  if (!getSession()?.accessToken) return;
  authApi.me().then((fresh) => { patchSession({ user: fresh }); setUser(normalizeUser(fresh)); }).catch(() => {});
}, []);
```
- `useState(() => …)` (khởi tạo lười): đọc kho phiên **một lần** khi app mở → F5 không bị đá ra trang đăng nhập.
- Gọi `GET /auth/me` để **xác nhận lại** với máy chủ: tài khoản có thể đã bị khóa / đổi vai trò từ lần trước.
- Sự kiện `storage` của trình duyệt chỉ bắn ở **tab khác** khi `localStorage` đổi → đăng xuất ở tab A thì tab B cũng về trạng thái chưa đăng nhập.

### 3.4. Token hết hạn → làm mới một lần

[client.js:43-64](../../../fe/src/api/client.js#L43-L64), [client.js:81-91](../../../fe/src/api/client.js#L81-L91)
```js
let refreshing = null;                                                    // lời gọi refresh đang chạy (dùng chung)
export function refreshAccessToken() {
  if (!refreshing) {
    refreshing = fetch(`${API_URL}/api/v1/auth/refresh`, { … body: JSON.stringify({ refreshToken: session.refreshToken }) })
      .then(…patchSession({ accessToken, refreshToken })…)
      .catch((problem) => { clearSession(); window.dispatchEvent(new Event(SESSION_EXPIRED)); throw problem; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}
…
let response = await send(path, { …, token: getSession()?.accessToken });
if (response.status === 401 && auth && getSession()?.refreshToken) {
  const token = await refreshAccessToken();
  response = await send(path, { …, token });                              // gửi lại ĐÚNG MỘT lần
}
```
Điểm quan trọng nhất của UC này:
- Access token sống **30 phút**, refresh token **7 ngày**, refresh token **dùng một lần** (Token Rotation: mỗi lần refresh nhận một cặp mới, cái cũ bị thu hồi).
- Trang thường gọi **nhiều API song song** (`Promise.all`). Nếu cả 4 cùng nhận 401 và **mỗi cái tự refresh** bằng cùng một refresh token, backend thấy token bị dùng lại → coi là **bị đánh cắp** → thu hồi mọi phiên của người dùng. Vì vậy `refreshing` giữ **một Promise dùng chung**: request đến sau chỉ **chờ** Promise đang chạy.
- Refresh hỏng (hết 7 ngày, bị khóa…) → `clearSession()` + phát `SESSION_EXPIRED` → `AuthContext.sync` đặt `user = null` → `RequireAuth` đưa về trang đăng nhập (kèm `from`).
- File `client.test.js` có test cho trường hợp nhiều request cùng 401.

### 3.5. Đăng xuất

[AuthContext.js:50-54](../../../fe/src/contexts/AuthContext.js#L50-L54)
```js
const logout = useCallback(async () => {
  const refreshToken = getSession()?.refreshToken;
  clearSession(); setUser(null);                                          // xóa phía FE TRƯỚC
  if (refreshToken) { try { await authApi.logout(refreshToken); } catch { /* đã thu hồi hoặc mất mạng */ } }
}, []);
```
Nút: menu tài khoản Portal ([AccountMenu.js:43](../../../fe/src/components/layout/AccountMenu.js#L43)) và nút trên thanh của nhân viên ([StaffLayout.js:42](../../../fe/src/layouts/StaffLayout.js#L42)) → `logout(); navigate('/auth/login', { replace: true })`.
- Xóa phiên **trước** khi gọi máy chủ → kể cả mất mạng, người dùng vẫn đăng xuất được trên máy này. Máy chủ thu hồi refresh token (không dùng lại được nếu bị lộ).

### 3.6. `useMemo` cho giá trị context
[AuthContext.js:56](../../../fe/src/contexts/AuthContext.js#L56): `value` chỉ tạo lại khi `user` đổi; các hàm bọc `useCallback`. Không có hai thứ này, mỗi lần `AuthProvider` vẽ lại thì **mọi** component dùng `useAuth()` cũng vẽ lại.

## 4. Ngoại lệ

| Tình huống | Mã | FE hiển thị |
|---|---|---|
| Sai tên đăng nhập / mật khẩu | `AUTH_1103` | dưới ô mật khẩu (message backend) |
| Sai 5 lần liên tiếp | `AUTH_1112` (429) | "Đăng nhập sai quá nhiều lần…" — chặn 15 phút |
| Tài khoản bị khóa / ngừng | `AUTH_1107` | "Tài khoản đã bị khóa hoặc ngừng sử dụng…" |
| Đăng ký SĐT đã tồn tại | `AUTH_1102` | dòng đỏ dưới nút "Tạo tài khoản" |
| Mật khẩu yếu / không khớp | FE | dưới ô mật khẩu |
| Refresh token hết hạn / bị thu hồi | `AUTH_1105`, `AUTH_1106` | tự về trang đăng nhập |
| Vào trang sai vai trò | FE (`RequireRole`) | trang "403 – Bạn không có quyền truy cập" + link "Về khu vực của tôi" |
| Quên mật khẩu | – | không có chức năng tự phục vụ (ngoài phạm vi): "Quên mật khẩu? Liên hệ lễ tân để được đặt lại." ([LoginPage.js:55](../../../fe/src/pages/Auth/LoginPage.js#L55)) |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `handleSubmit` (Register) | [RegisterPage.js:17](../../../fe/src/pages/Auth/RegisterPage.js#L17) | Kiểm mật khẩu, đăng ký + tự đăng nhập |
| `handleSubmit` (Login) | [LoginPage.js:18](../../../fe/src/pages/Auth/LoginPage.js#L18) | Đăng nhập, chọn trang quay về |
| `AuthProvider` | [AuthContext.js:11](../../../fe/src/contexts/AuthContext.js#L11) | Giữ `user`, đồng bộ tab / hết phiên |
| `login`, `register`, `updateProfile`, `logout` | [AuthContext.js:28-54](../../../fe/src/contexts/AuthContext.js#L28-L54) | Thao tác phiên |
| `useAuth` | [AuthContext.js:60](../../../fe/src/contexts/AuthContext.js#L60) | Hook đọc context |
| `getSession`, `setSession`, `patchSession`, `clearSession` | [session.js:16-42](../../../fe/src/api/session.js#L16-L42) | Kho phiên |
| `refreshAccessToken` | [client.js:46](../../../fe/src/api/client.js#L46) | Refresh một lần, dùng chung |
| `request` | [client.js:81](../../../fe/src/api/client.js#L81) | Gắn token, 401 → refresh → gửi lại |
| `normalizeUser` | [normalize.js:3](../../../fe/src/api/normalize.js#L3) | Chuẩn hóa user |
| `RequireAuth`, `RequireRole` | [RequireAuth.js](../../../fe/src/components/auth/RequireAuth.js), [RequireRole.js](../../../fe/src/components/auth/RequireRole.js) | Chặn trang |

## 6. Thử tận tay

1. Đăng ký bằng SĐT mới → tự vào `/portal/profile`. Đăng ký lại cùng SĐT → `AUTH_1102`.
2. Vào thẳng `/reception/queue` khi chưa đăng nhập → bị đưa về login; đăng nhập `letan_hoa` → quay lại đúng `/reception/queue`. Làm lại nhưng đăng nhập `khach_lan` → về `/portal/profile` (không vào khu Lễ tân).
3. Đăng nhập **không** tích "Ghi nhớ" → DevTools → Application: phiên ở Session Storage; đóng tab mở lại → phải đăng nhập lại.
4. Sai mật khẩu 5 lần → `AUTH_1112`.
5. Mở 2 tab, đăng xuất ở tab 1 → tab 2 (bấm bất kỳ đâu) về trạng thái chưa đăng nhập.
6. Network: sửa `accessToken` trong Local Storage thành chuỗi sai, F5 → thấy request 401 → **một** `POST /auth/refresh` → request được gửi lại.

## 7. Tự kiểm tra

1. Đăng ký xong vì sao người dùng không phải đăng nhập lại?
2. "Ghi nhớ đăng nhập" khác "không ghi nhớ" ở đâu trong code?
3. Vì sao `refreshAccessToken` phải dùng chung một Promise? Điều gì xảy ra nếu 3 request cùng tự refresh?
4. `LoginPage` kiểm tra những gì trước khi quay lại `returnTo`? Vì sao chặn chuỗi bắt đầu bằng `//`?
5. Đăng xuất khi mất mạng có đăng xuất được không? Vì sao?
6. Sự kiện `storage` dùng để làm gì?
