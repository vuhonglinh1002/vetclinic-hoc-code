# 00. Nền tảng chung: đoạn đường mà MỌI use case trên giao diện đều đi qua

Đọc file này **trước** mọi file use case. Các file sau chỉ nhắc lại một dòng "(xem 00, mục x)" thay vì giải thích lại.

Một thao tác của người dùng trên giao diện PawCare luôn đi theo chuỗi:

```
Người dùng bấm nút
  → Component trang (pages/…)                    ← giữ state của form, quyết định gọi API nào
  → Hook (useAsync để ĐỌC / useAction để GHI)    ← quản lý "đang tải", "đang xử lý", thông báo lỗi
  → Hàm trong api/endpoints.js                   ← 1 hàm = 1 endpoint backend
  → request() trong api/client.js                ← gắn token, gửi fetch, tự refresh khi 401, đổi lỗi thành ApiError
  → API Gateway :8080                            ← kiểm JWT, chuyển tới service
  → Service backend trả ApiResponse { status, errorCode, message, data }
  → request() trả về `data` (hoặc ném ApiError)
  → Hook cập nhật state → React vẽ lại màn hình
```

---

## 1. Khởi động ứng dụng và cây Provider

| File | Việc làm |
|---|---|
| [index.js](../../fe/src/index.js#L7-L12) | `ReactDOM.createRoot(...)` gắn ứng dụng vào thẻ `<div id="root">`, bọc `React.StrictMode` (ở chế độ dev, React chạy effect 2 lần để bắt lỗi side-effect). |
| [App.js](../../fe/src/App.js#L50-L107) | Khai báo toàn bộ đường dẫn (route). Bọc theo thứ tự: `BrowserRouter` → `AuthProvider` → `NotificationProvider` → `Routes`. |

**Vì sao thứ tự này?** `NotificationProvider` cần biết người dùng là ai (gọi `useAuth()`) để mở WebSocket đúng kênh, nên phải nằm **bên trong** `AuthProvider`. Cả hai nằm trong `BrowserRouter` để dùng được `useNavigate`.

### 1.1. Chặn trang theo vai trò
[App.js:42-47](../../fe/src/App.js#L42-L47) định nghĩa các hàm tắt:

```js
const owner = (element) => <RequireRole role="PET_OWNER">{element}</RequireRole>;
const reception = (element) => <RequireRole role="RECEPTIONIST">{element}</RequireRole>;
```

- [RequireAuth.js](../../fe/src/components/auth/RequireAuth.js#L4-L13): chưa đăng nhập → `<Navigate to="/auth/login" state={{ from }}>` (nhớ trang đang muốn vào để đăng nhập xong quay lại).
- [RequireRole.js](../../fe/src/components/auth/RequireRole.js#L7-L21): đã đăng nhập nhưng **không có vai trò nào** trong danh sách được phép (`hasAnyRole`) → hiện trang 403 "Bạn không có quyền truy cập".
- [accessPolicy.js](../../fe/src/constants/accessPolicy.js#L24-L27): `rolesOf(user)` lấy mảng `roles` (JWT v4.0 là **danh sách** vai trò), `hasAnyRole(user, allowed)` = giao hai tập khác rỗng.

> Chặn trang ở FE chỉ để **trải nghiệm**. Bảo mật thật nằm ở backend (`@PreAuthorize`). Nếu ai đó sửa code FE để vào trang, mọi API vẫn trả 403.

### 1.2. Khung trang nhân viên: `StaffLayout`
[StaffLayout.js](../../fe/src/layouts/StaffLayout.js#L14-L48) nhận `area` (`reception | vet | lab | imaging | admin`) và lấy cấu hình trong [navigation.js:43-49](../../fe/src/constants/navigation.js#L43-L49): tiêu đề, menu trái (`links`), theme mặc định. Trên thanh trên có **chuông thông báo** (`NotificationBell`), nút đổi sáng / tối, nút đăng xuất. Mọi trang Lễ tân / Bác sĩ / KTV / Admin đều bọc trong `StaffLayout`.

---

## 2. Bốn hook tự viết (đọc kỹ, use case nào cũng dùng)

### 2.1. `useAsync(load, deps)` — ĐỌC dữ liệu
[hooks/useAsync.js](../../fe/src/hooks/useAsync.js#L8-L31)

```js
const [state, setState] = useState({ data: null, loading: !skip, error: '' });
const ticket = useRef(0);          // số thứ tự lần gọi
...
const run = useCallback(async (quiet = false) => {
  const mine = ++ticket.current;   // lần gọi này mang số "mine"
  ...
  const data = await loader.current();
  if (mine === ticket.current) setState({ data, loading: false, error: '' });   // chỉ nhận kết quả của lần gọi MỚI NHẤT
```

| Thành phần | Giải thích |
|---|---|
| `load` | Hàm trả Promise, ví dụ `() => appointmentsApi.slots(date)`. |
| `deps` | Mảng phụ thuộc: đổi giá trị nào (vd. `date`) thì tự tải lại. |
| `ticket` | **Chống kết quả lệch**: người dùng đổi ngày liên tục, request cũ về sau request mới thì bị bỏ qua (`mine !== ticket.current`). |
| `loader.current = load` | Luôn giữ hàm `load` mới nhất (có closure với state mới nhất) mà không phải đưa `load` vào `deps`. |
| `reload()` | Tải lại **có** hiện "Đang tải dữ liệu…". |
| `refresh()` | Tải lại **âm thầm** (giữ dữ liệu cũ trên màn hình, lỗi thì không xóa dữ liệu). Dùng khi có thông báo realtime hoặc polling. |
| `setData` | Sửa dữ liệu tại chỗ không cần gọi lại API. |
| Cleanup `ticket.current += 1` | Khi rời trang, mọi request đang chạy bị coi là cũ → không `setState` lên component đã gỡ. |

Hiển thị kết quả `useAsync` bằng component [AsyncView](../../fe/src/components/ui/index.js#L20-L26): đang tải lần đầu → "Đang tải dữ liệu…"; lỗi → hộp đỏ + nút **Thử lại** (gọi `state.reload`); rỗng → `<Empty>`; có dữ liệu → gọi `children(data)`.

### 2.2. `useAction()` — GHI dữ liệu (POST / PUT)
[hooks/useAction.js](../../fe/src/hooks/useAction.js#L9-L27)

```js
const run = useCallback(async (action, success) => {
  if (running.current) return undefined;          // CHẶN BẤM ĐÚP: đang chạy thì bỏ qua
  running.current = true; setBusy(true); setNotice(null);
  try {
    const result = await action();
    if (success) setNotice({ type: 'success', text: typeof success === 'function' ? success(result) : success });
    return result === undefined || result === null ? true : result;   // thành công luôn trả giá trị "truthy"
  } catch (problem) {
    setNotice({ type: 'error', text: errorText(problem) });           // lỗi → thông báo tiếng Việt
    return undefined;                                                  // thất bại → undefined
  } finally { running.current = false; setBusy(false); }
```

- **Quy ước dùng:** `if (await action.run(() => api.x(...), 'Đã lưu.')) { ...việc làm khi thành công... }`.
- `running` là `useRef` (không gây vẽ lại, đổi ngay lập tức) nên hai cú bấm sát nhau vẫn chặn được, còn `busy` là state để nút hiện "Đang xử lý…".
- Hiển thị thông báo bằng [Notice](../../fe/src/components/ui/index.js#L32-L35).

### 2.3. `usePolling(callback, ms)` — dự phòng khi mất realtime
[hooks/usePolling.js](../../fe/src/hooks/usePolling.js#L4-L11): cứ `ms` mili-giây gọi `callback` **chỉ khi tab đang hiển thị** (`document.visibilityState === 'visible'`). Các màn hình hàng đợi gọi `refresh` mỗi 15–30 giây phòng khi WebSocket rớt.

### 2.4. `useDebounced(value, delay)`
[hooks/useDebounced.js](../../fe/src/hooks/useDebounced.js#L3-L7): trả về `value` sau khi người dùng **ngừng gõ** `delay` ms (mặc định 350). Dùng cho ô tìm kiếm để không gọi API mỗi phím.

### 2.5. `FormDialog` / `ConfirmDialog` — hộp thoại có form
[components/ui/index.js:87-108](../../fe/src/components/ui/index.js#L87-L108): `onSubmit` trả Promise; thành công → tự đóng; ném lỗi → hộp thoại **giữ nguyên**, hiện lỗi `errorText(problem)`. Có `busy` chống bấm đúp và `mounted` ref để không `setState` sau khi đã đóng.

---

## 3. Lớp gọi API

### 3.1. `endpoints.js`: một hàm cho mỗi API
[api/endpoints.js](../../fe/src/api/endpoints.js) không chứa logic nghiệp vụ, chỉ ánh xạ tên hàm ↔ URL. Ví dụ:

```js
export const appointmentsApi = {
  slots: (date) => api.get(`${APPT}/slots`, { date }, { auth: false }),   // công khai, không gắn token
  create: (body) => api.post(APPT, body),
  confirm: (id) => api.post(`${APPT}/${id}/confirm`),
```

Nhóm hàm: `authApi`, `usersApi`, `staffApi`, `rolesApi`, `catalogApi`, `petsApi`, `appointmentsApi`, `visitsApi`, `queueTicketsApi`, `paraclinicApi`, `pharmacyApi`, `billingApi`, `reportsApi`, `notificationsApi`. Mỗi file use case sẽ chỉ ra **đúng dòng** hàm được gọi.

### 3.2. `client.js`: trái tim của mọi request
[api/client.js](../../fe/src/api/client.js)

| Hàm | Dòng | Việc làm |
|---|---|---|
| `ApiError` | [10-18](../../fe/src/api/client.js#L10-L18) | Lỗi mang `status` (HTTP), `code` (mã nghiệp vụ, vd. `APPT_1202`), `fieldErrors` (lỗi theo ô nhập). |
| `buildUrl(path, query)` | [20-28](../../fe/src/api/client.js#L20-L28) | Ghép `API_URL` + đường dẫn + query; bỏ tham số rỗng; mảng thì lặp `append`. |
| `parse(response)` | [30-34](../../fe/src/api/client.js#L30-L34) | Đọc body dạng text rồi `JSON.parse` (body rỗng → `{}`, không phải JSON → `{ message: text }`). |
| `toError(response, body)` | [36-41](../../fe/src/api/client.js#L36-L41) | Đổi phản hồi lỗi thành `ApiError`. Nếu `errorCode === 'SYS_1001'` (sai dữ liệu đầu vào), `data` là map `{ tênTrường: câu lỗi }` → thành `fieldErrors`. |
| `refreshAccessToken()` | [46-64](../../fe/src/api/client.js#L46-L64) | Gọi `/auth/refresh` **một lần duy nhất** cho mọi request cùng lúc (biến `refreshing` giữ Promise đang chạy). Thành công → `patchSession` token mới. Thất bại → `clearSession()` + phát sự kiện `SESSION_EXPIRED` để giao diện quay về đăng nhập. |
| `send(...)` | [66-75](../../fe/src/api/client.js#L66-L75) | Gắn `Authorization: Bearer <token>`, đặt `Content-Type: application/json` (trừ upload `FormData`), gọi `fetch`. Mất mạng → `ApiError('Không kết nối được máy chủ…', code 'NETWORK')`. |
| `request(...)` | [81-91](../../fe/src/api/client.js#L81-L91) | Gửi; gặp **401** và có refresh token → refresh rồi **gửi lại đúng 1 lần**; `as: 'blob'` trả Blob (in ấn, tải file); còn lại trả `payload.data`, lỗi thì ném `toError`. |
| `api.get/post/put/delete/upload/blob` | [93-100](../../fe/src/api/client.js#L93-L100) | Hàm tắt. `post` không có body → gửi `{}`. |
| `mapFieldErrors(problem, aliases)` | [103-107](../../fe/src/api/client.js#L103-L107) | Đổi tên trường backend sang tên ô trong form (vd. `phoneNumber` → `phone`) để hiện lỗi dưới đúng ô. |

**Vì sao phải xếp hàng lời gọi refresh?** Backend dùng Refresh Token **một lần** (xoay vòng). Nếu 3 request cùng nhận 401 và cùng gọi refresh với một token, lần thứ 2 bị backend coi là **đánh cắp token** và thu hồi mọi phiên. `refreshing` bảo đảm chỉ có một lời gọi bay đi, các request khác `await` cùng Promise đó.

### 3.3. Lỗi hiển thị cho người dùng: `errorText`
[lib/labels.js:69-98](../../fe/src/lib/labels.js#L69-L98): `ERROR_HINTS` là bảng **mã lỗi → câu hướng dẫn thân thiện** (vd. `CLIN_1302` → "Bạn đang khám một ca khác…"). `errorText(problem)` ưu tiên câu trong bảng, không có thì dùng `message` của backend. Mọi `useAction` / `FormDialog` đều qua hàm này.

### 3.4. Lưu phiên: `session.js`
[api/session.js](../../fe/src/api/session.js): phiên `{ accessToken, refreshToken, user }` lưu ở `localStorage` nếu chọn "Ghi nhớ đăng nhập", ngược lại ở `sessionStorage` (đóng tab là mất). `patchSession` giữ nguyên nơi lưu cũ.

### 3.5. Id và ngày giờ
- [lib/ids.js](../../fe/src/lib/ids.js#L6-L9): id là UUID dạng **chuỗi**; luôn so sánh bằng `sameId(a, b)` (ép cả hai về chuỗi), **không** `Number(id)`.
- [lib/format.js](../../fe/src/lib/format.js): `CLINIC_ZONE = 'Asia/Ho_Chi_Minh'`. Backend trả `Instant` (UTC) → `formatDateTime` đổi sang giờ VN. `LocalDate` ("2026-12-14") → `formatDate` cắt chuỗi, **không** qua `new Date()` để khỏi lệch múi giờ. `todayIso(offset)` = ngày hôm nay theo giờ VN dạng `yyyy-MM-dd` cho ô `type=date`. `toNumber`, `blankToNull` chuẩn hóa dữ liệu form trước khi gửi (ô trống → `null`).

### 3.6. Nhãn và màu trạng thái
[lib/labels.js:2-66](../../fe/src/lib/labels.js#L2-L66): mỗi enum backend có `{ label, tone }` (vd. `VISIT_STATUS.WAITING = { label: 'Chờ khám', tone: 'amber' }`). Component [Badge](../../fe/src/components/ui/index.js#L37-L39) đọc bảng này để tô màu huy hiệu.

---

## 4. Thông báo thời gian thực (dùng ở rất nhiều use case)

- [NotificationContext.js](../../fe/src/contexts/NotificationContext.js#L16-L65): khi có `user`, tải 50 thông báo gần nhất (`GET /api/v1/notifications`) rồi mở WebSocket bằng `connectNotifications`.
- [stomp.js:26-65](../../fe/src/api/stomp.js#L26-L65): STOMP tự viết. Gửi frame `CONNECT` kèm JWT, sau `CONNECTED` thì `SUBSCRIBE` kênh riêng `/user/queue/notifications` và kênh từng vai trò `/topic/role/<ROLE>`. Mất kết nối → nối lại với thời gian chờ tăng dần (1 s, 2 s, 4 s… tối đa 30 s).
- [useNotificationEvents(handler, types)](../../fe/src/contexts/NotificationContext.js#L72-L78): **màn hình nào muốn tự làm mới** khi có sự kiện thì đăng ký ở đây, ví dụ bảng điều phối của Lễ tân nghe `VISIT_CHECKED_IN`, `TICKET_ISSUED` rồi gọi `refresh()`.

Chi tiết đầy đủ xem use case [UC-P04](05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P04_THONG_BAO.md).

---

## 5. Mẫu chung của một trang (nhận ra mẫu này là hiểu 80% code)

```js
export default function SomePage() {
  const list = useAsync(() => someApi.list(filter), [filter]);   // 1. ĐỌC
  const action = useAction();                                    // 2. GHI
  useNotificationEvents(() => list.refresh(), ['SOME_TYPE']);    // 3. realtime (nếu cần)
  usePolling(list.refresh, 30000);                                // 4. dự phòng (nếu cần)

  const doSomething = async (id) => {
    if (await action.run(() => someApi.doIt(id), 'Thành công.')) list.refresh();   // ghi xong thì đọc lại
  };

  return <StaffLayout area="reception" title="…">
    <Notice notice={action.notice} onClose={action.clear} />
    <AsyncView state={list}>{(rows) => <Table rows={rows} columns={[…]} />}</AsyncView>
  </StaffLayout>;
}
```

**Nguyên tắc "ghi xong đọc lại"**: sau mỗi thao tác ghi thành công, giao diện **không tự suy đoán** trạng thái mới mà gọi lại API (`refresh`). Lý do: backend còn chạy việc bất đồng bộ (phát phiếu qua RabbitMQ, cập nhật hàng đợi Redis…), tự suy đoán dễ hiện sai.

---

## 6. Tự kiểm tra
1. `useAsync` dùng `ticket` để giải quyết vấn đề gì? Cho ví dụ cụ thể trên trang đặt lịch.
2. Vì sao `useAction` dùng cả `useRef(running)` lẫn `useState(busy)`?
3. Ba request cùng nhận 401: `client.js` xử lý thế nào để không bị backend đăng xuất mọi thiết bị?
4. `errorText` lấy câu hiển thị từ đâu? Muốn đổi câu thông báo cho mã `APPT_1203` thì sửa file nào?
5. Vì sao `formatDate` không dùng `new Date("2026-12-14")`?
