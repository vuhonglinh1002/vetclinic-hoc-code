# UC-07. Thực hiện xét nghiệm và trả kết quả (KTV Xét nghiệm)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-07](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-07-thực-hiện-xét-nghiệm-và-trả-kết-quả) · Quy tắc: BR-10 (một phiếu một lượt phục vụ), BR-11 (chỉ KTV XN nhập kết quả XN), BR-12 (khoảng tham chiếu theo loài), BR-13 (lưu cố định ngưỡng + nhãn Thấp/Bình thường/Cao), BR-16, BR-18 / BR-19.
> Nền tảng: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md). UC-08 (CĐHA) dùng **cùng hai file** với tham số `kind` khác: học UC-07 trước rồi sang [UC-08](UC-08_CHAN_DOAN_HINH_ANH.md).

## 1. Màn hình

| Mục | Hàng đợi phòng XN | Nhập kết quả |
|---|---|---|
| URL | `/lab/queue` (trang mặc định của `ktv_lab_minh`) | `/lab/entry/:detailId` |
| Route | [App.js:87](../../../fe/src/App.js#L87) `ParaclinicQueuePage kind="lab"` | [App.js:88](../../../fe/src/App.js#L88) `ParaclinicEntryPage kind="lab"` |
| Bảo vệ | `lab(...)` = `RequireRole role="LAB_TECHNICIAN"` [App.js:45](../../../fe/src/App.js#L45) | như bên trái |
| File | [pages/Paraclinic/QueuePage.js](../../../fe/src/pages/Paraclinic/QueuePage.js) | [pages/Paraclinic/EntryPage.js](../../../fe/src/pages/Paraclinic/EntryPage.js) |

## 2. Ý tưởng thiết kế: một trang, hai phòng — đối tượng `ROOM`

[QueuePage.js:13-16](../../../fe/src/pages/Paraclinic/QueuePage.js#L13-L16)

```js
export const ROOM = {
  lab:     { area: 'lab',     title: 'Hàng đợi xét nghiệm',          eyebrow: 'PHÒNG XÉT NGHIỆM', base: '/lab',     load: paraclinicApi.labQueue,     queueType: 'LABORATORY' },
  imaging: { area: 'imaging', title: 'Hàng đợi chẩn đoán hình ảnh',  eyebrow: 'PHÒNG CĐHA',       base: '/imaging', load: paraclinicApi.imagingQueue, queueType: 'IMAGING' },
};
```
- Route truyền `kind="lab"` hoặc `kind="imaging"`; trang lấy `ROOM[kind]` ra cấu hình: tiêu đề, menu (`area` cho `StaffLayout`), đường dẫn gốc (`base`), **hàm tải hàng đợi** (`load`) và **loại hàng đợi** gửi khi "Gọi số tiếp theo".
- `ROOM` được `export` để [EntryPage.js:4](../../../fe/src/pages/Paraclinic/EntryPage.js#L4) dùng lại (không chép cấu hình hai nơi).
- Lợi ích: thêm một phòng mới chỉ cần thêm một dòng vào `ROOM` + một route.

## 3. Các API dùng

| Hàm | Endpoint | Dòng |
|---|---|---|
| `paraclinicApi.labQueue` | `GET /clinical/lab-queue` | [endpoints.js:142](../../../fe/src/api/endpoints.js#L142) |
| `queueTicketsApi.callNext('LABORATORY')` | `POST /clinical/queue-tickets/call-next?queueType=LABORATORY` | [:134](../../../fe/src/api/endpoints.js#L134) |
| `queueTicketsApi.call(ticketId)` | `POST /clinical/queue-tickets/{id}/call` | [:135](../../../fe/src/api/endpoints.js#L135) |
| `queueTicketsApi.start(ticketId)` | `POST /clinical/queue-tickets/{id}/start` | [:136](../../../fe/src/api/endpoints.js#L136) |
| `paraclinicApi.sampleCollected(detailId)` | `POST /clinical/service-details/{id}/sample-collected` | [:144](../../../fe/src/api/endpoints.js#L144) |
| `paraclinicApi.labForm(detailId)` | `GET /clinical/service-details/{id}/lab-form` | [:148](../../../fe/src/api/endpoints.js#L148) |
| `paraclinicApi.saveLabResults(detailId, results)` | `POST /clinical/lab-results/{id}` `{ results }` | [:149](../../../fe/src/api/endpoints.js#L149) |
| `paraclinicApi.cancel(detailId, reason, reasonType)` | `POST /clinical/service-details/{id}/cancel` | [:147](../../../fe/src/api/endpoints.js#L147) |

Mỗi phần tử của hàng đợi là **một dòng dịch vụ** (một `serviceDetailId`) kèm thông tin phiếu: `ticketId`, `ticketNo`, `ticketPriority`, `lastCalledAt`, `issuedAt`, `status` (`PENDING`/`IN_PROGRESS`), `stage`, `petName`, `speciesName`, `visitCode`, `emergency`, `notes`...

## 4. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor KTV as KTV Xét nghiệm
  participant QP as QueuePage (kind=lab)
  participant EP as EntryPage (kind=lab)
  participant GW as Gateway → clinical-service
  KTV->>QP: mở /lab/queue
  QP->>GW: GET /clinical/lab-queue
  QP->>QP: groupByTicket → nhóm "Đang thực hiện" / "Hàng đợi"
  KTV->>QP: "Gọi" trên phiếu số 3
  QP->>GW: POST /queue-tickets/{ticketId}/call
  Note over GW: PatientCalledEvent → chủ nuôi nhận "mời vào phòng P201"
  KTV->>QP: "Bắt đầu"
  QP->>GW: POST /queue-tickets/{ticketId}/start
  Note over GW: phiếu IN_SERVICE, mọi dịch vụ XN trong phiếu → IN_PROGRESS (stage SAMPLING)
  KTV->>QP: "Đã lấy mẫu"
  QP->>GW: POST /service-details/{id}/sample-collected
  Note over GW: stage ANALYZING; phòng CĐHA thấy huy hiệu "Đã lấy mẫu, sẵn sàng chụp"
  KTV->>EP: "Nhập kết quả" → /lab/entry/{detailId}
  EP->>GW: GET /clinical/lab-queue (useQueueItem tìm đúng dòng)
  EP->>GW: GET /service-details/{id}/lab-form
  KTV->>EP: nhập giá trị → "Lưu kết quả và hoàn tất"
  EP->>GW: POST /clinical/lab-results/{id} {results:[…]}
  Note over GW: lưu kết quả + chụp min/max của loài, dịch vụ COMPLETED, đóng phiếu nếu xong hết; đủ CLS → RESULTS_READY + phiếu DOCTOR priority 1
  EP->>QP: navigate(/lab/queue, replace)
```

## 5. Đi từng bước

### Bước 1–2: Mở hàng đợi, "Gọi lượt"

**Tải + làm mới** [QueuePage.js:50-57](../../../fe/src/pages/Paraclinic/QueuePage.js#L50-L57)

```js
const room = ROOM[kind];
const queue = useAsync(() => room.load(), [kind]);                         // đổi kind → tải lại
useNotificationEvents(() => queue.refresh(), ['PATIENT_CALLED', 'TICKET_ISSUED']);
usePolling(queue.refresh, 15000);
const done = (text) => { setDialog(null); action.setNotice({ type: 'success', text }); queue.refresh(); };
```
- `TICKET_ISSUED`: thu ngân vừa thu tiền XN → phiếu phòng mới xuất hiện ngay.
- Phụ thuộc `[kind]` của `useAsync`: nếu cùng một component được tái dùng cho phòng khác, dữ liệu tải lại đúng phòng.

**Gom dòng theo phiếu — `groupByTicket`** [QueuePage.js:38-43](../../../fe/src/pages/Paraclinic/QueuePage.js#L38-L43)

```js
function groupByTicket(items) {
  const map = new Map();
  items.forEach((item) => { if (!map.has(item.ticketId)) map.set(item.ticketId, []); map.get(item.ticketId).push(item); });
  return [...map.values()].map((rows) => ({ key: rows[0].ticketId, head: rows[0], rows }));
}
```
Vì sao cần: backend trả **mỗi dịch vụ một dòng**, nhưng một ca chỉ định 2 xét nghiệm cùng phòng thì **chung một phiếu** (gọi một lần, bắt đầu một lần). Hàm này gom lại thành `{ key: ticketId, head: dòng đầu, rows: mọi dòng }`.
- `Map` giữ **thứ tự chèn** → thứ tự phiếu giống hệt thứ tự backend trả (BR-07: cấp cứu trước, rồi theo giờ phát phiếu). FE không sắp lại.
- `head` dùng để hiển thị thông tin chung (số phiếu, tên thú cưng, cấp cứu, giờ gọi).
- `serviceNames(rows)` ([dòng 43](../../../fe/src/pages/Paraclinic/QueuePage.js#L43)) nối tên dịch vụ bằng " + " cho câu thông báo.

**Chia hai khu** [QueuePage.js:84-88](../../../fe/src/pages/Paraclinic/QueuePage.js#L84-L88)

```js
const workingGroups = groupByTicket(items.filter((item) => item.status === 'IN_PROGRESS'));   // đã bấm Bắt đầu
const waitingGroups = groupByTicket(items.filter((item) => item.status !== 'IN_PROGRESS'));   // còn chờ
const urgent = waitingGroups.filter((g) => g.head.emergency);
```
Ba ô thống kê: Đang thực hiện / Đang chờ / Cấp cứu (đỏ khi > 0).

**Gọi** [QueuePage.js:60-68](../../../fe/src/pages/Paraclinic/QueuePage.js#L60-L68)

```js
const callNext = async () => {
  const ticket = await action.run(() => queueTicketsApi.callNext(room.queueType));            // 'LABORATORY'
  if (ticket && ticket !== true) { action.setNotice({ type: 'success', text: `Đã gọi số ${ticket.ticketNo} (${ticket.petName}).` }); }
  queue.refresh();                                                                            // LUÔN tải lại, kể cả khi lỗi
};
const call = async (group) => {
  await action.run(() => queueTicketsApi.call(group.key), `Đã gọi số ${group.head.ticketNo} (${group.head.petName}) vào phòng.`);
  queue.refresh();
};
```
**Vì sao lỗi cũng `queue.refresh()`?** Lỗi ở đây hầu như luôn là "phiếu vừa được KTV khác gọi / bắt đầu / hủy", tức là màn hình của bạn đang cũ. Tải lại ngay thì phiếu đó về đúng chỗ, không phải chờ lượt polling 15 giây. `action.run` không ném lỗi ra ngoài (nó hiện Notice đỏ và trả `undefined`), nên dòng `queue.refresh()` phía sau luôn chạy mà không cần `try/catch`. `refresh` (khác `reload`) tải âm thầm nên thông báo lỗi vẫn còn trên màn hình.

Giống trang Bác sĩ (UC-06): **gọi không đổi thứ tự / trạng thái**, chỉ ghi `lastCalledAt` và báo chủ nuôi. `group.key` chính là `ticketId`.

**Bảng hàng đợi** [QueuePage.js:101-116](../../../fe/src/pages/Paraclinic/QueuePage.js#L101-L116): cột Số (+ huy hiệu ưu tiên `TICKET_PRIORITY`), Thú cưng (+ "CẤP CỨU", + huy hiệu vàng "Đã gọi lúc …" từ `calledLabel` [dòng 77](../../../fe/src/pages/Paraclinic/QueuePage.js#L77)), Dịch vụ (mỗi dòng một dịch vụ, kèm ghi chú của Bác sĩ), Phát phiếu lúc, **Giai đoạn** (`QUEUE_STAGE`: Đang chờ / Đang lấy mẫu / Đang phân tích), và các nút. Dòng cấp cứu tô đỏ qua `rowClass`.

### Luồng 1.a: Khách vắng
Bấm **"Gọi"** trên phiếu khác; phiếu vắng giữ chỗ. Khách quay lại → nút đã đổi thành **"Gọi lại"** ([dòng 113](../../../fe/src/pages/Paraclinic/QueuePage.js#L113)).

### Bước 3–4: "Bắt đầu thực hiện"

[QueuePage.js:69-72](../../../fe/src/pages/Paraclinic/QueuePage.js#L69-L72)

```js
const start = async (group) => {
  await action.run(() => queueTicketsApi.start(group.key), `Đã bắt đầu ${serviceNames(group.rows)} cho ${group.head.petName}.`);
  queue.refresh();
};
```
- Một lần bấm → **cả phiếu** sang `IN_SERVICE` và **mọi dịch vụ XN trong phiếu** sang `IN_PROGRESS` (BR-10). Sau `refresh`, nhóm này chuyển từ khung "Hàng đợi" lên khung **"Đang thực hiện"**.
- Khác Bác sĩ: phòng CLS bắt đầu bằng API của **phiếu** (`/queue-tickets/{id}/start`); Bác sĩ bắt đầu bằng API của **đợt khám** (`start-exam`).

### Bước 5–6: "Xác nhận đã lấy mẫu"

[QueuePage.js:73-76](../../../fe/src/pages/Paraclinic/QueuePage.js#L73-L76), nút ở [dòng 96](../../../fe/src/pages/Paraclinic/QueuePage.js#L96)

```js
const sample = async (item) => {
  await action.run(() => paraclinicApi.sampleCollected(item.serviceDetailId), `Đã ghi nhận lấy mẫu của ${item.petName}.`);
  queue.refresh();
};
…
{kind === 'lab' && row.stage === 'SAMPLING' && <Button className="small" onClick={() => sample(row)}>Đã lấy mẫu</Button>}
```
- Chỉ phòng **lab** có nút này, và chỉ khi giai đoạn đang là `SAMPLING`.
- `stage` **không có cột trong CSDL**: backend suy ra từ `action` mới nhất trong `visit_service_detail_histories` (`START_PROCESSING` → SAMPLING, `SAMPLE_COLLECTED` → ANALYZING).
- Ý nghĩa liên phòng (bước 6): nếu thú cưng có cả chỉ định CĐHA, hàng đợi CĐHA sẽ thấy huy hiệu "Đã lấy mẫu, sẵn sàng chụp" (xem UC-08, EX-09).
- Lấy mẫu **theo từng dịch vụ** (`serviceDetailId`), không theo phiếu.

### Bước 7–8: "Nhập kết quả" → form chỉ số

Nút là **đường link** (không gọi API) [QueuePage.js:97](../../../fe/src/pages/Paraclinic/QueuePage.js#L97): `${room.base}/entry/${row.serviceDetailId}` → `/lab/entry/<id>`.

**Tìm lại dòng hàng đợi — `useQueueItem`** [EntryPage.js:16-23](../../../fe/src/pages/Paraclinic/EntryPage.js#L16-L23)

```js
function useQueueItem(kind, detailId) {
  const room = ROOM[kind];
  return useAsync(async () => {
    const item = (await room.load()).find((entry) => sameId(entry.serviceDetailId, detailId));
    if (!item) throw new Error('Ca này không còn trong hàng đợi (đã hoàn tất, bị hủy hoặc thuộc phòng khác).');
    return item;
  }, [kind, detailId]);
}
```
- Đây là **custom hook** (tên bắt đầu bằng `use`, gọi `useAsync` bên trong).
- Trang nhập kết quả **không có API "lấy một dòng"**, nên tải lại cả hàng đợi rồi tìm đúng `serviceDetailId`. Lợi ích phụ: mở link cũ của ca đã xong / bị hủy / thuộc phòng khác → báo lỗi rõ ràng thay vì form trống.
- `throw new Error` trong hàm của `useAsync` → `AsyncView` hiện câu lỗi đó.

**Chặn nhập khi chưa bắt đầu** [EntryPage.js:106-110](../../../fe/src/pages/Paraclinic/EntryPage.js#L106-L110)

```js
{(data) => data.status !== 'IN_PROGRESS'
  ? <div className="ui-alert warning">Dịch vụ chưa được bắt đầu. Hãy bấm “Bắt đầu” ở hàng đợi trước khi nhập kết quả. …</div>
  : <><Header item={data} kind={kind} />{kind === 'lab' ? <LabForm … onDone={back} /> : <ImagingForm … onDone={back} />}</>}
```
- `Header` ([dòng 25-28](../../../fe/src/pages/Paraclinic/EntryPage.js#L25-L28)): đợt khám, loài, cấp cứu, **ghi chú của Bác sĩ**, nút "← Về hàng đợi".
- `kind` quyết định form: `LabForm` hay `ImagingForm`.
- `back` ([dòng 103](../../../fe/src/pages/Paraclinic/EntryPage.js#L103)) = `navigate('/lab/queue', { replace: true })`.

**`LabForm` tải danh sách chỉ số** [EntryPage.js:30-33](../../../fe/src/pages/Paraclinic/EntryPage.js#L30-L33), [:43-55](../../../fe/src/pages/Paraclinic/EntryPage.js#L43-L55)

```js
const form = useAsync(() => paraclinicApi.labForm(detailId), [detailId]);
const [values, setValues] = useState({});                                 // { [labTestItemId]: { value, notes } }
```
`GET .../lab-form` trả các **chỉ số thuộc gói xét nghiệm** (bảng `service_lab_test_items`) kèm `ranges` **đã lọc theo loài** của thú cưng (BR-12). Bảng hiện:
| Cột | Nguồn |
|---|---|
| Chỉ số | `row.name` + `row.code` |
| Khoảng tham chiếu | `row.ranges?.[0]` → "min – max đơn vị"; không có → **"Chưa cấu hình cho loài này"** (báo trước ngoại lệ 10.1) |
| Giá trị đo | ô số `step 0.01`, `min 0` + đơn vị |
| Ghi chú | ô chữ ≤ 500 |

Gói chưa cấu hình chỉ số nào → `AsyncView` hiện câu `empty` "Dịch vụ này chưa có chỉ số xét nghiệm nào được cấu hình." (Admin cấu hình ở UC-P09).

**Cập nhật một ô — `set`** [EntryPage.js:42](../../../fe/src/pages/Paraclinic/EntryPage.js#L42)
```js
const set = (id, key, value) => setValues({ ...values, [id]: { ...values[id], [key]: value } });
```
Sao chép object hai tầng (bất biến) để React nhận ra thay đổi; nhập ghi chú không làm mất giá trị và ngược lại.

### Bước 9–10: Nhập giá trị và "Lưu kết quả và hoàn tất"

**`submit`** [EntryPage.js:34-41](../../../fe/src/pages/Paraclinic/EntryPage.js#L34-L41)

```js
const entries = Object.entries(values).filter(([, entry]) => entry.value !== '' && entry.value !== undefined);
if (!entries.length) { action.setNotice({ type: 'error', text: 'Nhập ít nhất một chỉ số.' }); return; }
if (entries.some(([, entry]) => Number.isNaN(Number(entry.value)) || Number(entry.value) < 0)) { …'Giá trị đo phải là số không âm.'; return; }
const items = entries.map(([id, entry]) => ({ labTestItemId: id, resultValue: Number(entry.value), notes: blankToNull(entry.notes || '') }));
if (await action.run(() => paraclinicApi.saveLabResults(detailId, items))) onDone();
```
Giải thích:
1. Bỏ các chỉ số **chưa nhập giá trị** (chỉ có ghi chú hoặc trống).
2. FE chỉ chặn hai lỗi dễ thấy: không nhập gì, giá trị âm / không phải số.
3. **"Phải đủ mọi chỉ số của gói"** là luật của **backend**: thiếu chỉ số → `SYS_1001` "Phải nhập đủ các chỉ số của gói xét nghiệm, còn thiếu: GLU, ALT…" (ngoại lệ 9.1). FE để backend kiểm vì backend mới biết chắc gói gồm những chỉ số nào.
4. Gửi `labTestItemId` + `resultValue` (số) + `notes`. **Không gửi nhãn đánh giá**: backend chụp `min/max` của loài vào kết quả (BR-13) và nhãn `LOW/NORMAL/HIGH` được tính khi hiển thị.
5. Thành công → `onDone()` = `back()` → về hàng đợi. Phía backend cùng lúc: dịch vụ `COMPLETED`, phiếu đóng nếu mọi dịch vụ trong phiếu xong / hủy, và nếu **mọi CLS của ca** đã xong → ca `RESULTS_READY` + phiếu DOCTOR ưu tiên 1 cho Bác sĩ (Bác sĩ nhận thông báo `RESULTS_READY`).

Kết quả sau đó hiện ở trang Bác sĩ qua `LabResultsTable` [MedicalEntry.js:62-70](../../../fe/src/components/shared/MedicalEntry.js#L62-L70): giá trị `HIGH` tô class `ui-lab-high`, `LOW` tô `ui-lab-low`, cột "Đánh giá" dùng `LAB_EVALUATION` (Thấp / Bình thường / Cao).

### Luồng 3.a: Hủy dịch vụ xét nghiệm

Nút "Hủy" có ở **cả hai khu**: khu "Đang thực hiện" theo từng dịch vụ ([dòng 98](../../../fe/src/pages/Paraclinic/QueuePage.js#L98)); khu "Hàng đợi" thì phiếu 1 dịch vụ có "Hủy" ở cột thao tác ([dòng 115](../../../fe/src/pages/Paraclinic/QueuePage.js#L115)), phiếu nhiều dịch vụ có "Hủy dịch vụ" cạnh từng dòng ([dòng 107](../../../fe/src/pages/Paraclinic/QueuePage.js#L107)).

**`CancelDialog`** [QueuePage.js:22-35](../../../fe/src/pages/Paraclinic/QueuePage.js#L22-L35)

```js
const [reason, setReason] = useState('');
const [reasonType, setReasonType] = useState('CUSTOMER');                 // mặc định: khách tự hủy
<FormDialog … onSubmit={async () => { if (!reason.trim()) throw new Error('Nhập lý do.'); await onSubmit(reason.trim(), reasonType); }}>
  <Field label="Nguyên nhân *" hint={reasonType === 'CLINIC' ? 'Nếu khách đã nộp tiền dịch vụ này, hóa đơn được hoàn tiền.' : 'Tiền đã nộp không được hoàn.'}>
    <Select …><option value="CUSTOMER">Khách tự hủy / bỏ về</option><option value="CLINIC">Phòng khám không thực hiện được…</option></Select>
```
- Khác Bác sĩ (UC-06): KTV **phải chọn rõ ai chịu lỗi** vì điều này quyết định tiền (BR-19):

| `reasonType` | Hóa đơn chưa thu | Hóa đơn đã thu |
|---|---|---|
| `CUSTOMER` | Đã hủy | giữ **Đã thanh toán** (không hoàn) |
| `CLINIC` | Đã hủy | **Đã hoàn tiền** (`REFUNDED`, phát `ServiceInvoiceRefundedEvent` → báo cáo trừ doanh thu) |

- Dòng gợi ý (`hint`) đổi theo lựa chọn để KTV hiểu hậu quả trước khi bấm.
- Gửi: [dòng 117](../../../fe/src/pages/Paraclinic/QueuePage.js#L117) `paraclinicApi.cancel(dialog.item.serviceDetailId, reason, reasonType)` → `done(...)` đóng hộp thoại, báo thành công, tải lại.
- Sau khi hủy, backend kiểm tra lại như bước 10: nếu đây là dịch vụ CLS cuối còn dở → ca chuyển `RESULTS_READY` với các kết quả đã có.

## 6. Ngoại lệ

| Ngoại lệ đặc tả | Mã lỗi | FE hiển thị / xử lý |
|---|---|---|
| 4.1 Phiếu đã được KTV khác bắt đầu | `CLIN_1313` | "Phiếu này không còn ở trạng thái chờ…"; hàng đợi **tự tải lại ngay** (`queue.refresh()` chạy cả khi lỗi) nên phiếu chuyển lên khu "Đang thực hiện" |
| Mở link nhập kết quả của ca đã xong / hủy | (FE) | "Ca này không còn trong hàng đợi…" từ `useQueueItem` |
| Mở link khi chưa "Bắt đầu" | (FE) | cảnh báo vàng + link về hàng đợi |
| 9.1 Thiếu chỉ số / giá trị sai | FE + `SYS_1001` | "Nhập ít nhất một chỉ số", "Giá trị đo phải là số không âm", hoặc câu backend "còn thiếu: …" |
| Chỉ số không thuộc gói | `CLIN_1319` | message backend |
| 10.1 Chưa cấu hình tham chiếu cho loài | `CLIN_1323` | message backend; form đã báo trước "Chưa cấu hình cho loài này" |
| Hủy thiếu lý do | (FE) | `FormDialog` giữ mở, "Nhập lý do." |

## 7. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `ROOM` | [QueuePage.js:13](../../../fe/src/pages/Paraclinic/QueuePage.js#L13) | Cấu hình hai phòng (lab / imaging) |
| `CancelDialog` | [QueuePage.js:22](../../../fe/src/pages/Paraclinic/QueuePage.js#L22) | Hủy dịch vụ kèm nguyên nhân (quyết định hoàn tiền) |
| `groupByTicket` | [QueuePage.js:38](../../../fe/src/pages/Paraclinic/QueuePage.js#L38) | Gom dịch vụ cùng phiếu |
| `serviceNames` | [QueuePage.js:43](../../../fe/src/pages/Paraclinic/QueuePage.js#L43) | "Công thức máu + Sinh hóa" |
| `callNext`, `call`, `start` | [QueuePage.js:60-72](../../../fe/src/pages/Paraclinic/QueuePage.js#L60-L72) | Gọi / bắt đầu theo phiếu; luôn tải lại hàng đợi |
| `sample` | [QueuePage.js:73](../../../fe/src/pages/Paraclinic/QueuePage.js#L73) | Ghi nhận đã lấy mẫu |
| `calledLabel` | [QueuePage.js:77](../../../fe/src/pages/Paraclinic/QueuePage.js#L77) | "Đã gọi lúc …" |
| `useQueueItem` | [EntryPage.js:16](../../../fe/src/pages/Paraclinic/EntryPage.js#L16) | Hook tìm dòng hàng đợi theo `detailId` |
| `Header` | [EntryPage.js:25](../../../fe/src/pages/Paraclinic/EntryPage.js#L25) | Thông tin ca + ghi chú Bác sĩ |
| `LabForm` | [EntryPage.js:30](../../../fe/src/pages/Paraclinic/EntryPage.js#L30) | Form nhập chỉ số và lưu |
| `EntryPage` | [EntryPage.js:98](../../../fe/src/pages/Paraclinic/EntryPage.js#L98) | Chọn form theo `kind`, chặn khi chưa bắt đầu |
| `LabResultsTable` | [MedicalEntry.js:62](../../../fe/src/components/shared/MedicalEntry.js#L62) | Hiện kết quả + đánh giá (trang Bác sĩ, bệnh án) |

## 8. Thử tận tay

1. Làm UC-06 tới bước chỉ định **Công thức máu** cho Lu; lễ tân thu tiền XN (UC-10 mục Cận lâm sàng).
2. Đăng nhập `ktv_lab_minh` → `/lab/queue`: phiếu xuất hiện (không cần F5 nhờ `TICKET_ISSUED`).
3. **Gọi** → **Bắt đầu** → nhóm lên khu "Đang thực hiện", giai đoạn "Đang lấy mẫu" → **Đã lấy mẫu** → "Đang phân tích".
4. **Nhập kết quả**: thử bỏ trống một chỉ số rồi lưu → lỗi "còn thiếu: …". Nhập đủ → về hàng đợi, phiếu biến mất.
5. Đăng nhập `bs_tien`: ca của Lu đứng đầu với huy hiệu "Có kết quả"; mở hồ sơ thấy bảng kết quả, giá trị vượt ngưỡng tô màu.
6. Ngoại lệ 4.1: mở hai tab `/lab/queue`. Tab 1 bấm **Bắt đầu** một phiếu, rồi bấm **Bắt đầu** cùng phiếu đó ngay ở tab 2 (trong vòng 15 giây) → lỗi đỏ và phiếu tự chuyển lên khu "Đang thực hiện".
7. Làm lại với ca khác, bấm **Hủy** chọn "Phòng khám không thực hiện được" → ở màn hình thu ngân, hóa đơn XN đó thành "Đã hoàn tiền".

## 9. Tự kiểm tra

1. Vì sao `QueuePage` và `EntryPage` dùng chung cho cả XN và CĐHA? Đối tượng nào làm việc đó?
2. `groupByTicket` dùng `Map` thay vì object thường — `Map` giữ được điều gì quan trọng cho thứ tự hàng đợi?
3. "Bắt đầu" gọi API theo phiếu hay theo dịch vụ? "Đã lấy mẫu" và "Nhập kết quả" thì sao?
4. `stage` (SAMPLING / ANALYZING) được lưu ở cột nào trong CSDL?
5. Vì sao FE không tự kiểm tra "nhập đủ mọi chỉ số của gói" mà để backend?
6. KTV hủy XN đã thu tiền và chọn "Khách tự hủy" — hóa đơn thành trạng thái gì?
7. Vì sao `start` gọi `queue.refresh()` cả khi API lỗi? Vì sao không cần `try/catch`?
