# 09. Khu vực Quản trị (Admin)

Vai trò `ADMIN`, tài khoản demo `admin / Admin@123`. Layout `StaffLayout area="admin"` (mặc định theme tối, có nút đổi sáng).

| Trang | File | API chính |
|---|---|---|
| Tổng quan | [DashboardPage](../fe/src/pages/Admin/DashboardPage.js#L12-L21) | trạng thái Bác sĩ, thuốc sắp hết, số ca + doanh thu hôm nay, số tài khoản theo vai trò |
| Tài khoản & nhân sự | [UsersPage](../fe/src/pages/Admin/UsersPage.js) | `/api/v1/staff`, `/api/v1/users/{id}/...` |
| Đợt khám | [VisitsPage](../fe/src/pages/Admin/VisitsPage.js) | `GET /pet-visits` (lọc), mở lại hồ sơ (chỉ ca đang chờ thanh toán; hóa đơn dịch vụ giữ nguyên, đơn thuốc đã thanh toán không sửa được), dựng lại hàng đợi |
| Dịch vụ | [ServicesPage](../fe/src/pages/Admin/ServicesPage.js) | `/api/v1/catalog/services`, `/prices`, `/service-categories` |
| Xét nghiệm & tham chiếu | [LabConfigPage](../fe/src/pages/Admin/LabConfigPage.js) | `/clinical/lab-test-items`, `/ranges/{speciesId}`, `/services/{id}/lab-test-items` |
| Loài thú cưng | [SpeciesPage](../fe/src/pages/Admin/SpeciesPage.js) | `/api/v1/species` |
| Thuốc & kho | [MedicinesPage](../fe/src/pages/Admin/MedicinesPage.js) | `/api/v1/pharmacy/medicines`, `/prices`, `/import`, `/adjust`, `/transactions` |
| Báo cáo & thống kê | [ReportsPage](../fe/src/pages/Admin/ReportsPage.js) | `/api/v1/reports/...`, `/appointments/reports/summary` |

---

## 1. Tổng quan — [DashboardPage.js#L12-L21](../fe/src/pages/Admin/DashboardPage.js#L12-L21)

Gọi **song song** nhiều service bằng `Promise.all`: clinical (trạng thái Bác sĩ rảnh / bận), billing (thuốc dưới mức tối thiểu), reporting (số ca, doanh thu hôm nay), auth (đếm tài khoản theo từng vai trò bằng `size: 1` và đọc `totalElements` — không tải cả danh sách). Đây là ví dụ một màn hình **ghép dữ liệu từ 4 service** qua cùng một Gateway.

## 2. Tài khoản & nhân sự — [UsersPage.js](../fe/src/pages/Admin/UsersPage.js)

| Thao tác | Component | API | Quy tắc hiển thị / kiểm tra |
|---|---|---|---|
| Tạo nhân sự | [CreateDialog#L66](../fe/src/pages/Admin/UsersPage.js#L66) | `POST /staff` | Chọn **nhiều vai trò**; vai trò Bác sĩ **bắt buộc** hồ sơ chuyên môn (số chứng chỉ hành nghề, ngày cấp, nơi cấp — `validateVet`, backend `AUTH_1108`); Bác sĩ / KTV có số phòng (trùng phòng: `AUTH_1113`) |
| Sửa hồ sơ + phòng | [EditDialog#L110](../fe/src/pages/Admin/UsersPage.js#L110) | `PUT /users/{id}/profile`, `PUT /staff/{id}` | |
| Hồ sơ chuyên môn | [VetProfileDialog#L145](../fe/src/pages/Admin/UsersPage.js#L145) | `PUT /staff/{id}/vet-profile` | |
| Đổi vai trò | [RoleDialog#L160](../fe/src/pages/Admin/UsersPage.js#L160) | `PUT /users/{id}/roles` | Người bị đổi phải đăng nhập lại (backend thu hồi Refresh Token) |
| Khóa / mở / ngừng | [STATUS_ACTIONS#L175](../fe/src/pages/Admin/UsersPage.js#L175), `StatusDialog` | `POST /users/{id}/lock|unlock|deactivate` | Không xóa cứng; khóa Bác sĩ còn ca chờ → Lễ tân nhận cảnh báo phân công lại (EX-17) |
| Đặt lại mật khẩu | `ResetDialog` | `POST /auth/users/{id}/reset-password` | Thay cho "quên mật khẩu" tự phục vụ (ngoài phạm vi) |

Lỗi theo trường từ backend được hiện đúng ô (`flatErrors` / `mapFieldErrors`).

## 3. Dịch vụ và bảng giá có lịch sử — [ServicesPage.js](../fe/src/pages/Admin/ServicesPage.js)

- Danh sách dịch vụ kèm **giá đang áp dụng**; lọc theo nhóm, hiện cả dịch vụ ngừng dùng.
- **Đổi giá không sửa giá cũ**: [PriceDialog#L58-L71](../fe/src/pages/Admin/ServicesPage.js#L58-L71) xem lịch sử giá và thêm giá mới có ngày hiệu lực (`POST /catalog/services/{id}/prices`); backend đóng dòng cũ, thêm dòng mới (`BILL_1410` nếu ngày hiệu lực không hợp lệ). Hóa đơn đã lập giữ giá lúc chỉ định (EX-20).
- Ngừng dịch vụ = `active: false` (không xóa vì đã có giao dịch).
- Nhóm dịch vụ ([CategoryDialog#L101](../fe/src/pages/Admin/ServicesPage.js#L101)): có **"thu trước"** (khám, XN, CĐHA) và **loại hàng đợi** — chính hai thuộc tính này quyết định giao diện thu ngân chia "thu trước" / "thu khi chốt ca".

## 4. Xét nghiệm & khoảng tham chiếu — [LabConfigPage.js](../fe/src/pages/Admin/LabConfigPage.js)

- Chỉ số xét nghiệm (mã, tên, đơn vị) + **khoảng tham chiếu theo từng loài** (mèo, chó khác nhau) ([ItemDialog#L11-L33](../fe/src/pages/Admin/LabConfigPage.js#L11-L33), `PUT /lab-test-items/{id}/ranges/{speciesId}`).
- **Gói xét nghiệm**: gắn dịch vụ (ví dụ "Công thức máu") với các chỉ số ([ServiceMapping#L68-L83](../fe/src/pages/Admin/LabConfigPage.js#L68-L83)). Form nhập của KTV chỉ hiện đúng các chỉ số này.

## 5. Thuốc & kho — [MedicinesPage.js](../fe/src/pages/Admin/MedicinesPage.js)

| Thao tác | Component | API |
|---|---|---|
| Thêm / sửa thuốc (danh mục, mức tồn tối thiểu) | `MedicineDialog` [L18](../fe/src/pages/Admin/MedicinesPage.js#L18) | `POST/PUT /pharmacy/medicines` |
| Giá bán có lịch sử | [PriceDialog#L90](../fe/src/pages/Admin/MedicinesPage.js#L90) | `GET/POST /medicines/{id}/prices` |
| Nhập kho / điều chỉnh kiểm kê | [StockDialog#L133-L143](../fe/src/pages/Admin/MedicinesPage.js#L133-L143) | `POST /medicines/{id}/import` (số lượng, giá nhập), `POST /adjust` (± số lượng, **bắt buộc lý do**) |
| Nhật ký kho | [TransactionsDialog#L153](../fe/src/pages/Admin/MedicinesPage.js#L153) | `GET /medicines/{id}/transactions` (Nhập kho / Bán thuốc / Điều chỉnh) |

Lọc thuốc **sắp hết** (dưới mức tối thiểu); Admin còn nhận thông báo realtime "thuốc chạm ngưỡng" khi bán.

## 6. Báo cáo & thống kê — [ReportsPage.js](../fe/src/pages/Admin/ReportsPage.js#L89-L129)

- Chọn khoảng ngày (mặc định 30 ngày gần nhất), FE chặn ngày bắt đầu sau ngày kết thúc và khoảng quá dài.
- **Tab Doanh thu** ([Revenue#L28](../fe/src/pages/Admin/ReportsPage.js#L28)): doanh thu theo ngày + theo nhóm dịch vụ từ **reporting-service** (dịch vụ + thuốc, **đã trừ hoàn tiền**); nhóm theo ngày / tuần / tháng / quý làm ở FE bằng [reportPeriods.js](../fe/src/lib/reportPeriods.js) (tính trên chuỗi `yyyy-MM-dd`, tuần bắt đầu thứ Hai, có 5 unit test). Biểu đồ cột vẽ bằng CSS (`Bars`), không thư viện biểu đồ.
- **Tab Vận hành** ([Operations#L57](../fe/src/pages/Admin/ReportsPage.js#L57)): số ca, hiệu suất từng Bác sĩ.
- **Tab Lịch hẹn** ([Appointments#L78](../fe/src/pages/Admin/ReportsPage.js#L78)): tỷ lệ vắng mặt (từ appointment-service).
- **Dựng lại báo cáo** ([L118-L127](../fe/src/pages/Admin/ReportsPage.js#L118-L127)): chọn 1–6 ngày → `POST /reports/rebuild?days=`; backend đọc lại sự kiện từ outbox các service và tính lại; FE tăng `reload` để các tab nạp lại số liệu.

Điểm cần hiểu: báo cáo đọc từ **CSDL riêng của reporting-service** (mô hình CQRS, dựng từ sự kiện), nên vừa thu tiền xong có thể trễ dưới một giây mới thấy trên báo cáo.

## 7. Tự kiểm tra

1. Đổi giá dịch vụ thì hóa đơn của ca đang mở có đổi theo không? Giao diện thể hiện lịch sử giá ra sao?
2. Tạo tài khoản Bác sĩ mà không nhập số chứng chỉ thì bị chặn ở đâu?
3. Dashboard lấy dữ liệu từ những service nào, gọi tuần tự hay song song?
4. "Nhóm theo tuần" trên báo cáo do backend hay FE làm?
5. Vì sao điều chỉnh kho bắt buộc lý do?
