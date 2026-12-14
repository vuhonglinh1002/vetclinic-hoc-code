# UC-P08. Quản lý danh mục loài và dịch vụ khám (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P08](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Thêm, sửa, ngừng sử dụng (xóa mềm) **loài**, **nhóm dịch vụ** (chính sách thu trước + loại hàng đợi) và **từng dịch vụ**; gán danh sách chỉ số cho gói xét nghiệm. `BR-16`.
> Liên quan: [UC-14](../04_TRA_CUU_VA_QUAN_TRI/UC-14_CAP_NHAT_BANG_GIA_DICH_VU.md) (nút "Bảng giá" — `PriceDialog` cùng file), [UC-P09](UC-P09_CHI_SO_XET_NGHIEM_THAM_CHIEU.md) (chỉ số + khoảng tham chiếu), [UC-06](../02_KHAM_VA_CAN_LAM_SANG/UC-06_KHAM_LAM_SANG_CHI_DINH.md) (Bác sĩ chỉ định dịch vụ), [UC-10](../03_THANH_TOAN_VA_BAN_THUOC/UC-10_THU_TIEN_HOA_DON_DICH_VU.md) (thu trước / khi chốt ca).

## 1. Màn hình và file

| URL | File | Phần thuộc UC-P08 |
|---|---|---|
| `/admin/species` ([App.js:99](../../../fe/src/App.js#L99)) | [pages/Admin/SpeciesPage.js](../../../fe/src/pages/Admin/SpeciesPage.js) | `SpeciesDialog`, `SpeciesPage` |
| `/admin/services` ([App.js:97](../../../fe/src/App.js#L97)) | [pages/Admin/ServicesPage.js](../../../fe/src/pages/Admin/ServicesPage.js) | `ServiceDialog` (dòng 16-55), `CategoryDialog` (101-126), `CategoriesTab` (128-142), `ServicesPage` (144-177). `PriceDialog` (58-99) học ở UC-14 |
| `/admin/lab-config` tab "Chỉ số theo dịch vụ" ([App.js:98](../../../fe/src/App.js#L98)) | [pages/Admin/LabConfigPage.js](../../../fe/src/pages/Admin/LabConfigPage.js) | `ServiceMapping` (dòng 68-86) |

API (`catalogApi`, [endpoints.js:50-69](../../../fe/src/api/endpoints.js#L50-L69)):

| Hàm | HTTP |
|---|---|
| `species()` / `createSpecies(body)` / `updateSpecies(id, body)` | `GET|POST /api/v1/species`, `PUT /api/v1/species/{id}` |
| `serviceCategories(includeInactive)` / `createServiceCategory` / `updateServiceCategory` | `/api/v1/catalog/service-categories` |
| `services(includeInactive, categoryCode)` / `createService` / `updateService` | `/api/v1/catalog/services` |
| `serviceLabItems(serviceId)` / `setServiceLabItems(serviceId, ids)` | `GET|PUT /api/v1/clinical/services/{id}/lab-test-items` |

## 2. Ý nghĩa nghiệp vụ của "nhóm dịch vụ" (đọc kỹ trước khi đọc code)

Nhóm (`service_categories`) có 2 cấu hình quyết định **luồng tiền và hàng đợi** của mọi dịch vụ trong nhóm:

| Cột | Giá trị | Hệ quả |
|---|---|---|
| `queue_type` | `DOCTOR` / `LABORATORY` / `IMAGING` / rỗng | dịch vụ vào hàng đợi nào sau khi thu tiền; **rỗng = làm ngay tại phòng Bác sĩ** (tiêm, tẩy giun…) |
| `requires_prepayment` | true / false | true: phải nộp tiền xong mới có phiếu (phí khám, XN, CĐHA); false: thu khi chốt ca |

Đây là chỗ FE hiển thị "Thu trước" / "Khi chốt ca" ở cả hai tab. Đổi cấu hình chỉ áp dụng cho **các lần chỉ định / thu tiền / phát phiếu tiếp theo** (câu ở [ServicesPage.js:124](../../../fe/src/pages/Admin/ServicesPage.js#L124)).

## 3. Đi từng bước

### 3.1. Loài — `SpeciesPage` + `SpeciesDialog`

[SpeciesPage.js:9-46](../../../fe/src/pages/Admin/SpeciesPage.js#L9-L46)
- `setDialog({})` = thêm (object rỗng → `species` undefined); `setDialog({ species: row })` = sửa. `editing = Boolean(species)`.
- Mã loài **viết hoa** trước khi gửi: `form.code.trim().toUpperCase()` ([dòng 20](../../../fe/src/pages/Admin/SpeciesPage.js#L20)) — người dùng gõ `rabbit` vẫn lưu `RABBIT`.
- Câu ở `PageHead`: loài quyết định **khoảng tham chiếu xét nghiệm** → thêm loài mới xong phải sang "Xét nghiệm & tham chiếu" (UC-P09) nhập khoảng cho loài đó.

> **Khoảng trống so với đặc tả:** backend `SpeciesRequest` có trường `active` (ngừng sử dụng), nhưng FE **không có ô "Đang sử dụng"** và không gửi `active` → giao diện hiện **chưa ngừng được loài**. Muốn bổ sung: làm giống `CategoryDialog` (checkbox `active` khi sửa) và gửi `active` trong `body`.

### 3.2. Nhóm dịch vụ — `CategoriesTab` + `CategoryDialog`

[ServicesPage.js:101-142](../../../fe/src/pages/Admin/ServicesPage.js#L101-L142)
```js
const body = { code: (editing ? category.code : form.code).trim().toUpperCase(), name, queueType: form.queueType,
               requiresPrepayment: form.requiresPrepayment, displayOrder: Number(form.displayOrder) || 0, active: form.active };
```
- Mã nhóm **không đổi được** khi sửa (ô `disabled`; body lấy `category.code` cũ).
- Ô "Hàng đợi": option rỗng "Làm tại phòng (không xếp hàng)" + 3 loại từ `QUEUE_LABEL` ([dòng 10](../../../fe/src/pages/Admin/ServicesPage.js#L10)).
- `active` (checkbox "Đang sử dụng") chỉ hiện khi sửa → đây là **xóa mềm** nhóm.
- Lưu xong: `onChanged` = `categories.refresh()` **và** `list.refresh()` ([dòng 157](../../../fe/src/pages/Admin/ServicesPage.js#L157)) — vì bảng dịch vụ cũng hiện cột "Thu tiền" lấy từ nhóm.
- Ở `CategoriesTab`, `onSaved` tự `setDialog(null)` rồi `FormDialog` lại gọi `onClose` → gọi hai lần `setDialog(null)`, vô hại.

### 3.3. Dịch vụ — `ServicesPage` + `ServiceDialog`

**Trang** [ServicesPage.js:144-177](../../../fe/src/pages/Admin/ServicesPage.js#L144-L177):
```js
const [inactive, setInactive] = useState(true);       // mặc định hiện cả dịch vụ đã ngừng (Admin cần thấy hết)
const list = useAsync(() => catalogApi.services(inactive, categoryCode), [inactive, categoryCode]);
const categories = useAsync(() => catalogApi.serviceCategories(true), []);
```
- Hai tab "Dịch vụ" / "Nhóm dịch vụ" dùng chung `categories` (nạp một lần ở trang cha, truyền xuống).
- Nút "+ Thêm dịch vụ" `disabled` khi chưa có nhóm nào (dịch vụ bắt buộc thuộc một nhóm).
- Cột "Đơn giá": `price == null` → badge đỏ **"Chưa có giá"** (dịch vụ chưa có dòng `service_prices` đang hiệu lực → Bác sĩ chỉ định sẽ bị lỗi). VAT hiện `vatPercent(rate)` = `Math.round(rate × 100)` (backend lưu 0.08, FE hiện 8%).

**Hộp thoại** [ServicesPage.js:16-55](../../../fe/src/pages/Admin/ServicesPage.js#L16-L55):
- Khi **tạo**: nhập mã, nhóm, tên, đơn vị, thời gian dự kiến, dặn dò, **đơn giá + VAT %** (giá đầu tiên tạo luôn dòng `service_prices` đầu tiên).
  ```js
  catalogApi.createService({ code: form.code.trim().toUpperCase(), categoryCode, ...info, price: Number(form.price), vatRate: Number(form.vatPercent) / 100 })
  ```
  VAT nhập dạng phần trăm (8) → gửi tỷ lệ (0.08).
- Khi **sửa**: mã và nhóm **khóa** (đổi nhóm = đổi hàng đợi / chính sách thu của dịch vụ đang có chỉ định → không cho); **không có ô giá** (đổi giá phải qua "Bảng giá" để giữ lịch sử, UC-14); có checkbox **"Đang cung cấp"** = xóa mềm. Câu nhắc [dòng 53](../../../fe/src/pages/Admin/ServicesPage.js#L53): dịch vụ đã phát sinh giao dịch chỉ ngừng, không xóa.
- `firstCategory` [dòng 18](../../../fe/src/pages/Admin/ServicesPage.js#L18): mặc định chọn nhóm **đang dùng** đầu tiên. Ô chọn nhóm chỉ liệt kê nhóm đang dùng (`c.active || c.code === form.categoryCode` — giữ nhóm hiện tại dù đã ngừng, để ô không bị trống).
- `info` [dòng 31](../../../fe/src/pages/Admin/ServicesPage.js#L31): phần chung của tạo và sửa; `estimatedMinutes` rỗng → `null`.

### 3.4. Gán chỉ số cho gói xét nghiệm — `ServiceMapping`

[LabConfigPage.js:68-86](../../../fe/src/pages/Admin/LabConfigPage.js#L68-L86)
```js
const labServices = (services.data || []).filter((service) => service.category === 'LABORATORY');
const mapping = useAsync(() => catalogApi.serviceLabItems(serviceId), [serviceId], { skip: !serviceId });
const [selected, setSelected] = useState([]);
useEffect(() => { if (mapping.data) setSelected(mapping.data.map((item) => item.id)); }, [mapping.data]);
```
1. Chỉ liệt kê dịch vụ thuộc nhóm mã `LABORATORY`.
2. `skip: !serviceId`: chưa chọn dịch vụ thì không gọi API.
3. Tải xong danh sách đang gán → **chép vào state `selected`** (state "nháp" để tích / bỏ tích trước khi Lưu). Effect phụ thuộc `mapping.data` nên đổi dịch vụ → nạp lại nháp.
4. `toggle` dùng `sameId` (id chỉ số là số `SMALLINT`, có thể so với chuỗi).
5. Lưu: `setServiceLabItems(serviceId, selected)` (PUT **thay cả danh sách**). Thông báo khác nhau khi danh sách rỗng: **"dịch vụ gồm tất cả chỉ số"** — quy tắc backend: gói không gán chỉ số nào = gồm mọi chỉ số (subtitle của Panel cũng nói rõ). Lưu xong `mapping.refresh()`.
6. Ý nghĩa: KTV XN (UC-07) phải nhập **đủ** các chỉ số của gói; gán đúng gói giúp biểu mẫu nhập gọn.

## 4. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| Mã loài / nhóm / dịch vụ đã tồn tại | `CLIN_1327` (409) | lỗi trong hộp thoại |
| Thiếu mã / tên / đơn vị; giá âm; VAT ngoài 0–100 | FE | lỗi đỏ dưới ô |
| Dịch vụ chưa có giá | — | badge "Chưa có giá" ở danh sách; Bác sĩ chỉ định sẽ lỗi |
| Chưa có nhóm nào | FE | nút "Thêm dịch vụ" bị khóa |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `SpeciesDialog` | [SpeciesPage.js:9](../../../fe/src/pages/Admin/SpeciesPage.js#L9) | Thêm / sửa loài |
| `QUEUE_LABEL` | [ServicesPage.js:10](../../../fe/src/pages/Admin/ServicesPage.js#L10) | Nhãn 3 loại hàng đợi |
| `vatPercent` | [ServicesPage.js:14](../../../fe/src/pages/Admin/ServicesPage.js#L14) | 0.08 → 8 |
| `ServiceDialog` | [ServicesPage.js:16](../../../fe/src/pages/Admin/ServicesPage.js#L16) | Thêm (kèm giá đầu) / sửa thông tin + ngừng |
| `CategoryDialog` | [ServicesPage.js:101](../../../fe/src/pages/Admin/ServicesPage.js#L101) | Nhóm: hàng đợi + thu trước + ngừng |
| `CategoriesTab` | [ServicesPage.js:128](../../../fe/src/pages/Admin/ServicesPage.js#L128) | Bảng nhóm |
| `ServicesPage` | [ServicesPage.js:144](../../../fe/src/pages/Admin/ServicesPage.js#L144) | Hai tab + lọc |
| `ServiceMapping` | [LabConfigPage.js:68](../../../fe/src/pages/Admin/LabConfigPage.js#L68) | Gán chỉ số cho gói XN |

## 6. Thử tận tay

1. `admin` → **Dịch vụ** → tab **Nhóm dịch vụ**: xem nhóm Khám (hàng đợi Bác sĩ, Thu trước), Xét nghiệm, CĐHA, nhóm làm tại phòng (Khi chốt ca).
2. **+ Thêm dịch vụ** "Cạo vôi răng" vào nhóm làm tại phòng, giá 300000, VAT 8 → danh sách hiện "300.000 ₫ · VAT 8%".
3. Sửa dịch vụ đó → bỏ tích "Đang cung cấp" → bỏ tích "Hiện cả dịch vụ đã ngừng" → dịch vụ biến mất. Bác sĩ (UC-06) không còn thấy để chỉ định.
4. **Xét nghiệm & tham chiếu** → tab **Chỉ số theo dịch vụ** → chọn gói công thức máu → bỏ tích bớt chỉ số → Lưu → KTV XN chỉ phải nhập các chỉ số còn lại.
5. **Loài thú cưng** → thêm `rabbit` / "Thỏ" → lưu thành `RABBIT`. Mở form thêm thú cưng (UC-P06): có "Thỏ".

## 7. Tự kiểm tra

1. Hai cột `queue_type` và `requires_prepayment` của nhóm ảnh hưởng tới những UC nào?
2. Vì sao khi sửa dịch vụ không có ô đơn giá?
3. Vì sao không đổi được nhóm của dịch vụ sau khi tạo?
4. Trong `ServiceMapping`, vì sao cần state `selected` riêng mà không sửa thẳng `mapping.data`?
5. Lưu gói XN với danh sách rỗng nghĩa là gì?
6. FE hiện thiếu gì để "ngừng sử dụng loài"? Sửa thế nào?
