# UC-06. Khám lâm sàng sơ bộ và chỉ định dịch vụ (Bác sĩ)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-06](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-06-khám-lâm-sàng-sơ-bộ-và-chỉ-định-dịch-vụ) · Quy tắc: BR-09 (một Bác sĩ một ca đang khám), BR-11 (chỉ Bác sĩ ghi hồ sơ / chỉ định), BR-16 (thu trước), BR-17 (giá chụp lúc chỉ định), BR-18 / BR-19 (hủy, hoàn tiền).
> Nền tảng: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md) (đọc trước: `useAsync`, `useAction`, `FormDialog`, `errorText`, `mapFieldErrors`).

## 1. Màn hình

UC-06 đi qua **hai trang**: trang hàng đợi (gọi số) và trang hồ sơ một ca (khám, sinh hiệu, chỉ định).

| Mục | Trang hàng đợi | Trang hồ sơ khám |
|---|---|---|
| URL | `/vet/today` (trang mặc định của Bác sĩ, menu **Hàng đợi của tôi**) | `/vet/visits/:visitId` |
| Route | [App.js:80](../../../fe/src/App.js#L80) | [App.js:82](../../../fe/src/App.js#L82) (chỉ `VETERINARIAN`) |
| File | [pages/Veterinarian/TodayPage.js](../../../fe/src/pages/Veterinarian/TodayPage.js) | [pages/Veterinarian/VisitPage.js](../../../fe/src/pages/Veterinarian/VisitPage.js) |

## 2. Các file và API liên quan

| File | Vai trò trong UC-06 |
|---|---|
| [TodayPage.js](../../../fe/src/pages/Veterinarian/TodayPage.js) | Hàng đợi riêng: Gọi / Gọi số tiếp theo / Bắt đầu khám |
| [VisitPage.js](../../../fe/src/pages/Veterinarian/VisitPage.js) | `StartExam`, `VitalsTab`, `RecordTab`, `ServicesTab`, `ServicePicker`, `ReasonDialog`, nút "Hủy ca / chuyển viện" |
| [MedicalEntry.js](../../../fe/src/components/shared/MedicalEntry.js) | `VitalSignsTable` (bảng các lần đo) |
| [endpoints.js:95-130](../../../fe/src/api/endpoints.js#L95-L130) | `visitsApi`: `myQueue`, `myVisits`, `get`, `startExam`, `addVitalSigns`, `updateMedicalRecord`, `inRoomServices`, `paraclinicalOrders`, `cancelExam` |
| [endpoints.js:133-139](../../../fe/src/api/endpoints.js#L133-L139) | `queueTicketsApi.callNext`, `call` |
| [endpoints.js:141-159](../../../fe/src/api/endpoints.js#L141-L159) | `paraclinicApi.perform` (đánh dấu đã làm dịch vụ tại phòng), `cancel` (hủy một dịch vụ) |
| [labels.js:72-86](../../../fe/src/lib/labels.js#L72-L86) | Câu tiếng Việt cho `CLIN_1302`, `1308`, `1309`, `1314`, `1315`... |

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor BS as Bác sĩ
  participant TP as TodayPage
  participant VP as VisitPage
  participant GW as Gateway → clinical-service
  BS->>TP: mở /vet/today
  par load()
    TP->>GW: GET /clinical/pet-visits/my-queue
    TP->>GW: GET /clinical/doctors/me/visits
  end
  BS->>TP: "Gọi" (hoặc "Gọi số tiếp theo")
  TP->>GW: POST /clinical/queue-tickets/{ticketId}/call
  Note over GW: kiểm tra BR-09, ghi calledCount, phát PatientCalledEvent → chủ nuôi nhận "mời vào phòng P101"
  BS->>TP: "Bắt đầu khám"
  TP->>VP: navigate(/vet/visits/{id})
  VP->>GW: GET /clinical/pet-visits/{id}
  BS->>VP: StartExam → "Bắt đầu khám"
  VP->>GW: POST /pet-visits/{id}/start-exam {vitalSigns|null, anamnesis}
  Note over GW: WAITING → IN_PROGRESS (T02), tạo medical_records, phiếu DOCTOR sang IN_SERVICE (Bác sĩ "Bận")
  BS->>VP: tab Sinh hiệu → "Ghi lần đo"
  VP->>GW: POST /pet-visits/{id}/vital-signs
  BS->>VP: tab Hồ sơ khám → "Lưu hồ sơ khám"
  VP->>GW: PUT /pet-visits/{id}/medical-record {…, version}
  alt cần cận lâm sàng
    BS->>VP: tab Dịch vụ → chọn XN/CĐHA → "Chỉ định và chuyển sang chờ kết quả"
    VP->>GW: POST /pet-visits/{id}/paraclinical-orders {serviceIds}
    Note over GW: tạo visit_service_details + service_invoices PENDING, IN_PROGRESS → WAITING_RESULTS (T04), Bác sĩ rảnh
    VP->>TP: navigate(/vet/today) — gọi ca khác
  else dịch vụ tại phòng (7.a)
    BS->>VP: chọn tiêm/tẩy giun… → "Chỉ định dịch vụ tại phòng"
    VP->>GW: POST /pet-visits/{id}/in-room-services {services}
    BS->>VP: "Đã thực hiện"
    VP->>GW: POST /clinical/service-details/{id}/perform
    Note over VP: ca vẫn IN_PROGRESS → sang UC-09
  end
```

## 4. Đi từng bước

### Bước 1–2: "Bác sĩ mở Hàng đợi khám bệnh và Gọi lượt"

**Tải dữ liệu — `load`** [TodayPage.js:12-15](../../../fe/src/pages/Veterinarian/TodayPage.js#L12-L15)

```js
async function load() {
  const [queue, mine] = await Promise.all([visitsApi.myQueue(), visitsApi.myVisits()]);
  return { queue, inProgress: mine.filter((visit) => visit.status === 'IN_PROGRESS') };
}
```
- `myQueue` = các **phiếu DOCTOR đang chờ** của chính Bác sĩ (backend đọc ZSET Redis, đã sắp theo BR-07: cấp cứu → có kết quả → giờ thu tiền). FE **không tự sắp xếp lại**, chỉ hiển thị đúng thứ tự trả về.
- `myVisits` = mọi ca được gán cho Bác sĩ; FE lọc ra ca `IN_PROGRESS` để biết **Bác sĩ có đang bận không**.

**Giữ màn hình luôn mới** [TodayPage.js:32-36](../../../fe/src/pages/Veterinarian/TodayPage.js#L32-L36)

```js
const board = useAsync(load, []);
useNotificationEvents(() => board.refresh(), ['TICKET_ISSUED', 'RESULTS_READY', 'PATIENT_CALLED']);
usePolling(board.refresh, 20000);
```
| Sự kiện realtime | Ý nghĩa với Bác sĩ |
|---|---|
| `TICKET_ISSUED` | thu ngân vừa thu phí khám → có phiếu mới trong hàng của tôi |
| `RESULTS_READY` | ca của tôi đã đủ kết quả CLS → phiếu ưu tiên 1 nhảy lên đầu |
| `PATIENT_CALLED` | cập nhật nhãn "Đã gọi lúc …" |

`usePolling` 20 giây là đường dự phòng khi WebSocket rớt (chỉ chạy khi tab đang hiện).

**BR-09 ở giao diện — biến `busy`** [TodayPage.js:61](../../../fe/src/pages/Veterinarian/TodayPage.js#L61), [:70](../../../fe/src/pages/Veterinarian/TodayPage.js#L70), [:76-77](../../../fe/src/pages/Veterinarian/TodayPage.js#L76-L77)

```js
const busy = inProgress.length > 0;
<Button variant="primary" disabled={busy || queue.length === 0} … onClick={callNext}>Gọi số tiếp theo</Button>
<Button className="small" disabled={busy || !visit.ticket} onClick={() => call(visit)}>…</Button>
<Button className="small primary" disabled={busy} onClick={() => start(visit)}>…</Button>
```
- Đang có ca `IN_PROGRESS` → mọi nút gọi / bắt đầu bị **khóa**, panel "Đang khám" hiện ở trên với nút "Mở hồ sơ" ([dòng 65-67](../../../fe/src/pages/Veterinarian/TodayPage.js#L65-L67)), kèm dòng giải thích ([dòng 80](../../../fe/src/pages/Veterinarian/TodayPage.js#L80)).
- Đây chỉ là **chặn sớm cho dễ dùng**. Luật thật nằm ở backend (`CLIN_1302`), vì hai tab trình duyệt vẫn có thể bấm cùng lúc → ngoại lệ 2.1.

**Gọi — hai cách** [TodayPage.js:38-44](../../../fe/src/pages/Veterinarian/TodayPage.js#L38-L44)

```js
const callNext = async () => {
  const ticket = await action.run(() => queueTicketsApi.callNext('DOCTOR'));      // máy chủ tự chọn phiếu đầu hàng
  if (ticket && ticket !== true) { action.setNotice({ type: 'success', text: `Đã gọi số ${ticket.ticketNo} (${ticket.petName}).` }); board.refresh(); }
};
const call = async (visit) => {
  if (await action.run(() => queueTicketsApi.call(visit.ticket.id), `Đã gọi số ${visit.ticket.ticketNo} (${visit.petName}) vào phòng.`)) board.refresh();
};
```
- `callNext`: không gửi id phiếu, backend lấy phiếu đầu ZSET. Vì cần biết **số vừa gọi** để báo, FE không truyền câu thành công cho `run` mà tự `setNotice` từ dữ liệu trả về. `ticket !== true` vì `useAction.run` trả `true` khi API trả rỗng.
- `call(visit)`: gọi đúng phiếu Bác sĩ chọn (dùng khi muốn gọi ca không đứng đầu).
- **"Gọi" KHÔNG đổi trạng thái hay thứ tự** (chỉ tăng `calledCount`, ghi `lastCalledAt`, bắn `PatientCalledEvent` để chủ nuôi nhận thông báo kèm số phòng).

**Hiển thị một dòng — `VisitLine`** [TodayPage.js:17-24](../../../fe/src/pages/Veterinarian/TodayPage.js#L17-L24): "Số 5", tên thú cưng, loài, chữ "CẤP CỨU", mã ca + giờ tiếp nhận + lý do. Trong danh sách ([dòng 72-79](../../../fe/src/pages/Veterinarian/TodayPage.js#L72-L79)): dòng đầu có nền nhạt + huy hiệu "Kế tiếp"; phiếu `priority > 0` có huy hiệu "Cấp cứu"/"Có kết quả" (`TICKET_PRIORITY`); đã gọi thì huy hiệu vàng "Đã gọi lúc 09:12" và nút đổi chữ thành **"Gọi lại"**.

### Luồng 1.a: Khách vắng khi gọi số
Không có nút riêng. Bác sĩ chỉ việc bấm **"Gọi"** trên phiếu khác. Phiếu vắng vẫn ở nguyên chỗ (nhãn "Đã gọi lúc …" giúp nhớ đã gọi), khách quay lại thì bấm **"Gọi lại"**. Câu hướng dẫn nằm ngay ở `PageHead` ([dòng 54-56](../../../fe/src/pages/Veterinarian/TodayPage.js#L54-L56)).

### Bước 3–4: "Bắt đầu khám" → ca sang Đang khám, Bác sĩ Bận

**Ở trang hàng đợi — `start`** [TodayPage.js:45-50](../../../fe/src/pages/Veterinarian/TodayPage.js#L45-L50)

```js
const start = async (visit) => {
  if (visit.status === 'RESULTS_READY') {                                  // ca quay lại với kết quả → UC-09
    if (!(await action.run(() => visitsApi.startPhase2(visit.id)))) return;
  }
  navigate(`/vet/visits/${visit.id}`);                                     // ca WAITING: chỉ mở trang hồ sơ
};
```
Với ca `WAITING`, nút này **chỉ mở trang hồ sơ**; việc đổi trạng thái làm ở `StartExam` để Bác sĩ có thể nhập luôn cân nặng / thân nhiệt / bệnh sử trong cùng một lần gửi.

**Ở trang hồ sơ — điều kiện hiện `StartExam`** [VisitPage.js:386-389](../../../fe/src/pages/Veterinarian/VisitPage.js#L386-L389)

```js
{mine && v.status === 'WAITING' && (v.ticket ? <>
  <div className="ui-alert info">… Phiếu số {v.ticket.ticketNo} đang trong hàng đợi của bạn …</div>
  <StartExam visit={v} onDone={visit.refresh} />
</> : <div className="ui-alert warning">Khách chưa nộp phí khám nên ca chưa có phiếu …</div>)}
```
- `mine = sameId(v.doctorId, user.id)` ([dòng 370](../../../fe/src/pages/Veterinarian/VisitPage.js#L370)): chỉ Bác sĩ phụ trách mới thấy nút. Ca của người khác → cảnh báo "chỉ xem được" ([dòng 384](../../../fe/src/pages/Veterinarian/VisitPage.js#L384)). `sameId` so sánh dạng chuỗi vì id là UUID.
- Không có `v.ticket` → **chưa nộp phí khám** (BR-16) → không hiện form, hiện cảnh báo. Backend cũng chặn bằng `CLIN_1314`.

**`StartExam`** [VisitPage.js:25-53](../../../fe/src/pages/Veterinarian/VisitPage.js#L25-L53)

```js
const submit = async (event) => {
  event.preventDefault();
  const found = {};
  if (form.weightKg !== '' && !(Number(form.weightKg) > 0)) found.weightKg = 'Cân nặng phải lớn hơn 0.';
  if (form.temperatureC !== '' && Number.isNaN(Number(form.temperatureC))) found.temperatureC = 'Thân nhiệt không hợp lệ.';
  setErrors(found);
  if (Object.keys(found).length) return;                                   // lỗi ở FE: không gọi API
  const hasVitals = form.weightKg !== '' || form.temperatureC !== '';
  const body = { vitalSigns: hasVitals ? { weightKg: toNumber(form.weightKg), temperatureC: toNumber(form.temperatureC) } : null,
                 anamnesis: blankToNull(form.anamnesis) };
  const result = await action.run(() => visitsApi.startExam(visit.id, body)
                       .catch((problem) => { setErrors(mapFieldErrors(problem)); throw problem; }));
  if (result) onDone();                                                    // onDone = visit.refresh → trang vẽ lại với 6 tab
};
```
Giải thích kỹ:
1. Ba ô đều **tùy chọn**. Chỉ kiểm tra khi có nhập (cân nặng > 0, thân nhiệt là số).
2. Không nhập sinh hiệu → gửi `vitalSigns: null` (không tạo dòng đo rỗng). `toNumber('')` trả `null`.
3. `blankToNull` đổi chuỗi rỗng / toàn khoảng trắng thành `null` để CSDL không lưu `''`.
4. `.catch(... throw problem)`: **chép lỗi theo từng trường** từ backend (`SYS_1001` có `fieldErrors`) vào `errors` để hiện đỏ dưới đúng ô, rồi **ném lại** để `useAction` vẫn hiện thông báo chung. Mẫu này lặp lại ở mọi form của trang.
5. Thành công → `onDone()` = `visit.refresh()`: `useAsync` tải lại ca, lúc này `status === 'IN_PROGRESS'` nên khối `StartExam` biến mất và 6 tab hiện ra ([dòng 391-400](../../../fe/src/pages/Veterinarian/VisitPage.js#L391-L400)).

### Bước 5–6: Nhập sinh hiệu, bệnh sử, khám lâm sàng, chẩn đoán sơ bộ

**Khung 6 tab** [VisitPage.js:392-398](../../../fe/src/pages/Veterinarian/VisitPage.js#L392-L398): Sinh hiệu → Hồ sơ khám → Dịch vụ & cận lâm sàng → Kết luận → Đơn thuốc → Chốt ca. Ba tab đầu thuộc UC-06, ba tab sau thuộc UC-09. Mặc định mở `vitals` ([dòng 359](../../../fe/src/pages/Veterinarian/VisitPage.js#L359)). Trang tự làm mới 15 giây một lần ([dòng 363](../../../fe/src/pages/Veterinarian/VisitPage.js#L363)) để thấy trạng thái dịch vụ do KTV cập nhật.

**Tab Sinh hiệu — `VitalsTab`** [VisitPage.js:58-96](../../../fe/src/pages/Veterinarian/VisitPage.js#L58-L96)

```js
const body = { weightKg: toNumber(form.weightKg), temperatureC: toNumber(form.temperatureC), heartRateBpm: …, respiratoryRateBpm: …,
               bodyConditionScore: …, mucousMembraneColor: blankToNull(…), capillaryRefillSec: …, notes: blankToNull(form.notes) };
if (Object.values(body).every((value) => value === null)) { …'Nhập ít nhất một chỉ số.'; return; }
if (await action.run(() => visitsApi.addVitalSigns(visit.id, body)…, 'Đã ghi lần đo.')) { setForm(BLANK_VITALS); onChanged(); }
```
- **Mỗi lần đo là một dòng mới** (`POST`, không `PUT`): đo lại thì thêm dòng, lịch sử theo thời gian giữ nguyên ("Bản ghi sinh hiệu độc lập", bước 6).
- Tám chỉ số: cân nặng, thân nhiệt, nhịp tim, nhịp thở, BCS 1–9, màu niêm mạc, CRT, ghi chú. Form trống hoàn toàn → báo lỗi, không gửi.
- Lưu xong: xóa form (`BLANK_VITALS`, [dòng 55](../../../fe/src/pages/Veterinarian/VisitPage.js#L55)) và tải lại ca để bảng `VitalSignsTable` hiện dòng mới.
- `complete` ([dòng 73](../../../fe/src/pages/Veterinarian/VisitPage.js#L73)) kiểm tra **có ít nhất một lần đo đủ cả cân nặng và thân nhiệt**. Chưa có → cảnh báo vàng ([dòng 76](../../../fe/src/pages/Veterinarian/VisitPage.js#L76)). Đây là điều kiện để chỉ định CLS (ngoại lệ 8.1) và để chốt ca (UC-09).
- `editable`: tab này còn được dùng ở chế độ chỉ xem; prop `editable` quyết định có hiện form hay không.

**Tab Hồ sơ khám — `RecordTab`** [VisitPage.js:99-119](../../../fe/src/pages/Veterinarian/VisitPage.js#L99-L119)

```js
const body = { anamnesis: form.anamnesis, clinicalFindings: form.clinicalFindings, preliminaryDiagnosis: form.preliminaryDiagnosis,
               version: record.version ?? null };
await action.run(() => visitsApi.updateMedicalRecord(visit.id, body)…, 'Đã lưu hồ sơ khám.')
```
- Ba ô: **Bệnh sử**, **Kết quả khám lâm sàng**, **Chẩn đoán sơ bộ**. Chẩn đoán xác định để sang tab Kết luận (UC-09).
- `version`: **khóa lạc quan**. FE gửi lại `version` đã đọc; nếu người khác (hoặc tab khác) vừa lưu, backend trả `SYS_1005` → câu "Dữ liệu vừa được người khác thay đổi. Hãy tải lại…". Nhờ vậy không ghi đè mất nội dung của nhau.
- Form khởi tạo từ `visit.medicalRecord` một lần (giá trị ban đầu của `useState`).

### Bước 7–9: Chỉ định cận lâm sàng → Chờ kết quả

**Tab Dịch vụ — `ServicesTab`** [VisitPage.js:141-190](../../../fe/src/pages/Veterinarian/VisitPage.js#L141-L190)

Phân loại dịch vụ theo **nhóm dịch vụ** (cột `queue_type` của `service_categories`) [dòng 18-21](../../../fe/src/pages/Veterinarian/VisitPage.js#L18-L21):

```js
const PARACLINICAL_QUEUES = ['LABORATORY', 'IMAGING'];
const isParaclinical = (item) => PARACLINICAL_QUEUES.includes(item.queueType);   // vào hàng đợi phòng XN / CĐHA
const isInRoom = (item) => item.queueType === null || item.queueType === undefined; // làm ngay tại phòng khám
```
FE **không cứng tên nhóm** (XN, X-quang…): Admin thêm nhóm mới thì chỉ cần đặt đúng `queueType`, giao diện tự chia đúng khung.

Trang chia thành 3 khung:
1. **Dịch vụ đã chỉ định** (bảng): tên, nhóm, SL, thành tiền (`subtotal`, backend tính), trạng thái (`SERVICE_DETAIL_STATUS`).
2. **Dịch vụ tại phòng** (luồng 7.a).
3. **Chỉ định cận lâm sàng** (bước 7).

**`ServicePicker`** [VisitPage.js:129-139](../../../fe/src/pages/Veterinarian/VisitPage.js#L129-L139): danh sách ô tích. Trạng thái chọn lưu dạng object `{ [serviceId]: { checked, quantity, notes } }`.
- `toggle(id)` đảo `checked`, giữ số lượng / ghi chú đã nhập.
- `patch(id, key, value)` đổi số lượng / ghi chú **và tự tích** ô đó.
- Hiện giá đang áp dụng (`formatMoney(service.price)`) hoặc "chưa có giá". Dịch vụ chưa có giá vẫn chọn được nhưng backend sẽ từ chối (ngoại lệ 8.3, `CLIN_1315`).
- `withQuantity` chỉ bật cho dịch vụ tại phòng (CLS luôn số lượng 1).

**Chỉ định CLS — `orderParaclinical`** [VisitPage.js:157-160](../../../fe/src/pages/Veterinarian/VisitPage.js#L157-L160)

```js
const chosen = (picked) => Object.entries(picked).filter(([, value]) => value.checked);
const orderParaclinical = async () => {
  const result = await action.run(() => visitsApi.paraclinicalOrders(visit.id, chosen(labPicked).map(([id]) => id), null));
  if (result) { setLabPicked({}); navigate('/vet/today', { replace: true }); }
};
```
- Gửi **danh sách id** dịch vụ (`serviceIds`) trong **một** request → backend tạo mọi chỉ định + hóa đơn `PENDING` trong **một giao dịch** (bảo đảm tối thiểu: lỗi thì không có gì bị ghi dở).
- Thành công → ca sang `WAITING_RESULTS`, Bác sĩ được giải phóng → FE **đưa Bác sĩ về hàng đợi** (`replace: true` để nút Back không quay lại trang hồ sơ cũ) để gọi ca khác.
- Nút bị khóa khi chưa tích gì (`disabled={chosen(labPicked).length === 0}`).
- Sau bước này: ca thường chờ khách nộp tiền XN / CĐHA ở thu ngân (UC-10) rồi mới có phiếu phòng; ca cấp cứu có phiếu ngay (UC-07 / UC-08).

### Luồng 7.a: Dịch vụ tại phòng (tiêm, tẩy giun, thủ thuật…)

**`orderInRoom`** [VisitPage.js:153-156](../../../fe/src/pages/Veterinarian/VisitPage.js#L153-L156)

```js
const services = chosen(inRoomPicked).map(([id, value]) => ({ serviceId: id, quantity: Number(value.quantity) || 1, notes: blankToNull(value.notes) }));
if (await action.run(() => visitsApi.inRoomServices(visit.id, services), 'Đã chỉ định dịch vụ tại phòng. Bấm “Đã thực hiện” khi làm xong.')) { setInRoomPicked({}); onChanged(); }
```
- Khác CLS: mỗi dòng có **số lượng + ghi chú**, ca **vẫn `IN_PROGRESS`**, không rời trang.
- Hóa đơn của dịch vụ tại phòng thu **lúc chốt ca** (BR-16), không thu trước.

**"Đã thực hiện" — `perform`** [VisitPage.js:161](../../../fe/src/pages/Veterinarian/VisitPage.js#L161), nút ở [dòng 171](../../../fe/src/pages/Veterinarian/VisitPage.js#L171): chỉ hiện cho dịch vụ tại phòng `PENDING`/`IN_PROGRESS` → `POST /service-details/{id}/perform` → dịch vụ `COMPLETED`.

**"Hủy" một dịch vụ** [dòng 172](../../../fe/src/pages/Veterinarian/VisitPage.js#L172), [dòng 188](../../../fe/src/pages/Veterinarian/VisitPage.js#L188)

```js
{row.queueType !== 'DOCTOR' && ['PENDING', 'IN_PROGRESS'].includes(row.status) && <Button … onClick={() => setDialog({ row })}>Hủy</Button>}
…
<ReasonDialog … onSubmit={async (reason) => { await paraclinicApi.cancel(dialog.row.id, reason); setDialog(null); onChanged(); }} />
```
- Dòng **phí khám** (`queueType === 'DOCTOR'`) không có nút Hủy: muốn bỏ thì hủy cả ca (5.a).
- FE **không gửi `reasonType`** → backend tự chọn theo vai trò: người hủy là Bác sĩ → coi là **phòng khám đổi hướng xử lý (`CLINIC`)** → nếu dịch vụ CLS đã thu thì hóa đơn chuyển "Đã hoàn tiền" (BR-19). Dịch vụ tại phòng chưa thu nên hóa đơn chỉ chuyển "Đã hủy".
- **`ReasonDialog`** [dòng 121-126](../../../fe/src/pages/Veterinarian/VisitPage.js#L121-L126): hộp thoại dùng chung cho mọi thao tác cần lý do. Lý do trống → `throw new Error('Nhập lý do.')` → `FormDialog` giữ hộp thoại mở và hiện lỗi đỏ. Dùng lại 3 lần: hủy dịch vụ, hủy ca, mở lại hồ sơ.

### Luồng 5.a: Hủy đợt khám ở giai đoạn 1

Nút đỏ dưới khung tab [VisitPage.js:399](../../../fe/src/pages/Veterinarian/VisitPage.js#L399) → [dòng 427-428](../../../fe/src/pages/Veterinarian/VisitPage.js#L427-L428):

```js
{dialog === 'cancel-exam' && <ReasonDialog title={`Hủy ca ${v.visitCode}`} submitLabel="Hủy ca" danger …
  onSubmit={async (reason) => { await visitsApi.cancelExam(v.id, reason); backToQueue(); }}> …</ReasonDialog>}
```
- `POST /pet-visits/{id}/cancel-exam {reason}` (T11). Backend từ chối nếu đã có dịch vụ tại phòng `COMPLETED`.
- Câu trong hộp thoại nói trước hậu quả về tiền: "Dịch vụ chưa hoàn tất và hóa đơn chưa thu bị hủy; **phí khám đã nộp không hoàn lại**" (BR-19), để Bác sĩ giải thích được cho khách.
- `backToQueue` ([dòng 364](../../../fe/src/pages/Veterinarian/VisitPage.js#L364)) = `navigate('/vet/today', { replace: true })`: ca đã hủy, Bác sĩ rảnh, quay về gọi ca khác.

## 5. Ngoại lệ

| Ngoại lệ đặc tả | Mã lỗi | FE hiển thị / xử lý |
|---|---|---|
| 2.1 Bác sĩ đang khám ca khác (BR-09) | `CLIN_1302` | Thường bị chặn trước (nút khóa khi `busy`). Nếu vẫn xảy ra (2 tab): "Bạn đang khám một ca khác. Hãy chốt hoặc kết thúc ca hiện tại…" |
| Hàng đợi trống khi "Gọi số tiếp theo" | `CLIN_1303` | "Hàng đợi hiện không còn bệnh nhân nào." (nút cũng khóa khi `queue.length === 0`) |
| Ca chưa có phiếu (chưa nộp phí khám) | `CLIN_1314` | Cảnh báo vàng thay cho form `StartExam` |
| Phiếu không còn chờ (đã bắt đầu ở tab khác) | `CLIN_1313` | thông báo đỏ; `board.refresh` sẽ cập nhật |
| 8.1 Thiếu cân nặng / thân nhiệt | `CLIN_1308` | câu hướng dẫn; tab Sinh hiệu đã có cảnh báo vàng từ trước |
| 8.2 Còn dịch vụ tại phòng chưa xong | `CLIN_1309` | "Còn dịch vụ tại phòng chưa bấm “Đã thực hiện” hoặc chưa hủy." |
| 8.3 Dịch vụ chưa có giá | `CLIN_1315` | "Dịch vụ này chưa có giá đang áp dụng…" |
| Sai dữ liệu từng ô | `SYS_1001` | `mapFieldErrors` → chữ đỏ dưới đúng ô |
| Hồ sơ bị người khác sửa cùng lúc | `SYS_1005` | "Dữ liệu vừa được người khác thay đổi. Hãy tải lại…" |
| Redis hàng đợi lỗi | `CLIN_1318` (503) | `AsyncView` báo lỗi + nút Thử lại |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `load` | [TodayPage.js:12](../../../fe/src/pages/Veterinarian/TodayPage.js#L12) | Tải hàng đợi + ca đang khám song song |
| `VisitLine` | [TodayPage.js:17](../../../fe/src/pages/Veterinarian/TodayPage.js#L17) | Một dòng ca / phiếu |
| `callNext` | [TodayPage.js:38](../../../fe/src/pages/Veterinarian/TodayPage.js#L38) | Gọi phiếu đầu hàng |
| `call` | [TodayPage.js:42](../../../fe/src/pages/Veterinarian/TodayPage.js#L42) | Gọi / gọi lại một phiếu cụ thể |
| `start` | [TodayPage.js:45](../../../fe/src/pages/Veterinarian/TodayPage.js#L45) | Mở hồ sơ (ca có kết quả thì bắt đầu GĐ2 trước) |
| `isParaclinical`, `isInRoom` | [VisitPage.js:20-21](../../../fe/src/pages/Veterinarian/VisitPage.js#L20-L21) | Phân loại dịch vụ theo `queueType` |
| `StartExam` | [VisitPage.js:25](../../../fe/src/pages/Veterinarian/VisitPage.js#L25) | T02: bắt đầu khám GĐ1 |
| `VitalsTab` | [VisitPage.js:58](../../../fe/src/pages/Veterinarian/VisitPage.js#L58) | Thêm một lần đo sinh hiệu |
| `RecordTab` | [VisitPage.js:99](../../../fe/src/pages/Veterinarian/VisitPage.js#L99) | Lưu bệnh sử / khám lâm sàng / chẩn đoán sơ bộ (có `version`) |
| `ReasonDialog` | [VisitPage.js:121](../../../fe/src/pages/Veterinarian/VisitPage.js#L121) | Hộp thoại nhập lý do dùng chung |
| `ServicePicker` | [VisitPage.js:129](../../../fe/src/pages/Veterinarian/VisitPage.js#L129) | Chọn nhiều dịch vụ (+ SL, ghi chú) |
| `ServicesTab` | [VisitPage.js:141](../../../fe/src/pages/Veterinarian/VisitPage.js#L141) | `orderInRoom`, `orderParaclinical`, `perform`, hủy dịch vụ |
| `backToQueue` | [VisitPage.js:364](../../../fe/src/pages/Veterinarian/VisitPage.js#L364) | Về `/vet/today` (thay lịch sử) |
| `VitalSignsTable` | [MedicalEntry.js:93](../../../fe/src/components/shared/MedicalEntry.js#L93) | Bảng các lần đo |

## 7. Thử tận tay (dữ liệu seed)

1. Lễ tân `letan_hoa` tiếp nhận thú cưng **Lu** (UC-04), thu phí khám (UC-10) → phiếu DOCTOR được phát.
2. Đăng nhập `bs_tien` / `Admin@123` → `/vet/today`: thấy phiếu "Số 1". Bấm **Gọi** → huy hiệu "Đã gọi lúc …"; tài khoản `khach_lan` nhận thông báo mời vào phòng P101.
3. Bấm **Bắt đầu khám** → trang hồ sơ → nhập cân nặng 4.2, thân nhiệt 38.6 → **Bắt đầu khám** → 6 tab hiện ra.
4. Quay lại `/vet/today` ở tab khác: mọi nút gọi đã bị khóa (BR-09).
5. Tab **Dịch vụ** → tích một xét nghiệm (vd. công thức máu) → **Chỉ định và chuyển sang chờ kết quả** → tự về hàng đợi, ca biến mất khỏi "Đang khám".
6. Thử lỗi 8.1: tạo ca khác, bắt đầu khám **không nhập sinh hiệu**, chỉ định CLS → câu báo thiếu cân nặng / thân nhiệt.

## 8. Tự kiểm tra

1. Vì sao nút "Bắt đầu khám" ở `TodayPage` với ca `WAITING` chỉ `navigate` mà không gọi API?
2. `busy` được tính từ đâu? Nếu bỏ `disabled={busy}`, hệ thống có cho Bác sĩ khám 2 ca cùng lúc không? Vì sao?
3. Trong `StartExam`, `.catch((problem) => { setErrors(...); throw problem; })` — nếu bỏ `throw problem` thì chuyện gì xảy ra với `useAction`?
4. Tại sao sinh hiệu dùng `POST` (thêm dòng) còn hồ sơ khám dùng `PUT` kèm `version`?
5. FE phân biệt dịch vụ tại phòng và CLS dựa vào trường nào? Vì sao không dựa vào tên nhóm?
6. Bác sĩ hủy một xét nghiệm đã thu tiền: hóa đơn thành gì? FE có gửi `reasonType` không, backend quyết định thế nào?
