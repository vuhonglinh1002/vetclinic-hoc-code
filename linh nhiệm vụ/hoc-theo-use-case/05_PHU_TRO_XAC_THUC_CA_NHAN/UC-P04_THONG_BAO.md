# UC-P04. Xem và đánh dấu thông báo (mọi người dùng đã đăng nhập)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P04](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Nhận thông báo **thời gian thực** theo cá nhân hoặc vai trò (gọi số, duyệt lịch, có kết quả CLS, tồn kho thấp, khóa tài khoản Bác sĩ), xem lịch sử, đánh dấu đã đọc. `NFR-02`, `NFR-05`.
> Đọc trước: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md) (phiên đăng nhập, `refreshAccessToken`) và [UC-P01](UC-P01_DANG_KY_DANG_NHAP.md).

Đây là use case **"xuyên suốt"**: không chỉ là một trang, mà là một **kênh dữ liệu** chạy nền suốt lúc người dùng đăng nhập. Nhiều màn hình khác (hàng đợi Bác sĩ, KTV, Lễ tân, hóa đơn) **tự làm mới** khi có thông báo.

## 1. Các file

| Lớp | File | Vai trò |
|---|---|---|
| Kết nối mạng | [api/stomp.js](../../../fe/src/api/stomp.js) | Client STOMP 1.2 tự viết trên WebSocket thuần: CONNECT kèm JWT, SUBSCRIBE kênh, tự nối lại |
| Địa chỉ | [config.js:4](../../../fe/src/config.js#L4) | `WS_URL = API_URL` đổi `http`→`ws` + `/ws` (đi qua Gateway 8080) |
| REST | [endpoints.js:196-199](../../../fe/src/api/endpoints.js#L196-L199) | `notificationsApi.list(limit)`, `markRead(id)` |
| Trạng thái toàn cục | [contexts/NotificationContext.js](../../../fe/src/contexts/NotificationContext.js) | Giữ danh sách, số chưa đọc, toast, trạng thái kết nối; phát cho "người nghe" |
| Gắn Provider | [App.js:53](../../../fe/src/App.js#L53) | `<NotificationProvider>` bọc toàn bộ route (nằm **trong** `AuthProvider`) |
| Giao diện | [components/layout/NotificationBell.js](../../../fe/src/components/layout/NotificationBell.js) | Chuông + số chưa đọc + chấm kết nối + khung 8 tin gần nhất + toast |
| Nơi đặt chuông | [StaffLayout.js:40](../../../fe/src/layouts/StaffLayout.js#L40) (nhân viên), [Header.js:62](../../../fe/src/components/layout/Header.js#L62) (chủ nuôi, có "Xem tất cả") | |
| Trang đầy đủ | `/portal/notifications` → [pages/Customer/NotificationsPage.js](../../../fe/src/pages/Customer/NotificationsPage.js) | Chỉ chủ nuôi có trang riêng |
| Test | [api/stomp.test.js](../../../fe/src/api/stomp.test.js) | 6 test: tạo / tách khung, đăng ký kênh từng vai trò, chưa đăng nhập không mở kết nối |

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  participant NP as NotificationProvider
  participant ST as stomp.js
  participant GW as Gateway /ws → notification-service
  participant MQ as RabbitMQ (sự kiện nghiệp vụ)
  participant UI as NotificationBell / trang khác
  Note over NP: user vừa đăng nhập (userId đổi)
  NP->>GW: GET /api/v1/notifications?limit=50 (lịch sử gần nhất)
  GW-->>NP: [ {id,type,title,body,severity,createdAt,read} ]
  NP->>ST: connectNotifications({roles, onMessage, onState})
  ST->>GW: WebSocket mở → frame CONNECT (Authorization: Bearer …)
  GW-->>ST: CONNECTED
  ST->>GW: SUBSCRIBE /user/queue/notifications + /topic/role/<từng vai trò>
  MQ-->>GW: ví dụ visit.results_ready
  GW-->>ST: MESSAGE {type: RESULTS_READY, …}
  ST->>NP: onMessage(json) → push(message, live=true)
  NP->>UI: items cập nhật, toast hiện, listeners (useNotificationEvents) được gọi
  UI->>NP: mở chuông → markAllRead()
  NP->>GW: POST /api/v1/notifications/{id}/read (tối đa 30 tin)
```

## 3. Đi từng bước

### 3.1. `stomp.js` — tự viết giao thức STOMP

Vì sao không dùng thư viện? Dự án chỉ cần **nhận** (backend cấm `SEND`), nên một client tối thiểu ~60 dòng là đủ, không thêm dependency.

**Định dạng khung STOMP**: `LỆNH\nheader:giá trị\n...\n\nTHÂN\0` (ký tự `NULL` `\u0000` kết thúc khung).

- [`frame(command, headers)` dòng 19](../../../fe/src/api/stomp.js#L19): ghép chuỗi khung để gửi.
- [`parseFrames(raw)` dòng 9-17](../../../fe/src/api/stomp.js#L9-L17): một tin WebSocket có thể chứa **nhiều khung** → `split(NULL)`; bỏ dòng trống đầu (heart-beat); tách phần đầu / thân bằng `\n\n`; dòng đầu là lệnh, các dòng sau là `key:value` (chỉ cắt ở dấu `:` **đầu tiên**, vì giá trị như `destination` có thể chứa `:`).

**[`connectNotifications` dòng 26-65](../../../fe/src/api/stomp.js#L26-L65)**:
```js
const open = () => {
  const token = getSession()?.accessToken;
  if (closed || !token) return;                     // chưa đăng nhập → không mở (có test)
  onState('connecting');
  socket = new WebSocketImpl(WS_URL);
  socket.onopen = () => socket.send(frame('CONNECT', { 'accept-version': '1.2', …, Authorization: `Bearer ${token}` }));
```
1. **JWT nằm trong frame `CONNECT`** chứ không ở URL (`?token=` sẽ lộ trong log) và không ở header HTTP (trình duyệt không cho đặt header khi mở WebSocket). Backend (`StompAuthChannelInterceptor`) đọc header này.
2. Nhận `CONNECTED` ([dòng 39-42](../../../fe/src/api/stomp.js#L39-L42)): `attempt = 0`, báo `connected`, rồi **SUBSCRIBE**:
   - `/user/queue/notifications`: tin riêng cho chính người này (chủ nuôi nhận "lịch đã duyệt", "đã có kết quả"…).
   - `/topic/role/<mã>` cho **từng** vai trò (người kiêm Lễ tân + Admin nhận cả hai). Backend chỉ cho đăng ký kênh vai trò của chính mình.
3. `MESSAGE` → `JSON.parse(body)` → `onMessage`. Tin hỏng bị bỏ qua (không làm sập vòng lặp).
4. `ERROR` **trước khi** kết nối xong ([dòng 45-48](../../../fe/src/api/stomp.js#L45-L48)): thường do Access Token hết hạn (30 phút) → gọi `refreshAccessToken()` (dùng chung cơ chế single-flight của `client.js`); lần nối lại sau sẽ lấy token mới từ `getSession()`.
5. **Tự nối lại** ([dòng 51-56](../../../fe/src/api/stomp.js#L51-L56)): mất kết nối → chờ `min(30s, 1s × 2^attempt)` = 2 s, 4 s, 8 s, 16 s, 30 s, 30 s… (lùi dần, không dội server khi notification-service đang sập).
6. Trả về **hàm đóng** ([dòng 61-64](../../../fe/src/api/stomp.js#L61-L64)): đặt `closed = true` để `onclose` không nối lại nữa.
7. Tham số `WebSocketImpl` chỉ để test truyền WebSocket giả.

### 3.2. `NotificationProvider` — trung tâm

[NotificationContext.js:16-65](../../../fe/src/contexts/NotificationContext.js#L16-L65)

**`push(incoming, live)`** [dòng 27-36](../../../fe/src/contexts/NotificationContext.js#L27-L36):
```js
setItems((current) => {
  if (current.some((item) => sameId(item.id, incoming.id))) return current;     // chống trùng
  return [incoming, ...current].sort(…createdAt giảm dần…).slice(0, MAX_ITEMS);   // tối đa 100
});
if (live) { setToast(incoming); listeners.current.forEach(…listener(incoming)…); }
```
- **Chống trùng theo `id`**: tin có thể vừa nằm trong lịch sử REST vừa tới qua WebSocket (đua thời gian lúc mới đăng nhập), hoặc tới hai lần qua kênh cá nhân và kênh vai trò.
- `live = false` cho tin nạp từ REST: không bật toast, không gọi người nghe (tin cũ không được làm trang tự làm mới).

**Effect kết nối** [dòng 38-45](../../../fe/src/contexts/NotificationContext.js#L38-L45):
```js
useEffect(() => {
  setItems([]); setToast(null);
  if (!userId) { setConnection('idle'); return undefined; }
  let alive = true;
  notificationsApi.list(50).then((list) => { if (alive) (list || []).forEach((item) => push(item, false)); }).catch(() => {});
  const close = connectNotifications({ roles: rolesKey ? rolesKey.split(',') : [], onMessage: (m) => push(m, true), onState: setConnection });
  return () => { alive = false; close(); };
}, [userId, rolesKey, push]);
```
- Phụ thuộc `userId` + `rolesKey` (chuỗi `"ADMIN,RECEPTIONIST"`): **đăng xuất / đổi tài khoản** → dọn danh sách, đóng socket cũ, mở socket mới. Dùng chuỗi thay vì mảng vì mảng `roles` đổi tham chiếu mỗi lần `user` được dựng lại → effect sẽ chạy lại vô ích.
- `alive`: nếu người dùng đăng xuất trước khi REST trả về, kết quả cũ không bị đổ vào danh sách của phiên mới.
- Lỗi REST bị nuốt (`catch(() => {})`): thông báo là phụ, không được làm hỏng trang.
- Ghi chú ở [dòng 11-15](../../../fe/src/contexts/NotificationContext.js#L11-L15): backend lưu lịch sử **trong bộ nhớ** (không có CSDL) → notification-service khởi động lại thì lịch sử trống. Đây là thiết kế có chủ ý (D10), không phải lỗi FE.

**Toast tự tắt** [dòng 47-51](../../../fe/src/contexts/NotificationContext.js#L47-L51): 7 giây; `severity === 'CRITICAL'` (ví dụ Bác sĩ bị khóa) giữ 15 giây.

**`markAllRead`** [dòng 53-59](../../../fe/src/contexts/NotificationContext.js#L53-L59):
- Cập nhật **lạc quan**: đánh dấu `read: true` trên máy ngay, rồi mới báo server.
- Chỉ gửi **tối đa 30** request `POST /{id}/read` (tránh dội server khi có 100 tin). Lỗi mạng chỉ làm server chưa biết là đã đọc → lần tải sau tin đó hiện lại là "chưa đọc".
- Đọc từ `itemsRef.current` (không phải `items`) để hàm có thể giữ nguyên tham chiếu (`useCallback(…, [])`) mà vẫn thấy danh sách mới nhất.

**`subscribe` / `useNotificationEvents`** [dòng 61, 72-78](../../../fe/src/contexts/NotificationContext.js#L72-L78): cơ chế "người nghe".
```js
export function useNotificationEvents(handler, types) {
  const latest = useRef(handler); latest.current = handler;
  const key = types ? types.join('|') : '';
  useEffect(() => subscribe((message) => { if (!key || key.split('|').includes(message.type)) latest.current(message); }), [subscribe, key]);
}
```
- `latest` (ref) giữ `handler` mới nhất mà không phải đăng ký lại mỗi lần render.
- `subscribe` trả về hàm hủy → effect cleanup tự gỡ người nghe khi rời trang.

Nơi dùng (mỗi màn hình tự làm mới khi có sự kiện liên quan):

| Màn hình | Lọc loại tin | Dòng |
|---|---|---|
| Hàng đợi Bác sĩ | `TICKET_ISSUED`, `RESULTS_READY`, `PATIENT_CALLED` | [Veterinarian/TodayPage.js:35](../../../fe/src/pages/Veterinarian/TodayPage.js#L35) |
| Hàng đợi KTV | `PATIENT_CALLED`, `TICKET_ISSUED` | [Paraclinic/QueuePage.js:55](../../../fe/src/pages/Paraclinic/QueuePage.js#L55) |
| Bảng điều phối Lễ tân | 6 loại, kể cả `USER_STATUS_CHANGED` (EX-17) | [Reception/QueuePage.js:75](../../../fe/src/pages/Reception/QueuePage.js#L75) |
| Thu ngân | `VISIT_CHECKED_IN`, `TICKET_ISSUED`, `VISIT_COMPLETED` | [Reception/InvoicesPage.js:48](../../../fe/src/pages/Reception/InvoicesPage.js#L48) |
| Lịch hẹn Lễ tân | `APPOINTMENT_BOOKED` | [Reception/AppointmentsPage.js:58](../../../fe/src/pages/Reception/AppointmentsPage.js#L58) |

`useNotifications()` [dòng 67-69](../../../fe/src/contexts/NotificationContext.js#L67-L69) trả **giá trị mặc định an toàn** nếu component nằm ngoài Provider (ví dụ trong test).

### 3.3. `NotificationBell` — chuông

[NotificationBell.js:18-47](../../../fe/src/components/layout/NotificationBell.js#L18-L47)
- **Số đỏ** `unread` (hơn 99 → "99+"), `aria-label` đọc được số tin chưa đọc cho trình đọc màn hình.
- **Chấm trạng thái** `notify-dot` lớp `connected` (xanh) / còn lại (xám) — [ui.css:165-166](../../../fe/src/styles/ui.css#L165-L166). Nhìn chấm biết WebSocket có đang chạy.
- `toggle` [dòng 30](../../../fe/src/components/layout/NotificationBell.js#L30): **mở** chuông = `markAllRead()` (đặc tả "đánh dấu đã đọc").
- Effect [dòng 23-29](../../../fe/src/components/layout/NotificationBell.js#L23-L29): bấm ra ngoài (`pointerdown`) hoặc phím `Escape` → đóng khung. Chỉ gắn listener khi đang mở.
- Khung hiện **8 tin** gần nhất (`items.slice(0, 8)`); chủ nuôi có link "Xem tất cả".
- **Toast** [dòng 41-45](../../../fe/src/components/layout/NotificationBell.js#L41-L45): `role="alert"`; nếu vai trò chính là Bác sĩ và tin là `RESULTS_READY` / `VISIT_CHECKED_IN` → có nút "Mở hàng đợi của tôi" dẫn tới `/vet/today`.
- `NotificationList` [dòng 9-15](../../../fe/src/components/layout/NotificationBell.js#L9-L15): badge màu theo `severity` (`INFO` xanh dương, `WARNING` vàng, `CRITICAL` đỏ) + nội dung + thời gian. Dùng lại ở trang đầy đủ.

### 3.4. Trang `/portal/notifications` (chủ nuôi)

[Customer/NotificationsPage.js:7-14](../../../fe/src/pages/Customer/NotificationsPage.js#L7-L14):
```js
useEffect(() => { markAllRead(); }, [markAllRead, items.length]);
```
Mở trang = đánh dấu đã đọc; **có tin mới tới khi đang ở trang** (`items.length` đổi) → đánh dấu tiếp. Câu ở `PageHead` nói rõ đang/không nhận trực tiếp.

## 4. Các loại thông báo (backend `NotificationType`)

Bảng dưới đã đối chiếu với `NotificationEventListener.java` của notification-service.

| `type` | Từ sự kiện | Ai nhận |
|---|---|---|
| `APPOINTMENT_BOOKED` | `appointment.booked` | kênh vai trò Lễ tân (lịch online mới) + chủ nuôi |
| `APPOINTMENT_UPDATED` | `appointment.status_changed` | chủ nuôi (duyệt / hủy / dời) |
| `APPOINTMENT_NO_SHOW` | `appointment.no_show` | chủ nuôi (`WARNING`) |
| `VISIT_CHECKED_IN` | `visit.checked_in` | Lễ tân + Bác sĩ được gán (chưa gán thì cả vai trò Bác sĩ) + chủ nuôi; ca cấp cứu là `CRITICAL` |
| `TICKET_ISSUED` | `queue.ticket_issued` | chủ nuôi ("Phiếu số …") + KTV XN / KTV CĐHA theo loại hàng đợi, hoặc Bác sĩ (và Lễ tân) với hàng đợi khám |
| `PATIENT_CALLED` | `visit.patient_called` | chủ nuôi ("Mời vào phòng …", `CRITICAL`) + KTV / Bác sĩ liên quan |
| `RESULTS_READY` | `visit.results_ready` | Bác sĩ khám chính (`WARNING`) + chủ nuôi |
| `VISIT_COMPLETED` | `visit.completed` | Lễ tân + chủ nuôi |
| `MEDICINE_INVOICE_PAID` | `pharmacy.medicine_invoice_paid` | chủ nuôi |
| `LOW_STOCK` | `pharmacy.low_stock` | vai trò Admin (`CRITICAL`) |
| `USER_STATUS_CHANGED` | `user.status_changed` | vai trò Lễ tân, chỉ khi tài khoản có vai trò Bác sĩ (EX-17: phân công lại) |

## 5. Ngoại lệ và hành vi khi lỗi

| Tình huống | FE xử lý |
|---|---|
| notification-service sập | REST lỗi → danh sách trống, không báo lỗi; chấm xám; tự nối lại lùi dần tới 30 s |
| Access Token hết hạn khi nối lại | Server trả `ERROR` → `refreshAccessToken()` → lần sau dùng token mới |
| Refresh cũng hết hạn | `client.js` phát `SESSION_EXPIRED` → `AuthContext` đăng xuất → `userId` rỗng → effect đóng socket |
| Tin trùng | `push` bỏ qua theo `id` |
| Một người nghe ném lỗi | bị `try/catch` nuốt, các người nghe khác vẫn chạy |
| Server khởi động lại | lịch sử trống (lưu trong bộ nhớ), tin mới vẫn tới |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `parseFrames` | [stomp.js:9](../../../fe/src/api/stomp.js#L9) | Tách chuỗi nhận được thành các khung STOMP |
| `frame` | [stomp.js:19](../../../fe/src/api/stomp.js#L19) | Dựng khung để gửi |
| `connectNotifications` | [stomp.js:26](../../../fe/src/api/stomp.js#L26) | Kết nối, đăng ký, nối lại; trả hàm đóng |
| `NotificationProvider` | [NotificationContext.js:16](../../../fe/src/contexts/NotificationContext.js#L16) | Trạng thái toàn cục |
| `push` | [NotificationContext.js:27](../../../fe/src/contexts/NotificationContext.js#L27) | Thêm tin (chống trùng, sắp xếp, tối đa 100) |
| `markAllRead` | [NotificationContext.js:53](../../../fe/src/contexts/NotificationContext.js#L53) | Đánh dấu đã đọc (lạc quan, ≤ 30 request) |
| `useNotifications` | [NotificationContext.js:67](../../../fe/src/contexts/NotificationContext.js#L67) | Đọc context (có mặc định an toàn) |
| `useNotificationEvents` | [NotificationContext.js:72](../../../fe/src/contexts/NotificationContext.js#L72) | Đăng ký làm mới màn hình theo loại tin |
| `NotificationBell` | [NotificationBell.js:18](../../../fe/src/components/layout/NotificationBell.js#L18) | Chuông + khung + toast |
| `NotificationList` | [NotificationBell.js:9](../../../fe/src/components/layout/NotificationBell.js#L9) | Danh sách tin (dùng chung) |

## 7. Thử tận tay

1. Mở hai trình duyệt: A đăng nhập `bs_tien`, B đăng nhập `letan_hoa`. Cả hai thấy chấm xanh ở chuông.
2. B tiếp nhận một ca và gán cho `bs_tien`, rồi thu phí khám → ở A: toast "có phiếu mới", hàng đợi tự làm mới (không bấm gì).
3. DevTools tab **Network → WS** (máy A): chọn kết nối `/ws` → xem các khung `CONNECT` (có `Authorization`), `CONNECTED`, `SUBSCRIBE`, `MESSAGE`.
4. `docker compose stop notification-service` → chấm xám; `start` lại → sau vài giây chấm xanh lại (tự nối lại), lịch sử cũ trống.
5. `khach_lan` đặt lịch, Lễ tân duyệt → chủ nuôi thấy số đỏ ở chuông; mở `/portal/notifications` → số đỏ biến mất.

## 8. Tự kiểm tra

1. Vì sao JWT gửi trong frame `CONNECT` mà không gắn vào URL?
2. `push(item, false)` và `push(item, true)` khác nhau thế nào? Vì sao tin nạp từ REST không bật toast?
3. Vì sao effect kết nối phụ thuộc `rolesKey` (chuỗi) thay vì `user.roles` (mảng)?
4. `useNotificationEvents` dùng `useRef` cho `handler` để giải quyết vấn đề gì?
5. Độ trễ nối lại lần thứ 3, thứ 7 là bao nhiêu?
6. Điều gì xảy ra với danh sách thông báo khi notification-service khởi động lại? Đó có phải lỗi FE không?
