# UC-P11. Nhập kho và cân chỉnh tồn kho thuốc (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P11](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Nhập kho (số lượng **dương**, giá nhập tùy chọn) hoặc cân chỉnh sau kiểm kê (tăng / giảm, **lý do bắt buộc**, không để tồn âm); mọi biến động ghi **nhật ký kho** để tồn hiện tại luôn bằng tổng lịch sử nhập – xuất – điều chỉnh. `BR-23`, `BR-24`, `NFR-03`.
> Cùng trang với [UC-P10](UC-P10_DANH_MUC_VA_BANG_GIA_THUOC.md). Liên quan: [UC-11](../03_THANH_TOAN_VA_BAN_THUOC/UC-11_BAN_THUOC_THEO_DON.md) (bán thuốc = dòng xuất `EXPORT_SALE`, thiếu kho `PHARM_1406`), [UC-P04](../05_PHU_TRO_XAC_THUC_CA_NHAN/UC-P04_THONG_BAO.md) (`LOW_STOCK`).

## 1. Màn hình và file

- `/admin/medicines` → [pages/Admin/MedicinesPage.js](../../../fe/src/pages/Admin/MedicinesPage.js): nút **Nhập kho**, **Điều chỉnh** → `StockDialog` (dòng 133-151); nút **Nhật ký** → `TransactionsDialog` (dòng 153-165).
- Nhãn loại giao dịch: [lib/labels.js:60](../../../fe/src/lib/labels.js#L60) `INVENTORY_TYPE = { IMPORT: 'Nhập kho', EXPORT_SALE: 'Bán thuốc', ADJUSTMENT: 'Điều chỉnh' }`.

API ([endpoints.js:166-170](../../../fe/src/api/endpoints.js#L166-L170)):

| Hàm | HTTP | Body |
|---|---|---|
| `importStock(id, body)` | `POST /pharmacy/medicines/{id}/import` | `{ quantity > 0, unitCost?, notes? }` |
| `adjustStock(id, body)` | `POST /pharmacy/medicines/{id}/adjust` | `{ delta ≠ 0 (âm = hao hụt), reason }` |
| `transactions(id, { page, size: 10 })` | `GET /pharmacy/medicines/{id}/transactions` | — |

## 2. Bất biến kho (phải hiểu trước khi đọc code)

```
medicine_stocks.quantity_on_hand  =  SUM(inventory_transactions.quantity)
```
- Mỗi biến động là một dòng `inventory_transactions` với **số lượng có dấu**: nhập `+`, bán `−`, điều chỉnh `+/−`.
- Backend ghi dòng nhật ký và cập nhật `medicine_stocks` trong **cùng một giao dịch** (`@Transactional`). Trừ kho dùng câu `UPDATE … SET quantity_on_hand = quantity_on_hand - :qty WHERE … AND quantity_on_hand >= :qty` → không bao giờ âm, kể cả hai người thao tác cùng lúc.
- Vì vậy FE **không bao giờ gửi "tồn mới"**, chỉ gửi **chênh lệch**. Không có ô "sửa tồn" nào trong giao diện (đặc tả: không sửa trực tiếp tồn ở màn danh mục).

## 3. Sơ đồ tuần tự (điều chỉnh hao hụt)

```mermaid
sequenceDiagram
  actor AD as Admin
  participant MP as MedicinesPage
  participant SD as StockDialog (mode=adjust)
  participant GW as Gateway → billing-pharmacy-service
  participant NO as notification-service
  AD->>MP: dòng Amoxicillin → "Điều chỉnh"
  MP->>SD: medicine (tồn hiện tại 12 viên)
  AD->>SD: chênh lệch -3, lý do "Vỡ vỉ khi kiểm kê"
  SD->>SD: số nguyên ≠ 0, có lý do
  SD->>GW: POST /pharmacy/medicines/{id}/adjust {delta: -3, reason}
  Note over GW: một giao dịch: UPDATE tồn (không cho âm) + INSERT inventory_transactions(ADJUSTMENT, -3)
  GW-->>SD: MedicineResponse (stockQuantity = 9)
  SD->>MP: onSaved → "Đã điều chỉnh; tồn Amoxicillin hiện là 9." + list.refresh()
  opt tồn ≤ ngưỡng cảnh báo
    GW-->>NO: pharmacy.low_stock → kênh vai trò Admin (CRITICAL)
  end
```

## 4. Đi từng bước

### 4.1. `StockDialog` — một hộp thoại, hai chế độ

[MedicinesPage.js:133-151](../../../fe/src/pages/Admin/MedicinesPage.js#L133-L151)
```js
const submit = async () => {
  const value = Number(amount);
  if (!Number.isInteger(value) || value === 0 || (mode === 'import' && value < 0))
    throw new Error(mode === 'import' ? 'Số lượng nhập phải là số nguyên dương.' : 'Nhập số nguyên khác 0 (âm = hao hụt).');
  if (mode === 'adjust' && !notes.trim()) throw new Error('Điều chỉnh tồn kho bắt buộc có lý do.');
  if (mode === 'import' && unitCost !== '' && Number(unitCost) < 0) throw new Error('Giá nhập không được âm.');
  onSaved(mode === 'import'
    ? await pharmacyApi.importStock(medicine.id, { quantity: value, unitCost: unitCost === '' ? null : Number(unitCost), notes: blankToNull(notes) })
    : await pharmacyApi.adjustStock(medicine.id, { delta: value, reason: notes.trim() }));
};
```
Giải thích kỹ:
1. `Number.isInteger(value)`: đơn vị bán là **đơn vị nhỏ nhất** (viên, lọ, ống) nên số lượng luôn nguyên; `2.5` bị chặn. `Number('')` = 0 → bị chặn bởi `value === 0`.
2. **Nhập**: chỉ số dương. **Điều chỉnh**: âm hoặc dương, khác 0.
3. Ô thứ ba dùng chung state `notes` nhưng **ý nghĩa đổi theo chế độ**: nhập kho → "Ghi chú (nhà cung cấp, số lô…)" không bắt buộc; điều chỉnh → "Lý do *" bắt buộc (gửi tên trường `reason`).
4. "Giá nhập một {đơn vị}" chỉ có khi nhập kho; ghi vào nhật ký (phục vụ đối chiếu, không ảnh hưởng giá bán).
5. Câu đầu hộp thoại hiện **tồn hiện tại** + đơn vị ([dòng 146](../../../fe/src/pages/Admin/MedicinesPage.js#L146)) để Admin tính chênh lệch khi kiểm kê (đếm được 9, hệ thống 12 → nhập −3).
6. Không bắt lỗi riêng: backend lỗi → `FormDialog` hiện `errorText(problem)` và giữ mở (ví dụ `PHARM_1415` "Điều chỉnh làm tồn kho âm").
7. Thành công → backend trả thuốc đã cập nhật → `done((saved) => \`… tồn ${saved.name} hiện là ${saved.stockQuantity}.\`)` ([dòng 211-212](../../../fe/src/pages/Admin/MedicinesPage.js#L211-L212)).

### 4.2. `TransactionsDialog` — nhật ký kho

[MedicinesPage.js:153-165](../../../fe/src/pages/Admin/MedicinesPage.js#L153-L165)
- Phân trang riêng (`page` trong hộp thoại, 10 dòng / trang), mới nhất trước.
- Cột "Số lượng": dương có dấu `+`, âm tô **đỏ** → nhìn là biết nhập hay xuất.
- Cột "Hóa đơn thuốc": dòng `EXPORT_SALE` có mã hóa đơn đã bán (UC-11) → truy được lần bán nào trừ kho.
- Mẹo nhỏ: dùng `FormDialog` với `onSubmit={async () => {}}` và nhãn "Đóng" → bấm nút là "submit" rỗng → `FormDialog` tự đóng. Tái dùng khung hộp thoại có sẵn thay vì viết `Modal` mới.

### 4.3. Cảnh báo tồn thấp
- Danh sách: badge **"Sắp hết"** khi `row.lowStock` (backend: tồn ≤ `minStockAlert`); lọc "Chỉ thuốc sắp hết".
- Backend phát `pharmacy.low_stock` khi tồn chạm ngưỡng → Admin nhận thông báo `LOW_STOCK` (UC-P04) + Dashboard có panel "Cảnh báo tồn kho" (UC-P13 / Dashboard).

## 5. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| Số lượng không nguyên / bằng 0 / nhập âm | FE | lỗi trong hộp thoại |
| Điều chỉnh thiếu lý do | FE | "Điều chỉnh tồn kho bắt buộc có lý do." |
| Điều chỉnh làm tồn âm | `PHARM_1415` | lỗi trong hộp thoại |
| Thuốc không tồn tại | `PHARM_1405` | lỗi |

## 6. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `StockDialog` | [133](../../../fe/src/pages/Admin/MedicinesPage.js#L133) | Nhập kho / điều chỉnh |
| `TransactionsDialog` | [153](../../../fe/src/pages/Admin/MedicinesPage.js#L153) | Nhật ký kho phân trang |
| `INVENTORY_TYPE` | [labels.js:60](../../../fe/src/lib/labels.js#L60) | Nhãn loại giao dịch |

## 7. Thử tận tay

1. `admin` → **Thuốc & kho** → một thuốc tồn 12 → **Điều chỉnh** → `-20`, lý do "test" → `PHARM_1415`.
2. **Điều chỉnh** `-3` không lý do → lỗi FE; thêm lý do → tồn 9.
3. **Nhập kho** `2.5` → lỗi số nguyên; `100`, giá nhập 1500, ghi chú "Lô A12" → tồn 109.
4. **Nhật ký** → thấy "+100 · 1.500 ₫ · Lô A12", "−3 (đỏ) · Điều chỉnh", và các dòng "Bán thuốc" có mã hóa đơn.
5. Kiểm bất biến bằng mắt: cộng cột "Số lượng" mọi trang = cột "Tồn kho" ở danh sách.

## 8. Tự kiểm tra

1. Vì sao FE gửi **chênh lệch** mà không gửi **tồn mới**?
2. Bất biến kho là gì? Ai bảo đảm nó, FE hay backend?
3. Ô "Ghi chú" và "Lý do" dùng chung state `notes`. Gửi lên backend với tên trường nào trong mỗi chế độ?
4. Tại sao số lượng phải là số nguyên?
5. `TransactionsDialog` dùng `FormDialog` với `onSubmit` rỗng để làm gì?
