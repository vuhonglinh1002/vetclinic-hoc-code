# Nhiệm vụ của Vũ Hồng Linh trong đồ án VetClinic (PawCare)

Bộ tài liệu này gom toàn bộ phần việc Linh đảm nhận (Tuần 1 → Tuần 13), giải thích kiến thức đã dùng và đi theo từng luồng giao diện: **màn hình nào → gọi hàm nào → gửi request nào qua Gateway → backend ghi gì → giao diện cập nhật ra sao**.

Mọi liên kết đến code đều bấm được trong VS Code (đường dẫn tương đối tính từ thư mục `linh nhiệm vụ/`, có số dòng `#Lxx`).

**Nguồn xác định phần việc:** [BANG_TONG_HOP_LICH_TRINH_TOAN_KHOA.md](../docs/BANG_TONG_HOP_LICH_TRINH_TOAN_KHOA.md), [KE_HOACH_VA_LICH_TRINH_DO_AN_TOT_NGHIEP.md](../docs/KE_HOACH_VA_LICH_TRINH_DO_AN_TOT_NGHIEP.md) và mã nguồn `fe/`. Phân công nhóm: Hiển và Khởi làm backend, **Linh làm toàn bộ `fe/`**, thiết kế UI/UX, slide và **thao tác demo khi bảo vệ**.

---

## ⚠️ Đọc trước: tài liệu ghi khác mã thật

Kế hoạch và bảng tổng hợp ghi frontend dùng **Vite + TypeScript + TailwindCSS / Ant Design + Axios**. Mã thật (đã chốt, quyết định D8 trong [DANH_SACH_SUA_TAI_LIEU_V4.md](../DANH_SACH_SUA_TAI_LIEU_V4.md)) dùng:

| Tài liệu ghi | Mã thật | Ở đâu |
|---|---|---|
| Vite | **Create React App** (`react-scripts 5.0.1`), React **19** | [fe/package.json](../fe/package.json) |
| TypeScript | **JavaScript** | `fe/src/**/*.js` |
| TailwindCSS / Ant Design | **CSS thuần** + biến CSS, bộ component tự viết | [fe/src/styles/](../fe/src/styles/ui.css), [components/ui/index.js](../fe/src/components/ui/index.js) |
| Axios + interceptor | **`fetch`** + lớp bọc tự viết (tự gắn token, tự refresh) | [fe/src/api/client.js](../fe/src/api/client.js) |
| Thư viện STOMP | **STOMP tự viết** trên WebSocket thuần | [fe/src/api/stomp.js](../fe/src/api/stomp.js) |
| Cổng 5173 | Cổng **3000** | `fe/.env` |

**Khi bảo vệ luôn nói theo mã thật.** Nếu hội đồng hỏi "sao báo cáo ghi Vite?", trả lời: "Ban đầu nhóm định dùng Vite / Axios; khi làm, nhóm chọn Create React App và `fetch` để giảm phụ thuộc, tự viết lớp gọi API và STOMP cho phù hợp backend. Chỗ lệch này nhóm đã ghi vào danh sách sửa tài liệu để báo cáo khớp sản phẩm." (Trước buổi bảo vệ nên kiểm tra Chương 2 / Chương 4 của báo cáo đã sửa chưa.)

---

## 1. Danh sách file

| # | File | Nội dung | Ưu tiên |
|---|---|---|---|
| 0 | [00_MUC_LUC.md](00_MUC_LUC.md) | Mục lục, nhiệm vụ theo tuần, bản đồ thư mục `fe/` | – |
| 1 | [01_KIEN_THUC_DA_AP_DUNG.md](01_KIEN_THUC_DA_AP_DUNG.md) | **Bản đồ kiến thức**: React, SPA, định tuyến, JWT phía client, REST qua Gateway, WebSocket, nhất quán sau trên giao diện, UX, triển khai | ★★★★★ |
| 2 | [02_REACT_VA_CAU_TRUC_DU_AN.md](02_REACT_VA_CAU_TRUC_DU_AN.md) | Khởi động ứng dụng, cây Provider, router, bộ component chung, 4 hook tự viết | ★★★★★ |
| 3 | [03_DANG_NHAP_PHIEN_PHAN_QUYEN.md](03_DANG_NHAP_PHIEN_PHAN_QUYEN.md) | Đăng nhập, lưu phiên, tự refresh token (một lời gọi duy nhất), chặn trang theo vai trò | ★★★★★ |
| 4 | [04_LOP_GOI_API_VA_XU_LY_LOI.md](04_LOP_GOI_API_VA_XU_LY_LOI.md) | `client.js`, `endpoints.js`, lỗi theo mã nghiệp vụ, múi giờ, id UUID | ★★★★ |
| 5 | [05_THONG_BAO_REALTIME_STOMP.md](05_THONG_BAO_REALTIME_STOMP.md) | STOMP tự viết, chuông thông báo, làm mới màn hình theo sự kiện + polling dự phòng | ★★★★★ |
| 6 | [06_MAN_HINH_CHU_NUOI.md](06_MAN_HINH_CHU_NUOI.md) | Đặt lịch + lưới khung giờ, thú cưng, lịch hẹn, bệnh án (ảnh ký tạm) | ★★★★ |
| 7 | [07_MAN_HINH_LE_TAN_THU_NGAN.md](07_MAN_HINH_LE_TAN_THU_NGAN.md) | Tiếp nhận, bảng điều phối, thu ngân 3 mục, "Đang cấp số thứ tự…", bán thuốc | ★★★★★ |
| 8 | [08_MAN_HINH_BAC_SI_VA_CLS.md](08_MAN_HINH_BAC_SI_VA_CLS.md) | Hàng đợi Bác sĩ, hồ sơ khám nhiều tab, hàng đợi Lab / CĐHA, nhập kết quả, tải ảnh | ★★★★ |
| 9 | [09_MAN_HINH_QUAN_TRI.md](09_MAN_HINH_QUAN_TRI.md) | Tài khoản & nhân sự, dịch vụ + bảng giá, xét nghiệm, thuốc & kho, báo cáo | ★★★ |
| 10 | [10_UX_GIAO_DIEN_TRIEN_KHAI_KIEM_THU.md](10_UX_GIAO_DIEN_TRIEN_KHAI_KIEM_THU.md) | Màu trạng thái, theme sáng/tối, responsive, in, accessibility, Docker + nginx, test | ★★★★ |
| 11 | [11_CAU_HOI_BAO_VE.md](11_CAU_HOI_BAO_VE.md) | Câu hỏi hội đồng hay hỏi về frontend + gợi ý trả lời | ★★★★★ |
| 12 | [12_LO_TRINH_HOC_VA_KICH_BAN_DEMO.md](12_LO_TRINH_HOC_VA_KICH_BAN_DEMO.md) | **Lộ trình học 14 ngày + 5 ngày** và **kịch bản demo từng cú click** | ★★★★★ |
| – | [hoc-theo-use-case/README.md](hoc-theo-use-case/README.md) | **Học theo use case**: 28 file (UC-01…UC-15, UC-P01…UC-P13), mỗi bước của đặc tả ↔ file, hàm, dòng code | ★★★★★ |

---

## 2. Nhiệm vụ của Linh theo tuần

| Tuần | Việc | Sản phẩm |
|---|---|---|
| 1 | Khảo sát hành vi người dùng (khách đặt lịch, lễ tân sảnh); thu thập biểu mẫu y bạ, sổ khám, phiếu chỉ định, hóa đơn, đơn thuốc thực tế | Bộ biểu mẫu nghiệp vụ |
| 2 | Bản đồ hành trình người dùng (User Journey Map) cho Chủ nuôi và Lễ tân | User Journey Map |
| 3 | Rà soát tính khả thi của yêu cầu chức năng với giao diện; quy tắc kiểm tra dữ liệu trên từng form | Bảng Form Validations |
| 4 | Đối chiếu luồng chính / rẽ nhánh / ngoại lệ của Use Case với wireframe; luồng chuyển trang | Sơ đồ luồng màn hình |
| 5 | Bảng màu và huy hiệu trạng thái (xanh lá, vàng cam, xanh dương, đỏ) | Bộ UI Badges |
| 6 | Thành phần giao diện xử lý ngoại lệ: báo vắng mặt, xác nhận hủy dịch vụ, cảnh báo thiếu thuốc, lỗi giao dịch | Bộ Modal & Alert |
| 7 | Hoàn thiện prototype Figma: Portal khách, Lễ tân, Bác sĩ 2 pha, Lab & CĐHA, Thu ngân, Kho dược | Prototype Figma |
| 8 | Khởi tạo dự án React; lớp gọi API tự gắn token, refresh, bắt 401/403; layout theo vai trò, chặn trang, trang đăng nhập | Khung FE + Login |
| 9 | Màn hình Đặt lịch (lưới khung giờ theo sức chứa), Tiếp nhận (lịch hôm nay, check-in, khách vãng lai), Bảng điều phối (gợi ý Bác sĩ ít người chờ) | 3 màn hình |
| 10 | Màn hình Bác sĩ (hàng đợi, khám GĐ 1, GĐ 2), KTV Xét nghiệm (cờ cấp cứu, nhập chỉ số tô màu), KTV CĐHA (tải ảnh, xem ảnh) | 3 màn hình chuyên môn |
| 11 | Thu ngân (từng hóa đơn, giảm giá, thu, in, công nợ), Bán thuốc theo đơn, Kho dược Admin; **WebSocket client** (chuông + popup) | 3 màn hình + realtime |
| 12 | Kiểm thử giao diện nhiều độ phân giải, thông báo lỗi, trạng thái "đang tải"; ảnh chụp màn hình cho Chương 4 | Ảnh màn hình báo cáo |
| 13 | Điều chỉnh theo góp ý lần 2: thu ngân 3 mục, in phiếu số thứ tự, hàng đợi theo phiếu; **slide thuyết trình** (25–30 slide); **luyện thao tác demo** | Giao diện theo phiếu, slide |

Trong buổi bảo vệ (kịch bản nhóm): **Hiển 7 phút, Khởi 5 phút, Linh 3 phút trình bày giao diện UI/UX + trực tiếp thao tác demo.**

---

## 3. Bản đồ thư mục `fe/`

```
fe/
├── Dockerfile, nginx.conf, security-headers.conf   ← build tĩnh + phục vụ bằng nginx (file 10)
├── package.json                                     ← CRA, React 19, react-router-dom 6
├── legacy-mock/                                     ← bản mock cũ (localStorage), KHÔNG build
└── src/
    ├── index.js, App.js, config.js                  ← khởi động, router, địa chỉ Gateway (file 02)
    ├── api/        client.js, session.js, endpoints.js, normalize.js, stomp.js   (file 03, 04, 05)
    ├── contexts/   AuthContext.js, NotificationContext.js                        (file 03, 05)
    ├── hooks/      useAsync, useAction, usePolling, useDebounced                 (file 02)
    ├── components/ ui/ (bộ component chung), auth/ (chặn trang), layout/ (chuông...), shared/ (dùng nhiều nơi)
    ├── constants/  accessPolicy.js (6 vai trò), navigation.js (menu theo khu vực)
    ├── lib/        format.js (tiền, giờ VN), labels.js (nhãn + màu + mã lỗi), ids.js
    ├── layouts/    StaffLayout (nhân viên), CustomerLayout (chủ nuôi), AuthLayout
    ├── pages/      Public, Auth, Customer, Reception, Veterinarian, Paraclinic, Admin   (file 06 → 09)
    └── styles/     *.css theo khu vực
```

Quy mô: khoảng 7.600 dòng JS + CSS, 33 trang, 36 unit test.
