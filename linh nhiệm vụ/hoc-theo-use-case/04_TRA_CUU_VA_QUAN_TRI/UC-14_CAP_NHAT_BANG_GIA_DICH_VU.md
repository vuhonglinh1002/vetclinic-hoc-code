# UC-14. Cập nhật bảng giá dịch vụ (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-14](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-14-cập-nhật-bảng-giá-dịch-vụ) · Quy tắc: **BR-27** (giá ≥ 0, VAT 0–100 %, hiệu lực mới > hiệu lực kỳ đang mở), **BR-28** (đúng 1 kỳ hiệu lực, đóng kỳ cũ, không sửa / xóa kỳ cũ), BR-17 (hóa đơn đã lập giữ giá cũ — EX-20).
> Bảng giá **thuốc** (UC-P10) làm cùng cơ chế ở trang Thuốc, xem [UC-P10](../07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P10_DANH_MUC_VA_BANG_GIA_THUOC.md).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/admin/services` (menu Admin **Dịch vụ**) |
| Route | [App.js:97](../../../fe/src/App.js#L97), `admin(...)` = chỉ `ADMIN` |
| File | [pages/Admin/ServicesPage.js](../../../fe/src/pages/Admin/ServicesPage.js) (177 dòng) |
| Phần của UC-14 | nút **"Bảng giá"** trên mỗi dòng dịch vụ → `PriceDialog` ([dòng 58-99](../../../fe/src/pages/Admin/ServicesPage.js#L58-L99)) |
| Phần khác cùng trang | thêm / sửa dịch vụ, tab Nhóm dịch vụ → thuộc [UC-P08](../07_PHU_TRO_QUAN_TRI_KHO_VAN_HANH/UC-P08_DANH_MUC_LOAI_VA_DICH_VU.md) |
| API | `catalogApi.services` / `servicePrices` / `changeServicePrice` ([endpoints.js:55-59](../../../fe/src/api/endpoints.js#L55-L59)) |

## 2. Mô hình dữ liệu cần hiểu trước

Bảng `service_prices` lưu **lịch sử giá** của một dịch vụ, mỗi dòng là một **kỳ giá**:

| price | vat_rate | effective_from | effective_to | Ý nghĩa |
|---|---|---|---|---|
| 150 000 | 0.08 | 01/10 08:00 | 15/11 00:00 | Đã đóng |
| 180 000 | 0.08 | 15/11 00:00 | `NULL` | **Đang áp dụng** (kỳ đang mở) |

Đổi giá = **đóng dòng đang mở** (gán `effective_to`) + **thêm dòng mới**. Không bao giờ sửa số tiền của dòng cũ → hóa đơn cũ, báo cáo cũ luôn tra được giá đúng lúc đó. Ngoài ra hóa đơn dịch vụ đã **chụp** `unit_price`, `vat_rate` lúc chỉ định (BR-17), nên đổi giá không ảnh hưởng ca đang mở (EX-20).

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor AD as Quản trị viên
  participant SP as ServicesPage
  participant PD as PriceDialog
  participant GW as Gateway → clinical-service
  AD->>SP: mở /admin/services
  par
    SP->>GW: GET /api/v1/catalog/services?includeInactive=true
    SP->>GW: GET /api/v1/catalog/service-categories?includeInactive=true
  end
  AD->>SP: "Bảng giá" trên dịch vụ "Khám tổng quát"
  SP->>PD: mở PriceDialog
  PD->>GW: GET /api/v1/catalog/services/{id}/prices
  GW-->>PD: lịch sử các kỳ giá
  AD->>PD: nhập giá mới, VAT %, "Hiệu lực từ", lý do → "Đặt giá mới"
  PD->>PD: kiểm giá ≥ 0, VAT 0–100
  PD->>GW: POST /api/v1/catalog/services/{id}/prices {price, vatRate, effectiveFrom, reason}
  Note over GW: BILL_1410 nếu effectiveFrom ≤ bắt đầu kỳ đang mở; đóng kỳ cũ + thêm kỳ mới (một giao dịch)
  GW-->>PD: OK
  PD->>GW: history.refresh() → GET …/prices
  PD->>SP: onChanged() → thông báo + list.refresh()
```

## 4. Đi từng bước

### Bước 1: Chọn dịch vụ — danh sách `ServicesPage`

[ServicesPage.js:144-177](../../../fe/src/pages/Admin/ServicesPage.js#L144-L177)

```js
const [inactive, setInactive] = useState(true);                       // mặc định hiện cả dịch vụ đã ngừng
const [categoryCode, setCategoryCode] = useState('');
const list = useAsync(() => catalogApi.services(inactive, categoryCode), [inactive, categoryCode]);
const categories = useAsync(() => catalogApi.serviceCategories(true), []);
```
- Lọc theo nhóm và "Hiện cả dịch vụ đã ngừng cung cấp" ([dòng 158-161](../../../fe/src/pages/Admin/ServicesPage.js#L158-L161)); đổi bộ lọc → `useAsync` tự tải lại vì nằm trong mảng phụ thuộc.
- Cột **Đơn giá** ([dòng 167](../../../fe/src/pages/Admin/ServicesPage.js#L167)) hiện giá **đang áp dụng** + VAT %, hoặc huy hiệu đỏ **"Chưa có giá"** (dịch vụ này sẽ không chỉ định được: `CLIN_1315` ở UC-06).
- `vatPercent(rate)` ([dòng 14](../../../fe/src/pages/Admin/ServicesPage.js#L14)): backend lưu VAT dạng tỉ lệ `0.08`, giao diện hiện `8`.
- Nút **"Bảng giá"** ([dòng 170](../../../fe/src/pages/Admin/ServicesPage.js#L170)) → `setDialog({ type: 'price', service: row })` → render `PriceDialog` ([dòng 175](../../../fe/src/pages/Admin/ServicesPage.js#L175)).

### Bước 2: Hiện toàn bộ lịch sử giá

[PriceDialog, dòng 58-85](../../../fe/src/pages/Admin/ServicesPage.js#L58-L85)

```js
const history = useAsync(() => catalogApi.servicePrices(service.id), [service.id]);
…
{ title: '', render: (row) => (row.current ? <Badge tone="green">Đang áp dụng</Badge>
                              : (!row.effectiveTo ? <Badge tone="blue">Đã lên lịch</Badge> : <Badge tone="gray">Đã đóng</Badge>)) }
```
Cột: Đơn giá (+ VAT %), Hiệu lực từ, Đến (`—` nếu còn mở), Lý do, và **huy hiệu trạng thái kỳ giá**:

| Điều kiện | Huy hiệu | Nghĩa |
|---|---|---|
| `row.current` (backend tính: đang trong khoảng hiệu lực) | xanh lá "Đang áp dụng" | kỳ đang dùng để lập hóa đơn |
| không `current`, `effectiveTo` rỗng | xanh dương "Đã lên lịch" | giá mới đặt cho tương lai, chưa tới giờ |
| có `effectiveTo` | xám "Đã đóng" | lịch sử |

### Bước 3–4: Thiết lập giá mới, kiểm tra

**Form** [dòng 86-96](../../../fe/src/pages/Admin/ServicesPage.js#L86-L96): Đơn giá mới (VND, bước 1000), VAT (%) — **mặc định = VAT hiện tại** của dịch vụ ([dòng 60](../../../fe/src/pages/Admin/ServicesPage.js#L60)), **Hiệu lực từ** (`datetime-local`, để trống = áp dụng ngay), Lý do (tùy chọn ≤ 255).

**`submit`** [dòng 64-75](../../../fe/src/pages/Admin/ServicesPage.js#L64-L75)

```js
const submit = async (event) => {
  event.preventDefault();
  if (busy) return;                                                         // chống bấm hai lần
  if (form.price === '' || Number(form.price) < 0) { setError('Nhập đơn giá hợp lệ.'); return; }
  if (form.vatPercent === '' || Number(form.vatPercent) < 0 || Number(form.vatPercent) > 100) { setError('VAT từ 0 đến 100%.'); return; }
  setBusy(true); setError('');
  try {
    await catalogApi.changeServicePrice(service.id, { price: Number(form.price), vatRate: Number(form.vatPercent) / 100,
                                                       effectiveFrom: toIsoOrNull(form.effectiveFrom), reason: blankToNull(form.reason) });
    setForm({ ...form, price: '', effectiveFrom: '', reason: '' });         // giữ lại VAT cho lần nhập sau
    history.refresh(); onChanged();
  } catch (problem) { setError(problem.message || 'Không đặt được giá mới.'); } finally { setBusy(false); }
};
```
Giải thích kỹ:
1. **FE kiểm BR-27 phần đơn giản** (giá ≥ 0, VAT 0–100). **Mốc hiệu lực** (phải sau mốc bắt đầu kỳ đang mở) chỉ backend kiểm được chắc chắn, vì kỳ đang mở có thể vừa đổi bởi Admin khác.
2. **Đổi đơn vị VAT**: người dùng nhập `8` (%), gửi `0.08` (`/ 100`).
3. **`toIsoOrNull`** ([dòng 13](../../../fe/src/pages/Admin/ServicesPage.js#L13)): `new Date(local).toISOString()`. Ô `datetime-local` cho chuỗi **không có múi giờ** ("2026-12-20T08:00"); `new Date(...)` hiểu theo **giờ của máy tính**, rồi đổi sang UTC để gửi. Máy đặt giờ Việt Nam thì đúng giờ phòng khám. Để trống → `null` → backend áp dụng **ngay**.
4. **Vì sao không dùng `FormDialog`?** `FormDialog` tự **đóng** sau khi `onSubmit` thành công. Ở đây cần **giữ hộp thoại mở** để Admin thấy dòng giá mới xuất hiện trong bảng lịch sử (bước 6). Nên tự dựng `Modal` + `<form>` và tự quản `busy` / `error`.
5. Sau khi lưu: xóa ô giá / hiệu lực / lý do nhưng **giữ VAT**; `history.refresh()` tải lại lịch sử; `onChanged()` ([dòng 175](../../../fe/src/pages/Admin/ServicesPage.js#L175)) hiện thông báo xanh ở trang và tải lại danh sách (cột Đơn giá đổi ngay nếu áp dụng ngay).
6. `setError(problem.message …)`: hiện **câu của backend** (không qua `errorText`), vd. message của `BILL_1410`.

### Bước 5: Đóng kỳ cũ + thêm kỳ mới
Hoàn toàn ở backend, trong **một giao dịch**: gán `effective_to` của kỳ đang mở = `effectiveFrom` mới, thêm dòng mới kèm người thực hiện và lý do. FE không gửi gì về kỳ cũ.

## 5. Ngoại lệ

| Ngoại lệ | Mã | FE hiển thị |
|---|---|---|
| 4.1 Giá âm / trống | FE | "Nhập đơn giá hợp lệ." |
| 4.1 VAT ngoài 0–100 | FE | "VAT từ 0 đến 100%." |
| 4.1 Hiệu lực không sau mốc bắt đầu kỳ đang mở | `BILL_1410` | message backend trong khối đỏ của hộp thoại |
| 5.1 Hai Admin cùng đặt giá | `BILL_1410` / `SYS_1005` | khối đỏ; lịch sử chưa tải lại → đóng mở lại hộp thoại để thấy kỳ giá mới nhất |
| Bấm "Đặt giá mới" hai lần | – | `if (busy) return;` + nút `busy` |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `toIsoOrNull` | [ServicesPage.js:13](../../../fe/src/pages/Admin/ServicesPage.js#L13) | `datetime-local` → ISO UTC (trống = `null`) |
| `vatPercent` | [ServicesPage.js:14](../../../fe/src/pages/Admin/ServicesPage.js#L14) | 0.08 → 8 |
| `PriceDialog` | [ServicesPage.js:58](../../../fe/src/pages/Admin/ServicesPage.js#L58) | Lịch sử giá + đặt giá mới |
| `submit` (PriceDialog) | [ServicesPage.js:64](../../../fe/src/pages/Admin/ServicesPage.js#L64) | Kiểm tra + gửi + tải lại |
| `ServicesPage` | [ServicesPage.js:144](../../../fe/src/pages/Admin/ServicesPage.js#L144) | Danh sách dịch vụ, lọc, mở hộp thoại |

## 7. Thử tận tay

1. `admin` → **Dịch vụ** → "Bảng giá" của **Khám tổng quát**: thấy một kỳ "Đang áp dụng".
2. Đặt giá mới 200 000, để trống "Hiệu lực từ" → bảng có 2 dòng: dòng cũ "Đã đóng", dòng mới "Đang áp dụng"; cột Đơn giá ở danh sách đổi ngay.
3. Đặt tiếp một giá với "Hiệu lực từ" = ngày mai 08:00 → "Đã lên lịch".
4. Đặt giá với "Hiệu lực từ" = hôm qua → `BILL_1410`.
5. Kiểm EX-20: trước bước 2, cho một ca đã được tiếp nhận (đã có hóa đơn phí khám); sau khi đổi giá, bảng kê của ca đó (UC-10) vẫn giữ giá cũ; ca tiếp nhận sau mới theo giá mới.

## 8. Tự kiểm tra

1. Vì sao đổi giá không sửa dòng giá cũ mà thêm dòng mới?
2. Đổi giá có làm thay đổi hóa đơn của ca đang khám không? Vì sao?
3. `PriceDialog` không dùng `FormDialog` — lý do?
4. Người dùng nhập VAT 8, FE gửi số nào? Vì sao?
5. "Hiệu lực từ" để trống thì sao? Nhập theo giờ nào, gửi lên theo giờ nào?
6. Huy hiệu "Đã lên lịch" xuất hiện khi nào?
