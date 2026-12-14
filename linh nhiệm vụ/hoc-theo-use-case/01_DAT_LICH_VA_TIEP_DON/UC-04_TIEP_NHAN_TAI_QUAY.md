# UC-04. Tiếp nhận thú cưng tại quầy (Lễ tân)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-04](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-04-tiếp-nhận-thú-cưng-tại-quầy) · Quy tắc: BR-05, BR-06 (1 đợt khám mở / thú cưng), BR-07 (thứ tự ưu tiên), BR-08 (Bác sĩ đang hoạt động), BR-16 (thu trước – xếp hàng sau), BR-17 (chốt giá phí khám), BR-18, BR-19.
> Nền tảng: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md). Picker chủ nuôi / thú cưng: [UC-02 mục 4](UC-02_DAT_LICH_HO_KHACH.md).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/reception/intake` (menu **Tiếp nhận khách**) |
| Route | [App.js:69](../../../fe/src/App.js#L69) |
| Hủy tiếp nhận (luồng 7.a) | nằm ở **Bảng điều phối** `/reception/queue` ([QueuePage.js:42-53](../../../fe/src/pages/Reception/QueuePage.js#L42-L53)) |

Trang có **2 tab**: "Có lịch hẹn hôm nay" (luồng chính) và "Khách vãng lai" (luồng rẽ nhánh 1.a).

## 2. Đi qua những file nào

| File | Vai trò |
|---|---|
| [pages/Reception/IntakePage.js](../../../fe/src/pages/Reception/IntakePage.js) | 5 component: `IntakePage` (vỏ + tab), `Appointments` (có hẹn), `WalkIn` (vãng lai), `DoctorPick` (chọn Bác sĩ tùy chọn), `CheckedIn` (kết quả) |
| [components/shared/OwnerPetPicker.js](../../../fe/src/components/shared/OwnerPetPicker.js) | Tìm / tạo chủ nuôi + thú cưng (tab vãng lai) |
| [pages/Reception/QueuePage.js](../../../fe/src/pages/Reception/QueuePage.js) | `CancelVisitDialog` – hủy tiếp nhận |
| [api/endpoints.js:84](../../../fe/src/api/endpoints.js#L84), [:96](../../../fe/src/api/endpoints.js#L96), [:98](../../../fe/src/api/endpoints.js#L98), [:116](../../../fe/src/api/endpoints.js#L116) | `appointmentsApi.list`, `visitsApi.checkIn`, `visitsApi.queue`, `visitsApi.cancel` |
| [lib/ids.js:9](../../../fe/src/lib/ids.js#L9) | `idOrNull`: ô chọn Bác sĩ để trống (`''`) → gửi `null` |

## 3. Sơ đồ tuần tự (có hẹn)

```mermaid
sequenceDiagram
  actor LT as Lễ tân
  participant IP as IntakePage/Appointments
  participant DP as DoctorPick
  participant GW as Gateway
  participant CL as clinical-service
  LT->>IP: mở /reception/intake
  IP->>GW: GET /appointments?status=CONFIRMED&fromDate=hôm nay&toDate=hôm nay&size=50
  GW-->>IP: lịch đã xác nhận hôm nay
  LT->>IP: bấm "Chọn" một lịch
  IP->>DP: render
  DP->>GW: GET /clinical/pet-visits/queue
  GW-->>DP: {doctors:[{doctorId, fullName, roomNumber, waitingCount}], suggestedDoctorId}
  LT->>IP: nhập lý do, (chọn Bác sĩ), (tick cấp cứu), "Tiếp nhận"
  IP->>GW: POST /clinical/pet-visits/check-in {appointmentId, isEmergency, reasonForVisit, doctorId}
  GW->>CL: tạo pet_visits WAITING + dịch vụ khám + hóa đơn phí khám PENDING
  CL-->>IP: VisitResponse (visitCode, ticket=null hoặc phiếu nếu cấp cứu)
  IP->>LT: màn hình "Đã tiếp nhận" + nút "Thu phí khám"
  Note over CL: outbox visit.checked_in → appointment (CHECKED_IN), notification, reporting; cấp cứu → phát phiếu priority 2
```

## 4. Đi từng bước

### Vỏ trang: `IntakePage`
[IntakePage.js:105-115](../../../fe/src/pages/Reception/IntakePage.js#L105-L115)

```js
const [tab, setTab] = useState('appointment');   // 'appointment' | 'walkin'
const [visit, setVisit] = useState(null);         // đợt khám vừa tạo
...
{visit ? <CheckedIn visit={visit} onAnother={() => setVisit(null)} /> : <> <Tabs .../> {tab === 'appointment' ? <Appointments onDone={setVisit} /> : <WalkIn onDone={setVisit} />} </>}
```
Hai tab đều nhận `onDone={setVisit}`: tiếp nhận xong (bất kể có hẹn hay vãng lai) đều chuyển sang màn hình `CheckedIn`.

### Bước 1–2: "Tìm lịch hẹn đã xác nhận trong ngày; hiển thị thông tin lịch, chủ, thú cưng"
Component `Appointments`, [dòng 43-74](../../../fe/src/pages/Reception/IntakePage.js#L43-L74)

```js
const list = useAsync(() => appointmentsApi.list({ status: 'CONFIRMED', fromDate: todayIso(), toDate: todayIso(), size: 50 }), []);
const [selected, setSelected] = useState(null);   // lịch đang chọn
const [emergency, setEmergency] = useState(false);
const [symptoms, setSymptoms] = useState('');      // "Lý do đến khám" (có thể khác lý do lúc đặt lịch)
const [doctorId, setDoctorId] = useState('');
```
- Chỉ lấy lịch **`CONFIRMED` của hôm nay** (`todayIso()` theo giờ VN). Lịch `PENDING` phải duyệt ở UC-03 trước; lịch `NO_SHOW` không hiện (xem ngoại lệ 4.2).
- Bảng bên trái: [dòng 57-60](../../../fe/src/pages/Reception/IntakePage.js#L57-L60), `onRowClick={setSelected}` — bấm cả dòng hoặc nút **Chọn** đều chọn lịch. Nút của dòng đang chọn đổi thành "Đã chọn" (so sánh `sameId(selected?.id, row.id)`).
- Bảng bên phải [dòng 63-72](../../../fe/src/pages/Reception/IntakePage.js#L63-L72): chưa chọn → "Chọn một lịch hẹn ở bên trái"; đã chọn → `Facts` mã lịch, thú cưng, chủ nuôi, lý do đặt lịch.

### Bước 3: "Nhập lý do, đánh dấu cấp cứu, chọn Bác sĩ (tùy chọn)"
- Lý do đến khám: [dòng 67](../../../fe/src/pages/Reception/IntakePage.js#L67), không bắt buộc.
- **`DoctorPick`** [dòng 13-23](../../../fe/src/pages/Reception/IntakePage.js#L13-L23):
  ```js
  const board = useAsync(() => visitsApi.queue(), []);   // dùng lại API bảng điều phối
  const doctors = board.data?.doctors || [];              // chỉ Bác sĩ ACTIVE
  const suggested = board.data?.suggestedDoctorId;        // Bác sĩ ít phiếu chờ nhất (backend tính)
  ```
  Mỗi lựa chọn hiện "Tên — phòng P101 — 2 ca chờ — gợi ý (ít người chờ nhất)". Lựa chọn đầu tiên "Chưa chọn — vào danh sách chờ phân công" có `value=""`.
- Ô "Ca cấp cứu": [dòng 69](../../../fe/src/pages/Reception/IntakePage.js#L69) checkbox → `emergency`.

### Bước 4–6: "Hệ thống kiểm tra, tạo đợt khám, lập dịch vụ khám + hóa đơn phí khám" — hàm `checkIn`
[dòng 50-53](../../../fe/src/pages/Reception/IntakePage.js#L50-L53)

```js
const checkIn = async () => {
  const visit = await action.run(() => visitsApi.checkIn({ appointmentId: selected.id, isEmergency: emergency,
      reasonForVisit: symptoms.trim() || null, doctorId: idOrNull(doctorId) }));
  if (visit && visit !== true) { onDone(visit); list.refresh(); }
};
```
- `POST /api/v1/clinical/pet-visits/check-in` ([endpoints.js:96](../../../fe/src/api/endpoints.js#L96)). Có `appointmentId` → backend lấy thú cưng từ lịch hẹn.
- `symptoms.trim() || null`: chuỗi rỗng gửi `null` (backend phân biệt "không nhập" với chuỗi rỗng).
- `idOrNull(doctorId)`: không chọn Bác sĩ → `null` → ca vào "danh sách chờ phân công".
- `visit !== true`: `useAction.run` trả `true` khi API không có dữ liệu; ở đây API luôn trả `VisitResponse` nên kiểm tra thêm cho chắc trước khi chuyển màn hình.
- `list.refresh()`: lịch vừa tiếp nhận đổi sang `CHECKED_IN` (appointment-service cập nhật bất đồng bộ khi nhận sự kiện `visit.checked_in`) nên lần tải lại sẽ không còn trong danh sách.

Backend làm trong **một giao dịch**: tạo `pet_visits` (`WAITING`, mã `VIS-…`), một `visit_service_details` khám tổng quát + một `service_invoices` `PENDING` với giá chụp từ bảng giá hiện hành (BR-17), ghi lịch sử trạng thái, ghi outbox `visit.checked_in`.

### Bước 7: "Hiển thị thông tin đợt khám vừa tạo" — `CheckedIn`
[dòng 29-41](../../../fe/src/pages/Reception/IntakePage.js#L29-L41)

```js
const ticketed = Boolean(visit.ticket);   // đã có phiếu xếp hàng chưa?
const doctor = visit.doctorId ? `bác sĩ đã chọn (phòng ${visit.assignedRoom || '?'})` : 'danh sách chờ phân công';
```
| Trường hợp | `visit.ticket` | Giao diện |
|---|---|---|
| Ca thường | `null` (chưa nộp phí khám, BR-16) | Huy hiệu vàng "Chờ nộp phí khám"; dòng Hàng đợi: "Nộp phí khám xong sẽ được phát phiếu…"; **nút chính "Thu phí khám"** → `/reception/invoices/{visitId}` (UC-10) |
| Ca cấp cứu | có phiếu (`ticketNo`) | Huy hiệu đỏ "Cấp cứu"; "Phiếu số N — đã vào …"; "Cấp cứu: đứng đầu hàng đợi, thu phí sau" |

Nút "Tiếp nhận khách khác" → `setVisit(null)` quay lại tab.

> Phiếu ca cấp cứu được phát qua sự kiện nên có thể chưa kịp có trong phản hồi; khi đó Bảng điều phối sẽ hiện phiếu ngay sau (nhờ realtime `TICKET_ISSUED`).

### Luồng 1.a: Khách vãng lai — `WalkIn`
[dòng 76-103](../../../fe/src/pages/Reception/IntakePage.js#L76-L103)

```js
const submit = async (event) => {
  event.preventDefault();
  const found = {};
  if (!picked.owner) found.owner = 'Chọn hoặc tạo chủ nuôi.';
  else if (!picked.pet) found.pet = 'Chọn hoặc thêm thú cưng.';
  setErrors(found);
  if (Object.keys(found).length) return;
  const visit = await action.run(() => visitsApi.checkIn({ petId: picked.pet.id, isEmergency: emergency,
      reasonForVisit: symptoms.trim() || null, doctorId: idOrNull(doctorId) }));
  if (visit && visit !== true) onDone(visit);
};
```
- Khác luồng chính: gửi **`petId`** thay cho `appointmentId` → backend "bỏ qua bước kiểm tra lịch hẹn" (đặc tả 1.a.2).
- `OwnerPetPicker` nhận `errors` để hiện lỗi dưới ô "Chủ nuôi" / "Thú cưng" ([OwnerPetPicker.js:37](../../../fe/src/components/shared/OwnerPetPicker.js#L37), [:47](../../../fe/src/components/shared/OwnerPetPicker.js#L47)).
- Khách mới chưa có hồ sơ: tạo ngay trong picker (UC-P05, UC-P06) rồi tiếp nhận.

### Luồng 3.a: Ca cấp cứu
Chỉ là tick checkbox `isEmergency: true`. Backend phát phiếu `priority 2` ngay (không chờ thu phí). Notification-service gửi popup **CRITICAL** "CA CẤP CỨU vừa tiếp nhận" cho mọi Lễ tân và mọi Bác sĩ.

### Luồng 7.a: Hủy tiếp nhận khi đang Chờ khám
Ở Bảng điều phối, nút **Hủy** trên các ca `WAITING` → [QueuePage.js:42-53](../../../fe/src/pages/Reception/QueuePage.js#L42-L53):

```js
function CancelVisitDialog({ visit, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const submit = async () => {
    if (!reason.trim()) throw new Error('Nhập lý do hủy.');        // lý do bắt buộc
    await visitsApi.cancel(visit.id, reason.trim());               // POST /pet-visits/{id}/cancel {reason}
    onDone(`Đã hủy tiếp nhận ${visit.visitCode}.`);
  };
```
Backend chuyển ca `CANCELLED` (T03), hủy phiếu (nếu có), hủy dịch vụ khám; hóa đơn phí khám chưa thu → `CANCELLED`, đã thu → **không hoàn** (BR-19, `CLIN_1310`).

## 5. Ngoại lệ trên giao diện

| Ngoại lệ | Mã | Hiển thị |
|---|---|---|
| 4.1 Thú cưng đang có đợt khám chưa kết thúc (BR-06) | `CLIN_1306` | Notice đỏ: "Thú cưng này đang có một đợt khám chưa kết thúc." ([labels.js:74](../../../fe/src/lib/labels.js#L74)) |
| 4.2 Lịch không hợp lệ (đã NO_SHOW, sai ngày…) | `APPT_1205` | Lịch NO_SHOW không có trong danh sách; câu "trống" ở [dòng 56](../../../fe/src/pages/Reception/IntakePage.js#L56) hướng dẫn tiếp nhận qua tab **Khách vãng lai** |
| 4.3 Bác sĩ được chọn không còn hoạt động (BR-08) | `CLIN_1316` | "Bác sĩ được chọn đã bị khóa hoặc ngừng làm việc. Hãy chọn bác sĩ khác." |
| Dịch vụ khám chưa có giá (tiên quyết 3) | `CLIN_1315` | "Dịch vụ này chưa có giá đang áp dụng…" |
| appointment / auth không phản hồi | `SYS_1004` | thông báo gián đoạn, không tạo đợt khám |

## 6. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `DoctorPick` | [13](../../../fe/src/pages/Reception/IntakePage.js#L13) | Ô chọn Bác sĩ + gợi ý ít người chờ |
| `CheckedIn` | [29](../../../fe/src/pages/Reception/IntakePage.js#L29) | Màn hình kết quả, dẫn sang Thu phí khám |
| `Appointments` | [43](../../../fe/src/pages/Reception/IntakePage.js#L43) | Tiếp nhận từ lịch hẹn |
| `checkIn` | [50](../../../fe/src/pages/Reception/IntakePage.js#L50) | Gọi `visitsApi.checkIn` với `appointmentId` |
| `WalkIn` / `submit` | [76](../../../fe/src/pages/Reception/IntakePage.js#L76) / [83](../../../fe/src/pages/Reception/IntakePage.js#L83) | Tiếp nhận vãng lai với `petId` |
| `IntakePage` | [105](../../../fe/src/pages/Reception/IntakePage.js#L105) | Tab + chuyển sang màn kết quả |
| `CancelVisitDialog` | [QueuePage.js:42](../../../fe/src/pages/Reception/QueuePage.js#L42) | Hủy tiếp nhận (7.a) |

## 7. Thử tận tay
1. Tạo + xác nhận một lịch hôm nay cho Milo (UC-02). Vào **Tiếp nhận khách** → chọn lịch → **Tiếp nhận**. Thấy "Chờ nộp phí khám" và nút **Thu phí khám**.
2. Tiếp nhận Milo lần nữa ở tab vãng lai → lỗi `CLIN_1306`.
3. Tab vãng lai: tạo khách mới + thú cưng mới, tick **Ca cấp cứu** → ở tab của `bs_tien` hiện popup đỏ "CA CẤP CỨU".
4. Bảng điều phối: bấm **Hủy** một ca chờ, để trống lý do → "Nhập lý do hủy."

## 8. Tự kiểm tra
1. Gửi `appointmentId` và gửi `petId` khác nhau thế nào ở backend?
2. Vì sao ca thường sau tiếp nhận **chưa có số phiếu**? Ca cấp cứu thì sao?
3. `DoctorPick` lấy danh sách Bác sĩ và gợi ý từ API nào? Vì sao không gọi auth-service trực tiếp?
4. Nếu Lễ tân để trống ô Bác sĩ, ca đi về đâu và ai xử lý tiếp (use case nào)?
