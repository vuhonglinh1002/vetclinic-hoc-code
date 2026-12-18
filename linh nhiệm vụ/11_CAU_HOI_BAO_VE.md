# 11. Câu hỏi bảo vệ cho phần của Linh

Cách dùng: che câu trả lời, tự nói thành tiếng 30–60 giây, rồi so. Khi nói nên kèm **một ví dụ trên màn hình** (mở được ngay khi demo).
Mức: ★ chắc chắn bị hỏi, ★★ hiểu sâu, ★★★ phản biện / bẫy.

---

## A. Công nghệ và cấu trúc

**A1 ★ Frontend dùng công nghệ gì?**
React 19, Create React App, React Router 6, JavaScript, CSS thuần, `fetch`, WebSocket với STOMP tự viết. Không dùng Redux, Axios, UI library.

**A2 ★★★ Báo cáo ghi Vite / TypeScript / Tailwind / Ant Design / Axios, sao code không có?**
Thành thật: kế hoạch ban đầu ghi như vậy; khi làm, nhóm chốt Create React App + CSS thuần + `fetch` để ít phụ thuộc, tự viết lớp gọi API (tự gắn token, tự refresh) và bộ component theo đúng thiết kế Figma. Chỗ lệch này đã ghi trong danh sách sửa tài liệu. (Nếu báo cáo đã sửa thì nói "báo cáo bản cuối đã cập nhật".)

**A3 ★ SPA là gì? Ưu nhược?**
Một trang HTML, JS tự vẽ lại khi chuyển trang, chỉ lấy JSON từ API. Ưu: nhanh, tách hẳn FE / BE. Nhược: lần tải đầu nặng hơn, SEO kém (không quan trọng với phần mềm nội bộ phòng khám), cần cấu hình nginx trả `index.html` cho mọi đường dẫn.

**A4 ★ State quản lý thế nào? Sao không Redux?**
Toàn cục chỉ có người đăng nhập và thông báo → 2 Context (`AuthContext`, `NotificationContext`). Dữ liệu từng trang tải riêng bằng hook `useAsync`. Ít trạng thái chia sẻ nên Redux là thừa.

**A5 ★★ Kể các hook tự viết và tác dụng.**
`useAsync` (tải dữ liệu, chống kết quả cũ ghi đè bằng số vé), `useAction` (thao tác ghi, chống bấm đúp, thông báo lỗi thân thiện), `usePolling` (hỏi lại định kỳ khi tab hiển thị), `useDebounced` (chờ gõ xong 350 ms mới tìm).

**A6 ★★ `useEffect` dọn dẹp để làm gì? Ví dụ.**
Hàm trả về của `useEffect` chạy khi rời trang hoặc phụ thuộc đổi: đóng WebSocket khi đăng xuất, xóa hẹn giờ polling, bỏ lắng nghe sự kiện. Không dọn thì rò rỉ kết nối / gọi API sau khi đã rời trang.

## B. Đăng nhập và bảo mật phía giao diện

**B1 ★ Đăng nhập xong token lưu ở đâu, gửi thế nào?**
`localStorage` nếu "Ghi nhớ", không thì `sessionStorage`. Mỗi request gắn `Authorization: Bearer <accessToken>` trong `client.js`.

**B2 ★★ Access Token hết hạn thì sao?**
Backend trả 401 → `request()` gọi `/auth/refresh` lấy cặp token mới → gọi lại request cũ; người dùng không thấy gì. Refresh thất bại → xóa phiên, về trang đăng nhập.

**B3 ★★★ Nhiều request cùng hết hạn một lúc thì refresh mấy lần? Vì sao quan trọng?**
**Một lần.** Biến `refreshing` giữ Promise đang chạy, các request sau chờ chung ([client.js#L43-L64](../fe/src/api/client.js#L43-L64)). Backend xoay vòng Refresh Token, token chỉ dùng một lần; gửi trùng bị coi là đánh cắp → backend thu hồi mọi phiên, người dùng bị đá ra. Có unit test riêng.

**B4 ★★★ Lưu token ở localStorage có an toàn không?**
Rủi ro là XSS: mã độc chèn vào trang đọc được token. Giảm thiểu: React tự escape nội dung, không dùng `dangerouslySetInnerHTML`; Access Token 30 phút; Refresh Token xoay vòng, phát hiện dùng lại; header bảo mật ở nginx. Hướng tốt hơn: Refresh Token trong cookie `HttpOnly` + CSP.

**B5 ★ Phân quyền trên giao diện làm thế nào? Có đủ an toàn không?**
`RequireRole` bọc route, menu theo vai trò. **Không phải lớp bảo mật**: chỉ để trải nghiệm. Bảo mật thật ở backend (Gateway 401, service 403). Sửa JS vào trang Admin thì mọi API vẫn trả 403.

**B6 ★★ Đăng nhập xong chuyển về đâu?**
Về trang đang định vào trước đó nếu hợp lệ (cùng site, đúng vai trò), không thì trang chủ của vai trò. Chặn đường dẫn `//...` để không bị lợi dụng chuyển sang site khác (open redirect).

**B7 ★★ Tài khoản bị khóa khi đang dùng thì giao diện thế nào?**
Mở lại ứng dụng: `GET /auth/me` xác nhận lại. Access Token còn hạn thì vẫn gọi được tới tối đa 30 phút; lần refresh tiếp theo bị từ chối → về đăng nhập. Đăng nhập lại nhận `AUTH_1107` "Tài khoản đã bị khóa…".

## C. Giao tiếp với backend microservice

**C1 ★ FE gọi bao nhiêu service? Gọi thế nào?**
Dữ liệu từ 6 service nghiệp vụ, nhưng FE **chỉ gọi một địa chỉ**: Gateway `localhost:8080`; Gateway định tuyến theo tiền tố URL. Danh sách ở `endpoints.js`.

**C2 ★★ CORS là gì, cấu hình ở đâu?**
Trình duyệt chặn gọi khác origin (3000 → 8080) nếu server không cho phép. Cấu hình **chỉ ở Gateway** (`allowed-origin-patterns` có `http://localhost:3000`). FE không cần làm gì.

**C3 ★ Lỗi từ backend hiển thị thế nào?**
Backend trả `errorCode` (ví dụ `CLIN_1306`); `client.js` ném `ApiError`; `errorText` đổi sang câu hướng dẫn tiếng Việt nếu có trong `ERROR_HINTS`, không thì dùng message backend. Lỗi theo trường hiện ngay dưới ô nhập.

**C4 ★★★ Thu phí khám xong sao số thứ tự không hiện ngay? Đó có phải lỗi?**
Không phải lỗi. Backend phát phiếu **bất đồng bộ** (sự kiện RabbitMQ → clinical ghi Redis), thường < 1 giây. Giao diện hiện "Đã thu tiền. Đang cấp số thứ tự…" và tự tải lại mỗi 1,5 giây tới khi thấy phiếu (tối đa 20 giây). Đây là **nhất quán sau** của microservice được xử lý trên giao diện. Tương tự hóa đơn thuốc nháp sau khi chốt ca.

**C5 ★★ Hai thu ngân cùng thu một hóa đơn?**
Nút có chống bấm đúp ở FE; nếu hai máy khác nhau thì backend chặn (409 `BILL_1403` / `SYS_1005`), FE đóng hộp thoại, hiện "Hóa đơn này đã được thanh toán" và tự tải lại bảng kê.

**C6 ★★ Id trong hệ thống là gì, FE xử lý ra sao?**
UUID dạng chuỗi. Không ép sang số; so sánh bằng `sameId` (chuỗi) vì id từ URL / ô chọn luôn là chuỗi.

**C7 ★★ Giờ hiển thị có lệch không khi máy người dùng đặt múi giờ khác?**
Không: `formatDateTime` luôn định dạng theo `Asia/Ho_Chi_Minh`; ngày (`2026-11-22`) tách chuỗi, không qua `new Date()` nên không lùi ngày.

## D. Thông báo thời gian thực

**D1 ★ Thông báo realtime làm thế nào?**
WebSocket tới Gateway `/ws` (chuyển tới notification-service), giao thức STOMP tự viết: `CONNECT` kèm JWT, `SUBSCRIBE` kênh riêng `/user/queue/notifications` và kênh vai trò `/topic/role/<VAI_TRÒ>`, nhận `MESSAGE` → chuông + toast + màn hình tự làm mới.

**D2 ★★ Vì sao JWT trong frame CONNECT chứ không trên URL / header?**
Trình duyệt không cho gắn header khi mở WebSocket; token trên URL bị ghi vào log, lịch sử → lộ.

**D3 ★★ WebSocket rớt thì sao?**
Tự nối lại sau 2, 4, 8, 16, 30 giây (backoff); token hết hạn thì refresh trước. Trong lúc rớt, các màn hình vẫn đúng nhờ **polling 15–30 giây** khi tab đang hiển thị.

**D4 ★★★ Sao không tự viết logic cập nhật dữ liệu từ nội dung thông báo cho nhanh?**
Thông báo chỉ là **tín hiệu**; trang luôn tải lại dữ liệu thật từ API → không bao giờ hiển thị sai nếu thông báo trùng, thiếu hay đến sai thứ tự.

**D5 ★★ Tại sao tự viết STOMP thay vì dùng thư viện?**
Chỉ cần 3 lệnh, backend dùng WebSocket thuần (không SockJS); ~60 dòng, dễ kiểm thử bằng WebSocket giả, không thêm phụ thuộc.

## E. Nghiệp vụ trên màn hình (hội đồng hay hỏi khi xem demo)

**E1 ★ Vì sao ca vừa tiếp nhận chưa có trong hàng đợi Bác sĩ?**
Quy tắc v4.0: nộp phí khám xong mới phát phiếu. Ca nằm ở mục "Chờ nộp phí khám" trên bảng điều phối. Ca cấp cứu thì không chờ nộp phí: hệ thống tự phát phiếu ưu tiên cao nhất ngay sau khi tiếp nhận (qua sự kiện, thường dưới 1 giây).

**E2 ★ Gợi ý Bác sĩ ít người chờ nhất lấy ở đâu?**
Backend tính (`suggestedDoctorId`) từ số phiếu chờ trên Redis; FE chỉ đánh dấu "gợi ý". Lễ tân vẫn được chọn Bác sĩ khác, kể cả đang bận.

**E3 ★ "Gọi" và "Bắt đầu" khác nhau?**
"Gọi" chỉ báo khách vào phòng, không đổi thứ tự hay trạng thái (khách vắng thì gọi người khác, quay lại thì gọi lại). "Bắt đầu" chuyển dịch vụ / ca sang đang thực hiện.

**E4 ★ Kết quả xét nghiệm tô màu thế nào?**
Backend so giá trị với khoảng tham chiếu **theo loài** và trả `LOW / NORMAL / HIGH`; FE tô vàng / xanh / đỏ.

**E5 ★★ Ảnh X-quang hiển thị bằng cách nào khi `<img>` không gửi được token?**
Xin URL ký tạm (hạn 1 giờ) qua API có JWT rồi gắn vào `<img>`; ở màn hình khám, gần hết hạn hoặc ảnh lỗi thì tự xin lại. Trong bệnh án, ảnh chỉ tải khi bấm "Xem ảnh" (một thú cưng có thể có hàng chục ảnh); hết hạn thì báo và bấm lại.

**E6 ★★ Hủy dịch vụ X-quang đã nộp tiền thì có hoàn không?**
Hộp thoại bắt chọn nguyên nhân: khách tự hủy → không hoàn; phòng khám không làm được → hoàn tiền (hóa đơn "Đã hoàn tiền"). Phí khám không bao giờ hoàn.

**E7 ★ Thiếu thuốc trong kho khi thu tiền thuốc?**
FE cảnh báo trước (vượt tồn, dưới mức tối thiểu) và chặn lưu số vượt tồn; nếu vẫn thiếu lúc thu, backend rollback (`PHARM_1406`), FE hiện "Kho không đủ thuốc… hãy sửa số lượng" và tải lại tồn kho mới. Sửa số lượng mà chưa bấm "Lưu thay đổi" thì nút thu tiền bị khóa, vì backend thu theo số đã lưu.

## F. Thiết kế, UX, kiểm thử

**F1 ★ Quy chuẩn màu trạng thái?**
Vàng = chờ / chú ý; xanh dương = đang xử lý; xanh lá = xong; đỏ = khẩn / bất thường; tím = chờ bên khác; xám = đã hủy. Đặt một chỗ trong `labels.js`.

**F2 ★★ Responsive làm thế nào?**
CSS media query ≤ 860 px: 1 cột, sidebar thành menu trượt, bảng cuộn ngang. Đã kiểm nhiều độ phân giải (Tuần 12).

**F3 ★★ Accessibility có gì?**
Skip link, `<dialog>` gốc quản lý focus, `role="alert"` / `"status"`, nhãn cho mọi ô nhập, `aria-*`.

**F4 ★ Kiểm thử frontend thế nào?**
77 unit test (lớp API, STOMP, định dạng, phân quyền, kỳ báo cáo, và các luồng màn hình theo từng use case như "hóa đơn đã thu ở nơi khác thì báo lỗi và tải lại") + 2 bộ e2e điều khiển Chrome thật: luồng khám đầy đủ (72 kiểm tra) và quét mọi trang theo 6 vai trò (47 kiểm tra), đều đạt.

**F5 ★★ Triển khai giao diện thế nào?**
Docker multi-stage: Node build → nginx phục vụ tệp tĩnh, SPA fallback, cache theo hash, header bảo mật; cổng 3000; địa chỉ Gateway nhúng lúc build.

## G. Câu hỏi bẫy về phạm vi

| Câu hỏi | Trả lời đúng |
|---|---|
| Có app di động không? | Không; web responsive dùng được trên máy tính bảng / điện thoại |
| Có màn hình gọi số ở sảnh (TV) không? | Chưa (ngoài phạm vi); chủ nuôi nhận số và lời gọi qua thông báo trên Portal |
| Có quên mật khẩu tự phục vụ không? | Không; Lễ tân / Admin đặt lại mật khẩu |
| Có đa ngôn ngữ không? | Không, chỉ tiếng Việt |
| `fe/legacy-mock` là gì? | Bản giao diện mock cũ dùng localStorage, giữ tham khảo, không được build |
