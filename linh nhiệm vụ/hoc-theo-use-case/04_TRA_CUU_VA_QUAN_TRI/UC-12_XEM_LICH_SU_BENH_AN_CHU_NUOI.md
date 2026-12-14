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
  MH->>ME: mỗi entry một thẻ MedicalEntry
  ME->>GW: GET /clinical/imaging-attachments/{id}/url (mỗi ảnh)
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

[MedicalEntry.js:84-104](../../../fe/src/components/shared/MedicalEntry.js#L84-L104). Không có bước "bấm để mở chi tiết": mỗi đợt khám hiện **sẵn đầy đủ** trong một thẻ (`<article className="ui-panel">`).

| Phần | Nguồn dữ liệu | Dòng |
|---|---|---|
| Tiêu đề: mã ca · giờ tiếp nhận; "Bác sĩ phụ trách" (+ huy hiệu đỏ "Đã khóa" nếu `doctorActive === false`), "Cấp cứu"; trạng thái | `visit`, `doctorName` | [90](../../../fe/src/components/shared/MedicalEntry.js#L90) |
| Lý do, bệnh sử, khám lâm sàng, chẩn đoán sơ bộ / xác định, phác đồ, lời dặn, hẹn tái khám | `visit.medicalRecord` | [92-93](../../../fe/src/components/shared/MedicalEntry.js#L92-L93) |
| Sinh hiệu | `VitalSignsTable` | [94](../../../fe/src/components/shared/MedicalEntry.js#L94) |
| Dịch vụ đã thực hiện (**bỏ dịch vụ đã hủy**), SL, thành tiền, trạng thái | `visit.services` lọc `!== 'CANCELLED'` ([dòng 86](../../../fe/src/components/shared/MedicalEntry.js#L86)) | [95-98](../../../fe/src/components/shared/MedicalEntry.js#L95-L98) |
| Kết quả xét nghiệm + **nhãn đánh giá** (BR-13) | `LabResultsTable` | [99](../../../fe/src/components/shared/MedicalEntry.js#L99) |
| Chẩn đoán hình ảnh (mô tả, kết luận, ảnh) | `ImagingResults` | [100](../../../fe/src/components/shared/MedicalEntry.js#L100) |
| Đơn thuốc + lời dặn | `PrescriptionView` (không có đơn → "Không có đơn thuốc cho đợt khám này.") | [101](../../../fe/src/components/shared/MedicalEntry.js#L101) |

Tên Bác sĩ: `doctorName || visit.doctorName || (visit.doctorId ? '#id' : 'Chưa ghi nhận')` — ưu tiên tên backend tra sẵn, rồi tới bản chụp trên đợt khám.

**Nhãn xét nghiệm — `LabResultsTable`** [MedicalEntry.js:39-47](../../../fe/src/components/shared/MedicalEntry.js#L39-L47)

```js
{ title: 'Kết quả', render: (row) => <span className={row.evaluation === 'HIGH' ? 'ui-lab-high' : row.evaluation === 'LOW' ? 'ui-lab-low' : ''}>{formatNumber(row.value, 2)} {row.unit}</span> },
{ title: 'Khoảng tham chiếu', render: (row) => (row.minValue !== null && row.minValue !== undefined ? `${…min} – ${…max} ${row.unit}` : '—') },
{ title: 'Đánh giá', render: (row) => <Badge map={LAB_EVALUATION} value={row.evaluation} /> },
```
`evaluation` (`LOW`/`NORMAL`/`HIGH`) do **backend tính khi trả về** từ giá trị đo và cặp `min/max` đã **chụp lúc nhập kết quả** (BR-13). FE chỉ tô màu và đổi chữ qua `LAB_EVALUATION` ([labels.js:55-59](../../../fe/src/lib/labels.js#L55-L59)): Thấp (vàng) / Bình thường (xanh) / Cao (đỏ). Kiểm tra `minValue !== null && !== undefined` (không dùng `if (row.minValue)`) vì `0` là ngưỡng hợp lệ nhưng là giá trị "falsy".

### Bước 5–6: Xem ảnh CĐHA — `AttachmentView`

[MedicalEntry.js:15-37](../../../fe/src/components/shared/MedicalEntry.js#L15-L37) (giải thích đầy đủ ở [UC-08 mục 4](../02_KHAM_VA_CAN_LAM_SANG/UC-08_CHAN_DOAN_HINH_ANH.md#sau-uc-08-bác-sĩ-xem-ảnh--imagingresults-và-attachmentview)). Tóm tắt:
- Mỗi ảnh gọi `GET /clinical/imaging-attachments/{id}/url`. **Backend kiểm quyền ở bước này** (chủ nuôi chỉ xin được URL ảnh của thú cưng mình — bước 6 "kiểm tra quyền sở hữu, cấp quyền truy cập tạm thời").
- Nhận URL ký tạm (1 giờ) → `<img src>` tải thẳng qua `/files/**` (Gateway cho qua không cần token).
- JPEG / PNG: ảnh xem trước, bấm mở tab mới; DICOM: chỉ link tải.

**Ngoại lệ 6.1 (liên kết hết hạn)**: FE **tự xử lý** thay vì chỉ báo lỗi — hẹn giờ xin URL mới trước hạn 1 phút, và `onError` của thẻ `img` xin lại ngay. Chỉ khi xin lại cũng lỗi mới hiện "Không tải được tệp …".

## 4. Ngoại lệ

| Ngoại lệ | Mã | FE hiển thị |
|---|---|---|
| 2.1 Thú cưng không thuộc quyền sở hữu (sửa tay `?petId=` thành id của người khác) | `APPT_1201` "Không tìm thấy hồ sơ thú cưng" (404) | `AsyncView` của `History` hiện lỗi. Backend cố ý trả **"không tìm thấy"** chứ không phải "cấm" để không lộ việc hồ sơ đó có tồn tại |
| Chưa có đợt khám hoàn tất | – | "Chưa có đợt khám nào hoàn tất. Kết quả khám xuất hiện ở đây sau khi bé khám xong và thanh toán." |
| Chưa có thú cưng | – | câu `empty` + link "Thêm thú cưng" |
| 6.1 URL ảnh hết hạn | – | tự xin lại; lỗi hẳn → "Không tải được tệp …" |

## 5. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `History` | [MedicalHistoryPage.js:9](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L9) | Tải + phân trang lịch sử của một thú cưng |
| `MedicalHistoryPage` (`petId`, `choose`) | [MedicalHistoryPage.js:17](../../../fe/src/pages/Customer/MedicalHistoryPage.js#L17) | Chọn thú cưng, đồng bộ `?petId=` |
| `MedicalEntry` | [MedicalEntry.js:84](../../../fe/src/components/shared/MedicalEntry.js#L84) | Thẻ một đợt khám |
| `LabResultsTable` | [MedicalEntry.js:39](../../../fe/src/components/shared/MedicalEntry.js#L39) | Bảng XN + nhãn đánh giá |
| `ImagingResults`, `AttachmentView` | [MedicalEntry.js:49](../../../fe/src/components/shared/MedicalEntry.js#L49), [:15](../../../fe/src/components/shared/MedicalEntry.js#L15) | Kết quả + ảnh CĐHA |
| `PrescriptionView`, `VitalSignsTable` | [MedicalEntry.js:57](../../../fe/src/components/shared/MedicalEntry.js#L57), [:70](../../../fe/src/components/shared/MedicalEntry.js#L70) | Đơn thuốc, sinh hiệu |

## 6. Thử tận tay

1. Sau khi chạy trọn một ca cho **Lu** (UC-04 → UC-10), đăng nhập `khach_lan` / `Admin@123` → **Lịch sử khám**.
2. `khach_lan` có 2 thú cưng (Lu, Milo) nên phải chọn; URL đổi thành `?petId=…`. F5 → vẫn giữ lựa chọn.
3. Thẻ đợt khám hiện đủ: sinh hiệu, chẩn đoán, XN (giá trị cao tô đỏ, nhãn "Cao"), ảnh CĐHA, đơn thuốc.
4. Copy `petId` của thú cưng người khác (lấy bằng tài khoản lễ tân) dán vào URL → lỗi "không tìm thấy".
5. Một ca **đang khám dở** của Lu không xuất hiện ở đây (nhưng xuất hiện ở trang tra cứu của nhân viên — UC-13).

## 7. Tự kiểm tra

1. FE có gửi `ownerId` khi lấy danh sách thú cưng không? Vậy dựa vào đâu mà chủ nuôi chỉ thấy thú cưng của mình?
2. `petId` trên trang này là state hay giá trị suy ra? Vì sao thiết kế như vậy?
3. Bỏ `key={petId}` ở `<History>` thì lỗi gì xảy ra khi đổi thú cưng?
4. Ai tính nhãn Thấp / Bình thường / Cao? FE làm gì với nó?
5. Vì sao backend trả "không tìm thấy" (404) chứ không trả "không có quyền" (403) khi chủ nuôi xem thú cưng của người khác?
