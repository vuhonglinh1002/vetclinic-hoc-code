# 12. Lộ trình học cho kỳ bảo vệ và kịch bản demo

Mục tiêu của Linh khi vào phòng bảo vệ:
1. Nói trôi chảy **3 phút** về giao diện UI/UX (thiết kế → công nghệ → điểm kỹ thuật).
2. **Thao tác demo** trơn tru, không lúng túng, biết xử lý khi có sự cố.
3. Trả lời mọi câu ★ và ★★ ở [11_CAU_HOI_BAO_VE.md](11_CAU_HOI_BAO_VE.md), kèm ví dụ trên màn hình.
4. Khi hội đồng chỉ một nút trên màn hình, **mở đúng file code** và nói được nó gọi API nào.

Ngày bảo vệ chưa ghi trong tài liệu, nên có bản **14 ngày** và bản **5 ngày**. Mỗi ngày khoảng 3 giờ.
Phần backend nên đọc thêm (mức hiểu, không cần code): [hoc-microservice/01](../hoc-microservice/01_MICROSERVICE_LA_GI.md), [03](../hoc-microservice/03_API_GATEWAY.md), [04](../hoc-microservice/04_XAC_THUC_JWT_XUYEN_SERVICE.md), [13](../hoc-microservice/13_WEBSOCKET_THONG_BAO.md), [17](../hoc-microservice/17_LUONG_NGHIEP_VU_DAU_CUOI.md).

---

## 0. Chuẩn bị (trước ngày 1)

- [ ] `docker compose down -v && docker compose up -d --build`, chờ `docker compose ps` đủ 13 container `healthy`; mở `http://localhost:3000`.
- [ ] Đăng nhập thử đủ 6 tài khoản (mật khẩu `Admin@123`): `admin`, `letan_hoa`, `bs_tien`, `ktv_lab_minh`, `ktv_cdha_dung`, `khach_lan`.
- [ ] Chạy được FE ở chế độ dev: `cd fe && npm install && npm start`; chạy test `CI=true npm test` (77 đạt).
- [ ] Mở VS Code, ghim các tab: `api/client.js`, `api/stomp.js`, `contexts/AuthContext.js`, `contexts/NotificationContext.js`, `hooks/useAsync.js`, `pages/Reception/InvoiceDetailPage.js`, `pages/Reception/QueuePage.js`, `pages/Paraclinic/QueuePage.js`.

---

## 1. Lộ trình 14 ngày

| Ngày | Chủ đề | Đọc | Thực hành | Đầu ra |
|---|---|---|---|---|
| **1** | Bức tranh chung: hệ thống làm gì, 6 vai trò, kiến trúc microservice ở mức "FE chỉ nói chuyện với Gateway" | [00](00_MUC_LUC.md), [01 Phần B, E](01_KIEN_THUC_DA_AP_DUNG.md), [hoc-microservice/01](../hoc-microservice/01_MICROSERVICE_LA_GI.md) | Đăng nhập 6 vai trò, đi hết menu mỗi vai trò | Vẽ tay sơ đồ: Trình duyệt → Gateway → 6 service, đường WebSocket |
| **2** | React nền tảng + cấu trúc dự án | [01 Phần A](01_KIEN_THUC_DA_AP_DUNG.md), [02](02_REACT_VA_CAU_TRUC_DU_AN.md) | Đọc `index.js` → `App.js` → một trang đơn giản (`InvoicesPage`) và chỉ ra state, effect, props | Trả lời A1, A3–A6 |
| **3** | Hook tự viết + bộ component chung | [02 §4–5](02_REACT_VA_CAU_TRUC_DU_AN.md) | Đọc `useAsync`, `useAction`, `AsyncView`, `FormDialog`; thử gõ nhanh ô tìm kiếm khách hàng và quan sát tab Network (chỉ một request sau khi dừng gõ) | Giải thích được "số vé" của `useAsync` và chống bấm đúp |
| **4** | Đăng nhập, phiên, phân quyền | [03](03_DANG_NHAP_PHIEN_PHAN_QUYEN.md) | Làm 4 bài "Thử tận tay" ở [03 §7](03_DANG_NHAP_PHIEN_PHAN_QUYEN.md) (storage, trang 403, token sai → một lời gọi refresh, đăng xuất hai tab) | Trả lời B1–B7; **thuộc** giải thích single-flight refresh |
| **5** | Lớp gọi API, lỗi, múi giờ | [04](04_LOP_GOI_API_VA_XU_LY_LOI.md) | Cố tình gây lỗi: tiếp nhận một thú cưng hai lần (`CLIN_1306`), đặt lịch thiếu lý do, giảm giá vượt hóa đơn; xem câu thông báo | Trả lời C1–C3, C6, C7 |
| **6** | Thông báo realtime | [05](05_THONG_BAO_REALTIME_STOMP.md), [hoc-microservice/13](../hoc-microservice/13_WEBSOCKET_THONG_BAO.md) | F12 → Network → WS xem frame `CONNECT`/`SUBSCRIBE`/`MESSAGE`; 2 trình duyệt (Lễ tân + Bác sĩ) thấy toast; `docker compose restart notification-service` xem chấm chuông xám rồi xanh | Trả lời D1–D5 |
| **7** | **Ôn tuần 1** | [11](11_CAU_HOI_BAO_VE.md) mục A–D | Nhờ Khởi / Hiển hỏi ngẫu nhiên 15 câu | Đánh dấu câu còn yếu |
| **8** | Cổng chủ nuôi | [06](06_MAN_HINH_CHU_NUOI.md) | Đăng ký tài khoản mới, thêm thú cưng, đặt lịch ngày mai, đổi lịch, hủy lịch | Kể lại luồng đặt lịch kèm API |
| **9** | Lễ tân + thu ngân | [07](07_MAN_HINH_LE_TAN_THU_NGAN.md) | Tiếp nhận vãng lai → thu phí (thấy "Đang cấp số…" nếu kịp) → phân công Bác sĩ → đổi Bác sĩ (số phiếu giữ nguyên) | Trả lời C4, C5, E1–E2; giải thích "thu trước – xếp hàng sau" |
| **10** | Bác sĩ + Lab + CĐHA | [08](08_MAN_HINH_BAC_SI_VA_CLS.md) | Chạy trọn: gọi → khám → sinh hiệu → chỉ định XN + X-quang → thu tiền → Lab bắt đầu, lấy mẫu, nhập chỉ số → CĐHA tải ảnh `docs/demo-images/` → Bác sĩ GĐ 2 → kết luận → kê đơn → chốt | Trả lời E3–E6 |
| **11** | Bán thuốc, Admin, báo cáo | [07 §5](07_MAN_HINH_LE_TAN_THU_NGAN.md), [09](09_MAN_HINH_QUAN_TRI.md) | Thu tiền cuối + bán thuốc; Admin đổi giá dịch vụ, nhập kho, xem báo cáo, khóa / mở khóa `bs_mai` (xem cảnh báo bên Lễ tân) | Trả lời E7 và câu tự kiểm tra file 09 |
| **12** | UX, triển khai, kiểm thử | [10](10_UX_GIAO_DIEN_TRIEN_KHAI_KIEM_THU.md) | Thu nhỏ cửa sổ < 860 px xem responsive; in bảng kê; đổi theme; đọc `Dockerfile`, `nginx.conf`; chạy `npm test`, `npm run build` | Trả lời F1–F5 |
| **13** | **Luyện bài nói 3 phút + demo** | Mục 3, 4 bên dưới | Bấm giờ, ghi âm, chạy demo 3 lần liên tiếp không vấp; luyện "mở code theo yêu cầu" (người khác đọc tên nút → mở đúng file trong 10 giây) | Bài nói ≤ 3 phút, demo ≤ thời lượng nhóm cho |
| **14** | **Tổng duyệt cùng nhóm** | Toàn bộ [11](11_CAU_HOI_BAO_VE.md) | Diễn tập đủ 3 người trên **máy demo thật + máy chiếu**; kiểm âm lượng, độ phân giải, phóng to trình duyệt (Ctrl + +) | Danh sách sự cố + cách xử lý (mục 5) |

## 2. Lộ trình gấp 5 ngày

| Ngày | Nội dung bắt buộc |
|---|---|
| 1 | [00](00_MUC_LUC.md), [01](01_KIEN_THUC_DA_AP_DUNG.md), [02 §1, §4](02_REACT_VA_CAU_TRUC_DU_AN.md) |
| 2 | [03](03_DANG_NHAP_PHIEN_PHAN_QUYEN.md), [04 §1, §3](04_LOP_GOI_API_VA_XU_LY_LOI.md), [05](05_THONG_BAO_REALTIME_STOMP.md) |
| 3 | [07](07_MAN_HINH_LE_TAN_THU_NGAN.md), [08](08_MAN_HINH_BAC_SI_VA_CLS.md) + chạy trọn một ca trên giao diện |
| 4 | [06](06_MAN_HINH_CHU_NUOI.md), [09](09_MAN_HINH_QUAN_TRI.md), [10](10_UX_GIAO_DIEN_TRIEN_KHAI_KIEM_THU.md) lướt |
| 5 | Mọi câu ★ ở [11](11_CAU_HOI_BAO_VE.md) + luyện demo 3 lần + tổng duyệt |

---

## 3. Dàn ý bài nói 3 phút

| Thời gian | Nội dung | Màn hình / slide |
|---|---|---|
| 0:00 – 0:40 | **Thiết kế**: khảo sát biểu mẫu thật, User Journey Map chủ nuôi và lễ tân, prototype Figma, quy chuẩn màu trạng thái (vàng chờ, xanh dương đang xử lý, xanh lá xong, đỏ khẩn) | Ảnh Figma + bảng màu |
| 0:40 – 1:30 | **Công nghệ và kiến trúc FE**: React SPA, 6 khu vực theo vai trò, chặn trang theo vai trò (bảo mật thật ở backend), mọi request đi qua **một** cổng Gateway | Sơ đồ Trình duyệt → Gateway |
| 1:30 – 2:20 | **Ba điểm kỹ thuật**: (1) tự làm mới token **một lời gọi duy nhất** vì backend xoay vòng refresh token; (2) **thông báo realtime** STOMP tự viết + polling dự phòng; (3) xử lý **nhất quán sau**: "Đang cấp số thứ tự…" sau khi thu tiền | Code `client.js` / ảnh toast |
| 2:20 – 3:00 | **Kiểm thử và kết quả**: 77 unit test, e2e điều khiển Chrome thật (72 kiểm tra luồng khám, 47 kiểm tra quét trang), responsive, in phiếu → chuyển sang demo | Ảnh kết quả test |

Câu mở gợi ý: *"Em phụ trách toàn bộ giao diện, từ khảo sát, thiết kế Figma đến cài đặt React và kết nối với hệ thống microservice qua API Gateway. Em xin trình bày ngắn rồi demo trực tiếp một ca khám."*

---

## 4. Kịch bản demo

Chuẩn bị: **3 cửa sổ trình duyệt** (Chrome thường, Chrome ẩn danh, Edge) để đăng nhập 3 tài khoản cùng lúc — mỗi cửa sổ có kho lưu phiên riêng. Đặt cạnh nhau hoặc dùng Alt+Tab. Phóng to 110–125% cho máy chiếu.

- Cửa sổ A: **Lễ tân** `letan_hoa`
- Cửa sổ B: **Bác sĩ** `bs_tien`
- Cửa sổ C: lần lượt **KTV Lab** `ktv_lab_minh` → **KTV CĐHA** `ktv_cdha_dung` → **Chủ nuôi** `khach_lan` → **Admin** `admin`

### 4.1. Bản đầy đủ (~8–10 phút)

| # | Cửa sổ | Thao tác | Nói gì (điểm nhấn) |
|---|---|---|---|
| 1 | C (chưa đăng nhập) | Mở trang chủ, kéo tới khung giờ trống | "Khách xem khung giờ trống mà không cần đăng nhập; sức chứa mỗi khung = số Bác sĩ đang làm × 2" |
| 2 | C | Đăng nhập `khach_lan` → Đặt lịch khám → chọn Milo, ngày mai, khung giờ, lý do → Gửi | "Kiểm tra form ở giao diện trước; lịch ở trạng thái Chờ xác nhận" |
| 3 | A | Lễ tân → Lịch hẹn → thấy lịch mới (có chuông thông báo) → Xác nhận | "Thông báo realtime qua WebSocket" |
| 4 | A | Tiếp nhận khách → tab **Khách vãng lai** → tìm "Lan" → chọn **Lu** → chọn Bác sĩ (thấy "gợi ý ít người chờ nhất") → Tiếp nhận | "Ca mới ở trạng thái Chờ nộp phí khám, chưa vào hàng đợi" |
| 5 | A | Bấm **Thu phí khám** → xác nhận thu | "Thu xong hệ thống phát số thứ tự bất đồng bộ; nếu chậm giao diện hiện **Đang cấp số thứ tự…** rồi tự cập nhật" → chỉ khối "Phiếu xếp hàng" |
| 6 | B | Bác sĩ → Hàng đợi của tôi: phiếu vừa xuất hiện (toast) → **Gọi** → **Bắt đầu khám** → nhập cân nặng 4,5 kg, thân nhiệt 39,2 → Bắt đầu | "Gọi chỉ báo khách, không đổi thứ tự" |
| 7 | B | Tab **Dịch vụ & cận lâm sàng** → chọn "Xét nghiệm tổng phân tích tế bào máu (CBC)" + "Chụp X-quang kỹ thuật số" → Chỉ định | "Ca chuyển Chờ kết quả, Bác sĩ được giải phóng, giao diện tự về hàng đợi" |
| 8 | A | Thu ngân → tab **Xét nghiệm / CĐHA** → mở ca → thu 2 hóa đơn | "Mỗi dịch vụ một hóa đơn; thu xong mới có phiếu phòng" |
| 9 | C | Đăng nhập `ktv_lab_minh` → hàng đợi có phiếu → Gọi → Bắt đầu → **Đã lấy mẫu** → Nhập kết quả: nhập **đủ 4 chỉ số** của gói CBC, cho RBC thấp (ví dụ 4,2; khoảng của mèo 5–10) → Lưu | "Khoảng tham chiếu theo loài; kết quả thấp sẽ tô vàng" |
| 10 | C | Đăng xuất → `ktv_cdha_dung` → Bắt đầu → Nhập kết quả: mô tả, kết luận, chọn ảnh `docs/demo-images/usg-miu.png` → Lưu | "Kiểm tra đuôi và dung lượng ở giao diện, backend kiểm nội dung tệp" |
| 11 | B | Toast **"Có ca đã đủ kết quả"** → hàng đợi: ca có huy hiệu Có kết quả đứng đầu → **Bắt đầu giai đoạn 2** → xem kết quả (RBC tô vàng, ảnh X-quang) | "Ảnh dùng URL ký tạm vì thẻ img không gửi được token" |
| 12 | B | Tab Kết luận (chẩn đoán) → Đơn thuốc (chọn 1 thuốc, liều, tần suất) → Chốt ca | "Nháp kết luận lưu sessionStorage; chốt ca khóa hồ sơ" |
| 13 | A | Thu ngân → tab Chốt ca → mở ca → **Xác nhận hoàn tất ca** (hoặc thu phần còn lại) → mục Thuốc theo đơn: hóa đơn nháp tự xuất hiện → **Thu tiền thuốc** | "Hóa đơn thuốc do hệ thống tự tạo khi Bác sĩ chốt ca; thu tiền và trừ kho cùng một giao dịch" |
| 14 | C | Đăng xuất → `khach_lan` → Lịch sử khám bệnh → Lu → **Xem chi tiết** ở đợt khám mới nhất: kết quả tô màu → **Xem ảnh**; Thông báo: dòng thời gian các thông báo | "Chủ nuôi chỉ xem được thú cưng của mình; ảnh chỉ được cấp liên kết tạm khi bấm xem" |
| 15 | C | Đăng xuất → `admin` → Báo cáo & thống kê: doanh thu hôm nay; Thuốc & kho: tồn kho đã giảm | "Báo cáo đọc từ CSDL riêng dựng từ sự kiện" |
| 16 | bất kỳ | Thu nhỏ cửa sổ (responsive), đổi theme sáng / tối | "Giao diện dùng được trên máy tính bảng" |

### 4.2. Bản rút gọn (~4 phút, nếu bị giới hạn thời gian)

Bước 4 → 5 → 6 → 7 → (nói "thu tiền CLS tương tự") 8 → 9 → 11 → 14. Chuẩn bị sẵn một ca đã qua bước 10 trong cửa sổ khác để nhảy cóc nếu cần.

### 4.3. Lưu ý khi demo

- **Đừng demo tiếp nhận lịch hẹn vừa đặt cho ngày mai**: check-in chỉ nhận lịch **đã xác nhận và đúng ngày hôm nay** (`APPT_1205`). Dùng **khách vãng lai** cho phần tiếp nhận.
- Một thú cưng chỉ có một đợt khám mở: nếu Lu đang có ca dở từ lần tập trước → `CLIN_1306`. Trước buổi bảo vệ chạy lại `docker compose down -v && docker compose up -d --build` để dữ liệu sạch, hoặc dùng thú cưng khác.
- Bác sĩ đang có ca "Đang khám" thì không gọi được ca khác: chốt hoặc hủy ca dở trước.
- Nhập kết quả xét nghiệm phải nhập **đủ chỉ số của gói**, thiếu sẽ bị từ chối.
- Mở sẵn **video demo dự phòng** (Khởi đã quay) trên máy.

---

## 5. Sự cố khi demo và cách xử lý

| Hiện tượng | Nguyên nhân thường gặp | Xử lý nhanh |
|---|---|---|
| Trang trắng / "Không kết nối được máy chủ" | Backend chưa lên đủ | `docker compose ps`, chờ `healthy`; tải lại trang |
| Mọi API báo lỗi CORS | Mở FE ở cổng / địa chỉ khác `localhost:3000` | Dùng đúng `http://localhost:3000` |
| Chấm chuông màu xám, không có toast | WebSocket chưa kết nối | Tải lại trang; polling vẫn cập nhật sau 15–30 giây; bấm "Làm mới" |
| Thu tiền xong chưa thấy số thứ tự | Phiếu phát bất đồng bộ | Chờ 1–2 giây (giao diện tự tải lại); nhấn mạnh đây là thiết kế |
| Ảnh không hiện | Trong bệnh án phải bấm "Xem ảnh" mới tải; hoặc URL ký tạm đã hết hạn | Bấm "Xem ảnh" (bệnh án) hoặc tải lại trang (màn hình khám) |
| Nút "Thu tiền thuốc" bị mờ | Vừa sửa số lượng / giảm giá mà chưa lưu | Bấm "Lưu thay đổi" trước |
| Bị đưa về trang đăng nhập | Refresh Token hết hạn / đăng nhập cùng tài khoản ở nơi khác rồi đăng xuất | Đăng nhập lại; mỗi vai trò dùng một cửa sổ riêng |
| Đăng nhập báo sai quá nhiều lần (429) | Gõ sai 5 lần | Chờ 15 phút hoặc nhờ Khởi `docker compose restart auth-service` |
| Máy / mạng hỏng hẳn | – | Chiếu video demo dự phòng |

---

## 6. Bảng tự đánh giá

**Nói được không cần tài liệu:**
- [ ] Công nghệ FE thật (CRA, React 19, CSS thuần, `fetch`, STOMP tự viết) và vì sao khác tài liệu
- [ ] SPA, component / props / state, `useEffect` + dọn dẹp, Context
- [ ] 4 hook tự viết, đặc biệt "số vé" của `useAsync` và chống bấm đúp
- [ ] Đăng nhập → lưu phiên → gắn token → 401 → refresh **một lần** → gọi lại
- [ ] Vì sao chặn trang ở FE không phải là bảo mật
- [ ] FE chỉ gọi Gateway; CORS ở Gateway
- [ ] STOMP: `CONNECT` kèm JWT, `SUBSCRIBE` 2 loại kênh, nối lại backoff, polling dự phòng
- [ ] "Đang cấp số thứ tự…" và hóa đơn thuốc nháp: nhất quán sau trên giao diện
- [ ] Ảnh qua URL ký tạm
- [ ] Hệ màu trạng thái, responsive, in, accessibility
- [ ] Docker multi-stage, nginx SPA fallback, cache, header bảo mật
- [ ] 77 unit test, 2 bộ e2e trên Chrome thật

**Làm được trên máy:**
- [ ] Chạy demo đầy đủ không vấp, dưới thời lượng cho phép
- [ ] Mở đúng file code khi được chỉ vào một nút bất kỳ
- [ ] Dựng lại hệ thống sạch trước buổi bảo vệ

**Thành thật về giới hạn:**
- [ ] Không có app di động, màn hình sảnh TV, quên mật khẩu tự phục vụ, đa ngôn ngữ
- [ ] Token ở `localStorage` có rủi ro XSS (đã giảm thiểu, nêu hướng cookie `HttpOnly`)
- [ ] Lịch sử thông báo mất khi notification-service khởi động lại
