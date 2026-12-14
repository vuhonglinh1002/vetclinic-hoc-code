# UC-P09. Quản lý chỉ số xét nghiệm và khoảng tham chiếu (Quản trị viên)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P09](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Danh mục chỉ số (mã, tên, đơn vị) + khoảng tham chiếu **min / max theo từng loài**, làm căn cứ tự đánh giá kết quả (`LOW` / `NORMAL` / `HIGH`). `BR-12`.
> Liên quan: [UC-07](../02_KHAM_VA_CAN_LAM_SANG/UC-07_XET_NGHIEM.md) (KTV nhập kết quả), [UC-12](../04_TRA_CUU_VA_QUAN_TRI/UC-12_XEM_LICH_SU_BENH_AN_CHU_NUOI.md) (`LabResultsTable` tô màu Thấp / Cao), [UC-P08](UC-P08_DANH_MUC_LOAI_VA_DICH_VU.md) (loài + gán chỉ số cho gói).

## 1. Màn hình và file

- URL `/admin/lab-config` ([App.js:98](../../../fe/src/App.js#L98)), file **[pages/Admin/LabConfigPage.js](../../../fe/src/pages/Admin/LabConfigPage.js)**, tab **"Chỉ số & khoảng tham chiếu"**: `ItemDialog` (dòng 11-50), `Items` (52-66), `LabConfigPage` (88-97). Tab thứ hai (`ServiceMapping`) học ở UC-P08.

API (`catalogApi`, [endpoints.js:63-66](../../../fe/src/api/endpoints.js#L63-L66), `CLIN = /api/v1/clinical`):

| Hàm | HTTP | Ghi chú |
|---|---|---|
| `labItems()` | `GET /clinical/lab-test-items` | mỗi chỉ số kèm mảng `ranges: [{ speciesId, minValue, maxValue }]` |
| `createLabItem(body)` | `POST /clinical/lab-test-items` | tạo chỉ số **và** các khoảng trong một request |
| `updateLabItem(id, body)` | `PUT /clinical/lab-test-items/{id}` | tên, đơn vị, mô tả |
| `saveRange(itemId, speciesId, body)` | `PUT /clinical/lab-test-items/{itemId}/ranges/{speciesId}` | tạo hoặc thay khoảng của **một** loài |
| `species()` | `GET /api/v1/species` | cột / ô nhập theo loài |

## 2. Sơ đồ tuần tự (sửa một chỉ số)

```mermaid
sequenceDiagram
  actor AD as Admin
  participant LP as LabConfigPage
  participant ID as ItemDialog
  participant GW as Gateway → clinical-service
  LP->>GW: GET /clinical/lab-test-items + GET /species (song song)
  GW-->>LP: bảng: mỗi chỉ số một dòng, mỗi loài một cột "Tham chiếu …"
  AD->>LP: "Sửa" dòng WBC
  LP->>ID: item=WBC, species=[Chó, Mèo, …]
  AD->>ID: sửa đơn vị, nhập Mèo 5.5 – 19.5 → "Lưu thay đổi"
  ID->>ID: kiểm tra: loài nào đã nhập thì phải đủ 2 đầu và min < max
  ID->>GW: PUT /lab-test-items/{id} {name, unit, description}
  loop từng loài có nhập khoảng
    ID->>GW: PUT /lab-test-items/{id}/ranges/{speciesId} {minValue, maxValue}
  end
  GW-->>ID: OK → onSaved → thông báo + items.refresh()
```

## 3. Đi từng bước

### 3.1. Trang — `LabConfigPage`

[LabConfigPage.js:88-97](../../../fe/src/pages/Admin/LabConfigPage.js#L88-L97)
```js
<AsyncView state={items}>{(itemList) => <AsyncView state={species}>{(speciesList) => (tab === 'items' ? <Items … /> : <ServiceMapping … />)}</AsyncView>}</AsyncView>
```
Hai `AsyncView` **lồng nhau**: chỉ vẽ bảng khi **cả** chỉ số **và** loài đã tải xong (bảng cần danh sách loài để dựng cột). Hai request vẫn chạy song song (hai `useAsync` khai báo ngang hàng), chỉ phần hiển thị chờ nhau.

### 3.2. Bảng — `Items`

[LabConfigPage.js:52-66](../../../fe/src/pages/Admin/LabConfigPage.js#L52-L66)
```js
columns={[
  { title: 'Chỉ số', … },
  ...species.map((s) => ({ title: `Tham chiếu ${s.name}`, render: (row) => { const r = row.ranges.find((x) => sameId(x.speciesId, s.id)); return r ? `${min} – ${max}` : 'Chưa có'; } })),
  { title: '', … Sửa },
]}
```
**Cột động**: số cột = số loài. Thêm loài "Thỏ" ở UC-P08 → bảng tự có cột "Tham chiếu Thỏ" (toàn "Chưa có"). Đây là ví dụ hay về việc dựng `columns` bằng `map` + spread.

### 3.3. Hộp thoại — `ItemDialog`

[LabConfigPage.js:11-50](../../../fe/src/pages/Admin/LabConfigPage.js#L11-L50)

**State khoảng tham chiếu** [dòng 14](../../../fe/src/pages/Admin/LabConfigPage.js#L14):
```js
const [ranges, setRanges] = useState(() => Object.fromEntries(species.map((s) => {
  const r = item?.ranges?.find((x) => sameId(x.speciesId, s.id));
  return [s.id, { min: r?.minValue ?? '', max: r?.maxValue ?? '' }];
})));
```
- Dạng object `{ [speciesId]: { min, max } }` — mỗi loài một cặp ô. Khởi tạo bằng **hàm** (`useState(() => …)`) để chỉ tính một lần.
- Chưa có khoảng → `''` (ô trống).
- Cập nhật một ô [dòng 46-47](../../../fe/src/pages/Admin/LabConfigPage.js#L46-L47): `setRanges({ ...ranges, [s.id]: { ...ranges[s.id], min: value } })` — sao chép **hai tầng** (object ngoài và cặp của loài đó) để React nhận thay đổi.

**Kiểm tra** [dòng 18-26](../../../fe/src/pages/Admin/LabConfigPage.js#L18-L26):
```js
const filled = species.filter((s) => ranges[s.id].min !== '' || ranges[s.id].max !== '');
const bad = filled.find((s) => ranges[s.id].min === '' || ranges[s.id].max === '' || Number(min) >= Number(max));
if (bad) found.ranges = `Khoảng tham chiếu của loài ${bad.name} cần có cả hai đầu và giá trị nhỏ nhất phải bé hơn lớn nhất.`;
```
- `filled`: loài **có nhập ít nhất một ô**. Loài để trống cả hai = "chưa có khoảng" → hợp lệ.
- `bad`: loài nhập thiếu một đầu hoặc min ≥ max. Câu lỗi nêu **tên loài** cụ thể; nó được ném ra làm thông báo chung của `FormDialog` (vì lỗi này không gắn với một ô cụ thể).

**Gửi** [dòng 27-35](../../../fe/src/pages/Admin/LabConfigPage.js#L27-L35):
- **Tạo**: MỘT request `createLabItem({ code (viết hoa), name, unit, description, ranges: filled.map(…) })`.
- **Sửa**: `updateLabItem` rồi **vòng `for…of` tuần tự** `saveRange` cho từng loài đã nhập. Dùng `for…of` + `await` (không `Promise.all`) để gửi lần lượt; lỗi ở loài nào thì dừng ở đó và hộp thoại giữ mở. Những request trước đó đã lưu (không có giao dịch chung giữa các request).
- Câu chú thích [dòng 44](../../../fe/src/pages/Admin/LabConfigPage.js#L44): **"Kết quả đã nhập trước đây giữ nguyên khoảng tham chiếu lúc đó"** — đổi khoảng không làm thay đổi đánh giá của kết quả cũ.

> **Giới hạn cần biết:** xóa trắng cả hai ô của một loài khi **sửa** không xóa khoảng đã có (loài đó không nằm trong `filled` nên không gửi gì, và không có API xóa khoảng). Muốn "bỏ" khoảng thì hiện chỉ sửa được sang giá trị khác.

- Mã chỉ số khóa khi sửa (kết quả cũ tham chiếu tới chỉ số); câu ở `PageHead`: chỉ số đã có kết quả không xóa được.

### 3.4. Khoảng tham chiếu được dùng ở đâu
- KTV nhập kết quả (UC-07): backend chụp khoảng của **loài của thú cưng** vào chính dòng kết quả (`lab_test_results.min_value_snapshot`, `max_value_snapshot`, cả hai `NOT NULL`). Vì vậy loài nào chưa có khoảng cho một chỉ số thì nên nhập khoảng trước khi làm xét nghiệm cho loài đó.
- Khi hiển thị (UC-07, UC-12, UC-13), `LabEvaluation` được **tính lúc trả về** (không lưu): giá trị < min → `LOW`, > max → `HIGH`, còn lại `NORMAL`; FE tô màu theo nhãn này.

## 4. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| Thiếu mã / tên / đơn vị | FE | lỗi đỏ dưới ô |
| Khoảng thiếu một đầu / min ≥ max | FE | thông báo chung nêu tên loài |
| Mã chỉ số đã tồn tại | `CLIN_1327` (409) | lỗi trong hộp thoại |
| Backend từ chối khoảng (`minValue`/`maxValue` không hợp lệ) | `SYS_1001` | lỗi trong hộp thoại |

## 5. Bảng hàm

| Tên | Dòng | Làm gì |
|---|---|---|
| `ItemDialog` | [11](../../../fe/src/pages/Admin/LabConfigPage.js#L11) | Thêm / sửa chỉ số + khoảng từng loài |
| `filled` / `bad` | [22-23](../../../fe/src/pages/Admin/LabConfigPage.js#L22-L23) | Kiểm tra khoảng |
| `Items` | [52](../../../fe/src/pages/Admin/LabConfigPage.js#L52) | Bảng với cột động theo loài |
| `LabConfigPage` | [88](../../../fe/src/pages/Admin/LabConfigPage.js#L88) | Hai tab, hai `AsyncView` lồng |

## 6. Thử tận tay

1. `admin` → **Xét nghiệm & tham chiếu** → bảng có cột "Tham chiếu Chó", "Tham chiếu Mèo".
2. **+ Thêm chỉ số** `glu` / "Glucose" / `mmol/L`, Chó 3.3 – 6.7, để trống Mèo → lưu thành `GLU`, cột Mèo "Chưa có".
3. Sửa GLU, Mèo chỉ nhập min → thông báo "Khoảng tham chiếu của loài Mèo cần có cả hai đầu…".
4. Nhập Mèo 7 – 5 → cùng lỗi (min ≥ max).
5. Gắn GLU vào một gói XN (UC-P08), làm một ca XN (UC-07) cho chó với giá trị 8 → kết quả hiện "Cao".

## 7. Tự kiểm tra

1. Vì sao bảng có số cột thay đổi được? Đoạn code nào làm việc đó?
2. Vì sao `ranges` dùng object theo `speciesId` mà không dùng mảng?
3. Khi sửa, vì sao gửi `saveRange` tuần tự bằng `for…of`? Nếu loài thứ hai lỗi thì loài thứ nhất đã lưu chưa?
4. Đổi khoảng tham chiếu có làm thay đổi đánh giá của kết quả XN cũ không?
5. Hai `AsyncView` lồng nhau có làm hai request chạy nối tiếp không?
