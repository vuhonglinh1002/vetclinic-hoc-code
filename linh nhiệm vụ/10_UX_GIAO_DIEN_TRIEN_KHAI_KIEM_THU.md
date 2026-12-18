# 10. Thiết kế giao diện, triển khai và kiểm thử

---

## 1. Từ thiết kế (Tuần 1 → 7) đến code

| Sản phẩm thiết kế | Thể hiện trong code |
|---|---|
| User Journey Map Chủ nuôi / Lễ tân (Tuần 2) | Luồng Portal: đăng ký → thêm thú cưng → đặt lịch → nhận thông báo → xem bệnh án; Lễ tân: tiếp nhận → thu phí → điều phối |
| Bảng Form Validations (Tuần 3) | Kiểm tra ở từng form (`found.xxx = '...'`) + lỗi theo trường từ backend (`mapFieldErrors`) |
| Wireframe + luồng chuyển trang (Tuần 4) | [App.js](../fe/src/App.js) (33 route), [navigation.js](../fe/src/constants/navigation.js) |
| Bộ UI Badges trạng thái (Tuần 5) | [labels.js](../fe/src/lib/labels.js) (`tone`) + [ui.css#L54-L57](../fe/src/styles/ui.css#L54-L57) |
| Bộ Modal & Alert cho ngoại lệ (Tuần 6) | `ConfirmDialog`, `FormDialog`, `Notice`; ví dụ hủy dịch vụ chọn "ai chịu lỗi", khách bỏ về, cảnh báo thiếu kho |
| Prototype Figma (Tuần 7) | `StaffLayout`, `CustomerLayout`, các `styles/*.css` |

## 2. Hệ màu trạng thái

| Màu (`tone`) | Ý nghĩa | Ví dụ |
|---|---|---|
| `amber` (vàng cam) | Đang chờ, cần chú ý | Chờ khám, Chờ thanh toán, Chờ xác nhận, kết quả XN Thấp |
| `blue` (xanh dương) | Đang xử lý | Đang khám, Đã xác nhận, Đang thực hiện, Đã hoàn tiền |
| `green` (xanh lá) | Xong / tốt | Hoàn tất, Đã có kết quả, Đã thanh toán, Bình thường |
| `red` (đỏ) | Khẩn / bất thường / lỗi | Cấp cứu, Vắng mặt, Đã khóa, kết quả XN Cao |
| `violet` | Chờ bên khác | Chờ kết quả cận lâm sàng |
| `gray` | Kết thúc không hiệu lực | Đã hủy |

Tất cả nhãn tiếng Việt + màu đặt **một chỗ** ([labels.js](../fe/src/lib/labels.js)); component `Badge` chỉ cần `map` + `value`. Đổi màu / nhãn một trạng thái → sửa một dòng.

## 3. CSS thuần và theme sáng / tối

- Không Tailwind / Ant Design: CSS chia theo khu vực (`admin.css`, `reception.css`, `customer.css`, `ui.css`...).
- **Biến CSS** (`--admin-bg`, `--ui-success`...) đổi theo thuộc tính `data-theme` của khung ([admin.css#L24](../fe/src/styles/admin.css#L24), [L48-L51](../fe/src/styles/admin.css#L48-L51)).
- [useAdminTheme.js#L5-L20](../fe/src/features/admin/useAdminTheme.js#L5-L20): nhớ lựa chọn trong `localStorage` (lỗi storage vẫn dùng được), đồng bộ giữa các tab.
- Font Outfit tự host trong `assets/fonts/` (không phụ thuộc Google Fonts khi demo mất mạng).

## 4. Responsive và in ấn

- `@media (max-width: 860px)` ([ui.css#L151](../fe/src/styles/ui.css#L151)): bố cục 2 cột thành 1 cột; sidebar thành menu trượt (nút ☰, nền mờ, `Esc` đóng — [StaffLayout#L19-L24](../fe/src/layouts/StaffLayout.js#L19-L24)); bảng cuộn ngang trong `.ui-table-scroll`.
- `@media print` ([ui.css#L155-L156](../fe/src/styles/ui.css#L155-L156)): ẩn sidebar, thanh trên, nút (`.ui-no-print`) → in bảng kê, đơn thuốc, phiếu số thứ tự bằng `window.print()`.

## 5. Accessibility (khả năng tiếp cận)

| Kỹ thuật | Ở đâu |
|---|---|
| Link "Đến nội dung chính" cho người dùng bàn phím | [StaffLayout#L27](../fe/src/layouts/StaffLayout.js#L27) |
| `<dialog>` gốc: khóa nền, `Esc` đóng, trả focus về nút đã mở | [Modal.js](../fe/src/components/common/Modal.js#L3-L22) |
| `role="alert"` cho lỗi, `role="status"` cho đang tải / thành công | `Notice`, `AsyncView` |
| `aria-label`, `aria-expanded`, `aria-pressed` (khung giờ), `<caption>` ẩn cho bảng | các component |
| Mọi ô nhập có `<label>` (component `Field`) | [ui/index.js#L45-L47](../fe/src/components/ui/index.js#L45-L47) |

## 6. Triển khai bằng Docker

[fe/Dockerfile](../fe/Dockerfile) — **multi-stage**:

```
Giai đoạn 1  node:22-alpine:  npm ci  →  npm run build   (REACT_APP_API_URL nhúng vào JS lúc build)
Giai đoạn 2  nginx:1.27-alpine:  chép build/ + nginx.conf + security-headers.conf; healthcheck wget /
```

- `REACT_APP_API_URL` phải là địa chỉ **trình duyệt** gọi được (`http://localhost:8080`), **không phải** `http://api-gateway:8080` (tên đó chỉ có nghĩa bên trong mạng Docker; JS chạy trên máy người dùng).
- [nginx.conf](../fe/nginx.conf):
  - `location /` có `try_files $uri /index.html` (L18-L21): **SPA fallback** — tải lại `/reception/queue` vẫn ra ứng dụng.
  - `/static/` cache 1 năm `immutable` (L8-L13): tên tệp có hash, bản mới đổi tên.
  - `/index.html` `no-cache` (L14-L17): người dùng luôn nhận bản build mới nhất.
- [security-headers.conf](../fe/security-headers.conf): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (chống nhúng trang vào iframe — clickjacking), `Referrer-Policy: strict-origin-when-cross-origin`.
- Trong [docker-compose.yml](../docker-compose.yml#L260-L274): container `frontend`, cổng `3000:80`, khởi động **sau khi Gateway healthy**, `mem_limit: 128m`.

Chạy dev: `cd fe && npm install && npm start` (cổng 3000, `fe/.env` có `REACT_APP_API_URL=http://localhost:8080`).

## 7. Kiểm thử

### 7.1. Unit test — 77 test, Jest + Testing Library (`CI=true npm test`)

| File | Số test | Kiểm gì |
|---|---|---|
| [client.test.js](../fe/src/api/client.test.js) | 11 | Gắn token; bỏ query rỗng; **401 → refresh một lần rồi gọi lại**; **nhiều request 401 chỉ một lời gọi refresh**; refresh lỗi → xóa phiên + phát sự kiện; mã lỗi nghiệp vụ; lỗi từng trường; mất mạng; đăng nhập tài khoản khóa không kích hoạt refresh |
| [stomp.test.js](../fe/src/api/stomp.test.js) | 6 | Dựng / tách frame; bỏ heart-beat; gửi JWT trong `CONNECT` và đăng ký đúng kênh; người nhiều vai trò; chưa đăng nhập không kết nối |
| [format.test.js](../fe/src/lib/format.test.js) | 8 | Tiền, ngày giờ theo giờ VN |
| [reportPeriods.test.js](../fe/src/lib/reportPeriods.test.js) | 5 | Gom doanh thu theo tuần / tháng / quý |
| [accessPolicy.test.js](../fe/src/constants/accessPolicy.test.js) | 3 | Kiểm vai trò |
| [ids.test.js](../fe/src/lib/ids.test.js) | 3 | So sánh id |
| [useCaseFlows.test.js](../fe/src/pages/useCaseFlows.test.js) | 9 | **Vẽ màn hình thật với API giả, bấm theo từng use case**: UC-02 (khách bị khóa), UC-03 (lịch đã có người xử lý), UC-04 (tìm lịch, cấp cứu), UC-05 (gỡ phân công), UC-07 / UC-08 (phiếu đã bắt đầu), UC-10 (hóa đơn đã thu), UC-11 (chưa lưu thì chưa thu) |
| [MedicalEntry.test.js](../fe/src/components/shared/MedicalEntry.test.js) | 3 | Đợt khám thu gọn; ảnh chỉ tải khi bấm "Xem ảnh"; liên kết hết hạn bấm lại được |
| [search.test.js](../fe/src/lib/search.test.js) | 1 | Tìm không phân biệt dấu, hoa thường |
| [exportCsv.test.js](../fe/src/lib/exportCsv.test.js) | 7 | Xuất CSV cho Excel |
| [visitValidation.test.js](../fe/src/lib/visitValidation.test.js) | 5 | Kiểm tra kết luận trước khi chốt ca |
| [numberToWords.test.js](../fe/src/lib/numberToWords.test.js) | 16 | Số tiền bằng chữ |

`useCaseFlows.test.js` là tài liệu học tốt: tên mỗi test ghi rõ mã use case và bước, đọc song song với file tương ứng trong [hoc-theo-use-case](hoc-theo-use-case/README.md).

`npm run build` phải "Compiled successfully", không cảnh báo lint (ESLint của CRA).

### 7.2. Kiểm thử end-to-end trên trình duyệt thật

- [e2e/fe_smoke_v4.mjs](../e2e/fe_smoke_v4.mjs): điều khiển **Chrome headless** qua Chrome DevTools Protocol, bấm thật trên giao diện cả luồng: xem khung giờ công khai → đặt lịch → tiếp nhận + chọn Bác sĩ → thu phí → phát phiếu → Gọi / Gọi lại → thu XN / CĐHA → Lab / CĐHA (có tải ảnh) → giai đoạn 2 → kê đơn → chốt → thu tiền + giảm giá → bán thuốc → chủ nuôi xem bệnh án + thông báo → báo cáo → phân quyền; ghi mọi lỗi console và HTTP ≥ 400. **72 kiểm tra đạt** (22/11/2026).
- [e2e/fe_pages_v4.mjs](../e2e/fe_pages_v4.mjs): **quét mọi trang theo 6 vai trò** (có dấu hiệu nhận biết, không khung lỗi, không lỗi console) + thao tác phụ (Lễ tân tạo khách với mật khẩu tạm, chủ nuôi đổi / hủy lịch, Admin tạo - khóa - mở khóa Bác sĩ...). **47 kiểm tra đạt**.
- Chạy: `bash e2e/run_all.sh` sau `docker compose down -v && docker compose up -d --build`.

## 8. Tự kiểm tra

1. Vì sao `REACT_APP_API_URL` không đặt là `http://api-gateway:8080`?
2. Tải lại trang `/vet/today` trên bản Docker, vì sao không bị 404?
3. Vì sao `index.html` không cache còn `/static/` cache một năm?
4. `X-Frame-Options: DENY` chống được gì?
5. Kể tên 3 test quan trọng nhất của lớp gọi API.
