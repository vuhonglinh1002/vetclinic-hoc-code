# UC-P10. Quản lý danh mục thuốc và bảng giá thuốc (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P10](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Thêm, sửa, **ngừng kinh doanh** (xóa mềm) thuốc theo nhóm (dạng bào chế, hàm lượng, đơn vị bán, quy cách, ngưỡng cảnh báo tồn), danh sách **hoạt chất**, bảng giá bán **có lịch sử hiệu lực** (giống bảng giá dịch vụ). **Không sửa tồn kho trực tiếp** ở màn danh mục. `BR-22`, `BR-27`, `BR-28`.
> Đọc trước: [UC-14](../04_TRA_CUU_VA_QUAN_TRI/UC-14_CAP_NHAT_BANG_GIA_DICH_VU.md) — `PriceDialog` của thuốc gần như **giống hệt** `PriceDialog` của dịch vụ; ở đây chỉ nêu điểm khác. Liên quan: [UC-P11](UC-P11_NHAP_KHO_DIEU_CHINH_TON.md) (nhập / điều chỉnh tồn — cùng trang), [UC-09](../02_KHAM_VA_CAN_LAM_SANG/UC-09_HOI_CHAN_KE_DON_CHOT_CA.md) (Bác sĩ kê đơn từ danh mục này), [UC-11](../03_THANH_TOAN_VA_BAN_THUOC/UC-11_BAN_THUOC_THEO_DON.md) (giá làm mới lúc thu).

## 1. Màn hình và file

- URL `/admin/medicines` ([App.js:100](../../../fe/src/App.js#L100)), file **[pages/Admin/MedicinesPage.js](../../../fe/src/pages/Admin/MedicinesPage.js)** (215 dòng). Phần của UC-P10: `ingredientText` (dòng 15), `MedicineDialog` (18-87), `PriceDialog` (90-131), `MedicinesPage` (167-215).

API (`pharmacyApi`, [endpoints.js:161-173](../../../fe/src/api/endpoints.js#L161-L173), `PHARM = /api/v1/pharmacy`):

| Hàm | HTTP |
|---|---|
| `medicines(query)` | `GET /pharmacy/medicines?keyword&categoryCode&active&lowStock&page&size` |
| `createMedicine(body)` / `updateMedicine(id, body)` | `POST /pharmacy/medicines`, `PUT /pharmacy/medicines/{id}` |
| `medicinePrices(id)` / `changeMedicinePrice(id, body)` | `GET|POST /pharmacy/medicines/{id}/prices` |
| `categories({ includeInactive: true })` | `GET /pharmacy/medicine-categories` |

**4 bảng backend** (billing-pharmacy-service) mà màn hình này gom lại: `medicines` (thông tin), `medicine_ingredients` (hoạt chất), `medicine_prices` (lịch sử giá), `medicine_stocks` (tồn — chỉ đọc ở UC này).

## 2. Đi từng bước

### 2.1. Danh sách — `MedicinesPage`

[MedicinesPage.js:167-215](../../../fe/src/pages/Admin/MedicinesPage.js#L167-L215)
```js
const [lowStock, setLowStock] = useState(new URLSearchParams(window.location.search).get('stock') === 'low');
const list = useAsync(() => pharmacyApi.medicines({ keyword: search.trim() || undefined, categoryCode: categoryCode || undefined,
  active: active === '' ? undefined : active === 'true', lowStock, page, size: 15 }), [search, categoryCode, active, lowStock, page]);
const done = (text) => (saved) => { setDialog(null); setNotice({ … text: typeof text === 'function' ? text(saved) : text }); list.refresh(); };
```
- **4 bộ lọc**: ô tìm (mã, tên **hoặc hoạt chất**), nhóm thuốc, trạng thái kinh doanh, "Chỉ thuốc sắp hết".
- `lowStock` khởi tạo từ URL `?stock=low`: link "Xem kho →" trên Dashboard ([DashboardPage.js:32](../../../fe/src/pages/Admin/DashboardPage.js#L32)) mở thẳng danh sách thuốc sắp hết. (Đọc `window.location.search` **một lần** lúc mount, không đồng bộ ngược lên URL — khác với `useSearchParams` ở UC-12/13.)
- `active`: Select trả chuỗi `''` / `'true'` / `'false'` → đổi thành `undefined` / `true` / `false` trước khi gửi.
- `done` là **hàm trả về hàm**: `done((saved) => \`Đã lưu thuốc ${saved.name}.\`)` tạo ra `onSaved` dùng được dữ liệu backend trả về (tên, tồn mới) trong câu thông báo.
- Cột: tên + mã + nhóm + "kê đơn" + **chuỗi hoạt chất** (`ingredientText`, [dòng 15](../../../fe/src/pages/Admin/MedicinesPage.js#L15): `Amoxicillin 250 mg + Acid clavulanic 62.5 mg`); giá ("Chưa có giá" nếu không có dòng giá hiệu lực); tồn + ngưỡng; badge "Đang bán" / "Ngừng" + **"Sắp hết"** (`lowStock` backend tính: tồn ≤ ngưỡng).
- 5 nút mỗi dòng: Nhập kho, Điều chỉnh, Nhật ký (UC-P11), Bảng giá, Sửa (UC-P10).

### 2.2. Thêm / sửa thuốc — `MedicineDialog`

[MedicinesPage.js:18-87](../../../fe/src/pages/Admin/MedicinesPage.js#L18-L87)

**Hai phần state**: `form` (các ô đơn) và `ingredients` (mảng hoạt chất, mỗi dòng `{ ingredientName, strengthValue, strengthUnit }`).

**Danh sách hoạt chất động** [dòng 74-84](../../../fe/src/pages/Admin/MedicinesPage.js#L74-L84):
```js
const setIngredient = (index, key, value) => setIngredients(ingredients.map((row, position) => (position === index ? { ...row, [key]: value } : row)));
// thêm dòng:  setIngredients([...ingredients, { ingredientName: '', strengthValue: '', strengthUnit: '' }])
// bỏ dòng:    setIngredients(ingredients.filter((_, position) => position !== index))
```
Mẫu "mảng trong form" chuẩn của React: không sửa phần tử tại chỗ, luôn tạo mảng mới bằng `map` / `filter` / spread. `key={index}` dùng được ở đây vì các ô là input có state nằm trong mảng (không có state riêng trong component con).

**Kiểm tra** [dòng 32-42](../../../fe/src/pages/Admin/MedicinesPage.js#L32-L42): mã (khi tạo), tên, dạng bào chế, đơn vị bán nhỏ nhất, quy cách đóng gói bắt buộc; giá ≥ 0 và VAT 0–100 (khi tạo); **mỗi dòng hoạt chất phải có tên** (lỗi chung hiện trên danh sách hoạt chất — "xóa dòng trống").

**Body** [dòng 43-51](../../../fe/src/pages/Admin/MedicinesPage.js#L43-L51):
- `common`: phần dùng cho cả tạo và sửa (kể cả `ingredients` — backend **thay theo kiểu so sánh** với danh sách cũ).
- **Tạo** thêm: `code` viết hoa, `salePrice`, `vatRate` (% → tỷ lệ), `initialStock` → backend tạo luôn dòng giá đầu tiên và (nếu > 0) một giao dịch **nhập kho** đầu tiên trong nhật ký (để giữ bất biến tồn = tổng nhật ký).
- **Sửa** thêm: `active` (checkbox "Đang kinh doanh" = xóa mềm). **Không** có ô giá, ô tồn (câu nhắc [dòng 85](../../../fe/src/pages/Admin/MedicinesPage.js#L85)): giá đổi ở "Bảng giá", tồn đổi ở Nhập kho / Điều chỉnh để có lịch sử.
- Mặc định khi tạo: `requiresPrescription: true`, `minStockAlert: 10`, `vatPercent: 5`.
- Ô chọn nhóm: chỉ nhóm đang dùng (`c.active || c.code === form.categoryCode`), giống `ServiceDialog` (UC-P08). Mã thuốc khóa khi sửa.

### 2.3. Bảng giá thuốc — `PriceDialog`

[MedicinesPage.js:90-131](../../../fe/src/pages/Admin/MedicinesPage.js#L90-L131). Cấu trúc **giống UC-14** (đọc giải thích chi tiết ở đó): `Modal` tự viết (không `FormDialog`) để **giữ hộp thoại mở** sau khi đặt giá, bảng lịch sử tự làm mới; `toIsoOrNull` đổi ô `datetime-local` (giờ máy) sang ISO UTC, trống = áp dụng ngay; dòng giá có 3 trạng thái **Đang áp dụng** (`row.current`) / **Đã lên lịch** (chưa có `effectiveTo`, chưa tới giờ) / **Đã đóng**.

Điểm khác so với dịch vụ:
- Trường `salePrice` (dịch vụ là `price`).
- VAT mặc định lấy từ VAT hiện tại của thuốc, chưa có thì 5% ([dòng 92](../../../fe/src/pages/Admin/MedicinesPage.js#L92)).
- Ảnh hưởng nghiệp vụ (EX-20): hóa đơn thuốc nháp (UC-11) **làm mới giá theo bảng giá hiện hành lúc xác nhận thu**, còn hóa đơn dịch vụ thì chụp giá lúc chỉ định. Tức là đổi giá thuốc ảnh hưởng cả hóa đơn thuốc **chưa thu**.

## 3. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| Thiếu trường bắt buộc / dòng hoạt chất trống | FE | lỗi đỏ |
| Mã thuốc đã có | `PHARM_1414` (409) | lỗi trong hộp thoại |
| Giá mới có hiệu lực không sau giá đang mở | `BILL_1410` | lỗi đỏ trong `PriceDialog` |
| Thuốc chưa có giá (sau này thu tiền) | `PHARM_1412` | ở UC-11; danh mục hiện "Chưa có giá" |
| Chưa có nhóm thuốc | FE | nút "Thêm thuốc" bị khóa |

## 4. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `toIsoOrNull`, `vatPercent` | [13-14](../../../fe/src/pages/Admin/MedicinesPage.js#L13-L14) | Đổi giờ / VAT |
| `ingredientText` | [15](../../../fe/src/pages/Admin/MedicinesPage.js#L15) | Chuỗi hoạt chất để hiển thị |
| `MedicineDialog` | [18](../../../fe/src/pages/Admin/MedicinesPage.js#L18) | Thêm (kèm giá đầu, tồn đầu) / sửa + ngừng kinh doanh |
| `setIngredient` | [30](../../../fe/src/pages/Admin/MedicinesPage.js#L30) | Sửa một ô của một dòng hoạt chất |
| `PriceDialog` | [90](../../../fe/src/pages/Admin/MedicinesPage.js#L90) | Lịch sử giá + đặt giá mới |
| `MedicinesPage` / `done` | [167](../../../fe/src/pages/Admin/MedicinesPage.js#L167) / [178](../../../fe/src/pages/Admin/MedicinesPage.js#L178) | Danh sách, lọc, 5 hộp thoại |

## 5. Thử tận tay

1. `admin` → **Thuốc & kho** → gõ `amox` → tìm được theo tên hoặc hoạt chất.
2. **+ Thêm thuốc** → thêm 2 dòng hoạt chất, để trống tên dòng 2 → lỗi "Mỗi dòng hoạt chất cần có tên". Bấm × bỏ dòng 2 → lưu được. Tồn ban đầu 50 → mở **Nhật ký**: có dòng "Nhập kho +50".
3. **Bảng giá** → giá mới, hiệu lực sau 5 phút → dòng "Đã lên lịch"; đợi qua giờ, mở lại → "Đang áp dụng", dòng cũ "Đã đóng".
4. **Sửa** → bỏ tích "Đang kinh doanh" → lọc "Ngừng kinh doanh" thấy thuốc này; Bác sĩ kê đơn (UC-09) không còn chọn được.
5. Dashboard → "Xem kho →" → trang mở sẵn lọc "Chỉ thuốc sắp hết".

## 6. Tự kiểm tra

1. Vì sao `MedicineDialog` khi sửa không có ô giá và ô tồn kho?
2. Khi tạo thuốc có tồn ban đầu 50, nhật ký kho có gì? Vì sao cần như vậy?
3. Viết lại `setIngredient` bằng lời: nó tạo mảng mới thế nào?
4. `done` trả về một hàm. Lợi ích là gì so với truyền thẳng chuỗi?
5. Đổi giá thuốc có ảnh hưởng hóa đơn thuốc nháp đang chờ thu không? Còn hóa đơn dịch vụ?
