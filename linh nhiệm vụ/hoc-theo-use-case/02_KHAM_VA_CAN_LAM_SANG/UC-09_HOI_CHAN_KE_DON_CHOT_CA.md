# UC-09. Hội chẩn kết quả, kê đơn và chốt đợt khám (Bác sĩ)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-09](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-09-hội-chẩn-kết-quả-kê-đơn-và-chốt-đợt-khám) · Quy tắc: BR-09, BR-11, **BR-15** (3 điều kiện chốt ca + khóa hồ sơ), BR-18 / BR-19, BR-20 / BR-21 (hoàn tất, công nợ), **BR-25** (kê vượt tồn / trùng dị ứng chỉ cảnh báo).
> **Đọc [UC-06](UC-06_KHAM_LAM_SANG_CHI_DINH.md) trước**: cùng file [VisitPage.js](../../../fe/src/pages/Veterinarian/VisitPage.js), 3 tab đầu thuộc UC-06, 3 tab sau (Kết luận → Đơn thuốc → Chốt ca) thuộc UC-09.

## 1. Màn hình và hai đường vào UC-09

| Đường vào | Khi nào | Code |
|---|---|---|
| **Luồng chính** | ca `RESULTS_READY` (đủ kết quả CLS) → "Bắt đầu giai đoạn 2" | [TodayPage.js:45-50](../../../fe/src/pages/Veterinarian/TodayPage.js#L45-L50) hoặc [VisitPage.js:405-409](../../../fe/src/pages/Veterinarian/VisitPage.js#L405-L409) |
| **Luồng 1.a** | ca không làm CLS, vẫn `IN_PROGRESS` từ UC-06 | Bác sĩ chỉ việc chuyển sang tab "Kết luận" |

| Mục | Giá trị |
|---|---|
| URL | `/vet/visits/:visitId` ([App.js:82](../../../fe/src/App.js#L82)) |
| File chính | [VisitPage.js](../../../fe/src/pages/Veterinarian/VisitPage.js) — `ConclusionTab`, `PrescriptionTab`, `CloseTab`, `PrescriptionSummaryPanel`, `loadDraft`, `VisitPage` |
| File phụ | [lib/visitValidation.js](../../../fe/src/lib/visitValidation.js) (`validateConclusion`), [MedicalEntry.js](../../../fe/src/components/shared/MedicalEntry.js) (`LabResultsTable`, `ImagingResults`, `PrescriptionView`), [PrintDocuments.js:154](../../../fe/src/components/shared/PrintDocuments.js#L154) (`PrescriptionPrintDialog`) |
| API | `visitsApi.startPhase2`, `prescription`, `savePrescription`, `closeVisit`, `abandon`, `reopen` ([endpoints.js:112-129](../../../fe/src/api/endpoints.js#L112-L129)); `pharmacyApi.medicines` |

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor BS as Bác sĩ
  participant VP as VisitPage
  participant SS as sessionStorage
  participant GW as Gateway → clinical-service
  participant BL as billing-service
  BS->>VP: "Bắt đầu giai đoạn 2" (ca RESULTS_READY)
  VP->>GW: POST /pet-visits/{id}/start-phase2
  Note over GW: RESULTS_READY → IN_PROGRESS, phiếu priority 1 IN_SERVICE, Bác sĩ "Bận"
  VP->>GW: GET /pet-visits/{id} (refresh: kèm labResults, imagingResults)
  BS->>VP: tab Kết luận: chẩn đoán xác định, phác đồ, lời dặn, ngày tái khám
  VP->>SS: setDraft → lưu bản nháp (chưa gửi máy chủ)
  BS->>VP: "Tiếp tục: kê đơn thuốc"
  VP->>GW: GET /billing… medicines?active=true&size=100, GET /pet-visits/{id}/prescription
  BS->>VP: "Lưu đơn thuốc"
  VP->>GW: PUT /pet-visits/{id}/prescription {doctorNotes, items}
  GW-->>VP: {…, stockWarnings, allergyWarning}
  BS->>VP: tab Chốt ca → "Chốt ca và chuyển thanh toán" → ConfirmDialog
  VP->>GW: POST /pet-visits/{id}/close-visit {finalDiagnosis, treatmentPlan, doctorAdvice, followUpDate}
  Note over GW: kiểm BR-15, IN_PROGRESS → WAITING_PAYMENT, khóa hồ sơ + đơn; outbox PrescriptionCreatedEvent
  GW-)BL: prescription.created → tạo hóa đơn thuốc NHÁP PENDING (UC-11)
  VP->>SS: xóa bản nháp
  VP->>VP: navigate(/vet/today)
```

## 3. Trang `VisitPage` hiển thị gì theo trạng thái ca

[VisitPage.js:354-435](../../../fe/src/pages/Veterinarian/VisitPage.js#L354-L435). Một component, nhiều khối hiện / ẩn theo `v.status` và `mine`:

| Trạng thái | `mine` (Bác sĩ phụ trách) | Hiện gì | Dòng |
|---|---|---|---|
| mọi trạng thái | – | Đầu trang (mã ca, tên thú cưng, giờ tiếp nhận, CẤP CỨU, phòng) + "Tóm tắt" (lý do, cân nặng / thân nhiệt gần nhất, chẩn đoán) | [377-383](../../../fe/src/pages/Veterinarian/VisitPage.js#L377-L383) |
| có `doctorId` khác mình | false | cảnh báo "Ca này thuộc bác sĩ khác — bạn chỉ xem được" | [384](../../../fe/src/pages/Veterinarian/VisitPage.js#L384) |
| `WAITING` | true | `StartExam` (UC-06) | [386-389](../../../fe/src/pages/Veterinarian/VisitPage.js#L386-L389) |
| `IN_PROGRESS` | true | **6 tab** + nút "Hủy ca / chuyển viện" | [391-400](../../../fe/src/pages/Veterinarian/VisitPage.js#L391-L400) |
| `WAITING_RESULTS` | – | panel "Đang chờ kết quả"; nếu là Bác sĩ phụ trách (`mine`) có nút **Khách bỏ về — đóng ca** | [402-403](../../../fe/src/pages/Veterinarian/VisitPage.js#L402-L403) |
| `RESULTS_READY` | true | panel "Đã có đủ kết quả": **Bắt đầu giai đoạn 2** / **Khách bỏ về — đóng ca** | [405-409](../../../fe/src/pages/Veterinarian/VisitPage.js#L405-L409) |
| `WAITING_PAYMENT`, `COMPLETED` | – | "Hồ sơ đã chốt…" + nút **Mở lại hồ sơ** (chỉ `WAITING_PAYMENT`) + `PrescriptionSummaryPanel` | [411-412](../../../fe/src/pages/Veterinarian/VisitPage.js#L411-L412), [418](../../../fe/src/pages/Veterinarian/VisitPage.js#L418) |
| khác `IN_PROGRESS` | – | các panel chỉ xem: Sinh hiệu, Hồ sơ khám, Dịch vụ | [414-420](../../../fe/src/pages/Veterinarian/VisitPage.js#L414-L420) |
| có kết quả CLS | – | "Kết quả cận lâm sàng" (`LabResultsTable`, `ImagingResults`) | [421-423](../../../fe/src/pages/Veterinarian/VisitPage.js#L421-L423) |

Các biến tính sẵn trong hàm render [dòng 370-375](../../../fe/src/pages/Veterinarian/VisitPage.js#L370-L375):
```js
const mine = sameId(v.doctorId, user.id);
const hasResults = v.labResults?.length > 0 || v.imagingResults?.length > 0;
const conclusion = draft || loadDraft(v);                                     // bản nháp kết luận (xem bước 3)
const latest = (key) => [...vitals].reverse().find((row) => row[key] != null)?.[key];   // lần đo gần nhất có chỉ số đó
```
`latest` đảo mảng (bản sao, không sửa mảng gốc) rồi tìm dòng **mới nhất có giá trị**: lần đo cuối chỉ ghi nhịp tim thì cân nặng vẫn lấy từ lần trước.

## 4. Đi từng bước

### Bước 1–2: "Bắt đầu khám giai đoạn 2"

Hai nơi gọi cùng một API:
- Trang hàng đợi [TodayPage.js:45-50](../../../fe/src/pages/Veterinarian/TodayPage.js#L45-L50): nút đổi chữ thành **"Bắt đầu giai đoạn 2"** khi `visit.status === 'RESULTS_READY'`, gọi `startPhase2` **rồi** mới chuyển trang; lỗi thì ở lại (`if (!(await …)) return;`).
- Trang hồ sơ [VisitPage.js:407](../../../fe/src/pages/Veterinarian/VisitPage.js#L407):
```js
<Button variant="primary" busy={action.busy} onClick={async () => { if (await action.run(() => visitsApi.startPhase2(v.id), 'Đã bắt đầu giai đoạn 2.')) visit.refresh(); }}>Bắt đầu giai đoạn 2</Button>
```
Sau `visit.refresh()`, ca là `IN_PROGRESS` → 6 tab hiện lại. **Bệnh án tổng hợp** (bước 2) nằm ngay trong các tab: Sinh hiệu (mọi lần đo), Dịch vụ (trạng thái từng XN / CĐHA), còn kết quả XN và ảnh CĐHA hiện ở panel "Kết quả cận lâm sàng" ngay dưới khu tab ([dòng 421-423](../../../fe/src/pages/Veterinarian/VisitPage.js#L421-L423), chỉ cần có kết quả là hiện, ảnh tải ngay), và trong bệnh án ([MedicalEntry.js](../../../fe/src/components/shared/MedicalEntry.js)).

Backend kiểm BR-09: Bác sĩ đang có ca khác `IN_PROGRESS` → `CLIN_1302`.

### Luồng 1.b: Đóng ca khi khách bỏ về

Nút "Khách bỏ về — đóng ca" có ở **hai trạng thái**: đang chờ kết quả `WAITING_RESULTS` ([VisitPage.js:403](../../../fe/src/pages/Veterinarian/VisitPage.js#L403)) và đã đủ kết quả `RESULTS_READY` ([:408](../../../fe/src/pages/Veterinarian/VisitPage.js#L408)); cả hai mở cùng hộp thoại [:425-426](../../../fe/src/pages/Veterinarian/VisitPage.js#L425-L426)

```js
{dialog === 'abandon' && <ConfirmDialog title="Đóng ca — khách bỏ về" danger confirmLabel="Đóng ca" …
  onConfirm={async () => { await visitsApi.abandon(v.id); backToQueue(); }}>
  Chỉ dùng khi chủ nuôi đã bỏ về … Kết quả cận lâm sàng đã có được lưu vào bệnh án; chỉ định chưa làm bị hủy kèm hóa đơn chưa thu;
  hóa đơn dịch vụ đã làm mà chưa thu được giữ làm công nợ.</ConfirmDialog>}
```
| Thứ đang có trong ca | Sau khi đóng |
|---|---|
| Kết quả CLS đã có | lưu vào bệnh án |
| Chỉ định chưa làm | hủy, hóa đơn chưa thu hủy theo |
| Dịch vụ đã làm, chưa thu | hóa đơn giữ lại làm **công nợ** |

- `POST /pet-visits/{id}/abandon` (T08 / T12) → ca `COMPLETED` (BR-21).
- Lễ tân cũng làm được việc này trên bảng điều phối ([Reception/QueuePage.js:136](../../../fe/src/pages/Reception/QueuePage.js#L136), [:150](../../../fe/src/pages/Reception/QueuePage.js#L150), [:158](../../../fe/src/pages/Reception/QueuePage.js#L158)), vì thường là quầy lễ tân biết khách đã về.
- `ConfirmDialog` (không phải `FormDialog`): không cần nhập lý do, chỉ xác nhận. `onConfirm` ném lỗi thì hộp thoại giữ mở và hiện lỗi.

### Bước 3–4: Kết luận — `ConclusionTab` + bản nháp

**Ý tưởng**: chẩn đoán xác định, phác đồ, lời dặn, ngày tái khám **không gửi lên máy chủ ngay**; chúng được gửi **một lần** cùng lệnh chốt ca. Vì vậy cần giữ bản nháp để không mất khi đổi tab hoặc F5.

**Khóa và nạp bản nháp** [VisitPage.js:287-294](../../../fe/src/pages/Veterinarian/VisitPage.js#L287-L294)

```js
const DRAFT_KEY = (visitId) => `vetclinic.conclusion.${visitId}`;            // mỗi ca một khóa riêng
function loadDraft(visit) {
  const record = visit.medicalRecord || {};
  const base = { finalDiagnosis: record.finalDiagnosis || record.preliminaryDiagnosis || '', treatmentPlan: record.treatmentPlan || '',
                 doctorAdvice: record.doctorAdvice || '', followUpDate: record.followUpDate || '' };
  try { const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY(visit.id)) || 'null'); if (saved) return { ...base, ...saved }; } catch (problem) { }
  return base;
}
```
1. Giá trị nền lấy từ hồ sơ máy chủ. **Chẩn đoán xác định mặc định = chẩn đoán sơ bộ** nếu chưa có (ca đơn giản khỏi gõ lại).
2. Có bản nháp trong `sessionStorage` thì **đè lên** giá trị nền (`{ ...base, ...saved }`).
3. `try/catch`: trình duyệt chặn `sessionStorage` (chế độ riêng tư) hoặc JSON hỏng thì vẫn chạy bằng dữ liệu máy chủ.
4. `sessionStorage` (không phải `localStorage`): đóng tab là mất → không để lại dữ liệu y tế lâu dài trên máy dùng chung.

**Ghi bản nháp — `setDraft` ở trang cha** [VisitPage.js:360](../../../fe/src/pages/Veterinarian/VisitPage.js#L360), [:365](../../../fe/src/pages/Veterinarian/VisitPage.js#L365)
```js
const [draft, setDraftState] = useState(null);
const setDraft = (next) => { setDraftState(next); try { sessionStorage.setItem(DRAFT_KEY(visitId), JSON.stringify(next)); } catch (problem) { } };
```
State nằm ở **trang cha** (`VisitPage`), không nằm trong `ConclusionTab`. Đổi tab thì `ConclusionTab` bị gỡ khỏi cây React (state riêng của nó mất), nhưng state của cha còn. `CloseTab` cũng cần đọc cùng bản nháp đó → đây là kỹ thuật **"nâng state lên cha" (lifting state up)**.

**`ConclusionTab`** [VisitPage.js:297-318](../../../fe/src/pages/Veterinarian/VisitPage.js#L297-L318)

```js
const [submitted, setSubmitted] = useState(false);
const set = (key) => (event) => setDraft({ ...draft, [key]: event.target.value });
const errors = validateConclusion(draft);                                    // tính lại mỗi lần vẽ
const diagnosisError = submitted ? errors.finalDiagnosis : undefined;       // chỉ báo sau khi bấm "Tiếp tục"
const next = () => {
  if (Object.keys(errors).length) { setSubmitted(true); return; }
  onNext();                                                                  // = setTab('prescription')
};
```
- Bốn ô: Chẩn đoán xác định * (≤ 2000), Phác đồ điều trị (≤ 4000), Lời dặn cho chủ nuôi (≤ 2000), Hẹn tái khám (`type="date"`, `min={todayIso()}`).
- **Thời điểm báo lỗi**: chẩn đoán trống chỉ đỏ **sau khi bấm** (`submitted`), để form không đỏ lúc mới mở. Ngày tái khám sai thì báo **ngay** ([dòng 312-313](../../../fe/src/pages/Veterinarian/VisitPage.js#L312-L313)).

**`validateConclusion`** [visitValidation.js:11-20](../../../fe/src/lib/visitValidation.js#L11-L20)

```js
export function validateConclusion(draft, today = todayIso()) {
  const errors = {};
  if (!(draft?.finalDiagnosis || '').trim()) errors.finalDiagnosis = 'Nhập chẩn đoán xác định (bắt buộc để chốt ca).';
  const followUp = draft?.followUpDate || '';
  if (followUp) {
    if (!ISO_DATE.test(followUp) || Number.isNaN(Date.parse(followUp))) errors.followUpDate = 'Ngày tái khám không hợp lệ.';
    else if (followUp < today) errors.followUpDate = 'Ngày tái khám không được ở quá khứ.';
  }
  return errors;
}
```
- Hàm **thuần** (không gọi API, không đụng state) nằm riêng trong `lib/` → dùng ở cả `ConclusionTab` và `CloseTab`, và **viết unit test được** (tham số `today` cho phép test truyền ngày cố định).
- So sánh `followUp < today` bằng **chuỗi** `YYYY-MM-DD` là đúng thứ tự ngày, và `todayIso()` tính theo **giờ phòng khám** (`Asia/Ho_Chi_Minh`) chứ không theo giờ máy.

### Bước 5–6: Kê đơn — `PrescriptionTab`

[VisitPage.js:195-273](../../../fe/src/pages/Veterinarian/VisitPage.js#L195-L273)

**Tải dữ liệu** [dòng 196-197](../../../fe/src/pages/Veterinarian/VisitPage.js#L196-L197)
```js
const medicines = useAsync(() => pharmacyApi.medicines({ active: true, size: 100 }), []);     // chỉ thuốc đang kinh doanh (ngăn 6.1)
const existing = useAsync(() => visitsApi.prescription(visit.id).catch((problem) => { if (problem.status === 404) return null; throw problem; }), [visit.id]);
```
`404` = **ca chưa có đơn**, không phải lỗi → đổi thành `null`. Lỗi khác vẫn ném lên để `AsyncView` báo.

**Đổ đơn cũ vào form (một lần)** [dòng 208-215](../../../fe/src/pages/Veterinarian/VisitPage.js#L208-L215)
```js
useEffect(() => {
  if (existing.loading || loaded || existing.data === undefined) return;
  if (current) { setLines(current.items.map((item) => ({ medicineId: String(item.medicineId), quantity: item.quantity, … }))); setNotes(current.doctorNotes || ''); }
  setLoaded(true);
}, [existing.data, existing.loading, current, loaded]);
```
Cờ `loaded` bảo đảm chỉ đổ **một lần**: sau khi lưu, `existing.refresh()` tải lại nhưng không ghi đè những gì Bác sĩ đang gõ. `String(item.medicineId)` vì giá trị của `<select>` luôn là chuỗi.

**Mỗi dòng thuốc** — `blankLine` [dòng 192](../../../fe/src/pages/Veterinarian/VisitPage.js#L192): `{ medicineId: '', quantity: 1, dosage: '', frequency: '', durationDays: 3, instructions: '' }`.
- `setLine(index, key, value)` [dòng 218](../../../fe/src/pages/Veterinarian/VisitPage.js#L218): tạo mảng mới, chỉ thay đúng dòng `index`.
- `addLine` + `useEffect` focus [dòng 229-235](../../../fe/src/pages/Veterinarian/VisitPage.js#L229-L235): thêm dòng rồi **tự đặt con trỏ** vào ô chọn thuốc của dòng mới (`document.getElementById('rx-medicine-N')`). Phải chờ `useEffect` vì lúc `addLine` chạy, dòng mới chưa được vẽ ra DOM.
- `chosenElsewhere(index)` [dòng 236](../../../fe/src/pages/Veterinarian/VisitPage.js#L236): tập thuốc đã chọn ở **các dòng khác** → trong danh sách thả xuống, thuốc đó bị `disabled` ([dòng 255](../../../fe/src/pages/Veterinarian/VisitPage.js#L255)). Mỗi lựa chọn hiện "Tên — đơn vị — **tồn N**" để Bác sĩ thấy tồn kho ngay khi kê.
- Nút "×" bỏ dòng chỉ hiện khi còn > 1 dòng ([dòng 261](../../../fe/src/pages/Veterinarian/VisitPage.js#L261)).
- Mọi ô có `aria-label` "Thuốc dòng 2", "Liều dùng dòng 2"… (bảng không có nhãn riêng từng ô, nên cần cho trình đọc màn hình và cho test e2e tìm ô).

**Lưu — `save`** [dòng 219-227](../../../fe/src/pages/Veterinarian/VisitPage.js#L219-L227)

```js
const items = lines.filter((line) => line.medicineId);                                   // bỏ dòng chưa chọn thuốc
if (!items.length) { …'Chọn ít nhất một loại thuốc.'; return; }
if (items.some((line) => !line.dosage.trim() || !line.frequency.trim())) { …'Mỗi thuốc cần có liều dùng và tần suất.'; return; }
if (new Set(items.map((line) => line.medicineId)).size !== items.length) { …'Mỗi thuốc chỉ một dòng — hãy gộp các dòng trùng.'; return; }
const payload = { doctorNotes: blankToNull(notes), items: items.map((line) => ({ medicineId: line.medicineId, quantity: Number(line.quantity),
                  dosage: line.dosage.trim(), frequency: line.frequency.trim(), durationDays: Number(line.durationDays), instructions: blankToNull(line.instructions) })) };
const saved = await action.run(() => visitsApi.savePrescription(visit.id, payload), 'Đã lưu đơn thuốc. Hóa đơn thuốc nháp tự tạo khi bạn chốt ca; …');
if (saved && saved !== true) { setWarnings(saved.stockWarnings || []); setAllergyWarning(saved.allergyWarning || ''); existing.refresh(); }
```
Giải thích:
1. Ba kiểm tra FE: ≥ 1 thuốc, mỗi thuốc có liều + tần suất, **không trùng thuốc** (`Set` loại trùng; kích thước khác số dòng nghĩa là có trùng). Đơn không có giá (đơn chỉ là chỉ định chuyên môn).
2. `PUT` **cả đơn** (thay toàn bộ, một đơn / một ca) — đây là một trong ba ngoại lệ được dùng `PUT` của quy chuẩn.
3. **Kê vượt tồn / trùng dị ứng KHÔNG chặn** (BR-25). Backend vẫn lưu và trả kèm `stockWarnings` (mảng câu) + `allergyWarning` (một câu, so với tiền sử dị ứng của thú cưng). FE hiện hai khối cảnh báo vàng ([dòng 240-241](../../../fe/src/pages/Veterinarian/VisitPage.js#L240-L241)): "Khách có thể mua ngoài phòng khám".
4. **Lưu đơn không tạo hóa đơn và không trừ kho.** Hóa đơn thuốc nháp chỉ được tạo khi **chốt ca**; kho chỉ bị trừ khi lễ tân thu tiền thuốc (UC-11). Câu thông báo thành công nói đúng điều này.
5. Nút đổi chữ "Lưu đơn thuốc" ↔ "Cập nhật đơn thuốc" theo việc đã có đơn chưa ([dòng 267](../../../fe/src/pages/Veterinarian/VisitPage.js#L267)).

**In đơn** [dòng 268-270](../../../fe/src/pages/Veterinarian/VisitPage.js#L268-L270): chỉ khi đã có đơn, in **bản đã lưu** (`GET …/prescription/print`), nên sửa đơn phải bấm "Cập nhật" trước. `PrescriptionPrintDialog` ([PrintDocuments.js:154-162](../../../fe/src/components/shared/PrintDocuments.js#L154-L162)) tải song song bản in + ca khám, thêm thông tin thú cưng (giống, tuổi, dị ứng; thiếu vẫn in được), dựng mẫu A5 và in bằng trình duyệt. Không ghi gì vào hệ thống.

### Luồng 5.a: Không kê đơn
Bỏ qua tab Đơn thuốc. Tab Chốt ca sẽ ghi "Chưa kê đơn (không bán thuốc theo đơn)" và chốt bình thường; không có hóa đơn thuốc nháp.

### Luồng 3.a: Thêm dịch vụ tại phòng ở giai đoạn 2
Dùng lại tab "Dịch vụ & cận lâm sàng" của UC-06 (`orderInRoom` → "Đã thực hiện").

### Bước 7–9: Chốt ca — `CloseTab`

[VisitPage.js:321-352](../../../fe/src/pages/Veterinarian/VisitPage.js#L321-L352)

**Tự kiểm 3 điều kiện BR-15 trước khi cho bấm** [dòng 324-329](../../../fe/src/pages/Veterinarian/VisitPage.js#L324-L329)
```js
const diagnosis = draft.finalDiagnosis.trim();
const unfinished = (visit.services || []).filter((row) => ['PENDING', 'IN_PROGRESS'].includes(row.status) && isInRoom(row));
const noVitals = !(visit.vitalSigns || []).some((row) => row.weightKg != null && row.temperatureC != null);
const medicines = prescription.data?.items?.length || 0;
const errors = validateConclusion(draft);
const blocked = Object.keys(errors).length > 0;
```

| Điều kiện (BR-15) | Biến | FE hiển thị | Dòng |
|---|---|---|---|
| Có chẩn đoán xác định | `errors.finalDiagnosis` | khối đỏ + nút **"Đến tab Kết luận"**; nút chốt bị **khóa** | [332](../../../fe/src/pages/Veterinarian/VisitPage.js#L332) |
| Ngày tái khám hợp lệ | `errors.followUpDate` | khối đỏ + nút "Đến tab Kết luận"; nút chốt khóa | [333](../../../fe/src/pages/Veterinarian/VisitPage.js#L333) |
| ≥ 1 lần đo đủ cân nặng + thân nhiệt | `noVitals` | khối đỏ + nút **"Đến tab Sinh hiệu"** (nút chốt **không** khóa, backend chặn `CLIN_1308`) | [334](../../../fe/src/pages/Veterinarian/VisitPage.js#L334) |
| Không còn dịch vụ tại phòng dở | `unfinished` | khối vàng liệt kê tên dịch vụ (backend chặn `CLIN_1309`) | [335](../../../fe/src/pages/Veterinarian/VisitPage.js#L335) |

`goTo` = `setTab` của trang cha ([dòng 398](../../../fe/src/pages/Veterinarian/VisitPage.js#L398)): bấm nút trong khối lỗi là nhảy thẳng tới tab cần sửa (ngoại lệ 8.1: "liệt kê điều kiện còn thiếu, quay lại bước 3").

**Bảng xem lại** [dòng 336](../../../fe/src/pages/Veterinarian/VisitPage.js#L336): Chẩn đoán, Phác đồ, Lời dặn, Hẹn tái khám, Đơn thuốc ("Đã kê N loại thuốc" / "Chưa kê đơn").

**Xác nhận và gửi** [dòng 343-350](../../../fe/src/pages/Veterinarian/VisitPage.js#L343-L350)
```js
<ConfirmDialog title="Chốt ca khám" confirmLabel="Chốt ca" … onConfirm={async () => {
  const latest = validateConclusion(draft);                                 // kiểm lại lúc bấm (hộp thoại có thể mở qua nửa đêm)
  if (Object.keys(latest).length) throw new Error(Object.values(latest).join(' '));
  await visitsApi.closeVisit(visit.id, { finalDiagnosis: diagnosis, treatmentPlan: blankToNull(draft.treatmentPlan),
                                         doctorAdvice: blankToNull(draft.doctorAdvice), followUpDate: draft.followUpDate || null });
  try { sessionStorage.removeItem(DRAFT_KEY(visit.id)); } catch (problem) { }
  onClosed();                                                               // = backToQueue
}}>
```
1. **Kiểm lại ngay lúc bấm**: nếu hộp thoại mở từ 23:59 và bấm lúc 00:01, ngày tái khám "hôm qua" giờ đã là quá khứ.
2. Một request mang **toàn bộ phần kết luận** → backend ghi hồ sơ + đổi trạng thái trong **một giao dịch** (bảo đảm tối thiểu: lỗi thì ca giữ `IN_PROGRESS`, chưa có hóa đơn thuốc nháp).
3. Thành công mới **xóa bản nháp**; lỗi thì bản nháp còn nguyên để sửa rồi chốt lại.
4. `onClosed` = `backToQueue` → về `/vet/today`; Bác sĩ đã "Sẵn sàng".
5. Phía máy chủ: ca `WAITING_PAYMENT`, hồ sơ + đơn **bị khóa** (sửa sau đó bị `CLIN_1317` / `PHARM_1411`), outbox phát `PrescriptionCreatedEvent` → billing tạo **hóa đơn thuốc nháp** (chuyển sang UC-11).

**Sau khi chốt** — `PrescriptionSummaryPanel` [dòng 276-284](../../../fe/src/pages/Veterinarian/VisitPage.js#L276-L284): mở lại ca đã chốt thì đơn thuốc hiện ở chế độ chỉ xem (`PrescriptionView`) kèm nút In. Ca không kê đơn → component trả `null` (không vẽ gì).

### Luồng 9.a: Mở lại hồ sơ

[VisitPage.js:411-412](../../../fe/src/pages/Veterinarian/VisitPage.js#L411-L412), [:429-430](../../../fe/src/pages/Veterinarian/VisitPage.js#L429-L430)

```js
{v.status === 'WAITING_PAYMENT' && (mine || user.role === 'ADMIN') && <Button className="small" onClick={() => setDialog('reopen')}>Mở lại hồ sơ</Button>}
…
{dialog === 'reopen' && <ReasonDialog title="Mở lại hồ sơ" submitLabel="Mở lại" … onSubmit={async (reason) => { await visitsApi.reopen(v.id, reason); setDialog(null); visit.refresh(); }}>…</ReasonDialog>}
```
- Chỉ khi ca `WAITING_PAYMENT` (chưa thu xong). `POST …/reopen {reason}` (T14) → ca về `IN_PROGRESS`, 6 tab hiện lại, Bác sĩ sửa rồi chốt lại.
- Lý do **bắt buộc** (`ReasonDialog` chặn lý do trống).
- Hóa đơn dịch vụ đã thu giữ nguyên; dịch vụ thêm mới có hóa đơn mới. Đơn thuốc khách **đã thanh toán** thì không sửa được (`PHARM_1411`); hộp thoại báo trước điều này ở cả trang Bác sĩ lẫn trang Admin.
- Lưu ý khi đọc code: điều kiện `user.role === 'ADMIN'` ở đây **gần như không bao giờ dùng tới**, vì route `/vet/visits/:visitId` chỉ cho người có vai trò `VETERINARIAN` ([App.js:82](../../../fe/src/App.js#L82)). Nó chỉ có tác dụng với tài khoản vừa có vai trò Bác sĩ vừa có vai trò chính là ADMIN (dữ liệu seed không có tài khoản nào như vậy). Admin bình thường mở lại hồ sơ ở trang riêng: [Admin/VisitsPage.js:13](../../../fe/src/pages/Admin/VisitsPage.js#L13) (hộp thoại), [:54](../../../fe/src/pages/Admin/VisitsPage.js#L54) (nút "Mở lại").

## 5. Ngoại lệ

| Ngoại lệ đặc tả | Mã | FE hiển thị / xử lý |
|---|---|---|
| Bác sĩ đang bận ca khác khi bắt đầu GĐ2 | `CLIN_1302` | thông báo đỏ; ở `TodayPage` không chuyển trang |
| 6.1 Thuốc đã ngừng kinh doanh | `PHARM_1405` | FE chỉ tải thuốc `active: true` nên hầu như không gặp; nếu gặp thì message backend |
| Kê vượt tồn / trùng dị ứng | (cảnh báo) | khối vàng "Cảnh báo tồn kho", "Cảnh báo dị ứng"; **vẫn lưu** |
| Đơn trống / thiếu liều / trùng thuốc | FE | 3 câu lỗi trong `save` |
| Sửa đơn sau khi khóa | `PHARM_1411` | "Đơn thuốc đã khóa…" |
| 8.1 Thiếu chẩn đoán | FE + `CLIN_1307` | khối đỏ + nút khóa |
| 8.1 Thiếu sinh hiệu | `CLIN_1308` | khối đỏ trước; lỗi đỏ trong `ConfirmDialog` nếu vẫn bấm |
| 8.1 Còn dịch vụ tại phòng | `CLIN_1309` | khối vàng trước; lỗi trong `ConfirmDialog` |
| Ngày tái khám quá khứ | FE | lỗi ngay ở ô ngày và ở tab Chốt ca |
| Sửa hồ sơ đã khóa | `CLIN_1317` | "Hồ sơ khám đã khóa… Bác sĩ phụ trách có thể mở lại hồ sơ." |
| Mở lại sai trạng thái | `CLIN_1305` | message trong `ReasonDialog` |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `blankLine` | [VisitPage.js:192](../../../fe/src/pages/Veterinarian/VisitPage.js#L192) | Dòng thuốc trống |
| `PrescriptionTab` | [VisitPage.js:195](../../../fe/src/pages/Veterinarian/VisitPage.js#L195) | Kê / sửa / in đơn |
| `setLine`, `save`, `addLine`, `chosenElsewhere` | [VisitPage.js:218-236](../../../fe/src/pages/Veterinarian/VisitPage.js#L218-L236) | Sửa dòng, lưu đơn, thêm dòng + focus, chặn trùng thuốc |
| `PrescriptionSummaryPanel` | [VisitPage.js:276](../../../fe/src/pages/Veterinarian/VisitPage.js#L276) | Đơn chỉ xem sau khi chốt |
| `DRAFT_KEY`, `loadDraft` | [VisitPage.js:287-294](../../../fe/src/pages/Veterinarian/VisitPage.js#L287-L294) | Bản nháp kết luận trong `sessionStorage` |
| `ConclusionTab` | [VisitPage.js:297](../../../fe/src/pages/Veterinarian/VisitPage.js#L297) | Nhập kết luận |
| `CloseTab` | [VisitPage.js:321](../../../fe/src/pages/Veterinarian/VisitPage.js#L321) | Kiểm BR-15, xem lại, chốt ca |
| `VisitPage` (`setDraft`, `backToQueue`) | [VisitPage.js:354](../../../fe/src/pages/Veterinarian/VisitPage.js#L354) | Khung trang, chọn khối theo trạng thái, các hộp thoại abandon / cancel-exam / reopen |
| `validateConclusion` | [visitValidation.js:11](../../../fe/src/lib/visitValidation.js#L11) | Kiểm chẩn đoán + ngày tái khám |
| `PrescriptionView` | [MedicalEntry.js:80](../../../fe/src/components/shared/MedicalEntry.js#L80) | Bảng đơn thuốc chỉ xem |
| `PrescriptionPrintDialog` | [PrintDocuments.js:154](../../../fe/src/components/shared/PrintDocuments.js#L154) | In đơn thuốc A5 |

## 7. Thử tận tay

1. Tiếp nối UC-07 / UC-08: `bs_tien` thấy ca Lu với huy hiệu "Có kết quả" → **Bắt đầu giai đoạn 2**.
2. Tab **Kết luận**: xóa trống chẩn đoán → bấm "Tiếp tục" → lỗi đỏ. Nhập chẩn đoán, chọn ngày tái khám. Đổi sang tab Sinh hiệu rồi quay lại: nội dung còn. Nhấn F5: vẫn còn (sessionStorage). DevTools → Application → Session Storage: thấy khóa `vetclinic.conclusion.<id>`.
3. Tab **Đơn thuốc**: kê một thuốc với số lượng lớn hơn tồn → lưu được, có "Cảnh báo tồn kho". Thử chọn cùng một thuốc ở 2 dòng: lựa chọn bị mờ.
4. Tab **Chốt ca** → **Chốt ca và chuyển thanh toán** → về hàng đợi. Đăng nhập `letan_hoa` → Thu ngân mục "Đã chốt ca" thấy ca; mục hóa đơn thuốc có hóa đơn nháp.
5. Mở lại ca bằng `bs_tien` → "Mở lại hồ sơ" (nhập lý do) → 6 tab hiện lại.
6. Luồng 1.b: với một ca đang **Chờ kết quả**, `bs_tien` mở hồ sơ → **Khách bỏ về — đóng ca** → ca hoàn tất, chỉ định chưa làm chuyển "Đã hủy".

## 8. Tự kiểm tra

1. Vì sao phần kết luận không lưu lên máy chủ ngay mà giữ trong `sessionStorage`? Vì sao `sessionStorage` chứ không `localStorage`?
2. Vì sao state `draft` đặt ở `VisitPage` thay vì trong `ConclusionTab`?
3. `validateConclusion` được gọi ở những đâu? Vì sao gọi lại lần nữa trong `onConfirm`?
4. Lưu đơn thuốc có tạo hóa đơn / trừ kho không? Hóa đơn thuốc nháp được tạo lúc nào, bởi service nào, qua cơ chế gì?
5. Nút "Chốt ca" bị khóa trong trường hợp nào, và trường hợp nào FE chỉ cảnh báo rồi để backend chặn?
6. Trong `PrescriptionTab`, vì sao cần cờ `loaded`? Bỏ đi thì chuyện gì xảy ra sau khi bấm "Cập nhật đơn thuốc"?
7. Vì sao điều kiện `user.role === 'ADMIN'` ở nút "Mở lại hồ sơ" gần như không có tác dụng? Admin mở lại hồ sơ ở đâu?
