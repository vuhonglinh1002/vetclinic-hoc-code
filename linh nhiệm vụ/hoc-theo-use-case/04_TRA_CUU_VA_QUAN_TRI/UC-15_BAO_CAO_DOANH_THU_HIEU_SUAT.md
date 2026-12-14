# UC-15. Xem báo cáo doanh thu và hiệu suất (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-15](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-15-xem-báo-cáo-doanh-thu-và-hiệu-suất) · Quy tắc: **BR-29** (từ ≤ đến, tối đa 366 ngày, mặc định 30 ngày gần nhất).
> Kiến trúc cần nhớ: báo cáo đọc từ **reporting-service** (CQRS: một CSDL riêng, dựng từ sự kiện RabbitMQ), trừ tab **Lịch hẹn** đọc từ appointment-service.

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/admin/reports` (menu Admin **Báo cáo**) |
| Route | [App.js:101](../../../fe/src/App.js#L101), chỉ `ADMIN` |
| File | [pages/Admin/ReportsPage.js](../../../fe/src/pages/Admin/ReportsPage.js) (129 dòng) |
| Hàm phụ | [lib/reportPeriods.js](../../../fe/src/lib/reportPeriods.js) (`groupRevenue`, `periodOf`), [lib/format.js](../../../fe/src/lib/format.js) (`todayIso`, `formatMoney`) |
| API | `reportsApi` [endpoints.js:186-194](../../../fe/src/api/endpoints.js#L186-L194), `appointmentsApi.report` [endpoints.js:92](../../../fe/src/api/endpoints.js#L92) |

**Ba tab = ba góc nhìn (bước 4)**

| Tab | Component | API | Service |
|---|---|---|---|
| Doanh thu | `Revenue` [dòng 28-55](../../../fe/src/pages/Admin/ReportsPage.js#L28-L55) | `revenue/daily` + `revenue/by-category` | reporting |
| Vận hành | `Operations` [dòng 57-76](../../../fe/src/pages/Admin/ReportsPage.js#L57-L76) | `visits/summary` + `doctors/performance` | reporting |
| Lịch hẹn | `Appointments` [dòng 78-87](../../../fe/src/pages/Admin/ReportsPage.js#L78-L87) | `GET /appointments/reports/summary` | appointment |

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor AD as Quản trị viên
  participant RP as ReportsPage
  participant RV as Revenue (tab)
  participant GW as Gateway → reporting-service
  AD->>RP: mở /admin/reports (mặc định 30 ngày gần nhất)
  RP->>RV: range = applied {fromDate, toDate}
  par
    RV->>GW: GET /api/v1/reports/revenue/daily?from&to
    RV->>GW: GET /api/v1/reports/revenue/by-category?from&to
  end
  GW-->>RV: totals + items theo ngày; items theo nhóm
  RV->>RV: groupRevenue(items, groupBy) → tuần / tháng / quý
  AD->>RP: đổi Từ ngày / Đến ngày → kiểm BR-29 → "Xem báo cáo"
  RP->>RP: setApplied → tab tải lại
  opt 1.a Dựng lại báo cáo
    AD->>RP: "Dựng lại báo cáo" → chọn 3 ngày → "Dựng lại"
    RP->>GW: POST /api/v1/reports/rebuild?days=3
    Note over GW: đọc GET /internal/outbox/events của auth / clinical / billing, xóa cửa sổ, phát lại bằng bộ xử lý của listener
    GW-->>RP: {fromDate, fetched, applied, skipped, skippedReasons}
    RP->>RP: setReload(+1) → Revenue / Operations gắn key mới → tải lại
  end
```

## 3. Đi từng bước

### Bước 1–2: Chọn khoảng thời gian và kiểm tra (BR-29)

[ReportsPage.js:89-113](../../../fe/src/pages/Admin/ReportsPage.js#L89-L113)

```js
const [from, setFrom] = useState(todayIso(-29));                       // mặc định 30 ngày gần nhất (kể cả hôm nay)
const [to, setTo] = useState(todayIso());
const days = (new Date(to) - new Date(from)) / 86400000 + 1;
const invalid = !from || !to || from > to ? 'Khoảng ngày không hợp lệ: …' : days > MAX_DAYS ? `Khoảng báo cáo tối đa ${MAX_DAYS} ngày.` : '';
const [applied, setApplied] = useState({ fromDate: from, toDate: to });  // khoảng ĐANG XEM
…
<Button variant="primary" disabled={Boolean(invalid)} onClick={() => setApplied({ fromDate: from, toDate: to })}>Xem báo cáo</Button>
```
Giải thích kỹ:
1. **Hai bộ state ngày**: `from`/`to` là **đang nhập**; `applied` là **đang xem**. Các tab chỉ nhận `applied`. Nhờ vậy gõ dở ngày (vd. đang đổi tháng) không làm 2–4 request bay đi mỗi lần đổi một ô; chỉ khi bấm "Xem báo cáo" mới tải. Dòng "Đang xem: …" ([dòng 112](../../../fe/src/pages/Admin/ReportsPage.js#L112)) cho biết số liệu trên màn hình thuộc khoảng nào.
2. `todayIso(-29)` ([format.js:33-35](../../../fe/src/lib/format.js#L33-L35)) tính ngày theo **giờ phòng khám** (`Intl.DateTimeFormat` với `timeZone: Asia/Ho_Chi_Minh`), không theo giờ máy → khớp `business_date` của reporting (giờ VN).
3. **BR-29 ở FE**: từ > đến, hoặc > 366 ngày → khối đỏ ([dòng 111](../../../fe/src/pages/Admin/ReportsPage.js#L111)) và nút **khóa** (ngoại lệ 2.1). Backend vẫn kiểm lại.
4. `max={to}` / `min={from}` trên hai ô ngày ([dòng 106-107](../../../fe/src/pages/Admin/ReportsPage.js#L106-L107)) để lịch chọn ngày không cho chọn ngược.
5. So sánh `from > to` bằng **chuỗi** `YYYY-MM-DD` là đúng thứ tự ngày.

### Bước 3: Doanh thu theo ngày, tách dịch vụ / thuốc — `Revenue`

```js
const report = useAsync(async () => {
  const [daily, categories] = await Promise.all([reportsApi.revenueDaily(query), reportsApi.revenueByCategory(query)]);
  return { daily, categories };
}, [range.fromDate, range.toDate]);
```
- Hai request song song, một `AsyncView`.
- **4 ô thống kê** ([dòng 38-40](../../../fe/src/pages/Admin/ReportsPage.js#L38-L40)): Doanh thu thực thu (đã gồm VAT, trừ giảm giá và hoàn tiền), Dịch vụ, Thuốc, Giảm giá đã cho (+ số dòng thu).
- **Bảng theo nhóm** ([dòng 41-46](../../../fe/src/pages/Admin/ReportsPage.js#L41-L46)): Loại (Dịch vụ / Thuốc), Nhóm, số dòng, trước VAT, VAT, giảm giá, **thực thu**. `rowId` ghép `revenueType-categoryCode` làm khóa duy nhất cho mỗi dòng React (`rowKey`), vì cùng một mã nhóm có thể xuất hiện ở cả dịch vụ và thuốc.
- **"Đã trừ hoàn tiền"** không phải FE trừ: reporting lưu dòng `REFUND` là bản sao **đổi dấu** của dòng bán (EX-08 / BR-19), nên cộng lại là ra số thực thu.

**Gom theo kỳ — `groupRevenue`** [reportPeriods.js:26-41](../../../fe/src/lib/reportPeriods.js#L26-L41)

API chỉ trả **theo ngày**. Ô "Nhóm theo" (Ngày / Tuần / Tháng / Quý, chỉ hiện ở tab Doanh thu, [dòng 108](../../../fe/src/pages/Admin/ReportsPage.js#L108)) gom **tại FE**:
```js
for (const item of items) {
  const { key, label } = periodOf(item.businessDate, groupBy);           // ngày → kỳ chứa ngày đó
  const row = periods.get(key) || { key, label, serviceNet: 0, medicineNet: 0, netAmount: 0, … };
  const net = Number(item.netAmount);
  if (item.revenueType === 'MEDICINE') row.medicineNet += net; else row.serviceNet += net;
  row.netAmount += net; …
  periods.set(key, row);
}
return [...periods.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
```
- `periodOf` ([dòng 8-20](../../../fe/src/lib/reportPeriods.js#L8-L20)): Tháng → khóa `2026-11`, nhãn `11/2026`; Quý → `2026-Q4`, `Quý 4/2026`; **Tuần** → ngày **thứ Hai** đầu tuần.
- Tính thứ Hai bằng số học: `dayNumber` đổi ngày thành số ngày kể từ 01/01/1970 (dùng `Date.UTC`, không dùng giờ địa phương). 01/01/1970 là **thứ Năm**, nên `(n + 3) % 7 = 0` đúng vào thứ Hai → `monday = n - ((n + 3) % 7)`.
- Vì sao không dùng `new Date('2026-11-20')` rồi `getDay()`? Ngày nghiệp vụ là chuỗi theo giờ VN; đổi qua `Date` theo giờ máy dễ **lệch một ngày** nếu máy ở múi giờ khác. Làm trên chuỗi + UTC thì luôn đúng. File có unit test `reportPeriods.test.js`.
- Đổi "Nhóm theo" **không** gọi lại API (chỉ `groupBy` đổi, `useAsync` phụ thuộc vào `fromDate`/`toDate`), chỉ tính lại.

**Biểu đồ cột tự vẽ — `Bars`** [ReportsPage.js:13-22](../../../fe/src/pages/Admin/ReportsPage.js#L13-L22): không dùng thư viện biểu đồ. Mỗi dòng là lưới 3 cột (nhãn, thanh, số); độ dài thanh = `value / max × 100%`. `Math.max(..., 1)` tránh chia cho 0 khi mọi giá trị bằng 0. `role="img"` + `aria-label` cho trình đọc màn hình. Bên dưới có bảng **Chi tiết doanh thu theo kỳ** cùng dữ liệu.

### Bước 4–5: Góc nhìn khác

**Vận hành — `Operations`** [ReportsPage.js:57-76](../../../fe/src/pages/Admin/ReportsPage.js#L57-L76)
```js
const [summary, performance] = await Promise.all([reportsApi.visitsSummary(query), reportsApi.doctorPerformance(query)]);
…
const assigned = Object.fromEntries(r.doctors.map((d) => [d.doctorId, d.assignedVisits]));
const doctors = performance.doctors.map((d) => ({ ...d, assignedVisits: assigned[d.doctorId] ?? 0 }));
```
- 6 ô thống kê: tổng ca, hoàn tất, đã hủy, cấp cứu (đỏ nếu > 0), ca thường, ca có cận lâm sàng.
- Bảng **Ca theo trạng thái** (`REPORT_VISIT_STATUS`: Chưa hoàn tất / Hoàn tất / Đã hủy).
- Bảng **Hiệu suất Bác sĩ**: **ghép** hai nguồn bằng `doctorId` — số ca "Được giao" lấy từ `visits/summary`, còn hoàn tất / hủy / cấp cứu / doanh thu dịch vụ lấy từ `doctors/performance`. `Object.fromEntries` tạo bảng tra `{ doctorId: số ca }` để ghép nhanh. Tên Bác sĩ lấy từ bản chụp trong reporting (cập nhật qua `UserProfileUpdatedEvent`).

**Lịch hẹn — `Appointments`** [ReportsPage.js:78-87](../../../fe/src/pages/Admin/ReportsPage.js#L78-L87): tổng lịch hẹn, **tỉ lệ vắng mặt** (đỏ khi > 20 %), tỉ lệ hủy (`percent` = `×100` + 1 chữ số thập phân, [dòng 10](../../../fe/src/pages/Admin/ReportsPage.js#L10)); bảng theo trạng thái (`APPOINTMENT_STATUS`) và theo kênh đặt (`BOOKING_CHANNEL`: Trực tuyến / Điện thoại / Tại quầy).

**Chỉ tải tab đang mở** ([dòng 115-117](../../../fe/src/pages/Admin/ReportsPage.js#L115-L117)): `{tab === 'revenue' && <Revenue … />}` → tab khác **không được render** nên không gọi API. Đổi tab là tải tab mới.

### Luồng 1.a: Dựng lại báo cáo

Nút "Dựng lại báo cáo" ở đầu trang ([dòng 102](../../../fe/src/pages/Admin/ReportsPage.js#L102)) → `ConfirmDialog` [dòng 118-127](../../../fe/src/pages/Admin/ReportsPage.js#L118-L127):
```js
const result = await reportsApi.rebuild(rebuildDays);                    // POST /reports/rebuild?days=N
setRebuilding(false);
setReload((value) => value + 1);                                          // ép các tab tải lại
setNotice({ type: result.skipped ? 'info' : 'success', text: `Đã dựng lại báo cáo từ ${formatDate(result.fromDate)}: đọc ${result.fetched} sự kiện, áp dụng ${result.applied}…` });
```
- Chọn **1–6 ngày** gần nhất (`Select` trong hộp thoại; outbox của service nguồn chỉ giữ 7 ngày). Dữ liệu cũ hơn cửa sổ **giữ nguyên**.
- `rebuild` ([endpoints.js:193](../../../fe/src/api/endpoints.js#L193)) gửi `days` trên **query string** (`{ query: { days } }`), body rỗng.
- **Kỹ thuật `key={reload}`**: `Revenue` và `Operations` được gắn `key={reload}` ([dòng 115-116](../../../fe/src/pages/Admin/ReportsPage.js#L115-L116)). Tăng `reload` → React coi là component **mới** → gỡ cái cũ, gắn cái mới → `useAsync` chạy lại từ đầu. Không cần truyền hàm `refresh` từ con lên cha. Tab Lịch hẹn **không** có `key={reload}` vì số liệu lịch hẹn nằm ở appointment-service, dựng lại reporting không ảnh hưởng.
- Kết quả: số sự kiện đọc (`fetched`), áp dụng (`applied`), bỏ qua (`skipped` + lý do đầu tiên). Có bỏ qua thì thông báo màu xanh dương (`info`) thay vì xanh lá.
- Một service nguồn đang sập → backend dừng **trước khi xóa** dữ liệu và trả lỗi; `ConfirmDialog` hiện lỗi đỏ, báo cáo cũ còn nguyên.

## 4. Ngoại lệ

| Ngoại lệ | Mã | FE hiển thị |
|---|---|---|
| 2.1 Từ > đến | FE (+ `SYS_1001`) | "Khoảng ngày không hợp lệ: ngày bắt đầu phải trước hoặc bằng ngày kết thúc." — nút khóa |
| 2.1 > 366 ngày | FE | "Khoảng báo cáo tối đa 366 ngày." — nút khóa |
| Không có doanh thu trong kỳ | – | "Chưa có doanh thu trong kỳ." (bảng và biểu đồ) |
| Dựng lại khi service nguồn lỗi | `SYS_1004` / lỗi backend | khối đỏ trong `ConfirmDialog`, không xóa gì |
| Dựng lại đang chạy (bấm hai lần) | backend từ chối | khối đỏ trong `ConfirmDialog` |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `percent` | [ReportsPage.js:10](../../../fe/src/pages/Admin/ReportsPage.js#L10) | 0.153 → "15,3%" |
| `Bars` | [ReportsPage.js:13](../../../fe/src/pages/Admin/ReportsPage.js#L13) | Biểu đồ cột ngang tự vẽ |
| `Revenue` | [ReportsPage.js:28](../../../fe/src/pages/Admin/ReportsPage.js#L28) | Tab Doanh thu |
| `Operations` | [ReportsPage.js:57](../../../fe/src/pages/Admin/ReportsPage.js#L57) | Tab Vận hành, ghép hiệu suất Bác sĩ |
| `Appointments` | [ReportsPage.js:78](../../../fe/src/pages/Admin/ReportsPage.js#L78) | Tab Lịch hẹn |
| `ReportsPage` | [ReportsPage.js:89](../../../fe/src/pages/Admin/ReportsPage.js#L89) | Khoảng ngày, BR-29, tab, dựng lại |
| `periodOf` | [reportPeriods.js:8](../../../fe/src/lib/reportPeriods.js#L8) | Ngày → kỳ (tuần / tháng / quý) |
| `groupRevenue` | [reportPeriods.js:26](../../../fe/src/lib/reportPeriods.js#L26) | Cộng doanh thu theo kỳ, sắp theo thời gian |

## 6. Thử tận tay

1. Chạy trọn vài ca (có thu dịch vụ + thuốc, một XN bị hủy kiểu "Phòng khám không thực hiện được" để có hoàn tiền).
2. `admin` → **Báo cáo**: tab Doanh thu, "Thực thu" = dịch vụ + thuốc − hoàn tiền. Đổi "Nhóm theo" Tuần → biểu đồ gộp lại, không có request mới (xem tab Network).
3. Chọn Từ ngày sau Đến ngày → khối đỏ, nút khóa.
4. Tab **Vận hành**: hiệu suất `bs_tien`. Tab **Lịch hẹn**: tỉ lệ vắng.
5. **Dựng lại báo cáo** 3 ngày → thông báo "đọc N sự kiện, áp dụng M"; số liệu giữ nguyên (dựng lại cho cùng kết quả).

## 7. Tự kiểm tra

1. Vì sao có cả `from`/`to` lẫn `applied`? Nếu tab dùng thẳng `from`/`to` thì chuyện gì xảy ra khi gõ ngày?
2. Ai trừ tiền hoàn ra khỏi doanh thu: FE hay reporting-service? Bằng cách nào?
3. Đổi "Nhóm theo" từ Ngày sang Tháng có gọi lại API không? Vì sao?
4. Giải thích công thức `monday = n - ((n + 3) % 7)`. Vì sao không dùng `new Date(...).getDay()`?
5. Sau khi dựng lại, các tab tải lại nhờ đâu? Vì sao tab Lịch hẹn không cần?
6. Tab Doanh thu và tab Lịch hẹn lấy số liệu từ hai service nào?
