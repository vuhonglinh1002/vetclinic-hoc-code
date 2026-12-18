# 07. Khu vực Lễ tân và Thu ngân

Vai trò `RECEPTIONIST` (Lễ tân kiêm Thu ngân). Layout: `StaffLayout area="reception"`. Tài khoản demo: `letan_hoa / Admin@123`.

Nghiệp vụ v4.0 cần nhớ để giải thích màn hình: **thu trước – xếp hàng sau**. Tiếp nhận chỉ tạo ca `WAITING` + hóa đơn phí khám; **khách nộp phí khám xong hệ thống mới phát phiếu số thứ tự** vào hàng đợi Bác sĩ. Xét nghiệm / CĐHA cũng nộp tiền xong mới có phiếu phòng. Dịch vụ làm tại phòng (tiêm, tẩy giun) và thuốc thu khi Bác sĩ chốt ca. Ca cấp cứu có phiếu ngay, thu sau.

| Trang | File | Vai trò trong luồng |
|---|---|---|
| Tiếp nhận khách | [IntakePage](../fe/src/pages/Reception/IntakePage.js) | Check-in có hẹn / vãng lai |
| Bảng điều phối | [QueuePage](../fe/src/pages/Reception/QueuePage.js) | Xem mọi hàng đợi, phân công Bác sĩ |
| Lịch hẹn | [AppointmentsPage](../fe/src/pages/Reception/AppointmentsPage.js) | Duyệt / từ chối / ghi nhận vắng mặt / đặt hộ |
| Thu ngân | [InvoicesPage](../fe/src/pages/Reception/InvoicesPage.js), [InvoiceDetailPage](../fe/src/pages/Reception/InvoiceDetailPage.js) | 3 mục thu + công nợ |
| Bán thuốc | [MedicineSale](../fe/src/components/shared/MedicineSale.js) (nằm trong trang thu tiền) | Hóa đơn thuốc nháp |
| Khách hàng, Thú cưng, Tra cứu bệnh án | `CustomersPage`, `CustomerDetailPage`, `PetsPage`, `HistoryPage` | Tạo khách tại quầy (mật khẩu tạm), sửa hồ sơ |

---

## 1. Tiếp nhận khách — [IntakePage.js](../fe/src/pages/Reception/IntakePage.js)

Hai tab: **"Có lịch hẹn hôm nay"** và **"Khách vãng lai"** ([L111-L121](../fe/src/pages/Reception/IntakePage.js#L111-L121)).

### 1.1. Có lịch hẹn — [Appointments#L47-L80](../fe/src/pages/Reception/IntakePage.js#L47-L80)

```
GET /appointments?status=CONFIRMED&fromDate=hôm nay&toDate=hôm nay&size=100       (L48)
→ ô tìm theo tên thú cưng / chủ nuôi / SĐT / mã lịch: lọc tại chỗ, bỏ dấu (matchesText, L62-L63)
→ Lễ tân chọn một dòng → nhập lý do (không bắt buộc), chọn Bác sĩ (không bắt buộc), tick cấp cứu
→ bấm "Tiếp nhận" → POST /api/v1/clinical/pet-visits/check-in
     { appointmentId, isEmergency, reasonForVisit, doctorId | null }        (L55-L58)
← ca mới: { visitCode "VIS-2026-…", status "WAITING", ticket: null | {...}, ... }
→ màn hình "Đã tiếp nhận" (ca thường có nút "Thu phí khám")
```

### 1.2. Khách vãng lai — [WalkIn#L82-L109](../fe/src/pages/Reception/IntakePage.js#L82-L109)

[OwnerPetPicker](../fe/src/components/shared/OwnerPetPicker.js): gõ ≥ 2 ký tự tên / SĐT để tìm chủ nuôi (`GET /auth/users?role=PET_OWNER&keyword=`, đợi gõ xong mới gọi), chọn thú cưng của người đó; chưa có thì tạo nhanh khách + thú cưng ngay tại quầy. Khách mới được cấp **mật khẩu tạm** sinh bằng `crypto.getRandomValues` ([normalize.js#L10-L15](../fe/src/api/normalize.js#L10-L15), [CustomerFormDialog#L34-L37](../fe/src/components/shared/CustomerFormDialog.js#L34-L37)), hiện **một lần** để đọc cho khách. Gửi check-in với `petId` thay cho `appointmentId`. Chủ nuôi bị khóa tài khoản có huy hiệu cạnh tên nhưng **vẫn tiếp nhận được**; chỉ khi đặt lịch hộ (`activeOwnerOnly`) nút "Chọn" mới bị mờ.

### 1.3. Chọn Bác sĩ ngay lúc tiếp nhận — [DoctorPick#L14-L24](../fe/src/pages/Reception/IntakePage.js#L14-L24)

Lấy bảng điều phối (`GET /clinical/pet-visits/queue`), liệt kê Bác sĩ đang hoạt động kèm phòng và **số ca chờ**, đánh dấu **"gợi ý (ít người chờ nhất)"** theo `suggestedDoctorId` backend tính. Không chọn → ca vào "danh sách chờ phân công".

### 1.4. Kết quả — [CheckedIn#L30-L45](../fe/src/pages/Reception/IntakePage.js#L30-L45)

- Ca thường: huy hiệu vàng **"Chờ nộp phí khám"**, dòng "Nộp phí khám xong sẽ được phát phiếu…", nút **"Thu phí khám"** dẫn sang trang thu tiền.
- Ca cấp cứu: huy hiệu đỏ, "Đang tự động phát phiếu ưu tiên cao nhất… (không chờ nộp phí khám)", "đứng đầu hàng đợi, thu phí sau"; **không** có nút "Thu phí khám". Phiếu phát qua sự kiện nên lúc vừa tiếp nhận chưa có trong phản hồi, một lát sau hiện trên bảng điều phối.

Lỗi thường gặp hiện bằng câu hướng dẫn: `CLIN_1306` (thú cưng đang có đợt khám mở), `CLIN_1316` (Bác sĩ vừa bị khóa), `APPT_1205` (lịch không đúng ngày / chưa duyệt).

## 2. Bảng điều phối — [QueuePage.js](../fe/src/pages/Reception/QueuePage.js)

### 2.1. Tải dữ liệu — [loadBoard#L18-L21](../fe/src/pages/Reception/QueuePage.js#L18-L21)

Gọi **song song** (`Promise.all`) 4 API: bảng điều phối `GET /pet-visits/queue` (`{ awaitingPayment, unassigned, doctors: [{doctorId, fullName, roomNumber, status, waitingCount, visits}], suggestedDoctorId }`) và danh sách ca đang khám / chờ kết quả / chờ thanh toán.

### 2.2. Bố cục ([L95-L153](../fe/src/pages/Reception/QueuePage.js#L95-L153))

| Khối | Nội dung | Thao tác |
|---|---|---|
| Ô số liệu (`Stats`) | Chờ nộp phí, chờ phân công, tổng ca chờ (+ số cấp cứu), đang khám, chờ thanh toán, Bác sĩ rảnh | – |
| Chờ nộp phí khám | Ca vừa tiếp nhận chưa có phiếu, thời gian chờ (phút) | Thu phí khám, Chọn / đổi Bác sĩ, Gỡ (nếu đã chọn Bác sĩ), Hủy |
| Danh sách chờ phân công | Ca đã có phiếu nhưng chưa có Bác sĩ, dòng cấp cứu tô đỏ | Phân công (hiện tên Bác sĩ được gợi ý), Hủy |
| Hàng đợi từng Bác sĩ | Mỗi Bác sĩ một bảng: số phiếu, trạng thái, huy hiệu "Có kết quả" (phiếu ưu tiên 1) | Đổi Bác sĩ, Gỡ phân công, Hủy; ca `RESULTS_READY`: "Khách bỏ về" |
| Các ca đang xử lý | Đang khám / chờ kết quả / chờ thanh toán | Thu tiền, Thu tiền XN / CĐHA, Khách bỏ về, Lịch sử trạng thái |

### 2.3. Hộp thoại

- **Phân công / đổi Bác sĩ** [AssignDialog#L24-L40](../fe/src/pages/Reception/QueuePage.js#L24-L40): `POST /pet-visits/{id}/assign-doctor { doctorId }`. Được chọn **bất kỳ** Bác sĩ, kể cả đang bận; phiếu đi theo, **giữ nguyên số và giờ phát** (không bị tụt hàng).
- **Hủy tiếp nhận** [CancelVisitDialog#L42-L53](../fe/src/pages/Reception/QueuePage.js#L42-L53): bắt buộc lý do, chỉ ca đang chờ (khách bỏ về khi chưa vào phòng — EX-03).
- **Khách bỏ về** (ca chờ kết quả / có kết quả): `POST /{id}/abandon` → ca kết thúc, hóa đơn chưa thu thành **công nợ** (EX-11).
- **Bác sĩ bị khóa** (EX-17): ca vẫn hiện tên Bác sĩ (bản chụp) kèm huy hiệu đỏ "Đã khóa" ([L88-L91](../fe/src/pages/Reception/QueuePage.js#L88-L91)); Lễ tân nhận thông báo để phân công lại.

### 2.4. Tự cập nhật

`useNotificationEvents` với 6 loại sự kiện + `usePolling` 30 giây ([L75-L76](../fe/src/pages/Reception/QueuePage.js#L75-L76)), tải lại **âm thầm** (`refresh`) nên bảng không nháy.

## 3. Thu ngân — danh sách 3 mục + công nợ

[InvoicesPage.js](../fe/src/pages/Reception/InvoicesPage.js#L31-L71), các tab ([L13-L18](../fe/src/pages/Reception/InvoicesPage.js#L13-L18)) ứng với **ba lần khách ra quầy**:

| Tab | API | Ý nghĩa |
|---|---|---|
| Phí khám (chờ vào hàng đợi) | `GET /clinical/cashier/pending?section=EXAM_FEE` | Vừa tiếp nhận, chưa nộp phí khám |
| Xét nghiệm / CĐHA | `...?section=PARACLINIC` | Bác sĩ vừa chỉ định CLS, chưa nộp tiền |
| Chốt ca | `...?section=FINAL` | Bác sĩ đã chốt, còn dịch vụ tại phòng / thuốc |
| Công nợ (khách bỏ về) | `GET /pet-visits/with-debt` | Hóa đơn treo của ca đã đóng |

Tìm theo mã ca / tên thú cưng (lọc phía FE, có `useDebounced`).

## 4. Trang thu tiền một ca — [InvoiceDetailPage.js](../fe/src/pages/Reception/InvoiceDetailPage.js)

### 4.1. Dữ liệu

`GET /pet-visits/{id}` + `GET /pet-visits/{id}/service-invoices` (bảng kê: danh sách hóa đơn dịch vụ, tổng còn phải thu / đã thu / đã hoàn, các phiếu xếp hàng của ca).

### 4.2. Bảng hóa đơn dịch vụ ([L80-L90](../fe/src/pages/Reception/InvoiceDetailPage.js#L80-L90))

**Mỗi dịch vụ một hóa đơn**: tên, nhóm, mã `SINV-…`, "thu trước" / "thu khi chốt ca", số lượng, đơn giá + VAT, giảm giá, phải trả, trạng thái (Chờ thanh toán / Đã thanh toán / Đã hủy / Đã hoàn tiền). Số tiền **do backend tính** (VIEW CSDL), FE chỉ hiển thị và cộng tổng các dòng đang chọn để xem trước.

- Ô chọn: mặc định chọn mọi hóa đơn đang chờ ([L48-L51](../fe/src/pages/Reception/InvoiceDetailPage.js#L48-L51)); hóa đơn **chưa thu được** bị khóa: dịch vụ tại phòng khi Bác sĩ chưa chốt ([collectable#L64](../fe/src/pages/Reception/InvoiceDetailPage.js#L64)) — kèm cảnh báo giải thích.
- **Giảm giá từng hóa đơn** [DiscountDialog#L13-L27](../fe/src/pages/Reception/InvoiceDetailPage.js#L13-L27): FE chặn số âm và vượt giá trị hóa đơn (đã gồm VAT); backend chặn lại lần nữa (`BILL_1402`, EX-14). `POST /clinical/service-invoices/{id}/discount`.

### 4.3. Thu tiền và "Đang cấp số thứ tự…" (điểm hay để trình bày)

[Hộp thoại thu#L111-L123](../fe/src/pages/Reception/InvoiceDetailPage.js#L111-L123):

```
1. Nhớ các phiếu đã có (before)
2. POST /pet-visits/{id}/service-invoices/confirm-payment { invoiceIds: [...] }
     backend (một giao dịch): hóa đơn → PAID, ghi sự kiện ServiceInvoicePaidEvent
     → (bất đồng bộ) RabbitMQ → clinical phát phiếu trên Redis, thường < 1 giây
3. Kết quả trả về đã có phiếu mới?  → "Đã thu tiền và phát phiếu: Phòng khám bác sĩ số 7"
   Chưa có mà có khoản "thu trước"?  → setIssuing({ before, until: now + 20 s })
4. useEffect L40-L45: khi issuing ≠ null → tải lại bảng kê mỗi 1,5 s
     cho tới khi số phiếu > before, hoặc quá 20 s  → hiện khối "Phiếu xếp hàng của ca" (in / đọc số cho khách)
```

Trong lúc chờ: dòng "Đã thu tiền. Đang cấp số thứ tự…" ([L74](../fe/src/pages/Reception/InvoiceDetailPage.js#L74)). Đây là cách giao diện xử lý **nhất quán sau** của backend microservice: không báo lỗi, không bắt người dùng bấm lại.

**Thu bị từ chối** (hóa đơn vừa được thu ở quầy khác, `BILL_1403`): hàm `failed` ([L56](../fe/src/pages/Reception/InvoiceDetailPage.js#L56)) đóng hộp thoại, báo lỗi và tải lại bảng kê để thấy trạng thái mới.

### 4.4. Hoàn tất ca

- Thu hết hóa đơn còn lại khi ca `WAITING_PAYMENT` → backend tự chuyển `COMPLETED` trong cùng giao dịch; FE báo "ca khám hoàn tất".
- Mọi khoản đã thu trước, không còn gì thu → nút **"Xác nhận hoàn tất ca (không thu thêm)"** gửi `invoiceIds: []` ([L107-L110](../fe/src/pages/Reception/InvoiceDetailPage.js#L107-L110)).
- Ca đã đóng do khách bỏ về còn hóa đơn treo → cảnh báo "công nợ, thu bù tại đây".
- "In bảng kê": `window.print()` + CSS `@media print` ẩn menu, nút.

## 5. Bán thuốc theo đơn — [MedicineSale.js](../fe/src/components/shared/MedicineSale.js)

Hóa đơn thuốc **nháp** do backend (billing) **tự tạo khi Bác sĩ chốt ca** (qua sự kiện); Thu ngân không "lập hóa đơn", chỉ sửa / thu / hủy.

| Việc | Dòng | API |
|---|---|---|
| Hiện đơn thuốc Bác sĩ kê | [L96](../fe/src/components/shared/MedicineSale.js#L96), [L112-L116](../fe/src/components/shared/MedicineSale.js#L112-L116) | `GET /pet-visits/{id}/prescription` (404 = không kê đơn) |
| Chờ hóa đơn nháp | [L101-L108](../fe/src/components/shared/MedicineSale.js#L101-L108) | ca đã chốt + có đơn + chưa thấy hóa đơn → tải lại mỗi 2 s, hiện "Đang tạo hóa đơn thuốc nháp từ đơn…" |
| Sửa số lượng (0 = bỏ dòng), giảm giá | [save#L42-L48](../fe/src/components/shared/MedicineSale.js#L42-L48) | `PUT /billing/medicine-invoices/{id}/items`; FE chặn số âm, số lẻ, vượt tồn kho |
| Nhắc lưu trước khi thu | [dirty#L58-L59](../fe/src/components/shared/MedicineSale.js#L58-L59), [L76-L80](../fe/src/components/shared/MedicineSale.js#L76-L80) | Thu tiền dùng số lượng **đã lưu**, nên sửa mà chưa lưu thì nút "Thu tiền thuốc" bị khóa |
| Cột tồn kho + cảnh báo | [StockCell#L16-L25](../fe/src/components/shared/MedicineSale.js#L16-L25) | "Hết hàng", "Vượt tồn kho", "Sau khi bán còn X, dưới mức tối thiểu" |
| Thu tiền thuốc | [L84-L85](../fe/src/components/shared/MedicineSale.js#L84-L85), [submit#L51-L54](../fe/src/components/shared/MedicineSale.js#L51-L54) | `POST /medicine-invoices/{id}/confirm-payment` — **thu + trừ kho cùng một giao dịch**; giá lấy theo bảng giá **lúc thu**; thiếu kho → `PHARM_1406` (EX-15), thu trùng → 409 (EX-16); lỗi hiện ở thông báo đỏ và hóa đơn + tồn kho tự tải lại |
| Khách mua ngoài | [L86-L87](../fe/src/components/shared/MedicineSale.js#L86-L87), [PrintDialog#L133-L151](../fe/src/components/shared/PrintDocuments.js#L133-L151) | Hủy hóa đơn (kho không đổi) và in đơn cho khách |

## 6. Lịch hẹn (Lễ tân)

[Reception AppointmentsPage](../fe/src/pages/Reception/AppointmentsPage.js): duyệt lịch online (`POST /{id}/confirm` → `CONFIRMED`), từ chối / hủy có lý do, ghi nhận vắng mặt (`/no-show`, backend chỉ cho sau giờ hẹn + 30 phút: `APPT_1206`), đặt lịch hộ khách gọi điện (lịch tạo bởi Lễ tân vào thẳng `CONFIRMED`), xem lịch sử trạng thái. Lịch vừa được người khác xử lý thì `failed` ([L61-L66](../fe/src/pages/Reception/AppointmentsPage.js#L61-L66)) báo trạng thái mới nhất và tải lại danh sách.

## 7. Tự kiểm tra

1. Vì sao ca vừa tiếp nhận chưa có trong hàng đợi Bác sĩ?
2. Thu phí khám xong, vì sao màn hình có lúc hiện "Đang cấp số thứ tự…"? Giao diện làm gì trong lúc đó?
3. Vì sao không thu được dịch vụ tiêm phòng khi Bác sĩ chưa chốt ca?
4. Hóa đơn thuốc được tạo lúc nào, bởi ai?
5. Đổi Bác sĩ cho một ca đang chờ thì số phiếu có đổi không?
