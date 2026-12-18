# UC-05. Phân công bác sĩ phụ trách ca khám (Lễ tân) — Bảng điều phối

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-05](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-05-phân-công-bác-sĩ-phụ-trách-ca-khám) · Quy tắc: BR-07 (thứ tự ưu tiên: cấp cứu → có kết quả → thường, cùng bậc theo giờ phát phiếu), BR-08 (chỉ Bác sĩ đang hoạt động, ca đang Chờ khám).
> Nền tảng: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/reception/queue` (trang mặc định của Lễ tân, menu **Bảng điều phối**) |
| Route | [App.js:67-68](../../../fe/src/App.js#L67-L68) (`/reception` tự chuyển về `/reception/queue`) |
| File | [pages/Reception/QueuePage.js](../../../fe/src/pages/Reception/QueuePage.js) |
| API | [endpoints.js:98](../../../fe/src/api/endpoints.js#L98) `queue`, [:100](../../../fe/src/api/endpoints.js#L100) `list`, [:104](../../../fe/src/api/endpoints.js#L104) `assignDoctor`, [:105](../../../fe/src/api/endpoints.js#L105) `unassignDoctor`, [:103](../../../fe/src/api/endpoints.js#L103) `history`, [:115](../../../fe/src/api/endpoints.js#L115) `abandon` |

## 2. Bố cục bảng điều phối (từ trên xuống)

| Khối | Dữ liệu | Dòng |
|---|---|---|
| 6 ô thống kê (`Stats`) | chờ nộp phí, chờ phân công, tổng ca chờ (+ số cấp cứu), đang khám / chờ kết quả, chờ thanh toán, Bác sĩ rảnh | [96-101](../../../fe/src/pages/Reception/QueuePage.js#L96-L101) |
| **Chờ nộp phí khám** | `board.awaitingPayment` (ca vừa tiếp đón, chưa có phiếu) | [103-113](../../../fe/src/pages/Reception/QueuePage.js#L103-L113) |
| **Danh sách chờ phân công** | `board.unassigned` (đã có phiếu, chưa có Bác sĩ) | [115-123](../../../fe/src/pages/Reception/QueuePage.js#L115-L123) |
| **Hàng đợi từng Bác sĩ** | `board.doctors[]` (tên, phòng, trạng thái Rảnh/Bận, số phiếu chờ, `visits`) | [125-139](../../../fe/src/pages/Reception/QueuePage.js#L125-L139) |
| **Các ca đang xử lý** | đang khám / chờ kết quả / chờ thanh toán | [141-153](../../../fe/src/pages/Reception/QueuePage.js#L141-L153) |

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor LT as Lễ tân
  participant QP as QueuePage
  participant GW as Gateway → clinical-service
  LT->>QP: mở /reception/queue
  par 4 request song song (loadBoard)
    QP->>GW: GET /clinical/pet-visits/queue
    QP->>GW: GET /clinical/pet-visits?status=IN_PROGRESS&size=50
    QP->>GW: GET /clinical/pet-visits?status=WAITING_RESULTS&size=50
    QP->>GW: GET /clinical/pet-visits?status=WAITING_PAYMENT&size=50
  end
  GW-->>QP: board + 3 trang ca đang xử lý
  LT->>QP: "Phân công (gợi ý: BS Tiến)" trên một ca
  QP->>QP: AssignDialog (chọn sẵn Bác sĩ gợi ý)
  LT->>QP: "Phân công"
  QP->>GW: POST /clinical/pet-visits/{id}/assign-doctor {doctorId}
  Note over GW: kiểm tra ca WAITING + Bác sĩ ACTIVE (hỏi auth-service), chuyển phiếu Redis sang hàng của Bác sĩ, giữ số + thứ tự
  GW-->>QP: OK
  QP->>QP: done() → thông báo + board.refresh()
  Note over QP: các sự kiện realtime (TICKET_ISSUED, VISIT_CHECKED_IN…) cũng gọi board.refresh()
```

## 4. Đi từng bước

### Bước 1–2: "Hiển thị ca chờ phân công, chờ thu phí, hàng đợi từng Bác sĩ kèm phòng và gợi ý"
**Tải dữ liệu — `loadBoard`** [dòng 18-21](../../../fe/src/pages/Reception/QueuePage.js#L18-L21)

```js
const ACTIVE = ['IN_PROGRESS', 'WAITING_RESULTS', 'WAITING_PAYMENT'];
async function loadBoard() {
  const [board, ...active] = await Promise.all([visitsApi.queue(), ...ACTIVE.map((status) => visitsApi.list({ status, size: 50 }))]);
  return { board, active: active.flatMap((page) => page.items).sort((a, b) => String(a.checkedInAt).localeCompare(String(b.checkedInAt))) };
}
```
- `Promise.all` gửi **4 request cùng lúc** (không chờ nhau) → nhanh hơn gọi tuần tự.
- `board` (`GET /pet-visits/queue`): `{ awaitingPayment, unassigned, doctors: [{ doctorId, fullName, roomNumber, status, waitingCount, visits }], suggestedDoctorId }`. Backend đã **sắp sẵn** từng hàng đợi theo BR-07 (đọc từ ZSET Redis), FE chỉ hiển thị đúng thứ tự.
- `active`: gộp 3 trang (`flatMap`) rồi sắp theo giờ tiếp nhận. `checkedInAt` là chuỗi ISO nên so sánh chuỗi (`localeCompare`) cũng đúng thứ tự thời gian.

**Giữ màn hình luôn mới** [dòng 72-78](../../../fe/src/pages/Reception/QueuePage.js#L72-L78)

```js
const board = useAsync(loadBoard, []);
useNotificationEvents(() => board.refresh(), ['VISIT_CHECKED_IN', 'TICKET_ISSUED', 'PATIENT_CALLED', 'RESULTS_READY', 'VISIT_COMPLETED', 'USER_STATUS_CHANGED']);
usePolling(board.refresh, 30000);                                       // dự phòng mất WebSocket: 30 giây
const done = (text) => { setDialog(null); action.setNotice({ type: 'success', text }); board.refresh(); };
const run = (fn, text) => action.run(fn, text).then((result) => { if (result) board.refresh(); });
```
| Sự kiện | Vì sao bảng phải làm mới |
|---|---|
| `VISIT_CHECKED_IN` | ca mới vào "Chờ nộp phí" |
| `TICKET_ISSUED` | thu phí xong → ca rời "Chờ nộp phí", vào hàng của Bác sĩ / chờ phân công |
| `PATIENT_CALLED` | hiện "đã gọi lúc …" |
| `RESULTS_READY` | ca có kết quả CLS quay lại đầu hàng Bác sĩ |
| `VISIT_COMPLETED` | ca rời "Chờ thanh toán" |
| `USER_STATUS_CHANGED` | Bác sĩ bị khóa (EX-17): ca của họ về "chờ phân công" |

**Hiển thị một ca — `VisitCell`** [dòng 62-69](../../../fe/src/pages/Reception/QueuePage.js#L62-L69): số phiếu to ("Số 5"), tên thú cưng, chữ đỏ "CẤP CỨU", huy hiệu "Có kết quả" khi `ticket.priority === 1`, loài + mã ca. Dòng cấp cứu có class `emergency` (nền đỏ nhạt) qua `rowClass`.

**Thời gian chờ** [dòng 14](../../../fe/src/pages/Reception/QueuePage.js#L14) `waitedMinutes(instant)` = số phút từ lúc phát phiếu (hoặc tiếp nhận) tới giờ.

**Tên Bác sĩ đã bị khóa (EX-17)** [dòng 89-91](../../../fe/src/pages/Reception/QueuePage.js#L89-L91): `doctorCell` tìm tên trong danh sách Bác sĩ đang hoạt động, không có thì dùng tên chụp `row.doctorName`; `row.doctorActive === false` → huy hiệu đỏ "Đã khóa".

### Bước 3–6: "Chọn ca Chờ khám, chọn Bác sĩ, xác nhận phân công" — `AssignDialog`
Nút mở: "Phân công (gợi ý: …)" ở chờ phân công [dòng 121](../../../fe/src/pages/Reception/QueuePage.js#L121); "Chọn bác sĩ / Đổi bác sĩ" ở chờ nộp phí [dòng 110](../../../fe/src/pages/Reception/QueuePage.js#L110); "Đổi bác sĩ" trong hàng đợi Bác sĩ [dòng 133](../../../fe/src/pages/Reception/QueuePage.js#L133).

[AssignDialog, dòng 24-40](../../../fe/src/pages/Reception/QueuePage.js#L24-L40)

```js
const [doctorId, setDoctorId] = useState(visit.doctorId ? '' : String(suggestedDoctorId || ''));   // ca chưa có BS: chọn sẵn BS gợi ý
const change = Boolean(visit.doctorId);                     // true = đổi Bác sĩ (luồng 3.a), false = phân công lần đầu
const submit = async () => {
  if (!doctorId) throw new Error('Chọn bác sĩ phụ trách.');
  await visitsApi.assignDoctor(visit.id, doctorId);         // POST /pet-visits/{id}/assign-doctor {doctorId}
  onDone(`Đã ${change ? 'đổi bác sĩ' : 'phân công bác sĩ'} cho ${visit.petName} (${visit.visitCode}).`);
};
```
- **Gợi ý nhưng Lễ tân quyết định**: chọn sẵn `suggestedDoctorId` (Bác sĩ ít phiếu chờ nhất), Lễ tân vẫn đổi được.
- Danh sách [dòng 36-37](../../../fe/src/pages/Reception/QueuePage.js#L36-L37): "Tên — phòng — N phiếu chờ — gợi ý"; Bác sĩ đang phụ trách chính ca này bị `disabled` (đổi sang chính họ là vô nghĩa).
- Câu hướng dẫn nói rõ: được xếp cho **Bác sĩ bất kỳ, kể cả đang khám ca khác**; phiếu giữ nguyên số và giờ phát (bước 5 + BR-07).
- Một hàm dùng cho cả "phân công" (bước 3) và "chuyển ca" (luồng 3.a): backend cùng một API.

### Luồng 3.b: Gỡ phân công
[dòng 134](../../../fe/src/pages/Reception/QueuePage.js#L134)
```js
<Button onClick={() => run(() => visitsApi.unassignDoctor(row.id), `Đã gỡ phân công ${row.petName}; ca về danh sách chờ phân công.`)}>Gỡ</Button>
```
Nút **Gỡ** có ở hai nơi: trong hàng đợi của Bác sĩ (trên), và trong bảng "Chờ nộp phí khám" khi ca đã chọn sẵn Bác sĩ ([dòng 111](../../../fe/src/pages/Reception/QueuePage.js#L111)):
```js
{row.doctorId && <Button onClick={() => run(() => visitsApi.unassignDoctor(row.id), `Đã gỡ phân công ${row.petName}; ca chưa có bác sĩ, vẫn chờ nộp phí khám.`)}>Gỡ</Button>}
```
Cùng một API, chỉ khác câu thông báo: ca chưa nộp phí thì chưa có phiếu, nên gỡ xong vẫn nằm ở "Chờ nộp phí khám" chứ không về "chờ phân công".

Không mở hộp thoại (thao tác đảo ngược được: phân công lại là xong). `run` = `useAction.run` + `board.refresh()` khi thành công. Trong hàng đợi của Bác sĩ, nút chỉ hiện với ca `WAITING` ([dòng 132](../../../fe/src/pages/Reception/QueuePage.js#L132)); ca `RESULTS_READY` **không** có nút Đổi / Gỡ (đặc tả: "không áp dụng cho ca đã có kết quả CLS" — ca đó luôn thuộc Bác sĩ khám chính).

### Thao tác phụ trên bảng
- **Khách bỏ về** (ca `RESULTS_READY` / `WAITING_RESULTS`): `ConfirmDialog` [dòng 158-159](../../../fe/src/pages/Reception/QueuePage.js#L158-L159) → `visitsApi.abandon` → ca `COMPLETED`, hóa đơn đã làm giữ làm công nợ (BR-21). Đây là luồng 1.b của UC-09 thực hiện từ phía Lễ tân.
- **Lịch sử** ca: `HistoryDialog` [dòng 55-60](../../../fe/src/pages/Reception/QueuePage.js#L55-L60) → `GET /pet-visits/{id}/history`.
- Liên kết **Thu phí khám / Thu tiền / Thu tiền XN–CĐHA** dẫn sang UC-10.
- Nút **Làm mới** trên `PageHead` gọi `board.reload` (có hiện "đang tải").

## 5. Ngoại lệ

| Ngoại lệ | Mã | Hiển thị |
|---|---|---|
| 4.1 Ca đã được Bác sĩ bắt đầu khám | `CLIN_1305` (trạng thái không hợp lệ) | lỗi đỏ trong `AssignDialog`; đóng lại sẽ thấy ca đã sang "Các ca đang xử lý" |
| 4.2 Bác sĩ được chọn không còn hoạt động | `CLIN_1316` | "Bác sĩ được chọn đã bị khóa hoặc ngừng làm việc. Hãy chọn bác sĩ khác." |
| Hàng đợi Redis tạm lỗi | `CLIN_1318` (503) | `AsyncView` hiện lỗi + nút Thử lại |
| auth-service không phản hồi | `SYS_1004` | bảng không tải được (bảng điều phối cần liệt kê Bác sĩ ACTIVE) |

## 6. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `waitedMinutes` | [14](../../../fe/src/pages/Reception/QueuePage.js#L14) | Số phút đã chờ |
| `ACTIVE`, `loadBoard` | [16](../../../fe/src/pages/Reception/QueuePage.js#L16), [18](../../../fe/src/pages/Reception/QueuePage.js#L18) | Tải 4 nguồn song song |
| `AssignDialog` | [24](../../../fe/src/pages/Reception/QueuePage.js#L24) | Phân công / đổi Bác sĩ |
| `CancelVisitDialog` | [42](../../../fe/src/pages/Reception/QueuePage.js#L42) | Hủy tiếp nhận (UC-04 7.a) |
| `HistoryDialog` | [55](../../../fe/src/pages/Reception/QueuePage.js#L55) | Lịch sử trạng thái ca |
| `VisitCell` | [62](../../../fe/src/pages/Reception/QueuePage.js#L62) | Ô hiển thị một ca |
| `done`, `run` | [77-78](../../../fe/src/pages/Reception/QueuePage.js#L77-L78) | Ghi xong → thông báo + tải lại |
| `doctorName`, `doctorCell` | [87-91](../../../fe/src/pages/Reception/QueuePage.js#L87-L91) | Tên Bác sĩ + nhãn "Đã khóa" |

## 7. Thử tận tay
1. Tiếp nhận 2 ca không chọn Bác sĩ, thu phí khám cả hai (UC-10). Hai ca hiện ở "Danh sách chờ phân công" với số phiếu.
2. Bấm **Phân công** → Bác sĩ gợi ý được chọn sẵn → xác nhận → ca nhảy vào khung hàng đợi của Bác sĩ đó, **số phiếu giữ nguyên**.
3. **Đổi bác sĩ** sang người khác → số phiếu vẫn giữ. **Gỡ** → về chờ phân công.
4. Admin khóa `bs_an` (UC-P07) → bảng tự làm mới, ca của `bs_an` về chờ phân công.

## 8. Tự kiểm tra
1. `Promise.all` trong `loadBoard` lợi gì so với `await` lần lượt?
2. FE có tự sắp xếp hàng đợi theo BR-07 không? Thứ tự lấy từ đâu?
3. Vì sao ca `RESULTS_READY` không có nút Đổi Bác sĩ / Gỡ?
4. Bảng điều phối làm mới bằng những cơ chế nào? Nếu WebSocket chết thì tối đa bao lâu mới thấy thay đổi?
