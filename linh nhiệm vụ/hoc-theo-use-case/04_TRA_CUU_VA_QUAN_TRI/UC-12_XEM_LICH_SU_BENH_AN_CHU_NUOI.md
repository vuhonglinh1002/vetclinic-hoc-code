# UC-12. Xem lịch sử bệnh án thú cưng của bản thân (Chủ thú cưng)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-12](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-12-xem-lịch-sử-bệnh-án-thú-cưng-của-bản-thân) · Quy tắc: BR-13 (nhãn Thấp / Bình thường / Cao).
> UC-12 và [UC-13](UC-13_TRA_CUU_BENH_AN_NHAN_VIEN.md) dùng **cùng API** `GET /api/v1/pets/{id}/medical-history` và **cùng component hiển thị** `MedicalEntry`. Khác nhau ở **cách chọn thú cưng** và **phạm vi dữ liệu** (backend lọc theo vai trò).

## 1. Màn hình

| Mục | Giá trị |
|---|---|
| URL | `/portal/medical-history` (menu Portal **Lịch sử khám**); có thể kèm `?petId=...` |
| Route | [App.js:64](../../../fe/src/App.js#L64), bảo vệ bằng `owner(...)` = chỉ `PET_OWNER` |
| File | [pages/Customer/MedicalHistoryPage.js](../../../fe/src/pages/Customer/MedicalHistoryPage.js) (33 dòng) |
| Hiển thị một đợt khám | [components/shared/MedicalEntry.js](../../../fe/src/components/shared/MedicalEntry.js) |
| API | `petsApi.list` [endpoints.js:72](../../../fe/src/api/endpoints.js#L72), `petsApi.medicalHistory` [endpoints.js:78](../../../fe/src/api/endpoints.js#L78), `paraclinicApi.attachmentUrl` [endpoints.js:158](../../../fe/src/api/endpoints.js#L158) |
| Layout | `CustomerLayout` (giao diện Portal, khác `StaffLayout`) |

## 2. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor CN as Chủ thú cưng
  participant MH as MedicalHistoryPage
  participant ME as MedicalEntry / AttachmentView
  participant GW as Gateway → clinical-service
  CN->>MH: mở /portal/medical-history
  MH->>GW: GET /api/v1/pets?size=100
  Note over GW: vai trò PET_OWNER → chỉ trả thú cưng của chính người này
  alt chỉ có 1 thú cưng
    MH->>MH: tự chọn thú cưng đó
  else nhiều thú cưng
    CN->>MH: chọn trong ô "Thú cưng" (URL thành ?petId=…)
  end
  MH->>GW: GET /api/v1/pets/{petId}/medical-history?page=0&size=5
  Note over GW: kiểm quyền sở hữu; PET_OWNER chỉ nhận ca COMPLETED, mới nhất trước
  GW-->>MH: PageResponse<{visit, doctorName, prescription}>
  MH->>ME: mỗi entry một thẻ MedicalEntry (thu gọn)
  CN->>ME: "Xem chi tiết" → mở thẻ (không gọi API)
  CN->>ME: "Xem ảnh"
  ME->>GW: GET /clinical/imaging-attachments/{id}/url (chỉ ảnh vừa bấm)
  GW-->>ME: {url có chữ ký, expiresAt}
  ME->>ME: <img src="/files/imaging/...?exp&sig">
```

## 3. Đi từng bước

### Bước 1: Chọn thú cưng — `MedicalHistoryPage`

[MedicalHistoryPage.js:17-33](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L17-L33)

```js
const [params, setParams] = useSearchParams();
const pets = useAsync(() => petsApi.list({ size: 100 }), []);
const [chosen, setChosen] = useState(params.get('petId') || '');                    // đọc ?petId= khi mở trang
const items = pets.data?.items || [];
const petId = chosen || (items.length === 1 ? String(items[0].id) : '');           // 1 thú cưng → tự chọn
const choose = (value) => { setChosen(value); setParams(value ? { petId: value } : {}); };   // ghi lại lên URL
```
Giải thích kỹ:
1. **`petsApi.list` không gửi `ownerId`**: backend tự thấy vai trò `PET_OWNER` và **ép** điều kiện `ownerId = người đang đăng nhập` ([PetServiceImpl.search](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/PetServiceImpl.java#L236-L239)). FE không cần (và không thể) lọc hộ.
2. **`useSearchParams`**: lựa chọn lưu lên URL (`?petId=…`). Lợi ích: F5 không mất lựa chọn; trang khác (vd. chi tiết thú cưng ở Portal) có thể dẫn thẳng tới lịch sử của một bé bằng link có `?petId=`.
3. **`petId` là giá trị suy ra**, không phải state: có chọn thì dùng; chưa chọn mà chỉ có **một** thú cưng thì dùng luôn con đó (đỡ một thao tác). Không lưu thêm state nên không bao giờ lệch.
4. Chưa có thú cưng nào → `AsyncView` hiện câu `empty` kèm link "Thêm thú cưng" ([dòng 26](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L26)).

### Bước 2: Danh sách đợt khám — component con `History`

[MedicalHistoryPage.js:9-15](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L9-L15)

```js
function History({ petId }) {
  const [page, setPage] = useState(0);
  const history = useAsync(() => petsApi.medicalHistory(petId, { page, size: 5 }), [petId, page]);
  return <AsyncView state={history} isEmpty={(data) => data.items.length === 0} empty="Chưa có đợt khám nào hoàn tất. …">
    {(data) => <>{data.items.map((entry) => <MedicalEntry key={entry.visit.id} entry={entry} />)}<Pager page={data} onChange={setPage} /></>}
  </AsyncView>;
}
```
và cách gọi [dòng 29](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L29): `<History key={petId} petId={petId} />`.

- **`key={petId}`**: đổi thú cưng → React coi là component **mới**, state `page` tự về 0. Không có `key`, đang ở trang 3 của Lu mà chuyển sang Milo thì vẫn ở trang 3 (có thể trống).
- Phân trang **5 đợt / trang** vì mỗi đợt khám là một thẻ khá dài.
- Backend sắp `checkedInAt` **giảm dần** (mới nhất trước) và với `PET_OWNER` **chỉ trả ca `COMPLETED`**: chủ nuôi không thấy ca đang khám dở hoặc đã hủy. Câu `empty` nói đúng điều này.
- Mỗi phần tử (`MedicalHistoryEntry`) gồm `visit` (đầy đủ chi tiết), `doctorName`, `prescription`.

### Bước 3–4: Chi tiết một đợt khám — `MedicalEntry`

[MedicalEntry.js:110-131](../../../fe/src/components/shared/MedicalEntry.js#L110-L131). Mỗi đợt khám là một thẻ **thu gọn sẵn**: chỉ hiện tiêu đề (mã ca, giờ, Bác sĩ, trạng thái). Bấm **"Xem chi tiết"** mới mở phần thân, bấm "Thu gọn" để đóng.

```js
const [open, setOpen] = useState(false);                                      // mỗi thẻ tự giữ trạng thái mở / đóng của mình
…
<Button className="small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Thu gọn' : 'Xem chi tiết'}</Button>
…
{open && <div className="ui-panel-body ui-stack">… sinh hiệu, dịch vụ, XN, ảnh, đơn thuốc …</div>}
```
- **Không gọi thêm API khi mở**: API lịch sử đã trả đủ chi tiết từng đợt, FE chỉ quyết định vẽ hay không.
- `{open && …}` nghĩa là khi thu gọn, phần thân **không tồn tại trong DOM** (không phải ẩn bằng CSS), nên `AttachmentView` bên trong cũng chưa chạy.
- State nằm trong từng `MedicalEntry` nên mở thẻ này không ảnh hưởng thẻ khác, mở nhiều thẻ để so sánh được.
- `aria-expanded` cho trình đọc màn hình biết nút đang mở hay đóng.

Khi mở, thẻ hiện:

| Phần | Nguồn dữ liệu | Dòng |
|---|---|---|
| Tiêu đề: mã ca · giờ tiếp nhận; "Bác sĩ phụ trách" (+ huy hiệu đỏ "Đã khóa" nếu `doctorActive === false`), "Cấp cứu"; trạng thái | `visit`, `doctorName` | [117](../../../fe/src/components/shared/MedicalEntry.js#L117) |
| Lý do, bệnh sử, khám lâm sàng, chẩn đoán sơ bộ / xác định, phác đồ, lời dặn, hẹn tái khám | `visit.medicalRecord` | [119-120](../../../fe/src/components/shared/MedicalEntry.js#L119-L120) |
| Sinh hiệu | `VitalSignsTable` | [121](../../../fe/src/components/shared/MedicalEntry.js#L121) |
| Dịch vụ đã thực hiện (**bỏ dịch vụ đã hủy**), SL, thành tiền, trạng thái | `visit.services` lọc `!== 'CANCELLED'` ([dòng 113](../../../fe/src/components/shared/MedicalEntry.js#L113)) | [122-125](../../../fe/src/components/shared/MedicalEntry.js#L122-L125) |
| Kết quả xét nghiệm + **nhãn đánh giá** (BR-13) | `LabResultsTable` | [126](../../../fe/src/components/shared/MedicalEntry.js#L126) |
| Chẩn đoán hình ảnh (mô tả, kết luận, ảnh) | `ImagingResults` | [127](../../../fe/src/components/shared/MedicalEntry.js#L127) |
| Đơn thuốc + lời dặn | `PrescriptionView` (không có đơn → "Không có đơn thuốc cho đợt khám này.") | [128](../../../fe/src/components/shared/MedicalEntry.js#L128) |

Tên Bác sĩ: `doctorName || visit.doctorName || (visit.doctorId ? '#id' : 'Chưa ghi nhận')` — ưu tiên tên backend tra sẵn, rồi tới bản chụp trên đợt khám.

**Nhãn xét nghiệm — `LabResultsTable`** [MedicalEntry.js:62-70](../../../fe/src/components/shared/MedicalEntry.js#L62-L70)

```js
{ title: 'Kết quả', render: (row) => <span className={row.evaluation === 'HIGH' ? 'ui-lab-high' : row.evaluation === 'LOW' ? 'ui-lab-low' : ''}>{formatNumber(row.value, 2)} {row.unit}</span> },
{ title: 'Khoảng tham chiếu', render: (row) => (row.minValue !== null && row.minValue !== undefined ? `${…min} – ${…max} ${row.unit}` : '—') },
{ title: 'Đánh giá', render: (row) => <Badge map={LAB_EVALUATION} value={row.evaluation} /> },
```
`evaluation` (`LOW`/`NORMAL`/`HIGH`) do **backend tính khi trả về** từ giá trị đo và cặp `min/max` đã **chụp lúc nhập kết quả** (BR-13). FE chỉ tô màu và đổi chữ qua `LAB_EVALUATION` ([labels.js:55-59](../../../fe/src/lib/labels.js#L55-L59)): Thấp (vàng) / Bình thường (xanh) / Cao (đỏ). Kiểm tra `minValue !== null && !== undefined` (không dùng `if (row.minValue)`) vì `0` là ngưỡng hợp lệ nhưng là giá trị "falsy".

### Bước 5–6: Xem ảnh CĐHA — `AttachmentView`

[MedicalEntry.js:16-60](../../../fe/src/components/shared/MedicalEntry.js#L16-L60) (giải thích đầy đủ ở [UC-08 mục 4](../02_KHAM_VA_CAN_LAM_SANG/UC-08_CHAN_DOAN_HINH_ANH.md#sau-uc-08-bác-sĩ-xem-ảnh--imagingresults-và-attachmentview)). Tóm tắt:
- `MedicalEntry` truyền `onDemand` ([dòng 127](../../../fe/src/components/shared/MedicalEntry.js#L127)): lúc đầu mỗi tệp chỉ là nút **"Xem ảnh …"** (DICOM: "Lấy tệp …"), đúng bước 5 của đặc tả "chọn xem ảnh".
- Bấm nút mới gọi `GET /clinical/imaging-attachments/{id}/url`. **Backend kiểm quyền ở bước này** (chủ nuôi chỉ xin được URL ảnh của thú cưng mình — bước 6 "kiểm tra quyền sở hữu, cấp quyền truy cập tạm thời").
- Nhận URL ký tạm (1 giờ) → `<img src>` tải thẳng qua `/files/**` (Gateway cho qua không cần token).
- JPEG / PNG: ảnh xem trước, bấm mở tab mới; DICOM: chỉ link tải.

**Ngoại lệ 6.1 (liên kết hết hạn)**: đúng lúc hết hạn, ảnh được ẩn, hiện "Liên kết xem … đã hết hạn." và nút "Xem ảnh" để chủ nuôi bấm xin lại. Ảnh tải lỗi thì hiện "Không tải được tệp …" kèm nút đó. Khác màn hình khám của Bác sĩ, nơi URL tự gia hạn ngầm (so sánh hai chế độ ở UC-08).

## 4. Ngoại lệ

| Ngoại lệ | Mã | FE hiển thị |
|---|---|---|
| 2.1 Thú cưng không thuộc quyền sở hữu (sửa tay `?petId=` thành id của người khác) | `APPT_1201` "Không tìm thấy hồ sơ thú cưng" (404) | `AsyncView` của `History` hiện lỗi. Backend cố ý trả **"không tìm thấy"** chứ không phải "cấm" để không lộ việc hồ sơ đó có tồn tại |
| Chưa có đợt khám hoàn tất | – | "Chưa có đợt khám nào hoàn tất. Kết quả khám xuất hiện ở đây sau khi bé khám xong và thanh toán." |
| Chưa có thú cưng | – | câu `empty` + link "Thêm thú cưng" |
| 6.1 URL ảnh hết hạn | – | "Liên kết xem … đã hết hạn." + nút "Xem ảnh" để xin lại |
| Ảnh tải lỗi | – | "Không tải được tệp …" + nút "Xem ảnh" để thử lại |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `History` | [MedicalHistoryPage.js:9](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L9) | Tải + phân trang lịch sử của một thú cưng |
| `MedicalHistoryPage` (`petId`, `choose`) | [MedicalHistoryPage.js:17](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L17) | Chọn thú cưng, đồng bộ `?petId=` |
| `MedicalEntry` (`open`) | [MedicalEntry.js:110](../../../fe/src/components/shared/MedicalEntry.js#L110) | Thẻ một đợt khám, thu gọn / mở chi tiết |
| `LabResultsTable` | [MedicalEntry.js:62](../../../fe/src/components/shared/MedicalEntry.js#L62) | Bảng XN + nhãn đánh giá |
| `ImagingResults`, `AttachmentView` | [MedicalEntry.js:72](../../../fe/src/components/shared/MedicalEntry.js#L72), [:16](../../../fe/src/components/shared/MedicalEntry.js#L16) | Kết quả + ảnh CĐHA (bấm mới tải ảnh) |
| `PrescriptionView`, `VitalSignsTable` | [MedicalEntry.js:80](../../../fe/src/components/shared/MedicalEntry.js#L80), [:93](../../../fe/src/components/shared/MedicalEntry.js#L93) | Đơn thuốc, sinh hiệu |

## 6. Thử tận tay

1. Sau khi chạy trọn một ca cho **Lu** (UC-04 → UC-10), đăng nhập `khach_lan` / `Admin@123` → **Lịch sử khám**.
2. `khach_lan` có 2 thú cưng (Lu, Milo) nên phải chọn; URL đổi thành `?petId=…`. F5 → vẫn giữ lựa chọn.
3. Thẻ đợt khám đang thu gọn. Mở tab Network rồi bấm **Xem chi tiết**: hiện đủ sinh hiệu, chẩn đoán, XN (giá trị cao tô đỏ, nhãn "Cao"), đơn thuốc mà **không có request mới**. Bấm **Xem ảnh** → lúc này mới thấy request `/imaging-attachments/{id}/url` rồi `/files/imaging/...`.
4. Copy `petId` của thú cưng người khác (lấy bằng tài khoản lễ tân) dán vào URL → lỗi "không tìm thấy".
5. Một ca **đang khám dở** của Lu không xuất hiện ở đây (nhưng xuất hiện ở trang tra cứu của nhân viên — UC-13).

## 7. Tự kiểm tra

1. FE có gửi `ownerId` khi lấy danh sách thú cưng không? Vậy dựa vào đâu mà chủ nuôi chỉ thấy thú cưng của mình?
2. `petId` trên trang này là state hay giá trị suy ra? Vì sao thiết kế như vậy?
3. Bỏ `key={petId}` ở `<History>` thì lỗi gì xảy ra khi đổi thú cưng?
4. Ai tính nhãn Thấp / Bình thường / Cao? FE làm gì với nó?
5. Mở "Xem chi tiết" có gọi API không? Vì sao ảnh CĐHA lại chờ bấm "Xem ảnh" mới tải?
6. Vì sao backend trả "không tìm thấy" (404) chứ không trả "không có quyền" (403) khi chủ nuôi xem thú cưng của người khác?
