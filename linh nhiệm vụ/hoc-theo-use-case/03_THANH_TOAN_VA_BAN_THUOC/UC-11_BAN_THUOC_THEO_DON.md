# UC-11. Bán thuốc theo đơn và trừ tồn kho (Lễ tân / Thu ngân)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-11](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-11-bán-thuốc-theo-đơn-và-trừ-tồn-kho) · Quy tắc: **BR-22** (giá thuốc chốt lúc thu), **BR-23** (trừ kho đúng lúc thu), **BR-24** (không bán quá tồn), BR-26 (giảm giá), BR-20 (bán thuốc không đổi trạng thái ca).
> Đọc [UC-10](UC-10_THU_TIEN_HOA_DON_DICH_VU.md) trước: UC-11 nằm **ở cuối cùng trang** bảng kê `/reception/invoices/:visitId`.

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| Vị trí | Panel **"Thuốc theo đơn"** cuối trang [InvoiceDetailPage.js:104](../../../fe/src/pages/Reception/InvoiceDetailPage.js#L104): `<MedicineSale visitId={visitId} visitStatus={status} />` |
| File chính | [components/shared/MedicineSale.js](../../../fe/src/components/shared/MedicineSale.js): `MedicineSale`, `InvoiceEditor`, `StockCell` |
| File in | [components/shared/PrintDocuments.js](../../../fe/src/components/shared/PrintDocuments.js): `PrintDialog`, `MedicineInvoiceDocument`, `PrescriptionDocument`; [lib/numberToWords.js](../../../fe/src/lib/numberToWords.js) (số tiền bằng chữ) |
| API | `billingApi` [endpoints.js:175-182](../../../fe/src/api/endpoints.js#L175-L182) (billing-pharmacy-service), `visitsApi.prescription` |

**Vì sao là component dùng chung (`components/shared/`) mà không nằm trong trang?** Phần bán thuốc độc lập với hóa đơn dịch vụ (khác service, khác trạng thái); tách ra giúp `InvoiceDetailPage` gọn và có thể gắn vào trang khác nếu cần.

## 2. Hóa đơn thuốc đến từ đâu

FE **không có nút "Lập hóa đơn thuốc"**. Chuỗi xảy ra trước UC-11:

1. Bác sĩ lưu đơn (UC-09, `PUT …/prescription`) → **chưa** có hóa đơn.
2. Bác sĩ **chốt ca** → clinical ghi outbox `PrescriptionCreatedEvent`.
3. billing nhận sự kiện `prescription.created` → tạo **hóa đơn thuốc NHÁP** `PENDING`, số lượng mua mặc định = số lượng kê (idempotent: một đơn một hóa đơn).

Vì đi qua RabbitMQ, hóa đơn nháp có thể tới **sau vài trăm ms** so với lúc ca đổi sang `WAITING_PAYMENT` → FE phải chờ (mục 4, bước 1).

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor LT as Lễ tân
  participant MS as MedicineSale / InvoiceEditor
  participant CL as GW → clinical-service
  participant BL as GW → billing-pharmacy-service
  LT->>MS: mở bảng kê ca đã chốt (UC-10)
  par
    MS->>CL: GET /clinical/pet-visits/{id}/prescription
    MS->>BL: GET /billing/medicine-invoices?visitId={id}
  end
  alt đã chốt, có đơn, chưa thấy hóa đơn nháp
    MS->>BL: tải lại mỗi 2 giây (missingDraft)
  end
  LT->>MS: sửa số lượng / giảm giá → "Lưu thay đổi"
  MS->>BL: PUT /billing/medicine-invoices/{id}/items {items, discountAmount}
  LT->>MS: "Thu tiền thuốc" → ConfirmDialog
  MS->>BL: POST /billing/medicine-invoices/{id}/confirm-payment
  Note over BL: MỘT @Transactional: lấy giá hiện hành, PAID, UPDATE medicine_stocks … WHERE quantity_on_hand >= qty, ghi inventory_transactions; thiếu kho → rollback PHARM_1406
  BL-->>MS: OK → refresh → "In hóa đơn thuốc"
  alt khách mua ngoài (3.a)
    LT->>MS: "Khách mua ngoài — hủy hóa đơn"
    MS->>BL: POST /billing/medicine-invoices/{id}/cancel
    LT->>MS: "In đơn thuốc" cho khách
  end
```

## 4. Đi từng bước

### Bước 1–2: Mở phần bán thuốc — `MedicineSale`

[MedicineSale.js:95-123](../../../fe/src/components/shared/MedicineSale.js#L95-L123)

```js
const prescription = useAsync(() => visitsApi.prescription(visitId).catch((problem) => { if (problem.status === 404) return null; throw problem; }), [visitId]);
const invoices = useAsync(() => billingApi.medicineInvoicesByVisit(visitId), [visitId]);
const closed = CLOSED.includes(visitStatus);                                 // WAITING_PAYMENT hoặc COMPLETED
const hasPrescription = Boolean(prescription.data);
const missingDraft = closed && hasPrescription && Array.isArray(invoices.data) && invoices.data.length === 0;
```
Ba tình huống hiển thị ([dòng 112-119](../../../fe/src/components/shared/MedicineSale.js#L112-L119)):

| Tình huống | Hiện gì |
|---|---|
| Không có đơn (`404` → `null`) | "Bác sĩ không kê đơn thuốc cho đợt khám này." |
| Có đơn, ca chưa chốt | đơn (`PrescriptionView`) + "Bác sĩ chưa chốt ca: hóa đơn thuốc nháp sẽ tự xuất hiện sau khi chốt." |
| Có đơn, đã chốt, chưa có hóa đơn | "Đang tạo hóa đơn thuốc nháp từ đơn…" + **tự tải lại** |
| Có hóa đơn | `InvoiceEditor` |

**Chờ hóa đơn nháp** [dòng 103-108](../../../fe/src/components/shared/MedicineSale.js#L103-L108)

```js
useEffect(() => {
  if (!missingDraft) return undefined;
  const timer = setInterval(() => invoices.refresh(), 2000);
  return () => clearInterval(timer);
}, [missingDraft, invoices]);
```
Cùng kỹ thuật với "Đang cấp số thứ tự…" ở UC-10: kết quả đến **bất đồng bộ** qua sự kiện, nên FE hỏi lại định kỳ cho tới khi có (`missingDraft` thành `false` → effect dừng và dọn `setInterval`). `Array.isArray(invoices.data)` để không nhầm lúc **đang tải** (`data` chưa có) với "không có hóa đơn".

`const invoice = invoices.data?.[0];` ([dòng 110](../../../fe/src/components/shared/MedicineSale.js#L110)): một đơn chỉ có **một** hóa đơn thuốc (`prescription_id UNIQUE`), nên lấy phần tử đầu.

Nút **"In đơn thuốc"** luôn có khi có đơn ([dòng 116](../../../fe/src/components/shared/MedicineSale.js#L116)), dùng cho khách mua ngoài.

### Bước 2: Chi tiết hóa đơn nháp — `InvoiceEditor`

[MedicineSale.js:31-89](../../../fe/src/components/shared/MedicineSale.js#L31-L89)

**Nạp số lượng vào form** [dòng 37-40](../../../fe/src/components/shared/MedicineSale.js#L37-L40)
```js
useEffect(() => {
  setQuantities(Object.fromEntries(invoice.items.map((item) => [item.medicineId, String(item.quantity)])));
  setDiscount(String(invoice.discountAmount ?? 0));
}, [invoice]);
```
`quantities` là object `{ [medicineId]: "3" }` (chuỗi vì gắn vào `<input>`). Mỗi lần `invoice` đổi (sau khi lưu / thu) thì nạp lại từ máy chủ. Dòng thuốc được định danh theo **`medicineId`** (mỗi thuốc một dòng).

**Thông tin tổng** [dòng 62-63](../../../fe/src/components/shared/MedicineSale.js#L62-L63): mã hóa đơn, trạng thái, trước VAT, VAT, giảm giá, **phải trả**, giờ thu, tên thu ngân (chỉ biết tên nếu chính người đang đăng nhập thu; FE không có API tra tên người khác).

**Bảng thuốc** [dòng 64-71](../../../fe/src/components/shared/MedicineSale.js#L64-L71)

| Cột | Khi hóa đơn `PENDING` | Khi đã thu / hủy |
|---|---|---|
| Thuốc | tên + mã | như bên trái |
| Số lượng mua | **ô nhập** (`max = tồn kho`) + "đơn vị · bác sĩ kê N" | "3 viên (bác sĩ kê 5)" |
| Tồn kho | `StockCell` | (ẩn cột) |
| Đơn giá | "**Đơn giá (cập nhật lúc thu)**" + VAT % | "Đơn giá (đã chốt)" |
| Thành tiền | `amountBeforeVat + vatAmount` | như bên trái |

Cột Tồn kho thêm có điều kiện bằng `...(pending ? [cột] : [])` — mẹo chèn phần tử vào mảng cột.

Tiêu đề cột đơn giá nói rõ **BR-22**: giá đang hiện chỉ là **tạm tính**; lúc thu, billing lấy giá hiện hành (EX-20: Admin đổi giá giữa chừng thì khách trả giá mới).

**`StockCell`** [dòng 16-25](../../../fe/src/components/shared/MedicineSale.js#L16-L25)

```js
const qty = Number(quantity);
const over = Number.isFinite(qty) && qty > stock;                            // số mua vượt tồn
const remaining = Number.isFinite(qty) && qty >= 0 ? stock - qty : stock;     // tồn sau khi bán
<strong style={{ color: stock === 0 ? 'var(--ui-danger…)' : undefined }}>{stock === 0 ? 'Hết hàng' : stock}</strong>
{over && <small …>Vượt tồn kho (tối đa {stock})</small>}
{!over && stock > 0 && remaining < minStock && <small …>Sau khi bán còn {remaining}, dưới mức tối thiểu {minStock}</small>}
```
Tính **ngay khi gõ** (vì nhận `quantities[row.medicineId]` đang nhập): đỏ "Hết hàng", đỏ "Vượt tồn kho (tối đa N)", vàng "Sau khi bán còn X, dưới mức tối thiểu Y" (báo trước cảnh báo tồn thấp mà billing sẽ phát `pharmacy.low_stock` cho Admin).

### Bước 3–4: Sửa số lượng, bỏ dòng, giảm giá → "Lưu thay đổi"

**`save`** [dòng 42-48](../../../fe/src/components/shared/MedicineSale.js#L42-L48)

```js
const items = invoice.items.map((item) => ({ medicineId: item.medicineId, quantity: Number(quantities[item.medicineId]) }));
if (items.some((line) => !Number.isInteger(line.quantity) || line.quantity < 0)) { …'Số lượng phải là số nguyên không âm (0 = bỏ dòng khỏi hóa đơn).'; return; }
const tooMany = invoice.items.find((item) => Number(quantities[item.medicineId]) > item.stockQuantity);
if (tooMany) { …`Thuốc ${tooMany.medicineName} chỉ còn ${tooMany.stockQuantity} ${tooMany.unit} trong kho, không bán quá số này.`; return; }
if (await action.run(() => billingApi.updateMedicineInvoiceItems(invoice.id, { items, discountAmount: Number(discount) || 0 }), 'Đã cập nhật hóa đơn thuốc.')) onChanged();
```
Giải thích:
1. Gửi **mọi dòng** kèm số lượng mới (`PUT …/items` — thay cả danh sách dòng, là ngoại lệ được dùng `PUT` của quy chuẩn).
2. **Số lượng 0 = bỏ dòng** (khách không mua thuốc đó). Không có nút xóa dòng riêng.
3. Khách được mua **nhiều hơn / ít hơn / bằng** số bác sĩ kê; số kê chỉ để tham khảo. Giới hạn duy nhất là **tồn kho** (BR-24, ngoại lệ 4.1) → FE chặn trước, backend kiểm lại.
4. Giảm giá nhập ô riêng ([dòng 73](../../../fe/src/components/shared/MedicineSale.js#L73)), áp cho **cả hóa đơn thuốc**; vượt tổng tiền → backend `BILL_1402` (ngoại lệ 4.2). Ô trống → `Number('') || 0` = 0.
5. Đặt **0 cho mọi dòng** → backend từ chối: "Hóa đơn phải còn ít nhất một dòng thuốc; nếu khách mua ngoài hãy hủy hóa đơn" (ngoại lệ 4.3).
6. `onChanged` ([dòng 118](../../../fe/src/components/shared/MedicineSale.js#L118)) = tải lại hóa đơn và đơn thuốc → effect ở bước 2 nạp lại số lượng từ máy chủ.

**Nhắc phải lưu trước khi thu — biến `dirty`** [dòng 56-59](../../../fe/src/components/shared/MedicineSale.js#L56-L59)

```js
const pending = invoice.paymentStatus === 'PENDING';
// Thu tiền dùng số lượng / giảm giá ĐÃ LƯU trên máy chủ, nên còn thay đổi chưa lưu thì chưa cho thu
const dirty = pending && (invoice.items.some((item) => quantities[item.medicineId] !== undefined && quantities[item.medicineId] !== String(item.quantity))
  || (discount !== '' && Number(discount) !== Number(invoice.discountAmount ?? 0)));
```
`dirty` = "form khác với dữ liệu đã lưu trên máy chủ". Nó **không phải state** mà tính lại mỗi lần vẽ từ `quantities`, `discount` (đang nhập) và `invoice` (đã lưu), nên không bao giờ lệch. Khi `dirty` ([dòng 76-80](../../../fe/src/components/shared/MedicineSale.js#L76-L80)):
- nút **"Thu tiền thuốc"** bị khóa;
- nút **"Lưu thay đổi"** đổi thành nút chính (màu nổi);
- hiện dòng "Bạn vừa sửa số lượng hoặc giảm giá: bấm “Lưu thay đổi” trước khi thu tiền." (`role="status"` để trình đọc màn hình đọc được).

Sửa rồi gõ lại đúng số cũ → `dirty` tự về `false`, thu được ngay. Điều kiện `quantities[...] !== undefined` để tránh báo nhầm ở lần vẽ đầu, khi `useEffect` chưa kịp nạp số lượng vào form.

### Bước 5–7: "Thu tiền thuốc" — thu + trừ kho trong một thao tác

[dòng 76](../../../fe/src/components/shared/MedicineSale.js#L76), [dòng 84-85](../../../fe/src/components/shared/MedicineSale.js#L84-L85)

```js
{dialog === 'pay' && <ConfirmDialog title="Thu tiền thuốc" confirmLabel="Đã thu tiền" …
  onConfirm={() => submit(() => billingApi.confirmMedicinePayment(invoice.id), 'Đã thu tiền thuốc và trừ kho.')}>
  Thu <strong>{formatMoney(invoice.payableAmount)}</strong> (theo giá hiện hành lúc thu) … Kho bị trừ ngay trong cùng thao tác và không hoàn tác được.</ConfirmDialog>}
```
**`submit` — hàm chung cho thu và hủy** [dòng 50-54](../../../fe/src/components/shared/MedicineSale.js#L50-L54)

```js
const submit = async (request, text) => {
  try { await request(); action.setNotice({ type: 'success', text }); }
  catch (problem) { action.setNotice({ type: 'error', text: errorText(problem) }); }
  onChanged();                                                              // thành công hay lỗi đều tải lại
};
```
`submit` tự bắt lỗi nên `ConfirmDialog` luôn đóng; lỗi hiện ở Notice phía trên hóa đơn, và `onChanged()` tải lại hóa đơn + tồn kho. Nhờ vậy khi thiếu kho (`PHARM_1406`), cột "Tồn kho" hiện ngay con số mới để Lễ tân sửa số lượng.

- Không gửi body: billing dùng **số lượng đã lưu** trên hóa đơn. Vì vậy mới cần `dirty` ở trên: nếu cho thu khi chưa lưu, khách sẽ trả tiền theo số lượng cũ.
- Phía backend là **một `@Transactional` duy nhất** (bước 6–7): làm mới giá theo bảng giá hiện hành (BR-22) → `PAID` → trừ kho bằng `UPDATE … SET quantity_on_hand = quantity_on_hand - :qty WHERE … AND quantity_on_hand >= :qty` → ghi `inventory_transactions` (BR-23). Một thuốc thiếu kho → **rollback toàn bộ**, không trừ gì (EX-15, `PHARM_1406`, ngoại lệ 6.1).
- Hai máy cùng bấm thu → một máy thành công, máy kia 409 (EX-16, ngoại lệ 6.2).
- Sau đó billing phát `pharmacy.medicine_invoice_paid` (báo cáo doanh thu, email phiếu thu) và `pharmacy.low_stock` nếu thuốc xuống dưới mức tối thiểu. **Trạng thái đợt khám không đổi** (BR-20: ca hoàn tất chỉ phụ thuộc hóa đơn dịch vụ).

### Bước 8: In hóa đơn thuốc

Nút "In hóa đơn thuốc" chỉ hiện khi `PAID` ([dòng 81-82](../../../fe/src/components/shared/MedicineSale.js#L81-L82)) → `MedicineInvoicePrintDialog` ([PrintDocuments.js:165-171](../../../fe/src/components/shared/PrintDocuments.js#L165-L171)).

**Cơ chế in — `PrintDialog`** [PrintDocuments.js:133-151](../../../fe/src/components/shared/PrintDocuments.js#L133-L151)

```js
useEffect(() => {
  if (!printing) return undefined;
  const done = () => setPrinting(false);
  window.addEventListener('afterprint', done);                              // in xong / hủy in → gỡ bản in
  const timer = setTimeout(() => window.print(), 50);                       // chờ React gắn .print-root vào DOM
  return () => { clearTimeout(timer); window.removeEventListener('afterprint', done); };
}, [printing]);
…
<div className="print-preview">{renderDocument(data)}</div>                                        // xem trước trong hộp thoại
{printing && createPortal(<div className="print-root">{renderDocument(data)}</div>, document.body)}  // bản in gắn thẳng vào <body>
```
- **Xem trước** trong hộp thoại; bấm "In (khổ A5)" → tạo bản sao chứng từ gắn thẳng vào `<body>` bằng `createPortal` (thoát khỏi khung layout và modal), CSS `@media print` ([styles/print.css](../../../fe/src/styles/print.css)) chỉ in `.print-root`.
- `setTimeout(50)` vì phải đợi React vẽ xong `.print-root` mới gọi `window.print()`.
- Sự kiện `afterprint` → tắt cờ `printing` → bản in bị gỡ khỏi DOM.
- Hàm `renderDocument` truyền vào → **một** `PrintDialog` dùng cho cả đơn thuốc và hóa đơn thuốc.

**Nội dung hóa đơn — `MedicineInvoiceDocument`** [PrintDocuments.js:88-127](../../../fe/src/components/shared/PrintDocuments.js#L88-L127): đầu chứng từ (`ClinicHeader`, thông tin phòng khám từ `CLINIC_INFO`), bảng STT / thuốc / ĐVT / SL kê / SL mua / đơn giá / VAT / thành tiền, khối tổng (chưa VAT, thuế GTGT, giảm giá, **TỔNG THANH TOÁN**), **"Số tiền viết bằng chữ"**, chữ ký, ngày theo giờ phòng khám (`dateParts`, dùng `Intl.DateTimeFormat` với `timeZone: CLINIC_ZONE`). Chưa thu thì có dấu đóng "CHỜ THANH TOÁN" / "ĐÃ HỦY".

**Số tiền bằng chữ — `moneyToWords`** [numberToWords.js:40-44](../../../fe/src/lib/numberToWords.js#L40-L44): đọc theo nhóm 3 chữ số (`readTriple`, [dòng 5-18](../../../fe/src/lib/numberToWords.js#L5-L18)) với các luật tiếng Việt: "lẻ" (105 → một trăm lẻ năm), "mốt" (21 → hai mươi mốt), "lăm" (15 → mười lăm), "không trăm" khi nhóm đứng sau nhóm lớn hơn (1.005 → một nghìn không trăm lẻ năm). Có unit test ở `numberToWords.test.js`.

### Luồng 3.a: Khách mua thuốc ngoài

[dòng 78](../../../fe/src/components/shared/MedicineSale.js#L78), [dòng 86-87](../../../fe/src/components/shared/MedicineSale.js#L86-L87)
```js
onConfirm={() => submit(() => billingApi.cancelMedicineInvoice(invoice.id), 'Đã hủy hóa đơn thuốc (kho không đổi).')}
```
- Hóa đơn → `CANCELLED`, **kho không đổi**, và đơn này **không lập lại** hóa đơn được nữa (thông báo [dòng 83](../../../fe/src/components/shared/MedicineSale.js#L83)).
- Khách cầm **đơn in** (`PrescriptionPrintDialog`, mẫu `PrescriptionDocument` [PrintDocuments.js:45-86](../../../fe/src/components/shared/PrintDocuments.js#L45-L86): chủ nuôi, thú cưng, loài/giống, tuổi, cân nặng gần nhất `latestWeight`, dị ứng, chẩn đoán, bảng thuốc, lời dặn, hẹn tái khám, chữ ký Bác sĩ).

## 5. Ngoại lệ

| Ngoại lệ | Mã | FE hiển thị / xử lý |
|---|---|---|
| 4.1 Số lượng mua vượt tồn | FE (+ `PHARM_1406`) | `StockCell` đỏ khi gõ; `save` báo "Thuốc X chỉ còn N … không bán quá số này." |
| Số lượng âm / lẻ | FE | "Số lượng phải là số nguyên không âm (0 = bỏ dòng…)" |
| 4.2 Giảm giá vượt tổng | `BILL_1402` | "Số tiền giảm giá vượt quá giá trị của hóa đơn này." |
| 4.3 Bỏ hết các dòng | `SYS_1001` | "Hóa đơn phải còn ít nhất một dòng thuốc; nếu khách mua ngoài hãy hủy hóa đơn" |
| 6.1 Kho vừa bị bán / điều chỉnh, không đủ lúc thu (EX-15) | `PHARM_1406` | "Kho không đủ thuốc để bán. Hãy sửa số lượng trong hóa đơn hoặc báo kho nhập thêm." ở Notice đỏ; hộp thoại đóng, tồn kho tải lại; không trừ gì |
| Sửa số lượng / giảm giá mà chưa lưu | FE (`dirty`) | nút "Thu tiền thuốc" khóa + dòng nhắc "bấm “Lưu thay đổi” trước khi thu tiền" |
| 6.2 Đã thu / đã hủy ở máy khác (EX-16) | `BILL_1403` / `BILL_1408` (409) | Notice đỏ; hộp thoại đóng, hóa đơn tải lại thành "Đã thanh toán" / "Đã hủy" |
| Thuốc chưa có giá hiện hành | `PHARM_1412` | "Thuốc này chưa có giá bán đang áp dụng…" |
| Hóa đơn nháp chưa tới | – | "Đang tạo hóa đơn thuốc nháp từ đơn…" + tự tải lại 2 giây |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `CLOSED` | [MedicineSale.js:13](../../../fe/src/components/shared/MedicineSale.js#L13) | Trạng thái ca đã chốt |
| `StockCell` | [MedicineSale.js:16](../../../fe/src/components/shared/MedicineSale.js#L16) | Tồn kho + cảnh báo khi gõ |
| `InvoiceEditor` | [MedicineSale.js:31](../../../fe/src/components/shared/MedicineSale.js#L31) | Sửa / thu / hủy / in hóa đơn thuốc |
| `save` | [MedicineSale.js:42](../../../fe/src/components/shared/MedicineSale.js#L42) | Lưu số lượng + giảm giá |
| `submit` | [MedicineSale.js:51](../../../fe/src/components/shared/MedicineSale.js#L51) | Gọi API thu / hủy, báo kết quả, luôn tải lại |
| `dirty` | [MedicineSale.js:58](../../../fe/src/components/shared/MedicineSale.js#L58) | Còn thay đổi chưa lưu → chưa cho thu |
| `MedicineSale` | [MedicineSale.js:95](../../../fe/src/components/shared/MedicineSale.js#L95) | Chọn hiển thị, chờ hóa đơn nháp |
| `PrescriptionDocument` | [PrintDocuments.js:45](../../../fe/src/components/shared/PrintDocuments.js#L45) | Mẫu đơn thuốc A5 |
| `MedicineInvoiceDocument` | [PrintDocuments.js:88](../../../fe/src/components/shared/PrintDocuments.js#L88) | Mẫu hóa đơn bán lẻ thuốc |
| `PrintDialog` | [PrintDocuments.js:133](../../../fe/src/components/shared/PrintDocuments.js#L133) | Xem trước + in qua `createPortal` |
| `PrescriptionPrintDialog`, `MedicineInvoicePrintDialog` | [PrintDocuments.js:154](../../../fe/src/components/shared/PrintDocuments.js#L154), [:165](../../../fe/src/components/shared/PrintDocuments.js#L165) | Bọc `PrintDialog` cho từng chứng từ |
| `moneyToWords` | [numberToWords.js:40](../../../fe/src/lib/numberToWords.js#L40) | Số tiền bằng chữ |

## 7. Thử tận tay

1. Làm UC-09 với đơn 2 thuốc cho Lu, chốt ca.
2. `letan_hoa` → `/reception/invoices` tab **Chốt ca** → mở ca: cuối trang thấy đơn + hóa đơn nháp (có thể thoáng thấy "Đang tạo hóa đơn thuốc nháp…").
3. Gõ số lượng lớn hơn tồn → `StockCell` đỏ; **Lưu thay đổi** → bị chặn. Đặt 0 cho một thuốc + giảm giá 5 000: để ý nút "Thu tiền thuốc" mờ đi và có dòng nhắc → **Lưu thay đổi** → nút sáng lại.
4. **Thu tiền thuốc** → "Đã thu tiền thuốc và trừ kho." → **In hóa đơn thuốc**: xem dòng "Số tiền viết bằng chữ".
5. Đăng nhập `admin` → Thuốc: tồn giảm đúng số đã bán, có dòng nhật ký "Bán thuốc".
6. Thử EX-15: mở hóa đơn ở tab A; ở tab B (Admin) điều chỉnh kho thuốc đó về 0; quay lại tab A bấm **Thu tiền thuốc** → `PHARM_1406`, kho không đổi, cột Tồn kho ở tab A tự cập nhật "Hết hàng".

## 8. Tự kiểm tra

1. Ai tạo hóa đơn thuốc nháp, khi nào, bằng cơ chế gì? Vì sao FE phải tải lại mỗi 2 giây?
2. Vì sao cột đơn giá ghi "cập nhật lúc thu"? Quy tắc nào?
3. Billing dùng số lượng nào khi thu: số đang gõ hay số đã lưu? FE ngăn thu ngân thu nhầm bằng biến nào, và vì sao biến đó không cần là `useState`?
4. Bỏ một thuốc khỏi hóa đơn bằng cách nào? Bỏ hết thì sao?
5. Vì sao "thu tiền + trừ kho + nhật ký kho" phải là một giao dịch? Nếu tách làm hai lệnh thì rủi ro gì?
6. `PrintDialog` dùng `createPortal` và `setTimeout(…, 50)` để làm gì?
7. Bán thuốc có làm đợt khám chuyển `COMPLETED` không?
