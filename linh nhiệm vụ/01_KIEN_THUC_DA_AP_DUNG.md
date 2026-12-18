# 01. Bản đồ kiến thức Linh đã áp dụng

Mỗi mục: **Khái niệm** (nói ngắn để trả lời hội đồng) → **Trong dự án** (link code) → **Vì sao làm vậy** → **Câu hỏi dễ gặp**. Dấu ★ là trọng tâm.

---

## Phần A. Nền tảng React

### A1. SPA (Single Page Application) ★

**Khái niệm.** Trình duyệt tải **một** trang HTML + một gói JavaScript; khi chuyển trang, JS tự vẽ lại giao diện và chỉ gọi API lấy dữ liệu JSON, không tải lại cả trang.

**Trong dự án.** [public/index.html] có `<div id="root">`; [index.js#L7-L12](../fe/src/index.js#L7-L12) gắn `<App />` vào đó; [App.js](../fe/src/App.js) khai báo 33 đường dẫn bằng React Router. Khi chạy Docker, nginx trả `index.html` cho **mọi** đường dẫn lạ (SPA fallback) để tải lại trang `/portal/booking` không bị 404 ([nginx.conf#L18-L21](../fe/nginx.conf#L18-L21)).

**Vì sao.** Thao tác nhanh như ứng dụng; tách hẳn giao diện khỏi backend: FE chỉ nói chuyện với backend qua REST + WebSocket tại một địa chỉ (Gateway).

### A2. Component, props, state ★

**Khái niệm.** Giao diện ghép từ các **component** (hàm trả về JSX). **Props** = dữ liệu cha truyền xuống (chỉ đọc). **State** = dữ liệu riêng của component, đổi state thì React vẽ lại.

**Trong dự án.** Bộ component dùng chung tự viết ở [components/ui/index.js](../fe/src/components/ui/index.js): `Panel`, `Table`, `Badge`, `Button`, `Field`, `FormDialog`, `ConfirmDialog`, `AsyncView`... Ví dụ `Badge` nhận `map` + `value` rồi tự chọn nhãn và màu ([L37-L39](../fe/src/components/ui/index.js#L37-L39)).

### A3. Hook: `useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, hook tự viết ★

| Hook | Dùng để | Ví dụ trong dự án |
|---|---|---|
| `useState` | Lưu trạng thái | ô nhập, tab đang chọn |
| `useEffect` | Việc "bên ngoài" React sau khi vẽ: gọi API, mở WebSocket, hẹn giờ; **hàm dọn dẹp** khi rời trang | mở / đóng STOMP ở [NotificationContext#L38-L45](../fe/src/contexts/NotificationContext.js#L38-L45) |
| `useRef` | Giữ giá trị qua các lần vẽ mà không gây vẽ lại | "vé" chống kết quả cũ ở [useAsync#L10](../fe/src/hooks/useAsync.js#L10), cờ chống bấm đúp ở [useAction#L12](../fe/src/hooks/useAction.js#L12) |
| `useMemo` / `useCallback` | Ghi nhớ giá trị / hàm để không tạo lại mỗi lần vẽ | `value` của context |
| **Hook tự viết** | Gói logic dùng lại | `useAsync` (tải dữ liệu), `useAction` (thao tác ghi), `usePolling`, `useDebounced` — xem [02 §4](02_REACT_VA_CAU_TRUC_DU_AN.md) |

### A4. Context API (chia sẻ trạng thái toàn ứng dụng)

**Khái niệm.** Dữ liệu nhiều trang cần (người đang đăng nhập, danh sách thông báo) đặt trong một **Provider** bọc ngoài; component nào cần thì `useContext` lấy, không phải truyền props qua nhiều tầng.

**Trong dự án.** [AuthContext](../fe/src/contexts/AuthContext.js) (người dùng, `login`, `logout`), [NotificationContext](../fe/src/contexts/NotificationContext.js) (thông báo, kết nối WebSocket). Bọc ở [App.js#L50-L51](../fe/src/App.js#L50-L51). Không dùng Redux vì trạng thái toàn cục chỉ có hai thứ này; dữ liệu từng trang tải riêng bằng `useAsync`.

### A5. Định tuyến và chặn trang theo vai trò (Route Guard) ★

**Trong dự án.** `RequireAuth` (chưa đăng nhập → về `/auth/login`, nhớ trang định vào) và `RequireRole` (sai vai trò → trang 403) bọc từng route ([App.js#L40-L45](../fe/src/App.js#L40-L45), [RequireRole.js](../fe/src/components/auth/RequireRole.js)).

**Ý quan trọng khi bảo vệ:** chặn ở giao diện chỉ để **trải nghiệm** (không hiện menu / trang không dùng được). **Bảo mật thật nằm ở backend**: Gateway kiểm JWT (401), service kiểm vai trò bằng `@PreAuthorize` (403). Người dùng sửa JS trong trình duyệt để vào trang Admin thì mọi API vẫn trả 403.

---

## Phần B. Giao tiếp với backend microservice

### B1. Một cổng duy nhất: API Gateway ★

**Khái niệm.** Backend có 8 service nhưng FE **chỉ biết một địa chỉ**: Gateway `http://localhost:8080`. Gateway định tuyến theo tiền tố URL (`/api/v1/auth/**` → auth-service, `/api/v1/clinical/**` → clinical-service...).

**Trong dự án.** [config.js#L3-L4](../fe/src/config.js#L3-L4): `API_URL` từ biến môi trường `REACT_APP_API_URL`, `WS_URL` = cùng địa chỉ đổi `http` → `ws` + `/ws`. [endpoints.js](../fe/src/api/endpoints.js) gom **mọi** endpoint theo service.

**Vì sao FE không gọi thẳng service con:** service con không mở cổng ra ngoài (chống giả mạo danh tính); CORS chỉ cấu hình ở Gateway; FE không cần biết backend có bao nhiêu service.

### B2. REST + JSON + khuôn phản hồi chung

Mọi API trả `{ status, errorCode, message, data, timestamp }`. Lớp [client.js](../fe/src/api/client.js) lấy `data` khi thành công, ném `ApiError` mang `code` (ví dụ `CLIN_1306`) khi lỗi. Giao diện đổi mã lỗi thành câu hướng dẫn thân thiện ([labels.js#L69-L98](../fe/src/lib/labels.js#L69-L98)).

### B3. Xác thực bằng JWT phía client ★

**Khái niệm.** Đăng nhập nhận **Access Token** (JWT, 30 phút) + **Refresh Token** (7 ngày). Mỗi request gắn `Authorization: Bearer <access>`. Hết hạn → backend trả 401 → FE dùng Refresh Token lấy cặp mới rồi gọi lại.

**Trong dự án.** Lưu phiên ở `localStorage` ("Ghi nhớ đăng nhập") hoặc `sessionStorage` ([session.js](../fe/src/api/session.js)); tự gắn token và tự refresh trong [client.js#L81-L91](../fe/src/api/client.js#L81-L91).

**Điểm kỹ thuật hay nhất của FE — refresh "một lời gọi duy nhất" (single-flight):** backend dùng **Token Rotation**: một Refresh Token chỉ dùng được một lần, dùng lại bị coi là **đánh cắp** và đăng xuất mọi thiết bị. Một trang mở có thể bắn 3–4 request cùng lúc, cùng nhận 401; nếu mỗi request tự refresh thì gửi cùng một token nhiều lần → bị đăng xuất. [client.js#L43-L64](../fe/src/api/client.js#L43-L64) giữ biến `refreshing`: request đầu tạo Promise refresh, các request sau **chờ chung Promise đó**. Có unit test riêng ([client.test.js#L46](../fe/src/api/client.test.js#L46)).

### B4. CORS

**Khái niệm.** Trình duyệt chặn JS ở `localhost:3000` gọi sang `localhost:8080` (khác cổng = khác origin) trừ khi server trả header cho phép. Gateway cấu hình `allowed-origin-patterns` gồm `http://localhost:3000`; FE không phải làm gì, nhưng phải giải thích được vì sao **đổi cổng FE mà quên khai Gateway thì mọi API lỗi CORS**.

### B5. WebSocket + STOMP: thông báo thời gian thực ★

**Khái niệm.** HTTP là hỏi – đáp, server không tự gửi được. WebSocket giữ một kết nối mở hai chiều; STOMP là giao thức nhắn tin trên đó (`CONNECT`, `SUBSCRIBE`, `MESSAGE`).

**Trong dự án.** STOMP 1.2 **tự viết** (~60 dòng) ở [stomp.js](../fe/src/api/stomp.js): gửi JWT trong frame `CONNECT` (trình duyệt không gắn được header khi mở WebSocket), đăng ký kênh riêng `/user/queue/notifications` + kênh của từng vai trò `/topic/role/<VAI_TRÒ>`, mất kết nối thì nối lại với độ trễ tăng dần. Chi tiết [05](05_THONG_BAO_REALTIME_STOMP.md).

### B6. Nhất quán sau (eventual consistency) hiện lên giao diện ★

**Khái niệm.** Backend xử lý một số việc **bất đồng bộ** qua RabbitMQ: thu phí khám xong, phiếu số thứ tự được phát **sau đó** (thường < 1 giây); bác sĩ chốt ca xong, hóa đơn thuốc nháp tạo **sau đó**. Giao diện phải xử lý khoảng trễ này, không được báo lỗi.

**Trong dự án.**
- Thu ngân: thu xong mà chưa thấy phiếu → hiện "Đã thu tiền. Đang cấp số thứ tự…", tải lại bảng kê mỗi 1,5 giây tối đa 20 giây ([InvoiceDetailPage#L40-L45](../fe/src/pages/Reception/InvoiceDetailPage.js#L40-L45), [L111-L123](../fe/src/pages/Reception/InvoiceDetailPage.js#L111-L123)).
- Bán thuốc: ca đã chốt mà chưa có hóa đơn nháp → "Đang tạo hóa đơn thuốc nháp từ đơn…", tải lại mỗi 2 giây ([MedicineSale#L103-L108](../fe/src/components/shared/MedicineSale.js#L103-L108)).

### B7. Đồng bộ màn hình: sự kiện realtime + polling dự phòng

Bảng điều phối, hàng đợi Bác sĩ / Lab / CĐHA, thu ngân **tự làm mới** khi có thông báo đúng loại (`useNotificationEvents`) và còn hỏi lại định kỳ 15–30 giây khi tab đang hiển thị (`usePolling`) phòng khi WebSocket rớt. Ví dụ [Reception QueuePage#L75-L76](../fe/src/pages/Reception/QueuePage.js#L75-L76).

### B8. Dữ liệu trên màn hình có thể đã cũ: lỗi thì tải lại

**Khái niệm.** Nhiều người cùng thao tác trên một ca. Giữa lúc màn hình tải xong và lúc bấm nút, người khác có thể đã xử lý trước. Backend luôn chặn (409), nhưng nếu giao diện chỉ báo lỗi rồi thôi thì người dùng vẫn nhìn dữ liệu cũ và bấm lại, lại lỗi.

**Trong dự án.** Các thao tác dễ tranh chấp đều theo một mẫu: **báo lỗi + tải lại dữ liệu mới nhất**.
- Thu tiền dịch vụ: `failed` ([InvoiceDetailPage#L56](../fe/src/pages/Reception/InvoiceDetailPage.js#L56)).
- Thu / hủy hóa đơn thuốc: `submit` ([MedicineSale#L51-L54](../fe/src/components/shared/MedicineSale.js#L51-L54)).
- Duyệt / từ chối lịch hẹn: `failed`, còn hỏi lại trạng thái mới để báo "hiện là: Đã xác nhận" ([AppointmentsPage#L61-L66](../fe/src/pages/Reception/AppointmentsPage.js#L61-L66)).
- Gọi / bắt đầu phiếu ở phòng XN, CĐHA: luôn `queue.refresh()` ([Paraclinic QueuePage#L59-L76](../fe/src/pages/Paraclinic/QueuePage.js#L59-L76)).

Ngược lại, lỗi do **nhập sai** (giảm giá quá lớn, thiếu lý do) thì hộp thoại giữ mở để sửa tiếp.

---

## Phần C. Trải nghiệm người dùng (UX) và giao diện

| Kỹ thuật | Trong dự án | Mục đích |
|---|---|---|
| Huy hiệu trạng thái theo màu | [labels.js](../fe/src/lib/labels.js) (`tone`: green / amber / blue / red / violet / gray), [ui.css#L54-L57](../fe/src/styles/ui.css#L54-L57) | Nhìn màu biết trạng thái (thiết kế Tuần 5) |
| Kết quả xét nghiệm tô màu | Cao đỏ, thấp vàng ([ui.css#L144-L145](../fe/src/styles/ui.css#L144-L145), [MedicalEntry#L62-L70](../fe/src/components/shared/MedicalEntry.js#L62-L70)) | Bác sĩ thấy ngay chỉ số bất thường |
| Ca cấp cứu nổi bật | `rowClass` `emergency`, chữ "CẤP CỨU" | EX-04 |
| Trạng thái đang tải / lỗi / rỗng | [AsyncView#L20-L26](../fe/src/components/ui/index.js#L20-L26) có nút "Thử lại" | Không màn hình trắng |
| Chống bấm đúp | [useAction#L14](../fe/src/hooks/useAction.js#L14), nút hiện "Đang xử lý…" | Không thu tiền hai lần do bấm nhanh |
| Hộp thoại xác nhận cho thao tác không hoàn tác | `ConfirmDialog` ("Không thể hoàn tác sau khi xác nhận") | Thu tiền, hủy dịch vụ, khóa tài khoản |
| Lỗi hiện đúng ô nhập | `mapFieldErrors` ([client.js#L103-L107](../fe/src/api/client.js#L103-L107)) | Backend trả lỗi theo trường |
| Kiểm tra 2 lớp | FE kiểm trước cho nhanh (bắt buộc, số âm, tệp > 20 MB), backend kiểm lại (bắt buộc) | FE có thể bị bỏ qua |
| Theme sáng / tối | [useAdminTheme](../fe/src/features/admin/useAdminTheme.js#L5-L20), biến CSS theo `data-theme` | Thoải mái khi làm việc lâu |
| Responsive | `@media (max-width: 860px)` ([ui.css#L151](../fe/src/styles/ui.css#L151)), sidebar thành menu trượt | Dùng được trên máy tính bảng |
| In | `@media print` ẩn menu, nút ([ui.css#L155-L156](../fe/src/styles/ui.css#L155-L156)) | In bảng kê, đơn thuốc, phiếu |
| Accessibility | link "Đến nội dung chính", `aria-label`, `role="alert"`, `<dialog>` gốc trả focus khi đóng ([Modal.js](../fe/src/components/common/Modal.js)) | Dùng bàn phím / trình đọc màn hình |

Chi tiết [10](10_UX_GIAO_DIEN_TRIEN_KHAI_KIEM_THU.md).

---

## Phần D. Triển khai và kiểm thử

- **Build tĩnh + nginx trong Docker** (multi-stage: Node build → nginx phục vụ) ([fe/Dockerfile](../fe/Dockerfile)). `REACT_APP_API_URL` **được nhúng lúc build**, nên phải là địa chỉ Gateway mà **trình duyệt** truy cập được (`http://localhost:8080`), không phải tên container `api-gateway`.
- Cache: tệp `/static/*` có mã hash trong tên → cache 1 năm; `index.html` không cache → bản mới có hiệu lực ngay ([nginx.conf](../fe/nginx.conf)).
- Header bảo mật: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (chống clickjacking), `Referrer-Policy` ([security-headers.conf](../fe/security-headers.conf)).
- **77 unit test** (Jest + Testing Library): lớp API, STOMP, định dạng, id, phân quyền, kỳ báo cáo, xuất CSV, số tiền bằng chữ, và **luồng màn hình theo use case** ([useCaseFlows.test.js](../fe/src/pages/useCaseFlows.test.js)).
- **E2E trên Chrome thật**: `e2e/fe_smoke_v4.mjs` (72 kiểm tra luồng khám qua giao diện) và `e2e/fe_pages_v4.mjs` (47 kiểm tra quét mọi trang theo 6 vai trò), đều đạt ngày 22/11/2026.

---

## Phần E. Những điều Linh cần biết về backend (để trả lời câu hỏi chéo)

| Câu hỏi backend có thể hỏi Linh | Trả lời ngắn từ góc FE |
|---|---|
| Hệ thống có mấy service? FE gọi thế nào? | 6 service nghiệp vụ + Gateway + Eureka; FE chỉ gọi Gateway 8080 |
| 401 và 403 khác nhau? | 401 = chưa đăng nhập / token hết hạn → FE tự refresh; 403 = sai vai trò → FE báo không có quyền |
| Vì sao thu tiền xong phiếu không có ngay? | Phiếu phát bất đồng bộ qua RabbitMQ + Redis; FE hiện "Đang cấp số…" và tự tải lại |
| Thông báo realtime đi đường nào? | Service nghiệp vụ → RabbitMQ → notification-service → WebSocket qua Gateway `/ws` → FE |
| Ảnh X-quang bảo vệ thế nào khi thẻ `<img>` không gửi được JWT? | FE xin **URL ký tạm** (có hạn 1 giờ) qua API có JWT rồi gắn vào `<img>`; màn hình khám tự xin lại khi sắp hết hạn, còn bệnh án chỉ tải khi bấm "Xem ảnh" ([MedicalEntry#L16-L60](../fe/src/components/shared/MedicalEntry.js#L16-L60)) |
| Hai thu ngân cùng thu một hóa đơn? | Backend chặn (409, `BILL_1403`); FE đóng hộp thoại, hiện câu hướng dẫn và tự tải lại bảng kê ([InvoiceDetailPage#L56](../fe/src/pages/Reception/InvoiceDetailPage.js#L56)) |
