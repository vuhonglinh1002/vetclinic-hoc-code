# 06. Cổng chủ nuôi (Customer Portal)

Vai trò `PET_OWNER`. Layout: `CustomerLayout`. Tài khoản demo: `khach_lan / Admin@123` (thú cưng Lu – mèo, Milo – chó).

| Trang | File | API (qua Gateway) |
|---|---|---|
| Trang chủ (chưa đăng nhập) | [HomePage](../fe/src/pages/Public/HomePage.js), [AvailabilitySection](../fe/src/components/home/AvailabilitySection.js#L12-L16) | `GET /appointments/slots?date=` **không token** |
| Đăng ký | [RegisterPage](../fe/src/pages/Auth/RegisterPage.js) | `POST /auth/register` rồi tự đăng nhập |
| Hồ sơ cá nhân, đổi mật khẩu | [ProfilePage](../fe/src/pages/Customer/ProfilePage.js) | `GET/PUT /auth/me`, `POST /auth/change-password` |
| Thú cưng của tôi | [PetsPage](../fe/src/pages/Customer/PetsPage.js#L13-L20), [PetDetailPage](../fe/src/pages/Customer/PetDetailPage.js), [PetFormDialog](../fe/src/components/shared/PetFormDialog.js) | `GET/POST/PUT/DELETE /pets` (xóa mềm) |
| Đặt lịch | [BookingPage](../fe/src/pages/Customer/BookingPage.js), [SlotPicker](../fe/src/components/shared/SlotPicker.js) | `GET /appointments/slots`, `POST /appointments` |
| Lịch hẹn của tôi | [AppointmentsPage](../fe/src/pages/Customer/AppointmentsPage.js), [AppointmentDialogs](../fe/src/components/shared/AppointmentDialogs.js) | `GET /appointments`, `POST /{id}/cancel`, `POST /{id}/reschedule` |
| Lịch sử khám | [MedicalHistoryPage](../fe/src/pages/Customer/MedicalHistoryPage.js), [MedicalEntry](../fe/src/components/shared/MedicalEntry.js) | `GET /pets/{id}/medical-history`, `GET /clinical/imaging-attachments/{id}/url` |
| Thông báo | [NotificationsPage](../fe/src/pages/Customer/NotificationsPage.js) | dữ liệu từ `NotificationContext` |

Chủ nuôi chỉ thấy thú cưng / lịch / bệnh án **của mình**: backend lọc theo người đăng nhập (`X-User-Id` do Gateway gắn), FE không cần gửi `ownerId`.

---

## 1. Đặt lịch khám (UC đặt lịch trực tuyến)

### 1.1. Lưới khung giờ — [SlotPicker.js#L11-L36](../fe/src/components/shared/SlotPicker.js#L11-L36)

```
chọn ngày (input type=date, min = hôm nay theo giờ VN)
  → useAsync(appointmentsApi.slots(date), [date])                 L12
      GET /api/v1/appointments/slots?date=2026-12-02   (không token)
      ← [{ startTime:"08:00", capacity:6, remaining:4, available:true, past:false }, ... 14 khung]
  → vẽ 14 nút: "Còn 4/6" | "Hết chỗ" | "Đã qua"; khung không còn chỗ / đã qua bị disabled     L25-L31
  → đổi ngày mà khung đang chọn không còn trống → tự bỏ chọn                                      L16-L18
  → cả ngày kín → cảnh báo "Ngày này đã hết khung giờ trống"                                    L19, L33
```

Nghiệp vụ phía sau (backend appointment-service): 14 khung 30 phút (sáng 08:00–11:00, chiều 13:30–16:30); **sức chứa mỗi khung = số Bác sĩ đang hoạt động × 2**. Khách **không chọn Bác sĩ**; Lễ tân phân công khi khách đến. `aria-pressed` trên nút khung giờ cho trình đọc màn hình biết khung nào đang chọn.

### 1.2. Gửi yêu cầu — [BookingPage.js#L31-L42](../fe/src/pages/Customer/BookingPage.js#L31-L42)

| Bước | Dòng | Việc |
|---|---|---|
| Kiểm tra phía FE | L33-L39 | Bắt buộc chọn thú cưng, ngày, khung giờ, nhập lý do → lỗi hiện dưới từng ô, **chưa gọi API** |
| Gửi | L40 | `POST /api/v1/appointments { petId, appointmentDate, startTime, reason }` qua `useAction` (chống bấm đúp) |
| Lỗi backend | L40 | `mapFieldErrors` đổi `appointmentDate` → ô `date`; lỗi nghiệp vụ hiện ở `Notice`: hết chỗ (`APPT_1203`), thú cưng đã có lịch trong ngày (`APPT_1207`), đang có người đặt cùng khung (`APPT_1209`) |
| Thành công | L41, L44-L50 | Màn hình xác nhận: mã `APT-YYYYMMDD-XXXXXX`, trạng thái **"Chờ xác nhận" (`PENDING`)** |

Sau đó: backend phát sự kiện → Lễ tân nhận thông báo "Lịch hẹn mới chờ duyệt", chủ nuôi nhận thông báo + email. Lễ tân duyệt → `CONFIRMED` → chủ nuôi nhận thông báo lần nữa.

Chưa có thú cưng → `AsyncView` hiện "Bạn cần có hồ sơ thú cưng trước khi đặt lịch" kèm nút thêm nhanh ([L54-L55](../fe/src/pages/Customer/BookingPage.js#L54-L55)); thêm xong tự chọn con vừa tạo ([L73](../fe/src/pages/Customer/BookingPage.js#L73)). Gợi ý lý do khám bằng nút bấm nhanh ([L15](../fe/src/pages/Customer/BookingPage.js#L15), [L63](../fe/src/pages/Customer/BookingPage.js#L63)).

## 2. Lịch hẹn của tôi: đổi / hủy

[AppointmentsPage.js#L13-L40](../fe/src/pages/Customer/AppointmentsPage.js#L13-L40): tab lọc theo trạng thái, phân trang; nút "Đổi lịch" / "Hủy" chỉ hiện với lịch `PENDING` / `CONFIRMED`.

- Hủy: [CancelAppointmentDialog#L10-L26](../fe/src/components/shared/AppointmentDialogs.js#L10-L26) — bắt buộc lý do, có nút lý do gợi ý. Backend từ chối thì lỗi hiện ngay trong hộp thoại (trang Lễ tân dùng chung hộp thoại này nhưng truyền `onFailed` để đóng lại và tải danh sách mới).
- Đổi: [RescheduleAppointmentDialog#L28-L42](../fe/src/components/shared/AppointmentDialogs.js#L28-L42) — dùng lại `SlotPicker`.
- **Quy tắc 2 giờ** (chỉ đổi / hủy trước giờ hẹn ≥ 2 giờ) **do backend kiểm** (`APPT_1204`); FE ghi chú cho người dùng biết và hiện lỗi nếu vi phạm. Không kiểm ở FE vì đồng hồ máy khách có thể sai.

## 3. Thú cưng

[PetFormDialog](../fe/src/components/shared/PetFormDialog.js): kiểm tra tên, loài, cân nặng > 0 ở FE (L23-L25); loài **không đổi được** sau khi tạo; trường "Tiền sử dị ứng thuốc" để Bác sĩ thấy cảnh báo khi kê đơn. Xóa hồ sơ là **xóa mềm** (`deleted_at`) qua `ConfirmDialog`. Form này dùng chung cho Lễ tân (truyền thêm `ownerId`).

## 4. Lịch sử khám, kết quả xét nghiệm và ảnh

[MedicalHistoryPage](../fe/src/pages/Customer/MedicalHistoryPage.js#L9-L19): chọn thú cưng → `GET /pets/{id}/medical-history?page=&size=5` → mỗi đợt khám vẽ bằng [MedicalEntry](../fe/src/components/shared/MedicalEntry.js) (cũng dùng cho Lễ tân, Bác sĩ tra cứu):

- **Thu gọn sẵn** ([L110-L131](../fe/src/components/shared/MedicalEntry.js#L110-L131)): mỗi đợt khám chỉ hiện mã ca, ngày, Bác sĩ, trạng thái; bấm **"Xem chi tiết"** mới mở. Dữ liệu đã có sẵn nên mở không gọi thêm API.
- **Bảng xét nghiệm** [LabResultsTable#L62-L70](../fe/src/components/shared/MedicalEntry.js#L62-L70): giá trị, khoảng tham chiếu theo loài, huy hiệu `Thấp` (vàng) / `Bình thường` (xanh) / `Cao` (đỏ) từ trường `evaluation` backend tính sẵn.
- **Ảnh CĐHA** [AttachmentView#L16-L60](../fe/src/components/shared/MedicalEntry.js#L16-L60):

```
0. Bệnh án (onDemand): mỗi tệp chỉ là nút "Xem ảnh" / "Lấy tệp", bấm mới làm bước 1. Màn hình khám của Bác sĩ: làm bước 1 ngay
1. paraclinicApi.attachmentUrl(id)  →  GET /api/v1/clinical/imaging-attachments/{id}/url   (có JWT, backend kiểm quyền:
                                                                                               chủ nuôi chỉ xem ảnh thú cưng của mình)
   ← { url: "/files/imaging/2026/11/<uuid>.jpg?exp=1764560000&sig=...", expiresAt }
2. <img src={API_URL + url}>   →  GET /files/...  (KHÔNG có JWT, Gateway cho qua, backend kiểm chữ ký + hạn)
3. Hết hạn 1 giờ:
     - bệnh án       → ẩn ảnh, báo "Liên kết xem … đã hết hạn." + nút "Xem ảnh" để bấm lại
     - màn hình khám → tự xin URL mới trước hạn 1 phút (refreshDelay L9); ảnh báo lỗi (onError) cũng xin lại
4. DICOM không xem trực tiếp được → chỉ hiện link tải về
```

Vì sao làm vậy: thẻ `<img>` của trình duyệt **không gửi được header `Authorization`**, nên ảnh không thể bảo vệ bằng JWT như API thường; URL ký tạm (giống *presigned URL* của Amazon S3) giải quyết. FE **không lưu URL** ở đâu cả.

## 5. Tự kiểm tra

1. Vì sao trang chủ xem được khung giờ trống mà chưa đăng nhập?
2. Sức chứa "6" trong khung giờ tính từ đâu?
3. Đặt lịch xong trạng thái là gì, khi nào thành "Đã xác nhận"?
4. Quy tắc hủy trước 2 giờ kiểm ở FE hay backend? Vì sao?
5. Ảnh X-quang hiện trong `<img>` thế nào khi không gửi được token?
