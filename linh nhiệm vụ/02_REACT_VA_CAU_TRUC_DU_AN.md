# 02. Cấu trúc dự án React và các mảnh dùng chung

## 1. Ứng dụng khởi động thế nào

```
npm start (react-scripts)        hoặc  Docker: npm run build → nginx phục vụ thư mục build/
   │
   ▼
public/index.html  <div id="root">
   │
   ▼
src/index.js  createRoot(...).render(<React.StrictMode><App/></React.StrictMode>)      L7-L12
   │
   ▼
src/App.js
   <BrowserRouter>                       ← quản lý URL trên trình duyệt (History API)
     <AuthProvider>                      ← ai đang đăng nhập (đọc từ localStorage / sessionStorage)
       <NotificationProvider>            ← mở WebSocket khi có người đăng nhập
         <Routes> 33 <Route> ...         ← mỗi URL một trang, bọc RequireRole
```

- [index.js#L7-L12](../fe/src/index.js#L7-L12): `StrictMode` chạy hai lần một số hàm trong chế độ dev để phát hiện tác dụng phụ (vì vậy các `useEffect` đều có hàm dọn dẹp).
- [App.js#L47-L104](../fe/src/App.js#L47-L104): thứ tự Provider quan trọng: `NotificationProvider` nằm **trong** `AuthProvider` vì cần biết người dùng để mở kết nối.
- [App.js#L40-L45](../fe/src/App.js#L40-L45): sáu hàm tắt `owner()`, `reception()`, `vet()`, `lab()`, `imaging()`, `admin()` bọc trang bằng `RequireRole`.
- [config.js](../fe/src/config.js#L3-L6): `API_URL`, `WS_URL`, khóa lưu phiên. Biến `REACT_APP_*` được CRA **thay vào lúc build** (không đọc lúc chạy).

## 2. Bảng đường dẫn theo vai trò

| Vai trò | Trang chủ sau đăng nhập | Các trang |
|---|---|---|
| Khách (chưa đăng nhập) | `/` | Trang giới thiệu (xem khung giờ trống công khai), `/auth/login`, `/auth/register` |
| `PET_OWNER` | `/portal/profile` | `pets`, `pets/:petId`, `booking`, `appointments`, `medical-history`, `notifications` |
| `RECEPTIONIST` | `/reception/queue` | `queue` (điều phối), `intake`, `appointments`, `invoices`, `invoices/:id`, `customers`, `pets`, `history` |
| `VETERINARIAN` | `/vet/today` | `today`, `visits/:visitId`, `history`, `medicines` |
| `LAB_TECHNICIAN` | `/lab/queue` | `queue`, `entry/:detailId` |
| `IMAGING_TECHNICIAN` | `/imaging/queue` | `queue`, `entry/:detailId` |
| `ADMIN` | `/admin/dashboard` | `dashboard`, `users`, `visits`, `services`, `lab-config`, `species`, `medicines`, `reports` |

Nguồn: [App.js#L53-L98](../fe/src/App.js#L53-L98), trang chủ theo vai trò ở [accessPolicy.js#L2-L9](../fe/src/constants/accessPolicy.js#L2-L9), menu bên trái ở [navigation.js](../fe/src/constants/navigation.js#L41-L47).

Lab và CĐHA **dùng chung một component** với tham số `kind="lab" | "imaging"` ([App.js#L83-L87](../fe/src/App.js#L83-L87)): giao diện giống nhau, khác nguồn dữ liệu và form nhập — tránh viết hai lần.

## 3. Layout

- [StaffLayout.js#L14-L48](../fe/src/layouts/StaffLayout.js#L14-L48): khung chung cho 5 khu vực nhân viên: sidebar (menu lấy theo `area` từ `STAFF_AREAS`), thanh trên có **chuông thông báo**, nút đổi theme sáng/tối, tài khoản, breadcrumb, link "Đến nội dung chính" cho người dùng bàn phím. Trên màn hình hẹp sidebar thành menu trượt (nút ☰, phím `Esc` để đóng).
- `CustomerLayout`: khung cổng chủ nuôi (menu ngang `CUSTOMER_LINKS`).
- `AuthLayout`: khung trang đăng nhập / đăng ký.

## 4. Bốn hook tự viết (hỏi chắc chắn có)

### 4.1. `useAsync(load, deps)` — tải dữ liệu

[hooks/useAsync.js](../fe/src/hooks/useAsync.js#L8-L31). Trả `{ data, loading, error, reload, refresh, setData }`.

- Gọi `load()` khi vào trang và mỗi khi `deps` đổi (ví dụ đổi tab, đổi trang, đổi từ khóa).
- **Chống "kết quả về muộn ghi đè kết quả mới"** (race condition): mỗi lần gọi lấy một số vé `++ticket.current` ([L15](../fe/src/hooks/useAsync.js#L15)); khi kết quả về chỉ nhận nếu vé vẫn là vé mới nhất ([L19](../fe/src/hooks/useAsync.js#L19)). Ví dụ gõ tìm "Lu" rồi "Lucky": kết quả "Lu" về sau sẽ bị bỏ.
- `reload()` hiện lại "Đang tải…"; `refresh()` tải **âm thầm**, giữ dữ liệu đang hiển thị (dùng khi có thông báo realtime để màn hình không nháy).
- Tham số `skip` để chưa gọi khi thiếu điều kiện (ví dụ ô tìm khách < 2 ký tự: [OwnerPetPicker#L25](../fe/src/components/shared/OwnerPetPicker.js#L25)).

Đi kèm component [AsyncView](../fe/src/components/ui/index.js#L20-L26): tự hiện "Đang tải dữ liệu…", hộp lỗi có nút "Thử lại", trạng thái rỗng, hoặc gọi `children(data)`.

### 4.2. `useAction()` — thao tác ghi

[hooks/useAction.js](../fe/src/hooks/useAction.js#L9-L27). `run(fn, thôngBáoThànhCông)`:
- **Chống bấm đúp**: đang chạy thì bỏ qua lời gọi mới ([L14](../fe/src/hooks/useAction.js#L14)) — quan trọng với nút "Thu tiền", "Tiếp nhận".
- `busy` để nút hiện "Đang xử lý…" và bị vô hiệu.
- Lỗi → `notice` với câu thân thiện từ `errorText` (ví dụ `CLIN_1306` → "Thú cưng này đang có một đợt khám chưa kết thúc.").
- Trả kết quả (hoặc `true`) khi thành công, `undefined` khi lỗi → nơi gọi viết `if (await action.run(...)) refresh()`.

### 4.3. `usePolling(callback, ms)` — hỏi lại định kỳ

[hooks/usePolling.js](../fe/src/hooks/usePolling.js#L4-L11): chỉ gọi khi tab **đang hiển thị** (`document.visibilityState === 'visible'`) để không tốn tài nguyên khi người dùng chuyển tab. Là lưới an toàn khi WebSocket rớt.

### 4.4. `useDebounced(value, 350)` — chờ người dùng gõ xong

[hooks/useDebounced.js](../fe/src/hooks/useDebounced.js#L3-L7): chỉ cập nhật sau 350 ms không gõ thêm → ô tìm kiếm không gọi API mỗi phím.

## 5. Bộ component giao diện chung

[components/ui/index.js](../fe/src/components/ui/index.js): `PageHead`, `Panel`, `AsyncView`, `Empty`, `Notice`, `Badge`, `Button` (biến thể primary / secondary / danger, trạng thái `busy`), `Field` (nhãn + lỗi + gợi ý), `Input`, `Select`, `Textarea`, `Stats` (ô số liệu), `Table` (cột khai báo bằng `render`, `rowClass` cho ca cấp cứu), `Pager` (theo `PageResponse` của backend, trang bắt đầu từ 0), `Facts`, `Tabs`, `SearchBox`, `FormDialog`, `ConfirmDialog`.

- [FormDialog#L87-L104](../fe/src/components/ui/index.js#L87-L104): hộp thoại có form; `onSubmit` trả Promise; lỗi thì **giữ hộp thoại mở** và hiện lỗi; đang gửi thì khóa nút.
- [Modal.js](../fe/src/components/common/Modal.js#L3-L22): dùng thẻ HTML `<dialog>` gốc với `showModal()` (tự khóa nền, phím `Esc`), đóng thì trả focus về nút đã mở.

Vì sao tự viết thay vì Ant Design: giao diện theo đúng thiết kế Figma của nhóm, gói build nhỏ, không phụ thuộc thư viện lớn; số loại component cần dùng ít.

## 6. Thư viện hỗ trợ trong `lib/`

| File | Nội dung |
|---|---|
| [format.js](../fe/src/lib/format.js) | Tiền VND (`Intl.NumberFormat('vi-VN')`), giờ **luôn theo `Asia/Ho_Chi_Minh`** (backend trả `Instant` UTC), ngày `LocalDate` tách chuỗi để khỏi lệch múi giờ, `todayIso()` theo giờ phòng khám |
| [labels.js](../fe/src/lib/labels.js) | Nhãn tiếng Việt + màu cho mọi enum backend (trạng thái ca, lịch hẹn, dịch vụ, hóa đơn, phiếu, đánh giá xét nghiệm...) và bảng câu hướng dẫn theo mã lỗi |
| [ids.js](../fe/src/lib/ids.js) | Id là chuỗi UUID: **không** ép sang số, so sánh bằng `sameId` (luôn so chuỗi) |
| [search.js](../fe/src/lib/search.js) | `matchesText(từ khóa, các trường)`: lọc danh sách **đã tải sẵn** ngay trên trình duyệt, bỏ dấu tiếng Việt và hoa thường ("nguyen" khớp "Nguyễn"). Dùng ở ô tìm lịch hẹn hôm nay của trang Tiếp nhận |
| [exportCsv.js](../fe/src/lib/exportCsv.js) | Xuất CSV mở đúng bằng Excel (UTF-8, giữ số 0 đầu SĐT) |
| [numberToWords.js](../fe/src/lib/numberToWords.js) | Số tiền viết bằng chữ trên hóa đơn thuốc |
| [visitValidation.js](../fe/src/lib/visitValidation.js), [reportPeriods.js](../fe/src/lib/reportPeriods.js) | Kiểm tra phần kết luận trước khi chốt ca; gom doanh thu theo tuần / tháng / quý |

## 7. Tự kiểm tra

1. Vì sao `NotificationProvider` phải nằm trong `AuthProvider`?
2. `useAsync` chống kết quả cũ ghi đè thế nào? Cho một ví dụ trên giao diện.
3. `reload()` và `refresh()` khác nhau ra sao, khi nào dùng cái nào?
4. Vì sao Lab và CĐHA dùng chung một trang?
5. Bấm đúp nút "Thu tiền" thì điều gì chặn việc gửi hai request?
