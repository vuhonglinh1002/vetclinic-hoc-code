# 08. Khu vực Bác sĩ và hai phòng Cận lâm sàng (Xét nghiệm, CĐHA)

Tài khoản demo: Bác sĩ `bs_tien` (P101), `bs_an` (P102), `bs_mai` (P103); KTV xét nghiệm `ktv_lab_minh` (P201); KTV CĐHA `ktv_cdha_dung` (P202). Mật khẩu chung `Admin@123`.

Máy trạng thái của ca khám (backend) mà màn hình bám theo: `WAITING → IN_PROGRESS (GĐ 1) → WAITING_RESULTS → RESULTS_READY → IN_PROGRESS (GĐ 2) → WAITING_PAYMENT → COMPLETED` (ca không làm CLS đi thẳng `IN_PROGRESS → WAITING_PAYMENT`). Nhãn + màu ở [labels.js#L2-L10](../fe/src/lib/labels.js#L2-L10).

---

## 1. Hàng đợi của Bác sĩ — [TodayPage.js](../fe/src/pages/Veterinarian/TodayPage.js)

- Tải song song hàng đợi phiếu (`GET /pet-visits/my-queue`) và ca của tôi (`GET /clinical/doctors/me/visits`) ([load#L12-L15](../fe/src/pages/Veterinarian/TodayPage.js#L12-L15)).
- Thứ tự do backend xếp (Redis): **cấp cứu → ca quay lại có kết quả CLS (huy hiệu "Có kết quả") → theo giờ nộp phí**. Dòng đầu có huy hiệu "Kế tiếp".
- **"Gọi"** (`POST /queue-tickets/{id}/call`) chỉ **báo khách vào phòng** (thông báo cho chủ nuôi), **không đổi thứ tự / trạng thái**; hiện "Đã gọi lúc 09:12", nút đổi thành "Gọi lại". Khách vắng → gọi phiếu khác (EX-05 → EX-07, EX-10).
- **"Gọi số tiếp theo"** gọi phiếu đầu hàng ([L38-L41](../fe/src/pages/Veterinarian/TodayPage.js#L38-L41)).
- **"Bắt đầu khám"** mở hồ sơ; với ca `RESULTS_READY` thì gọi `POST /{id}/start-phase2` trước ([start#L45-L50](../fe/src/pages/Veterinarian/TodayPage.js#L45-L50)).
- Đang có ca `IN_PROGRESS` thì mọi nút Gọi / Bắt đầu bị khóa: **một Bác sĩ một ca tại một thời điểm** (backend cũng chặn: `CLIN_1302`).
- Tự làm mới khi có `TICKET_ISSUED`, `RESULTS_READY`, `PATIENT_CALLED` + polling 20 s.

## 2. Hồ sơ khám — [VisitPage.js](../fe/src/pages/Veterinarian/VisitPage.js) (trang lớn nhất, 435 dòng)

[VisitPage#L354](../fe/src/pages/Veterinarian/VisitPage.js#L354): tải `GET /pet-visits/{id}`, polling 15 s; hiển thị theo trạng thái và theo **"ca này có phải của tôi không"** (`sameId(v.doctorId, user.id)`) — Bác sĩ khác chỉ xem.

| Trạng thái ca | Giao diện |
|---|---|
| `WAITING` có phiếu | Form **Bắt đầu khám** [StartExam#L25-L53](../fe/src/pages/Veterinarian/VisitPage.js#L25-L53): cân nặng, thân nhiệt, bệnh sử (tùy chọn) → `POST /{id}/start-exam` |
| `WAITING` chưa có phiếu | Cảnh báo "Khách chưa nộp phí khám…" (backend cũng chặn `CLIN_1314`) |
| `IN_PROGRESS` | 6 tab (mục 2.1) + nút "Hủy ca / chuyển viện" |
| `WAITING_RESULTS` | Panel "Đang chờ kết quả" — Bác sĩ được giải phóng, gọi ca khác; Bác sĩ phụ trách có nút "Khách bỏ về — đóng ca" ([L402-L403](../fe/src/pages/Veterinarian/VisitPage.js#L402-L403)) |
| `RESULTS_READY` | Kết quả CLS + nút "Bắt đầu giai đoạn 2" / "Khách bỏ về — đóng ca" |
| `WAITING_PAYMENT` / `COMPLETED` | Hồ sơ đã khóa; Bác sĩ phụ trách / Admin có "Mở lại hồ sơ" (bắt buộc lý do, T14) |

### 2.1. Sáu tab khi đang khám

| Tab | Component | API | Điểm cần nói |
|---|---|---|---|
| Sinh hiệu | [VitalsTab#L58](../fe/src/pages/Veterinarian/VisitPage.js#L58) | `POST /{id}/vital-signs` | Mỗi lần đo một dòng; **phải có ít nhất một lần đủ cân nặng + thân nhiệt** trước khi chỉ định CLS hoặc chốt (`CLIN_1308`) |
| Hồ sơ khám | [RecordTab#L99](../fe/src/pages/Veterinarian/VisitPage.js#L99) | `PUT /{id}/medical-record` | Gửi kèm **`version`** ([L107](../fe/src/pages/Veterinarian/VisitPage.js#L107)) — **khóa lạc quan**: ai lưu sau mà dữ liệu đã bị người khác sửa thì nhận `SYS_1005` "Dữ liệu vừa được người khác thay đổi" |
| Dịch vụ & cận lâm sàng | [ServicesTab#L141-L190](../fe/src/pages/Veterinarian/VisitPage.js#L141-L190) | `POST /{id}/in-room-services`, `POST /{id}/paraclinical-orders`, `POST /service-details/{id}/perform` | Dịch vụ tại phòng (tiêm, tẩy giun) làm ngay, bấm "Đã thực hiện". Chỉ định XN / CĐHA → ca sang `WAITING_RESULTS`, **tự quay về hàng đợi** để gọi ca khác |
| Kết luận | [ConclusionTab#L297](../fe/src/pages/Veterinarian/VisitPage.js#L297) | (chưa gửi) | **Nháp lưu `sessionStorage`** theo từng ca ([DRAFT_KEY#L287-L294](../fe/src/pages/Veterinarian/VisitPage.js#L287-L294)) — lỡ tải lại trang không mất chữ |
| Đơn thuốc | [PrescriptionTab#L195](../fe/src/pages/Veterinarian/VisitPage.js#L195) | `PUT /{id}/prescription` | Lưu **cả đơn**; FE chặn thuốc trùng dòng, thiếu liều / tần suất; backend trả **cảnh báo** kê vượt tồn (`stockWarnings`, EX-13) và trùng dị ứng (`allergyWarning`) — chỉ cảnh báo, không chặn |
| Chốt ca | [CloseTab#L321-L352](../fe/src/pages/Veterinarian/VisitPage.js#L321-L352) | `POST /{id}/close-visit` | Kiểm trước: thiếu chẩn đoán xác định (đỏ, khóa nút — `CLIN_1307`, EX-12), thiếu sinh hiệu (đỏ), còn dịch vụ tại phòng chưa xong (vàng); xác nhận → hồ sơ khóa, ca sang chờ thanh toán; billing tự tạo hóa đơn thuốc nháp |

Thứ tự tab đi đúng quy trình chuyên môn: **khám → kết quả → kết luận → kê đơn → chốt**.

## 3. Hàng đợi phòng Xét nghiệm / CĐHA — [Paraclinic QueuePage.js](../fe/src/pages/Paraclinic/QueuePage.js)

Một component cho hai phòng, cấu hình ở [ROOM#L13-L16](../fe/src/pages/Paraclinic/QueuePage.js#L13-L16) (`lab-queue` / `imaging-queue`, `LABORATORY` / `IMAGING`).

- Chỉ ca **đã nộp tiền** dịch vụ mới có phiếu và hiện ở đây (cấp cứu phát ngay).
- **Gộp theo phiếu** [groupByTicket#L38-L42](../fe/src/pages/Paraclinic/QueuePage.js#L38-L42): siêu âm + X-quang cùng ca chung **một** phiếu CĐHA → một lần Gọi, một lần Bắt đầu; nhập kết quả / hủy theo từng dịch vụ.
- Hai khối: **Đang thực hiện** và **Hàng đợi**; ô số liệu đang làm / đang chờ / cấp cứu.

| Nút | API | Hiệu ứng |
|---|---|---|
| Gọi / Gọi lại | `POST /queue-tickets/{id}/call` | Báo chủ nuôi vào phòng P201 / P202, không đổi thứ tự |
| Gọi số tiếp theo | `POST /queue-tickets/call-next?queueType=` | Gọi phiếu đầu |
| Bắt đầu | `POST /queue-tickets/{id}/start` | Mọi dịch vụ của phiếu → "Đang thực hiện" |
| Đã lấy mẫu (chỉ Lab) | `POST /service-details/{id}/sample-collected` | Giai đoạn "Đang lấy mẫu" → "Đang phân tích" |
| Nhập kết quả | sang `/lab/entry/:id` hoặc `/imaging/entry/:id` | – |
| Hủy | [CancelDialog#L22-L35](../fe/src/pages/Paraclinic/QueuePage.js#L22-L35) → `POST /service-details/{id}/cancel { reason, reasonType }` | **Ai chịu lỗi quyết định tiền** (EX-08): "Khách tự hủy" → tiền đã nộp **không hoàn**; "Phòng khám không làm được" → hóa đơn **hoàn tiền** |

Các thao tác Gọi / Bắt đầu / Đã lấy mẫu **luôn tải lại hàng đợi, kể cả khi lỗi** ([L59-L76](../fe/src/pages/Paraclinic/QueuePage.js#L59-L76)): lỗi thường là phiếu vừa được kỹ thuật viên khác xử lý.

**Huy hiệu liên phòng (EX-09)** trên hàng đợi CĐHA: "Lab đang lấy mẫu" (vàng — thú cưng đang ở phòng xét nghiệm, đừng gọi) / "Đã lấy mẫu, sẵn sàng chụp" (xanh) ([L109-L111](../fe/src/pages/Paraclinic/QueuePage.js#L109-L111), nhãn ở [labels.js#L32-L35](../fe/src/lib/labels.js#L32-L35)). Giai đoạn Lab "Đang chờ / Đang lấy mẫu / Đang phân tích" **suy ra** từ lịch sử thao tác ở backend, không có cột riêng.

## 4. Nhập kết quả — [EntryPage.js](../fe/src/pages/Paraclinic/EntryPage.js)

[EntryPage#L98-L112](../fe/src/pages/Paraclinic/EntryPage.js#L98-L112): tìm dịch vụ trong hàng đợi phòng ([useQueueItem#L16-L23](../fe/src/pages/Paraclinic/EntryPage.js#L16-L23)); chưa "Bắt đầu" thì không cho nhập.

### 4.1. Xét nghiệm — [LabForm#L30-L56](../fe/src/pages/Paraclinic/EntryPage.js#L30-L56)

```
GET /service-details/{id}/lab-form   ← chỉ các chỉ số thuộc gói xét nghiệm, kèm khoảng tham chiếu THEO LOÀI của thú cưng
bảng: Chỉ số | Khoảng tham chiếu (vd. RBC 5,00 – 10,00 ×10^12/L cho mèo) | Giá trị đo | Ghi chú
FE kiểm: có ít nhất một giá trị, là số không âm
POST /clinical/lab-results/{id}  { results: [{ labTestItemId, resultValue, notes }] }
   backend: thiếu chỉ số của gói → SYS_1001 (liệt kê mã còn thiếu); lưu kèm bản chụp khoảng tham chiếu; dịch vụ COMPLETED;
            dịch vụ CLS cuối cùng → ca RESULTS_READY → Bác sĩ nhận thông báo "Có kết quả"
→ quay về hàng đợi
```

Hiển thị kết quả (cho Bác sĩ, chủ nuôi): cao **đỏ**, thấp **vàng**, bình thường xanh ([MedicalEntry#L62-L70](../fe/src/components/shared/MedicalEntry.js#L62-L70)) — đúng thiết kế "form nhập chỉ số có bôi màu Vàng / Xanh / Đỏ" ở Tuần 10. Nhãn `LOW / NORMAL / HIGH` do **backend tính khi trả về** (không lưu CSDL).

### 4.2. Chẩn đoán hình ảnh — [ImagingForm#L58-L96](../fe/src/pages/Paraclinic/EntryPage.js#L58-L96)

- Chọn nhiều tệp (`<input type="file" multiple accept=".jpg,.jpeg,.png,.dcm,...">`).
- **FE kiểm trước** ([pick#L64-L75](../fe/src/pages/Paraclinic/EntryPage.js#L64-L75)): đuôi `.jpg/.jpeg/.png/.dcm`, ≤ 20 MB mỗi tệp; mô tả bắt buộc; ít nhất một tệp.
- Gửi **một request multipart** `POST /clinical/imaging-results/{id}` (`FormData`: `description`, `conclusion`, nhiều `files`) ([endpoints.js#L150-L156](../fe/src/api/endpoints.js#L150-L156)).
- **Backend kiểm lại bằng nội dung tệp (magic bytes)**, không tin đuôi tệp: đổi `virus.exe` thành `xray.jpg` vẫn bị từ chối (`CLIN_1324`). FE kiểm chỉ để báo sớm, tiết kiệm băng thông.
- Xem ảnh: URL ký tạm ([06 §4](06_MAN_HINH_CHU_NUOI.md)); trang khám của Bác sĩ hiện ảnh ngay và tự gia hạn URL, còn bệnh án phải bấm "Xem ảnh".

## 5. Tự kiểm tra

1. Bấm "Gọi" có làm khách lên đầu hàng không? Khách vắng thì làm gì?
2. Vì sao chỉ định xét nghiệm xong giao diện tự quay về hàng đợi?
3. `version` gửi kèm hồ sơ khám để làm gì? Bác sĩ mở hồ sơ ở hai tab, sửa và lưu cả hai thì sao?
4. Vì sao nháp kết luận lưu `sessionStorage`?
5. FE đã kiểm đuôi tệp ảnh, sao backend còn kiểm?
6. Huy hiệu "Lab đang lấy mẫu" trên màn hình CĐHA giúp gì?
