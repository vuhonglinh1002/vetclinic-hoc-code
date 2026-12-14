# UC-P06. Quản lý hồ sơ thú cưng (Chủ thú cưng, Lễ tân)

> Đặc tả gốc: [DAC_TA_USE_CASE_PHU_TRO.md – UC-P06](../../../docs/DAC_TA_USE_CASE_PHU_TRO.md) · Tạo, xem, sửa, **xóa mềm** hồ sơ thú cưng (tên, loài, giống, giới tính, ngày sinh, màu lông, triệt sản, vi mạch, đặc điểm nhận dạng, dị ứng). Một chủ có nhiều thú cưng; đổi tên thú cưng thì đồng bộ snapshot sang lịch hẹn và báo cáo. `NFR-02`.
> Liên quan: [UC-P05](UC-P05_HO_SO_KHACH_HANG.md) (Lễ tân thêm thú cưng từ hồ sơ chủ), [UC-01](../01_DAT_LICH_VA_TIEP_DON/UC-01_DAT_LICH_TRUC_TUYEN.md) (`/portal/booking?petId=`), [UC-12](../04_TRA_CUU_VA_QUAN_TRI/UC-12_XEM_LICH_SU_BENH_AN_CHU_NUOI.md), [UC-13](../04_TRA_CUU_VA_QUAN_TRI/UC-13_TRA_CUU_BENH_AN_NHAN_VIEN.md).

## 1. Màn hình và file

| Vai trò | URL | File |
|---|---|---|
| Chủ nuôi | `/portal/pets` ([App.js:60](../../../fe/src/App.js#L60)) | [pages/Customer/PetsPage.js](../../../fe/src/pages/Customer/PetsPage.js) — lưới thẻ, tìm, Thêm / Sửa / Xóa / Đặt lịch |
| Chủ nuôi | `/portal/pets/:petId` ([App.js:61](../../../fe/src/App.js#L61)) | [pages/Customer/PetDetailPage.js](../../../fe/src/pages/Customer/PetDetailPage.js) — thông tin chung + các đợt khám |
| Lễ tân | `/reception/pets` ([App.js:75](../../../fe/src/App.js#L75)) | [pages/Reception/PetsPage.js](../../../fe/src/pages/Reception/PetsPage.js) — bảng, tìm theo tên / mã / vi mạch / **SĐT chủ** |
| Lễ tân | `/reception/customers/:id` | [CustomerDetailPage.js](../../../fe/src/pages/Reception/CustomerDetailPage.js) — **nơi duy nhất Lễ tân thêm thú cưng** |
| Dùng chung | — | [components/shared/PetFormDialog.js](../../../fe/src/components/shared/PetFormDialog.js) — form thêm / sửa |

API ([endpoints.js:71-79](../../../fe/src/api/endpoints.js#L71-L79), clinical-service):

| Hàm | HTTP | Ghi chú |
|---|---|---|
| `petsApi.list(query)` | `GET /api/v1/pets` | `keyword` (tên, mã PET-…, vi mạch), `ownerPhone` (khớp đúng SĐT snapshot), `ownerId`; chủ nuôi bị **ép** chỉ thấy thú cưng của mình |
| `petsApi.get(id)` | `GET /api/v1/pets/{id}` | chủ nuôi xem thú cưng người khác → `APPT_1201` (404) |
| `petsApi.create(body)` | `POST /api/v1/pets` | chủ nuôi: chủ lấy từ token; Lễ tân: **bắt buộc** `ownerId` |
| `petsApi.update(id, body)` | `PUT /api/v1/pets/{id}` | không đổi được loài |
| `petsApi.remove(id)` | `DELETE /api/v1/pets/{id}` | **xóa mềm** (`deleted_at`), chặn khi có đợt khám đang mở (`CLIN_1306`) |
| `petsApi.visits(id)` | `GET /api/v1/pets/{id}/visits` | các đợt khám (trang chi tiết) |
| `catalogApi.species()` | `GET /api/v1/species` | danh sách loài cho ô chọn |

## 2. Sơ đồ tuần tự (chủ nuôi thêm rồi đổi tên thú cưng)

```mermaid
sequenceDiagram
  actor CN as Chủ nuôi
  participant PP as Customer/PetsPage
  participant PF as PetFormDialog
  participant GW as Gateway → clinical-service
  participant AP as appointment-service
  CN->>PP: "+ Thêm thú cưng"
  PP->>PF: editing = 'new'
  PF->>GW: GET /api/v1/species
  CN->>PF: nhập tên, chọn loài, … → "Thêm thú cưng"
  PF->>GW: POST /api/v1/pets {name, speciesId, …} (không có ownerId)
  Note over GW: ownerId = người đăng nhập; sinh petCode PET-…; vi mạch phải duy nhất (CLIN_1327)
  GW-->>PF: PetResponse → onSaved → thông báo + pets.refresh()
  CN->>PP: "Sửa" → đổi tên "Lu" → "Lu Lu"
  PF->>GW: PUT /api/v1/pets/{id} {...}
  Note over GW: tên đổi → PetUpdatedEvent (outbox, cùng giao dịch)
  GW-->>AP: (bất đồng bộ) pet.updated → cập nhật pet_name_snapshot trên lịch hẹn
```

## 3. Đi từng bước

### 3.1. `PetFormDialog` — một form, hai chế độ

[PetFormDialog.js:9-61](../../../fe/src/components/shared/PetFormDialog.js#L9-L61)

**Giá trị ban đầu** [dòng 9, 17](../../../fe/src/components/shared/PetFormDialog.js#L17):
```js
const empty = { name: '', speciesId: '', breed: '', gender: 'UNKNOWN', dateOfBirth: '', color: '', weight: '', neutered: false, microchipNumber: '', … };
const [form, setForm] = useState(pet ? { ...empty, ...Object.fromEntries(Object.keys(empty).map((key) => [key, pet[key] ?? empty[key]])), weight: pet.weight ?? '' } : empty);
```
- Khi sửa: chỉ lấy **đúng các khóa có trong `empty`** từ `pet` (bỏ các trường như `petCode`, `ownerName`). `pet[key] ?? empty[key]`: trường backend trả `null` → về `''` (ô input React không nhận `null`, sẽ báo "chuyển từ uncontrolled sang controlled").
- `set(key)` [dòng 19](../../../fe/src/components/shared/PetFormDialog.js#L19): ô checkbox lấy `checked`, ô khác lấy `value`. Một hàm cho mọi ô.

**Kiểm tra** [dòng 22-27](../../../fe/src/components/shared/PetFormDialog.js#L22-L27): tên bắt buộc; loài bắt buộc **chỉ khi tạo**; cân nặng nếu nhập phải > 0.

**Body** [dòng 28-33](../../../fe/src/components/shared/PetFormDialog.js#L28-L33) — chú ý quy ước **null vs chuỗi rỗng**:
```js
microchipNumber: pet ? form.microchipNumber.trim() : blankToNull(form.microchipNumber),
allergies:       pet ? form.allergies.trim()       : blankToNull(form.allergies),
```
Backend ở API sửa hiểu: trường **`null` = giữ nguyên**, chuỗi **`""` = xóa**. Vì vậy:
- Khi **sửa**: gửi chuỗi (kể cả rỗng) để người dùng xóa được số vi mạch / dị ứng.
- Khi **tạo**: rỗng → `null` (không có).

`toNumber(weight)`: ô trống → `null`, có số → `Number`. `neutered: Boolean(...)` (Jackson 3 cần kiểu rõ ràng).

> **Lưu ý (lỗ hổng FE đã kiểm chứng):** `CreatePetRequest` / `UpdatePetRequest` của backend **không có trường `weight`**, và bảng `pets` không lưu cân nặng. Cân nặng trả về là `weight_at_visit` của **đợt khám gần nhất** (`withLatestWeight`), `null` nếu chưa từng cân. Vì vậy số nhập ở ô "Cân nặng (kg)" bị backend **bỏ qua âm thầm** (Jackson bỏ qua trường lạ). Nên ẩn ô này, hoặc đổi thành chỉ đọc với chú thích "cân tại lần khám gần nhất".

**Gửi** [dòng 34-40](../../../fe/src/components/shared/PetFormDialog.js#L34-L40):
```js
const saved = pet ? await petsApi.update(pet.id, body)
                  : await petsApi.create({ ...body, speciesId: form.speciesId, ...(ownerId ? { ownerId } : {}) });
```
- `speciesId` chỉ gửi khi tạo (`UpdatePetRequest` của backend không có trường loài, nên có gửi cũng bị bỏ qua; ô chọn bị `disabled` + gợi ý "Không đổi được loài sau khi tạo hồ sơ." [dòng 46-47](../../../fe/src/components/shared/PetFormDialog.js#L46-L47)). Lý do nghiệp vụ: khoảng tham chiếu xét nghiệm tính theo loài (UC-07, UC-P09); đổi loài sẽ làm kết quả cũ bị đánh giá sai.
- `...(ownerId ? { ownerId } : {})`: chỉ thêm khóa `ownerId` khi có. Chủ nuôi không truyền → backend lấy từ token. Lễ tân thiếu `ownerId` → `SYS_1001` "Lễ tân phải chọn chủ thú cưng (ownerId)".
- `catch`: `mapFieldErrors` + ném tiếp (mẫu chung, xem UC-P05).

**Các ô đáng chú ý**:
- Ngày sinh `max={hôm nay}` [dòng 51](../../../fe/src/components/shared/PetFormDialog.js#L51): không chọn được ngày tương lai.
- Vi mạch: gợi ý "mỗi số chỉ gắn cho một thú cưng" (backend kiểm tra duy nhất → `CLIN_1327`).
- Dị ứng: gợi ý "Bác sĩ sẽ thấy cảnh báo này khi kê đơn" (UC-09 hiện cảnh báo dị ứng ở tab đơn thuốc).
- Danh sách loài từ `catalogApi.species()`; đang tải thì option đầu ghi "Đang tải…".

### 3.2. Chủ nuôi — `PetsPage` (lưới thẻ)

[Customer/PetsPage.js:13-49](../../../fe/src/pages/Customer/PetsPage.js#L13-L49)
- `editing`: `null` | `'new'` | object thú cưng ([dòng 16](../../../fe/src/pages/Customer/PetsPage.js#L16)) — một state cho cả hai chế độ form; `pet={editing === 'new' ? null : editing}`.
- `petsApi.list({ keyword: search, page, size: 12 })`: **không gửi `ownerId`**, backend tự lọc theo token.
- Mỗi thẻ: `PetAvatar`, tên (link chi tiết), loài · giống · giới tính, tuổi (`formatAge`) · mã. Nút: Hồ sơ, Sửa, Xóa, **Đặt lịch** → `/portal/booking?petId=…` (trang đặt lịch chọn sẵn bé này).
- **Xóa** [dòng 46](../../../fe/src/pages/Customer/PetsPage.js#L46): `ConfirmDialog danger`, câu giải thích rõ: hồ sơ bị **ẩn**, không đặt lịch được nữa, **bệnh án cũ vẫn lưu**; không xóa được khi đang có đợt khám chưa kết thúc. `onConfirm` ném lỗi → `ConfirmDialog` giữ mở và hiện `CLIN_1306`.

### 3.3. Chủ nuôi — `PetDetailPage`

[Customer/PetDetailPage.js:12-48](../../../fe/src/pages/Customer/PetDetailPage.js#L12-L48)
- Hai request: `petsApi.get(petId)` và `petsApi.visits(petId)`.
- `Facts` hiển thị đủ các trường; trường rỗng thì `Facts` tự bỏ / hiện "—".
- Cân nặng `formatNumber(weight, 2)` — backend trả `weight_at_visit` của **đợt khám gần nhất** (`withLatestWeight`); chưa khám lần nào thì trống, kể cả khi đã nhập ở form (xem lưu ý ở 3.1).
- Bảng "Các đợt khám": mã, giờ tiếp nhận, lý do, trạng thái; chi tiết kết quả nằm ở "Xem lịch sử khám" → `/portal/medical-history?petId=…` (UC-12).
- Sửa xong → `pet.refresh()`. **Xóa xong → `navigate('/portal/pets')`** [dòng 44](../../../fe/src/pages/Customer/PetDetailPage.js#L44) (ở lại trang thì `get` sẽ 404 vì hồ sơ đã ẩn).

### 3.4. Lễ tân — `PetsPage` (bảng, tìm theo SĐT chủ)

[Reception/PetsPage.js:12-44](../../../fe/src/pages/Reception/PetsPage.js#L12-L44)
```js
const term = search.trim();
const byPhone = /^0\d{9}$/.test(term);
const list = useAsync(() => petsApi.list({ keyword: byPhone ? undefined : term || undefined, ownerPhone: byPhone ? term : undefined, page, size: 15 }), [term, page]);
```
- **Một ô tìm, hai kiểu**: chuỗi đúng dạng SĐT (10 số, bắt đầu 0) → gửi `ownerPhone` (backend so **khớp đúng** với cột snapshot SĐT chủ trên bảng `pets`, không gọi auth-service: NFR-10); chuỗi khác → `keyword`.
- Cột "Chủ nuôi" link sang hồ sơ khách (UC-P05); cột "Lưu ý" in đậm **Dị ứng** — Lễ tân thấy ngay khi tiếp đón.
- Không có nút "Thêm" (câu ở `PageHead`: "Thêm thú cưng mới từ hồ sơ của chủ nuôi để gắn đúng người") — tránh tạo thú cưng mà không biết chủ là ai.
- Sửa / Xóa / Bệnh án giống phía chủ nuôi.

### 3.5. Đồng bộ snapshot (backend, để hiểu FE thấy gì)
Khi **tên** thú cưng hoặc **chủ** đổi, clinical ghi `PetUpdatedEvent` vào outbox cùng giao dịch → appointment-service cập nhật `pet_name_snapshot`, reporting cập nhật dữ liệu báo cáo. Hệ quả trên FE: lịch hẹn của chủ nuôi (UC-P03) hiện tên mới sau tối đa ~1 giây, không cần FE gọi thêm gì. Đổi các trường khác (giống, màu lông…) không phát sự kiện vì không service nào lưu chúng.

## 4. Ngoại lệ

| Tình huống | Mã | Hiển thị |
|---|---|---|
| Thiếu tên / loài, cân nặng ≤ 0 | FE | lỗi đỏ dưới ô |
| Số vi mạch đã dùng | `CLIN_1327` (409) | lỗi trong hộp thoại |
| Xóa khi đang có đợt khám chưa kết thúc | `CLIN_1306` (409) | lỗi trong `ConfirmDialog` |
| Chủ nuôi mở `/portal/pets/<id người khác>` | `APPT_1201` (404) | `AsyncView` báo "không tìm thấy" |
| Loài không tồn tại | `CLIN_1325` | lỗi trong hộp thoại |
| Lễ tân tạo không có chủ | `SYS_1001` | không xảy ra qua giao diện (chỉ thêm từ hồ sơ chủ) |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `empty` | [PetFormDialog.js:9](../../../fe/src/components/shared/PetFormDialog.js#L9) | Giá trị mặc định / danh sách khóa của form |
| `PetFormDialog` | [PetFormDialog.js:15](../../../fe/src/components/shared/PetFormDialog.js#L15) | Thêm / sửa |
| `submit` | [PetFormDialog.js:21](../../../fe/src/components/shared/PetFormDialog.js#L21) | Kiểm tra, dựng body (null vs ""), gọi API |
| `PetsPage` (chủ nuôi) | [Customer/PetsPage.js:13](../../../fe/src/pages/Customer/PetsPage.js#L13) | Lưới thẻ 12 / trang |
| `PetDetailPage` | [Customer/PetDetailPage.js:12](../../../fe/src/pages/Customer/PetDetailPage.js#L12) | Chi tiết + đợt khám |
| `PetsPage` (Lễ tân) | [Reception/PetsPage.js:12](../../../fe/src/pages/Reception/PetsPage.js#L12) | Bảng 15 / trang, tìm theo SĐT chủ |

## 6. Thử tận tay

1. `khach_lan` → **Thú cưng của tôi** → thấy Lu, Milo. **+ Thêm thú cưng** → bỏ trống loài → lỗi đỏ.
2. Thêm "Bông" (Mèo) với vi mạch `900000000000001` → thêm con thứ hai cùng vi mạch → `CLIN_1327`.
3. Sửa "Bông": ô Loài bị khóa. Xóa nội dung "Tiền sử dị ứng" → Lưu → mở chi tiết: dị ứng đã mất (vì gửi `""`).
4. `letan_hoa` → **Thú cưng** → gõ `khach` (theo tên) rồi gõ SĐT của khach_lan (10 số) → chỉ còn thú cưng của chủ đó.
5. Tiếp nhận Lu (UC-04) rồi thử **Xóa** Lu → `CLIN_1306`.
6. Đổi tên Milo → mở **Lịch hẹn** của khach_lan: lịch của Milo hiện tên mới.

## 7. Tự kiểm tra

1. Vì sao khi sửa, `microchipNumber` gửi `""` thay vì `null`?
2. Vì sao không đổi được loài sau khi tạo? Số nhập ở ô "Cân nặng" có được lưu không?
3. Lễ tân gõ `0912345678` và `0912` vào ô tìm: hai request khác nhau thế nào?
4. Xóa mềm nghĩa là gì? Bệnh án cũ của thú cưng đã xóa có còn không?
5. Sau khi xóa ở trang chi tiết, vì sao phải `navigate` đi chỗ khác?
6. Đổi giống (breed) có phát `PetUpdatedEvent` không? Vì sao?
