# UC-10. Thu tiền hóa đơn dịch vụ (Lễ tân / Thu ngân)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-10](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-10-thu-tiền-hóa-đơn-dịch-vụ) · Quy tắc: **BR-16** (thu trước, xếp hàng sau), BR-17 (giá chụp lúc chỉ định), BR-20 (hoàn tất ca), BR-21 (công nợ), **BR-26** (giảm giá ≤ giá trị hóa đơn).
> Nền tảng: [00_NEN_TANG_CHUNG.md](../00_NEN_TANG_CHUNG.md). UC-10 là nơi **ba lần khách ra quầy** gặp nhau: nộp phí khám (sau UC-04), nộp tiền XN / CĐHA (sau UC-06), thanh toán cuối (sau UC-09).

## 1. Màn hình

| Mục | Danh sách cần thu | Bảng kê một đợt khám |
|---|---|---|
| URL | `/reception/invoices` (menu **Hóa đơn & thanh toán**) | `/reception/invoices/:invoiceId` (**`invoiceId` thật ra là `visitId`**) |
| Route | [App.js:71](../../../fe/src/App.js#L71) | [App.js:72](../../../fe/src/App.js#L72) |
| File | [pages/Reception/InvoicesPage.js](../../../fe/src/pages/Reception/InvoicesPage.js) | [pages/Reception/InvoiceDetailPage.js](../../../fe/src/pages/Reception/InvoiceDetailPage.js) (+ [MedicineSale.js](../../../fe/src/components/shared/MedicineSale.js) ở cuối trang: UC-11) |

Tên tham số gây nhầm: route khai báo `:invoiceId` nhưng trang đổi tên ngay khi đọc: `const { invoiceId: visitId } = useParams();` ([dòng 30](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L30)). Một trang = **một đợt khám** với nhiều hóa đơn (mỗi dịch vụ một hóa đơn).

Các nút dẫn vào trang này từ nơi khác: "Thu phí khám" ở màn Tiếp đón (UC-04), "Thu tiền / Thu tiền XN–CĐHA" trên bảng điều phối (UC-05).

## 2. API

| Hàm ([endpoints.js:120-125](../../../fe/src/api/endpoints.js#L120-L125)) | Endpoint | Dùng ở |
|---|---|---|
| `cashierPending(section)` | `GET /clinical/cashier/pending?section=EXAM_FEE\|PARACLINIC\|FINAL` | 3 tab đầu của danh sách |
| `withDebt()` | `GET /clinical/pet-visits/with-debt` | tab Công nợ |
| `serviceInvoices(visitId)` | `GET /clinical/pet-visits/{id}/service-invoices` | bảng kê: `{ visitCode, visitStatus, invoices[], tickets[], totalPending, totalPaid, totalRefunded }` |
| `discountServiceInvoice(invoiceId, amount)` | `POST /clinical/service-invoices/{id}/discount` | giảm giá một hóa đơn |
| `confirmServicePayment(visitId, invoiceIds)` | `POST /clinical/pet-visits/{id}/service-invoices/confirm-payment` | thu tiền / hoàn tất ca (`invoiceIds: []`) |
| `visitsApi.get(visitId)` | `GET /clinical/pet-visits/{id}` | tên thú cưng, giờ tiếp nhận ở đầu trang |

Hóa đơn dịch vụ thuộc **clinical-service** (không phải billing). Mỗi hóa đơn có: `serviceName`, `category`, `invoiceCode`, `requiresPrepayment`, `quantity`, `unitPrice`, `vatRate`, `discountAmount`, `payableAmount`, `paymentStatus`, `paidAt`. Tiền do **backend tính** (VIEW `v_service_invoice_amounts`), FE chỉ hiển thị.

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor LT as Lễ tân (thu ngân)
  participant IP as InvoicesPage
  participant DP as InvoiceDetailPage
  participant GW as Gateway → clinical-service
  participant MQ as RabbitMQ (outbox)
  LT->>IP: mở /reception/invoices, tab "Phí khám"
  IP->>GW: GET /clinical/cashier/pending?section=EXAM_FEE
  LT->>DP: "Thu phí khám" trên một ca
  par
    DP->>GW: GET /pet-visits/{id}
    DP->>GW: GET /pet-visits/{id}/service-invoices
  end
  DP->>DP: tự tích mọi hóa đơn PENDING thu được
  opt giảm giá (bước 3-4)
    LT->>DP: "Giảm giá" → DiscountDialog
    DP->>GW: POST /service-invoices/{invoiceId}/discount
  end
  LT->>DP: "Thu N hóa đơn đã chọn" → ConfirmDialog "Đã thu tiền"
  DP->>GW: POST /pet-visits/{id}/service-invoices/confirm-payment {invoiceIds}
  Note over GW: PENDING → PAID cùng giao dịch ghi outbox ServiceInvoicePaidEvent; WAITING_PAYMENT + hết PENDING → COMPLETED (T10)
  GW-->>DP: {visitStatus, tickets}
  alt chưa thấy phiếu mới
    DP->>DP: setIssuing → "Đang cấp số thứ tự…", tải lại mỗi 1,5 s (≤ 20 s)
    MQ-)GW: invoice.service_paid → QueueIssuerListener phát phiếu Redis
    DP->>GW: GET …/service-invoices (thấy tickets mới) → ẩn thông báo
  end
```

## 4. Đi từng bước

### Bước 1: Chọn đợt khám cần thu — `InvoicesPage`

**Bốn tab = bốn lần khách ra quầy** [InvoicesPage.js:13-25](../../../fe/src/pages/Reception/InvoicesPage.js#L13-L25)

| Tab (`key`) | Ca nào hiện ở đây | Nút |
|---|---|---|
| `EXAM_FEE` "Phí khám (chờ vào hàng đợi)" | vừa tiếp đón, chưa nộp phí khám → **chưa có phiếu** | Thu phí khám |
| `PARACLINIC` "Xét nghiệm / CĐHA" | Bác sĩ vừa chỉ định CLS, chưa nộp tiền | Thu tiền XN / CĐHA |
| `FINAL` "Chốt ca" | Bác sĩ đã chốt (`WAITING_PAYMENT`) | Thu tiền |
| `DEBT` "Công nợ (khách bỏ về)" | ca `COMPLETED` còn hóa đơn chờ (luồng 1.a, BR-21) | Thu công nợ |

`EMPTY` và `ACTION` là hai object tra theo `tab` để đổi câu "không có dữ liệu" và chữ trên nút, tránh viết `if/else` nhiều lần.

**Tải danh sách + tìm kiếm** [InvoicesPage.js:31-49](../../../fe/src/pages/Reception/InvoicesPage.js#L31-L49)

```js
const search = useDebounced(keyword);                                       // chờ 350 ms sau khi ngừng gõ
const list = useAsync(async () => {
  if (tab === 'DEBT') { const items = await visitsApi.withDebt(); … }
  const items = await visitsApi.cashierPending(tab);
  const needle = search.trim().toLowerCase();
  const filtered = needle ? items.filter((visit) => `${visit.visitCode} ${visit.petName}`.toLowerCase().includes(needle)) : items;
  return { items: filtered, page: 0, size: filtered.length, totalElements: filtered.length, totalPages: 1, last: true };
}, [tab, search, page]);
useNotificationEvents(() => list.refresh(), ['VISIT_CHECKED_IN', 'TICKET_ISSUED', 'VISIT_COMPLETED']);
usePolling(list.refresh, 30000);
```
- API trả **mảng** (không phân trang) nên FE **lọc tại chỗ** theo mã ca / tên thú cưng, rồi tự gói thành dạng `PageResponse` (`items, page, totalPages…`) để dùng chung component `Pager` và `AsyncView` như các trang khác. Vì chỉ có 1 trang nên `Pager` không hiện nút chuyển.
- Đổi tab hoặc gõ tìm kiếm → `setPage(0)` ([dòng 55-56](../../../fe/src/pages/Reception/InvoicesPage.js#L55-L56)).
- Realtime: có ca mới tiếp đón (`VISIT_CHECKED_IN`) → tab Phí khám có thêm dòng; phiếu vừa phát (`TICKET_ISSUED`) → dòng rời tab; ca hoàn tất → rời tab Chốt ca.

### Bước 2: Bảng kê hóa đơn của đợt khám — `InvoiceDetailPage`

**Tải hai nguồn** [dòng 31-37](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L31-L37): `visit` (đầu trang) và `statement` (bảng kê). `AsyncView` chỉ chờ `statement`; đầu trang hiện thêm tên thú cưng khi `visit.data` tới.

**Hóa đơn nào được thu lúc này — `collectable`** [dòng 61-68](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L61-L68)

```js
const status = st.visitStatus;
const closed = status === 'WAITING_PAYMENT' || status === 'COMPLETED';
const collectable = (invoice) => invoice.paymentStatus === 'PENDING' && status !== 'CANCELLED' && (invoice.requiresPrepayment || closed);
const pending = st.invoices.filter((invoice) => invoice.paymentStatus === 'PENDING');
const chosenTotal = pending.filter((invoice) => selected[invoice.id] && collectable(invoice)).reduce((sum, invoice) => sum + Number(invoice.payableAmount), 0);
const chosen = pending.filter((invoice) => selected[invoice.id] && collectable(invoice)).map((invoice) => invoice.id);
const waitingInRoom = pending.filter((invoice) => !collectable(invoice));
```
Đây là **BR-16 ở giao diện**. Một hóa đơn thu được khi **đồng thời**:
1. còn `PENDING`;
2. ca chưa bị hủy;
3. **hoặc** thuộc nhóm thu trước (`requiresPrepayment`: khám, XN, CĐHA), **hoặc** ca đã chốt (`closed`).

Dịch vụ tại phòng (tiêm, tẩy giun…) khi ca chưa chốt → **không tích được** (ô `disabled`) và có khối vàng giải thích "thu khi bác sĩ chốt ca" ([dòng 95](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L95)). Backend cũng chặn bằng `BILL_1409`.

`chosenTotal` cộng `Number(payableAmount)` chỉ để **hiển thị** "Đang chọn thu"; số tiền thật do backend tính lại khi thu.

**Bảng hóa đơn** [dòng 80-90](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L80-L90): ô tích (chỉ hóa đơn `PENDING`), Dịch vụ (+ nhóm, mã hóa đơn, "thu trước" / "thu khi chốt ca"), SL, Đơn giá (+ "VAT 8%": `Math.round(Number(vatRate) * 100)` vì `vatRate` lưu dạng 0.08), Giảm giá, **Phải trả**, Trạng thái (`PAYMENT_STATUS` + giờ thu), nút "Giảm giá" (chỉ với hóa đơn đang thu được).

**Tự chọn sẵn — `useEffect`** [dòng 48-51](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L48-L51)

```js
useEffect(() => {
  if (!data) return;
  setSelected((current) => Object.fromEntries(data.invoices.filter((invoice) => invoice.paymentStatus === 'PENDING')
                                                    .map((invoice) => [invoice.id, current[invoice.id] ?? true])));
}, [data]);
```
- Mỗi lần bảng kê tải lại: hóa đơn `PENDING` **mới** mặc định được tích (`?? true`); hóa đơn thu ngân **đã bỏ tích** thì giữ nguyên (`current[invoice.id]` là `false`, không phải `null`/`undefined`, nên `??` không thay).
- Hóa đơn đã thu thì tự rơi khỏi `selected` (chỉ lấy `PENDING`).
- Dạng `setSelected((current) => …)` (hàm cập nhật) để đọc giá trị **mới nhất** của state, không phụ thuộc biến bên ngoài.

**Tổng kết** [dòng 91-94](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L91-L94): Còn phải thu, Đã thu, Đã hoàn tiền (chỉ khi > 0, dùng toán tử `...` để chèn có điều kiện vào mảng), Đang chọn thu.

### Bước 3–4: Giảm giá từng hóa đơn — `DiscountDialog`

[InvoiceDetailPage.js:13-27](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L13-L27)

```js
const [amount, setAmount] = useState(String(invoice.discountAmount ?? 0));
const gross = Number(invoice.payableAmount) + Number(invoice.discountAmount);        // giá trị trước giảm (đã gồm VAT)
const submit = async () => {
  const value = Number(amount);
  if (Number.isNaN(value) || value < 0) throw new Error('Số tiền giảm giá không hợp lệ.');
  if (value > gross) throw new Error(`Giảm giá không được vượt giá trị hóa đơn này (${formatMoney(gross)}).`);
  await visitsApi.discountServiceInvoice(invoice.id, value);
  onDone(`Đã cập nhật giảm giá cho ${invoice.serviceName}.`);
};
```
- `gross` = phải trả + giảm giá hiện tại → giá trị **trước giảm**. Nhờ vậy sửa lại mức giảm nhiều lần vẫn so đúng mốc.
- Kiểm BR-26 ở FE để báo ngay (ngoại lệ 4.1); backend vẫn kiểm lại (`BILL_1402`).
- `throw new Error` trong `onSubmit` → `FormDialog` giữ hộp thoại mở và hiện lỗi đỏ (đã học ở 00_NEN_TANG).
- Giảm giá là **số tiền** (VND, bước 1000), áp trên **một** hóa đơn, không có giảm theo %.
- `onDone` = `done` ([dòng 54](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L54)): đóng hộp thoại, báo thành công, `reloadAll()` tải lại cả ca và bảng kê.

### Bước 5–7: Xác nhận thanh toán

**Nút chính đổi theo tình huống** [dòng 96-100](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L96-L100)

```js
{status === 'WAITING_PAYMENT' && pending.length === 0
  ? <Button … onClick={() => setDialog({ type: 'finish' })}>Xác nhận hoàn tất ca (không thu thêm)</Button>      // luồng 5.a
  : <Button … disabled={chosen.length === 0} onClick={() => setDialog({ type: 'pay' })}>Thu {chosen.length} hóa đơn đã chọn</Button>}
```

**Thu tiền — `ConfirmDialog type 'pay'`** [dòng 111-123](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L111-L123)

```js
const before = new Set((st.tickets || []).map((ticket) => ticket.id));              // phiếu đã có TRƯỚC khi thu
let result;
try { result = await visitsApi.confirmServicePayment(visitId, chosen); } catch (problem) { failed(problem); return; }
const issued = (result?.tickets || []).filter((ticket) => !before.has(ticket.id));   // phiếu MỚI trong kết quả
const expectsTicket = pending.some((invoice) => chosen.includes(invoice.id) && invoice.requiresPrepayment);
if (expectsTicket && !issued.length) setIssuing({ before: before.size, until: Date.now() + 20000 });
done(result?.visitStatus === 'COMPLETED' && status === 'WAITING_PAYMENT' ? 'Đã thu tiền. … ca khám hoàn tất.'
   : issued.length ? `Đã thu tiền và phát phiếu: ${issued.map((t) => `${QUEUE_TYPE[t.queueType]} số ${t.ticketNo}`).join(', ')}.`
   : expectsTicket ? 'Đã thu tiền. Hệ thống đang cấp số thứ tự…' : 'Đã ghi nhận thanh toán.');
```
Giải thích kỹ:
1. Gửi **danh sách id hóa đơn đã chọn** trong một request → backend chuyển tất cả sang `PAID` trong **một giao dịch** (bước 6). Hóa đơn nào đã bị thu ở máy khác → cả lệnh bị từ chối, `failed` xử lý (ngoại lệ 6.1, xem dưới).
2. **Phiếu xếp hàng phát BẤT ĐỒNG BỘ** (bước 7): backend chỉ ghi hóa đơn + dòng outbox `ServiceInvoicePaidEvent`; `QueueIssuerListener` nhận sự kiện qua RabbitMQ rồi mới tạo phiếu trên Redis (thường < 1 giây). Vì vậy kết quả trả về **có thể chưa có** phiếu mới.
3. `before` (Set id phiếu cũ) + `issued` (phiếu mới) giúp FE biết **phiếu nào vừa được phát** để đọc số cho khách.
4. `expectsTicket`: chỉ chờ phiếu nếu có thu hóa đơn **thu trước**. Thu dịch vụ tại phòng lúc chốt ca thì không có phiếu nào để chờ.
5. Bốn câu thông báo khác nhau tùy kết quả: ca hoàn tất / đã phát phiếu số mấy / đang cấp số / đã ghi nhận.

**Khi thu bị từ chối — `failed`** [dòng 53-56](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L53-L56)

```js
const reloadAll = () => { visit.refresh(); statement.refresh(); };
const done   = (text)    => { setDialog(null); action.setNotice({ type: 'success', text }); reloadAll(); };
const failed = (problem) => { setDialog(null); action.setNotice({ type: 'error', text: errorText(problem) }); reloadAll(); };
```
- `done` và `failed` là một cặp: cùng đóng hộp thoại, cùng tải lại, chỉ khác màu thông báo.
- Vì sao không để `ConfirmDialog` giữ mở và hiện lỗi như `DiscountDialog`? Lỗi giảm giá thì sửa số rồi bấm lại được; còn "hóa đơn đã được thu ở máy khác" thì bấm lại bao nhiêu lần cũng lỗi. Việc đúng là cho thu ngân thấy bảng kê mới, trong đó hóa đơn kia đã "Đã thanh toán" và tự rơi khỏi danh sách chọn.
- `return` sau `failed(problem)`: không có nó, code sẽ chạy tiếp tới `done(...)` và báo "Đã thu tiền" sai sự thật.

**Chờ phiếu xuất hiện — `issuing`** [dòng 35](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L35), [dòng 40-45](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L40-L45), [dòng 74](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L74)

```js
useEffect(() => {
  if (!issuing) return undefined;
  if ((data?.tickets?.length || 0) > issuing.before || Date.now() > issuing.until) { setIssuing(null); return undefined; }
  const timer = setInterval(() => statement.refresh(), 1500);
  return () => clearInterval(timer);
}, [issuing, data, statement]);
```
- Khi đang `issuing`: khối "Đã thu tiền. Đang cấp số thứ tự…" hiện, và cứ **1,5 giây** tải lại bảng kê.
- Dừng khi **số phiếu tăng** so với `before` (đã thấy phiếu mới) **hoặc** quá **20 giây** (RabbitMQ / Redis đang lỗi — EX-18: phiếu sẽ được `QueueReconcileJob` bù sau, thu ngân tải lại trang sau ít phút).
- Mỗi lần `data` đổi, effect chạy lại: hàm dọn dẹp xóa `setInterval` cũ trước khi tạo cái mới → không bị chồng nhiều bộ đếm.

**Panel "Phiếu xếp hàng của ca"** [dòng 75-79](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L75-L79): thẻ lớn "Phòng xét nghiệm — Số 3" (+ huy hiệu ưu tiên) để thu ngân đọc / in cho khách.

### Luồng 5.a: Hoàn tất ca không thu thêm

[dòng 107-110](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L107-L110)

```js
try { await visitsApi.confirmServicePayment(visitId, []); } catch (problem) { failed(problem); return; }   // invoiceIds rỗng
done('Ca khám đã hoàn tất (các khoản đã thu trước, không còn hóa đơn dịch vụ chờ thu).');
```
Ca đã chốt (`WAITING_PAYMENT`) mà mọi hóa đơn đã thu trước / hủy / hoàn tiền (vd. ca chỉ có phí khám) → không còn gì để tích. Gửi mảng rỗng để backend chạy kiểm tra BR-20 và chuyển ca sang `COMPLETED` (T10). Không có API "hoàn tất" riêng; dùng chung API thu tiền với danh sách rỗng.

### Luồng 1.a: Thu công nợ

Tab "Công nợ" → mở ca `COMPLETED` còn hóa đơn chờ. Trang hiện khối vàng "Khách đã bỏ về: các hóa đơn còn lại là công nợ. Thu bù tại đây; trạng thái ca giữ nguyên là Hoàn tất." ([dòng 94](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L94)). `closed` đúng với `COMPLETED` nên mọi hóa đơn `PENDING` đều tích được. Thu như luồng chính.

### Bước 8: In bảng kê

Nút "In bảng kê" ở đầu trang ([dòng 70](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L70)) gọi thẳng `window.print()`. Các nút thao tác có class `ui-no-print` nên CSS in ẩn đi, chỉ còn bảng và tổng kết. (Email báo hoàn tất do notification-service gửi khi nhận `visit.completed`, FE không làm gì.)

## 5. Ngoại lệ

| Ngoại lệ | Mã | FE hiển thị / xử lý |
|---|---|---|
| 4.1 Giảm giá vượt giá trị hóa đơn | FE + `BILL_1402` | lỗi đỏ trong `DiscountDialog`, hộp thoại giữ mở |
| Giảm giá âm / không phải số | FE | "Số tiền giảm giá không hợp lệ." |
| 6.1 Hóa đơn đã được thu ở máy khác | `BILL_1403` (409) | `failed`: hộp thoại đóng, thông báo đỏ "Hóa đơn này đã được thanh toán." và bảng kê **tự tải lại** để thấy trạng thái mới |
| Hóa đơn đã hủy | `BILL_1408` | như trên, câu "Hóa đơn này đã bị hủy." |
| Thu dịch vụ tại phòng khi chưa chốt ca | `BILL_1409` | FE đã khóa ô tích; nếu vẫn gửi: "Dịch vụ làm tại phòng và tiền thuốc chỉ thu khi Bác sĩ đã chốt chuyên môn." |
| Thu xong nhưng phiếu chưa có sau 20 giây (EX-18) | – | thông báo "Đang cấp số" tự tắt; phiếu được job bù sau, tải lại trang để thấy |
| Hai người cùng sửa | `SYS_1005` | "Dữ liệu vừa được người khác thay đổi…" |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `TABS`, `EMPTY`, `ACTION` | [InvoicesPage.js:13-25](../../../fe/src/pages/Reception/InvoicesPage.js#L13-L25) | Cấu hình 4 tab |
| `InvoicesPage` (`list`) | [InvoicesPage.js:31](../../../fe/src/pages/Reception/InvoicesPage.js#L31) | Tải + lọc danh sách ca cần thu |
| `DiscountDialog` | [InvoiceDetailPage.js:13](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L13) | Giảm giá một hóa đơn |
| effect `issuing` | [InvoiceDetailPage.js:40](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L40) | Tải lại tới khi có phiếu mới (≤ 20 s) |
| effect chọn sẵn | [InvoiceDetailPage.js:48](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L48) | Tích mặc định hóa đơn PENDING, giữ lựa chọn cũ |
| `reloadAll`, `done` | [InvoiceDetailPage.js:53-54](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L53-L54) | Tải lại + báo thành công |
| `failed` | [InvoiceDetailPage.js:56](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L56) | Đóng hộp thoại, báo lỗi, tải lại bảng kê |
| `collectable` | [InvoiceDetailPage.js:64](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L64) | BR-16: hóa đơn nào thu được lúc này |
| dialog `pay` | [InvoiceDetailPage.js:111](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L111) | Thu tiền, tìm phiếu mới |
| dialog `finish` | [InvoiceDetailPage.js:107](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L107) | Hoàn tất ca với `invoiceIds: []` |

## 7. Thử tận tay

1. `letan_hoa` tiếp nhận thú cưng Milo (vãng lai, UC-04) → `/reception/invoices` tab **Phí khám**: thấy ca mới (không F5).
2. Mở ca → hóa đơn "Khám tổng quát" đã tích sẵn → **Giảm giá** thử nhập lớn hơn giá trị → lỗi; nhập 10 000 → "Phải trả" giảm.
3. **Thu 1 hóa đơn đã chọn** → "Đã thu tiền và phát phiếu: Phòng khám bác sĩ số N" (hoặc thoáng thấy "Đang cấp số thứ tự…" rồi panel phiếu hiện ra).
4. Mở cùng ca ở tab trình duyệt thứ hai **trước** khi thu, thu ở tab 1, rồi thu ở tab 2 → `BILL_1403`: hộp thoại đóng, thông báo đỏ, bảng kê ở tab 2 tự đổi sang "Đã thanh toán".
5. Sau UC-09 (ca chỉ có phí khám, đã thu trước): tab **Chốt ca** → nút "Xác nhận hoàn tất ca (không thu thêm)" → ca `Hoàn tất`.

## 8. Tự kiểm tra

1. Tham số URL tên `invoiceId` nhưng thực chất là gì? Dòng code nào đổi tên nó?
2. Viết lại điều kiện `collectable` bằng lời. Vì sao dịch vụ tại phòng không tích được khi ca còn đang khám?
3. Vì sao sau khi thu phí khám, kết quả API có thể **chưa** có phiếu? FE xử lý bằng cách nào, và khi nào thì dừng chờ?
4. Trong effect chọn sẵn, vì sao dùng `current[invoice.id] ?? true` chứ không `|| true`?
5. Lỗi giảm giá thì hộp thoại giữ mở, lỗi thu tiền thì hộp thoại đóng. Vì sao xử lý khác nhau? Bỏ `return` sau `failed(problem)` thì sao?
5. "Hoàn tất ca" gọi API nào, với tham số gì?
6. Số "Đang chọn thu" ở FE có phải số tiền backend thu không? Ai tính tiền thật?
