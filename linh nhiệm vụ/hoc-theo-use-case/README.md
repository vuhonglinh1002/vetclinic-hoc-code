# Học code giao diện theo từng use case

Thư mục này đi theo **đặc tả use case** trong `docs/` thay vì theo màn hình: mỗi file là **một use case**, kể lại các bước của đặc tả và chỉ ra **file nào, hàm nào, dòng nào** trong `fe/src/` thực hiện bước đó, request nào đi qua Gateway, backend kiểm tra gì và giao diện hiển thị lỗi ra sao.

- Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md](../../docs/DAC_TA_USE_CASE_COT_LOI.md) (UC-01 → UC-15) và [DAC_TA_USE_CASE_PHU_TRO.md](../../docs/DAC_TA_USE_CASE_PHU_TRO.md) (UC-P01 → UC-P13).
- Link code mở được trong VS Code, có số dòng `#Lxx` (đã đối chiếu với mã nguồn hiện tại; nếu sau này sửa code thì số dòng có thể lệch vài dòng).
- Bộ tài liệu theo màn hình ở thư mục cha ([../00_MUC_LUC.md](../00_MUC_LUC.md)) vẫn dùng được; thư mục này bổ sung góc nhìn "use case → code".

## 1. Đọc theo thứ tự nào

1. **[00_NEN_TANG_CHUNG.md](00_NEN_TANG_CHUNG.md)**: bắt buộc đọc trước. Gồm chuỗi bấm nút → hook → `endpoints.js` → `client.js` → Gateway, các hook `useAsync` / `useAction` / `usePolling` / `useDebounced`, `FormDialog` / `ConfirmDialog`, phiên đăng nhập và cách hiển thị lỗi. Các file sau chỉ nhắc lại "(xem 00)".
2. **Luồng chính một ca khám** (thứ tự giống lúc demo): UC-01 → UC-03 → UC-04 → UC-05 → UC-10 (thu phí khám) → UC-06 → UC-07 / UC-08 → UC-10 (thu CLS) → UC-09 → UC-10 (thu cuối) + UC-11 → UC-12.
3. **Phụ trợ**: UC-P01, UC-P02 và UC-P04 nên đọc sớm vì là nền tảng (đăng nhập, thông báo). Các UC-P còn lại đọc khi cần.
4. **Quản trị**: UC-14, UC-15, UC-P07 → UC-P13.

## 2. Mục lục

### Nền tảng
| File | Nội dung |
|---|---|
| [00_NEN_TANG_CHUNG.md](00_NEN_TANG_CHUNG.md) | Khung chung mọi use case đều đi qua |

### 01. Đặt lịch và tiếp đón
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-01 | [Đặt lịch trực tuyến](01_DAT_LICH_VA_TIEP_DON/UC-01_DAT_LICH_TRUC_TUYEN.md) | Chủ nuôi | `Customer/BookingPage`, `SlotPicker` |
| UC-02 | [Đặt lịch hộ khách](01_DAT_LICH_VA_TIEP_DON/UC-02_DAT_LICH_HO_KHACH.md) | Lễ tân | `Reception/AppointmentsPage` |
| UC-03 | [Duyệt lịch hẹn](01_DAT_LICH_VA_TIEP_DON/UC-03_DUYET_LICH_HEN.md) | Lễ tân | `Reception/AppointmentsPage` |
| UC-04 | [Tiếp nhận tại quầy](01_DAT_LICH_VA_TIEP_DON/UC-04_TIEP_NHAN_TAI_QUAY.md) | Lễ tân | `Reception/IntakePage` |
| UC-05 | [Phân công Bác sĩ](01_DAT_LICH_VA_TIEP_DON/UC-05_PHAN_CONG_BAC_SI.md) | Lễ tân | `Reception/QueuePage` |

### 02. Khám và cận lâm sàng
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-06 | [Khám lâm sàng, chỉ định](02_KHAM_VA_CAN_LAM_SANG/UC-06_KHAM_LAM_SANG_CHI_DINH.md) | Bác sĩ | `Veterinarian/TodayPage`, `VisitPage` |
| UC-07 | [Xét nghiệm](02_KHAM_VA_CAN_LAM_SANG/UC-07_XET_NGHIEM.md) | KTV XN | `Paraclinic/QueuePage`, `EntryPage` |
| UC-08 | [Chẩn đoán hình ảnh](02_KHAM_VA_CAN_LAM_SANG/UC-08_CHAN_DOAN_HINH_ANH.md) | KTV CĐHA | `Paraclinic/EntryPage` (tải ảnh) |
| UC-09 | [Hội chẩn, kê đơn, chốt ca](02_KHAM_VA_CAN_LAM_SANG/UC-09_HOI_CHAN_KE_DON_CHOT_CA.md) | Bác sĩ | `Veterinarian/VisitPage` |

### 03. Thanh toán và bán thuốc
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-10 | [Thu tiền hóa đơn dịch vụ](03_THANH_TOAN_VA_BAN_THUOC/UC-10_THU_TIEN_HOA_DON_DICH_VU.md) | Thu ngân | `Reception/InvoicesPage`, `InvoiceDetailPage` |
| UC-11 | [Bán thuốc theo đơn](03_THANH_TOAN_VA_BAN_THUOC/UC-11_BAN_THUOC_THEO_DON.md) | Thu ngân | `MedicineSale`, `PrintDocuments` |

### 04. Tra cứu và quản trị
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-12 | [Xem lịch sử bệnh án (chủ nuôi)](04_TRA_CUU_VA_QUAN_TRI/UC-12_XEM_LICH_SU_BENH_AN_CHU_NUOI.md) | Chủ nuôi | `Customer/MedicalHistoryPage` |
| UC-13 | [Tra cứu bệnh án (nhân viên)](04_TRA_CUU_VA_QUAN_TRI/UC-13_TRA_CUU_BENH_AN_NHAN_VIEN.md) | Nhân viên | `HistoryLookup`, `ProcessedVisitsView` |
| UC-14 | [Cập nhật bảng giá dịch vụ](04_TRA_CUU_VA_QUAN_TRI/UC-14_CAP_NHAT_BANG_GIA_DICH_VU.md) | Admin | `Admin/ServicesPage` (`PriceDialog`) |
| UC-15 | [Báo cáo doanh thu, hiệu suất](04_TRA_CUU_VA_QUAN_TRI/UC-15_BAO_CAO_DOANH_THU_HIEU_SUAT.md) | Admin | `Admin/ReportsPage` |

### 05. Phụ trợ: xác thực và cá nhân
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-P01 | [Đăng ký, đăng nhập](05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P01_DANG_KY_DANG_NHAP.md) | Mọi người | `LoginPage`, `RegisterPage`, `AuthContext`, `client.js` |
| UC-P02 | [Hồ sơ, đổi mật khẩu](05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P02_HO_SO_VA_DOI_MAT_KHAU.md) | Người đã đăng nhập | `Customer/ProfilePage` |
| UC-P03 | [Đổi / hủy lịch hẹn](05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P03_DOI_HUY_LICH_HEN.md) | Chủ nuôi, Lễ tân | `AppointmentDialogs` |
| UC-P04 | [Thông báo](05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P04_THONG_BAO.md) | Mọi người | `stomp.js`, `NotificationContext`, `NotificationBell` |

### 06. Phụ trợ: khách hàng và thú cưng
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-P05 | [Hồ sơ khách hàng](06_PHU_TRO_KHACH_HANG_THU_CUNG/UC-P05_HO_SO_KHACH_HANG.md) | Lễ tân | `Reception/CustomersPage`, `CustomerDetailPage`, `CustomerFormDialog` |
| UC-P06 | [Quản lý thú cưng](06_PHU_TRO_KHACH_HANG_THU_CUNG/UC-P06_QUAN_LY_THU_CUNG.md) | Chủ nuôi, Lễ tân | `PetFormDialog`, `Customer/PetsPage`, `Reception/PetsPage` |

### 07. Phụ trợ: quản trị, kho, vận hành
| UC | File | Vai trò | Màn hình chính |
|---|---|---|---|
| UC-P07 | [Nhân sự, phòng, phân quyền](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P07_NHAN_SU_PHONG_PHAN_QUYEN.md) | Admin | `Admin/UsersPage` |
| UC-P08 | [Danh mục loài và dịch vụ](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P08_DANH_MUC_LOAI_VA_DICH_VU.md) | Admin | `Admin/SpeciesPage`, `ServicesPage`, `LabConfigPage` (gói XN) |
| UC-P09 | [Chỉ số XN và khoảng tham chiếu](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P09_CHI_SO_XET_NGHIEM_THAM_CHIEU.md) | Admin | `Admin/LabConfigPage` |
| UC-P10 | [Danh mục và bảng giá thuốc](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P10_DANH_MUC_VA_BANG_GIA_THUOC.md) | Admin | `Admin/MedicinesPage` |
| UC-P11 | [Nhập kho, điều chỉnh tồn](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P11_NHAP_KHO_DIEU_CHINH_TON.md) | Admin | `Admin/MedicinesPage` (`StockDialog`) |
| UC-P12 | [Tự động quét vắng mặt](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P12_TU_DONG_QUET_VANG_MAT.md) | Hệ thống | backend + nút "Vắng mặt" của Lễ tân |
| UC-P13 | [Dựng lại hàng đợi](07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P13_DUNG_LAI_HANG_DOI.md) | Admin | `Admin/VisitsPage` |

## 3. Cấu trúc chung của mỗi file

| Mục | Nội dung |
|---|---|
| Đầu file | Link đặc tả gốc, quy tắc nghiệp vụ (BR / NFR / EX), file cần đọc trước |
| Màn hình và file | URL, route trong `App.js`, các file liên quan, bảng API (hàm `endpoints.js` ↔ HTTP ↔ quyền) |
| Sơ đồ tuần tự | Mermaid (xem được bằng tiện ích Markdown Preview Mermaid trong VS Code) |
| Đi từng bước | Trích đoạn code ngắn + giải thích **vì sao** viết như vậy, có link tới dòng |
| Ngoại lệ | Tình huống → mã lỗi backend → giao diện hiển thị gì |
| Bảng hàm | Tên hàm / component → dòng → làm gì |
| Thử tận tay | Kịch bản bấm trên hệ thống chạy thật (tài khoản seed, mật khẩu `Admin@123`) |
| Tự kiểm tra | Câu hỏi ôn để chuẩn bị bảo vệ |

## 4. Những điểm "lệch" giữa giao diện và đặc tả đã phát hiện khi viết

Các chỗ dưới đây đã kiểm tra với mã nguồn backend. Không phải lỗi nghiêm trọng, nhưng nên biết để trả lời nếu hội đồng hỏi, hoặc để sửa nếu còn thời gian:

| Use case | Điểm lệch | Chi tiết |
|---|---|---|
| UC-P06 | Ô "Cân nặng" trong form thú cưng **không được lưu** | Backend không có trường `weight` khi tạo / sửa; cân nặng hiển thị là số đo ở lần khám gần nhất |
| UC-P08 | Chưa **ngừng sử dụng loài** được trên giao diện | Backend nhận `active`, FE chưa có ô này |
| UC-P09 | Xóa trắng khoảng tham chiếu của một loài khi sửa **không xóa** khoảng cũ | Không có API xóa khoảng |
| UC-08 | FE không kiểm tra tổng dung lượng 60 MB của một lần tải | Chỉ kiểm từng tệp 20 MB; backend vẫn chặn (`CLIN_1324`) |
| UC-P01 | Không có "Quên mật khẩu" tự phục vụ | Ngoài phạm vi; Lễ tân / Admin đặt lại (UC-P05, UC-P07) |

Đã được sửa trong mã nguồn mới nhất (bản tài liệu trước còn ghi là điểm lệch):

| Use case | Trước | Bây giờ |
|---|---|---|
| UC-13 | Không tìm được bệnh án theo SĐT chủ nuôi | Gõ đủ 10 số là tìm theo SĐT |
| UC-11 | Sửa số lượng chưa lưu mà vẫn bấm thu được (thu theo số cũ) | Nút "Thu tiền thuốc" khóa tới khi bấm "Lưu thay đổi" |
| UC-10, UC-03, UC-07, UC-08 | Người khác xử lý trước thì chỉ báo lỗi, màn hình vẫn cũ | Báo lỗi và tự tải lại dữ liệu mới nhất |
| UC-12 | Mọi đợt khám hiện hết chi tiết, ảnh tải cùng lúc | Thu gọn, bấm "Xem chi tiết" / "Xem ảnh" mới hiện |
| UC-02 | Chọn được khách bị khóa rồi mới báo lỗi lúc tạo lịch | Có huy hiệu trạng thái, nút "Chọn" bị mờ |

Các hành vi này có test tự động ở [useCaseFlows.test.js](../../fe/src/pages/useCaseFlows.test.js) và [MedicalEntry.test.js](../../fe/src/components/shared/MedicalEntry.test.js), tên test ghi sẵn mã use case.
