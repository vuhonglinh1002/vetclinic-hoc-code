# UC-13. Tra cứu hồ sơ bệnh án thú cưng tại phòng khám (Bác sĩ, Lễ tân)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-13](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-13-tra-cứu-hồ-sơ-bệnh-án-thú-cưng-tại-phòng-khám) · Quy tắc: BR-13.
> Đọc [UC-12](UC-12_XEM_LICH_SU_BENH_AN_CHU_NUOI.md) trước: phần hiển thị (`MedicalEntry`, `LabResultsTable`, `AttachmentView`) giống hệt. File này tập trung vào **ô tìm thú cưng**, **khác biệt phạm vi dữ liệu**, và trang phụ **"Ca đã xử lý / Ca đã khám"** (lọc + xuất CSV).

## 1. Màn hình

| Vai trò | URL | Route | File trang (vỏ) |
|---|---|---|---|
| Lễ tân | `/reception/history` (menu **Tra cứu bệnh án**) | [App.js:76](../../../fe/src/App.js#L76) | [Reception/HistoryPage.js](../../../fe/src/pages/Reception/HistoryPage.js) |
| Bác sĩ | `/vet/history` (và `?petId=` từ nút "Bệnh án trước đây" trong hồ sơ khám) | [App.js:83](../../../fe/src/App.js#L83) | [Veterinarian/HistoryPage.js](../../../fe/src/pages/Veterinarian/HistoryPage.js) |

Hai trang vỏ chỉ 10 dòng, khác nhau ở `StaffLayout area` (menu) và câu giới thiệu. **Toàn bộ logic nằm ở một component dùng chung**: [components/shared/HistoryLookup.js](../../../fe/src/components/shared/HistoryLookup.js) (47 dòng). Đây là mẫu "một component, nhiều vai trò": sửa một chỗ, cả Lễ tân và Bác sĩ cùng được cập nhật.

Nút dẫn vào từ trang khám: [VisitPage.js:377](../../../fe/src/pages/Veterinarian/VisitPage.js#L377) `<Link to={`/vet/history?petId=${v.petId}`}>Bệnh án trước đây</Link>` → mở thẳng bệnh án của thú cưng đang khám.

## 2. Khác biệt với UC-12 (backend quyết định)

| | UC-12 Chủ nuôi | UC-13 Nhân viên |
|---|---|---|
| Chọn thú cưng | ô chọn trong danh sách thú cưng **của mình** | **tìm kiếm** mọi thú cưng theo tên / mã / microchip, hoặc SĐT chủ nuôi |
| Đợt khám trả về | chỉ `COMPLETED` | **mọi trạng thái** (đang khám, chờ kết quả, đã hủy…) |
| Thông tin thú cưng ở đầu | không | có: tên, loài, giống, tuổi, mã, lưu ý |

FE gọi **cùng** `GET /api/v1/pets/{id}/medical-history`; backend nhìn vai trò trong token để lọc ([MedicalHistoryServiceImpl.getHistory](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/MedicalHistoryServiceImpl.java#L66-L84)).

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor NV as Bác sĩ / Lễ tân
  participant HL as HistoryLookup
  participant TL as Timeline
  participant GW as Gateway → clinical-service
  NV->>HL: gõ "mil" vào ô tìm
  Note over HL: useDebounced chờ 350 ms; < 2 ký tự thì skip
  alt gõ đủ 10 số (0xxxxxxxxx)
    HL->>GW: GET /api/v1/pets?ownerPhone=09…&page=0&size=8
  else tên / mã
    HL->>GW: GET /api/v1/pets?keyword=mil&page=0&size=8
  end
  GW-->>HL: trang kết quả, 8 thú cưng mỗi trang, kèm tên + SĐT chủ nuôi
  NV->>HL: "Xem bệnh án" trên một dòng
  HL->>HL: setParams({petId}) → URL ?petId=…
  HL->>TL: <Timeline key={petId} petId={petId}>
  par
    TL->>GW: GET /api/v1/pets/{petId}
    TL->>GW: GET /api/v1/pets/{petId}/medical-history?page=0&size=5
  end
  TL->>TL: dòng giới thiệu thú cưng + các thẻ MedicalEntry (mọi trạng thái)
```

## 4. Đi từng bước

### Bước 1: Tìm thú cưng — `HistoryLookup`

[HistoryLookup.js:23-47](../../../fe/src/components/shared/HistoryLookup.js#L23-L47)

```js
const [params, setParams] = useSearchParams();
const petId = params.get('petId');                                      // thú cưng đang xem lấy thẳng từ URL
const [keyword, setKeyword] = useState('');
const [page, setPage] = useState(0);
const search = useDebounced(keyword);
const term = search.trim();
const byPhone = /^0\d{9}$/.test(term);                                   // đủ 10 số, bắt đầu bằng 0 → coi là SĐT chủ nuôi
const pets = useAsync(() => petsApi.list({ keyword: byPhone ? undefined : term, ownerPhone: byPhone ? term : undefined, page, size: 8 }),
                      [term, page], { skip: term.length < 2 });
const found = term.length >= 2 ? pets.data?.items || [] : [];
```
Giải thích kỹ:
1. **`useDebounced`** (350 ms): gõ "milo" không bắn 4 request ("m", "mi", "mil", "milo"), chỉ bắn khi người dùng **ngừng gõ**.
2. **`skip` khi < 2 ký tự**: một chữ cái khớp quá nhiều thú cưng, vô ích. `useAsync` có tùy chọn `skip` nên không gọi API.
3. `found` cũng kiểm `>= 2` lần nữa: khi người dùng xóa bớt về 1 ký tự, `pets.data` vẫn còn kết quả cũ → không được hiện.
4. **Phân trang 8 dòng / trang** bằng `Pager` ([dòng 42](../../../fe/src/components/shared/HistoryLookup.js#L42)). Gõ từ khóa mới thì `setPage(0)` ngay trong `onChange` của ô tìm ([dòng 36](../../../fe/src/components/shared/HistoryLookup.js#L36)): không về trang đầu thì từ khóa mới có thể chỉ có 1 trang mà ta đang đứng ở trang 3, màn hình trống.
5. **`petId` đọc từ URL, không có state riêng**: nút "Xem bệnh án" chỉ `setParams({ petId: row.id })` ([dòng 42](../../../fe/src/components/shared/HistoryLookup.js#L42)). Nhờ vậy link `/vet/history?petId=…` từ trang khám mở thẳng bệnh án, và nút Back của trình duyệt quay lại thú cưng trước.
6. Backend tìm `keyword` trong **tên, mã thú cưng (`PET-…`), số microchip** ([PetServiceImpl.java:251-255](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/PetServiceImpl.java#L251-L255)).

**Tìm theo số điện thoại chủ nuôi** (đặc tả bước 1: "tên, mã thú cưng **hoặc số điện thoại chủ nuôi**"): backend tách thành hai tham số. `keyword` so **gần đúng** (chứa chuỗi), `ownerPhone` so **chính xác** với SĐT chụp trên hồ sơ thú cưng ([PetServiceImpl.java:247-250](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/PetServiceImpl.java#L247-L250)). Người dùng chỉ có **một** ô nhập, nên FE đoán ý định bằng biểu thức chính quy `/^0\d{9}$/`: `^` đầu chuỗi, `0` số 0 đầu, `\d{9}` đúng 9 chữ số, `$` hết chuỗi. Mới gõ một phần SĐT thì chưa khớp, hệ thống vẫn tìm theo `keyword` và không ra kết quả; phụ đề panel ghi rõ "đủ số điện thoại". Tham số là `undefined` thì `client.js` bỏ khỏi URL, nên mỗi lần chỉ gửi một trong hai. Trang Thú cưng của Lễ tân (UC-P06) dùng cùng quy tắc.

Ba trạng thái hiển thị ([dòng 37-43](../../../fe/src/components/shared/HistoryLookup.js#L37-L43)): "Đang tìm…", bảng kết quả (tên + mã, loài + giống, **chủ nuôi + SĐT**, nút), "Không tìm thấy thú cưng nào." (ngoại lệ 2.1). Cột Chủ nuôi giúp phân biệt hai bé trùng tên.

### Bước 2–4: Toàn bộ đợt khám — `Timeline`

[HistoryLookup.js:10-20](../../../fe/src/components/shared/HistoryLookup.js#L10-L20)

```js
function Timeline({ petId }) {
  const [page, setPage] = useState(0);
  const pet = useAsync(() => petsApi.get(petId), [petId]);
  const history = useAsync(() => petsApi.medicalHistory(petId, { page, size: 5 }), [petId, page]);
  …
  <AsyncView state={pet}>{(data) => <p>Bệnh án của <strong>{data.name}</strong> ({data.speciesName}{data.breed ? `, ${data.breed}` : ''}, {formatAge(data.dateOfBirth)}) · Mã {data.petCode}{data.notes ? ` · Lưu ý: ${data.notes}` : ''}</p>}</AsyncView>
  <AsyncView state={history} … empty="Thú cưng này chưa có đợt khám nào.">{(data) => <>{data.items.map((entry) => <MedicalEntry key={entry.visit.id} entry={entry} />)}<Pager … /></>}</AsyncView>
```
- Hai `useAsync` **độc lập**, mỗi cái một `AsyncView`: dòng giới thiệu và danh sách tải / báo lỗi riêng, cái này chậm không chặn cái kia.
- `formatAge(dateOfBirth)` ([lib/format.js](../../../fe/src/lib/format.js)) đổi ngày sinh thành "2 tuổi 3 tháng".
- `<Timeline key={petId} …>` ([dòng 45](../../../fe/src/components/shared/HistoryLookup.js#L45)): như UC-12, đổi thú cưng thì `page` về 0.
- Mỗi thẻ `MedicalEntry` có **Bác sĩ phụ trách** (bước 2 "kèm thông tin Bác sĩ phụ trách") và huy hiệu "Đã khóa" nếu tài khoản Bác sĩ đó đã bị khóa (EX-17). Thẻ hiện cả ca đang dở / đã hủy với huy hiệu trạng thái tương ứng. Thẻ thu gọn sẵn, bấm "Xem chi tiết" để mở (như UC-12): lướt nhanh được cả quá trình bệnh trước khi đọc kỹ một đợt.

### Bước 5–6: Xem ảnh
Giống UC-12: bấm "Xem ảnh" thì `AttachmentView` (chế độ `onDemand`) mới xin URL ký tạm; nhân viên được cấp URL cho mọi thú cưng.

## 5. Trang phụ: "Ca đã xử lý" (Lễ tân) / "Ca đã khám" (Bác sĩ)

Không phải một UC trong đặc tả (bổ sung sau buổi demo), nhưng là màn hình **tra cứu theo đợt khám** đi cạnh UC-13 và hay được hỏi khi bảo vệ.

| Vai trò | URL | File vỏ | Nút ở mỗi dòng |
|---|---|---|---|
| Lễ tân | `/reception/visits` ([App.js:77](../../../fe/src/App.js#L77)) | [Reception/VisitsPage.js](../../../fe/src/pages/Reception/VisitsPage.js) `mode="reception"` | "Bảng kê" → `/reception/invoices/{id}` |
| Bác sĩ | `/vet/visits` ([App.js:81](../../../fe/src/App.js#L81)) | [Veterinarian/VisitsPage.js](../../../fe/src/pages/Veterinarian/VisitsPage.js) `mode="vet"` | "Hồ sơ" → `/vet/visits/{id}` |

Logic chung: [components/shared/ProcessedVisitsView.js](../../../fe/src/components/shared/ProcessedVisitsView.js) (147 dòng). Truyền **hàm** `detailLink(visit)` vào để mỗi vai trò tự quyết đường dẫn.

**Bộ lọc dùng chung** [dòng 68-76](../../../fe/src/components/shared/ProcessedVisitsView.js#L68-L76)
```js
const invalid = !from || !to || from > to ? 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.'
  : daysBetween(from, to) > MAX_DAYS ? `Khoảng xem tối đa ${MAX_DAYS} ngày.` : '';
const base = {
  fromDate: from, toDate: to, keyword: search || undefined,
  doctorId: isVet ? user.id : (doctorId || undefined),                // Bác sĩ: luôn chỉ ca của mình
  receptionistId: !isVet && mine ? user.id : undefined,              // Lễ tân: "Chỉ ca tôi tiếp nhận"
};
```
- Khoảng ngày tối đa 366 ngày (`MAX_DAYS`); sai thì **không gọi API** (`skip: Boolean(invalid)`) và hiện khối đỏ.
- Nút nhanh Hôm nay / 7 ngày / 30 ngày / Tháng này (`RANGES`, [dòng 22-27](../../../fe/src/components/shared/ProcessedVisitsView.js#L22-L27)); nút đang khớp được tô `primary` (`activeRange`).
- `undefined` (không phải `''`) cho tham số không lọc → `client.js` bỏ hẳn khỏi URL.

**Thẻ thống kê bằng `totalElements`** [dòng 79-84](../../../fe/src/components/shared/ProcessedVisitsView.js#L79-L84)
```js
const count = (extra) => visitsApi.list({ ...base, ...extra, page: 0, size: 1 }).then((data) => data.totalElements);
const [total, completed, cancelled, ...open] = await Promise.all([count({}), count({ status: 'COMPLETED' }), count({ status: 'CANCELLED' }),
  ...OPEN_STATUSES.map((s) => count({ status: s }))]);
```
Không có API thống kê riêng: gọi danh sách với **`size: 1`** rồi lấy `totalElements` (tổng số dòng khớp bộ lọc). 8 lời gọi song song; "Đang xử lý" = cộng 5 trạng thái chưa kết thúc. Ưu điểm: số liệu **luôn khớp** đúng bộ lọc đang chọn.

**`resetPage`** [dòng 88](../../../fe/src/components/shared/ProcessedVisitsView.js#L88): `(setter) => (value) => { setter(value); setPage(0); }` — hàm trả về hàm, dùng cho mọi ô lọc: đổi điều kiện lọc thì về trang đầu.

**Xuất CSV — `exportCsv`** [dòng 92-104](../../../fe/src/components/shared/ProcessedVisitsView.js#L92-L104) + [lib/exportCsv.js](../../../fe/src/lib/exportCsv.js)
- `fetchAllPages` ([exportCsv.js:45-53](../../../fe/src/lib/exportCsv.js#L45-L53)) gọi lần lượt từng trang 100 dòng tới khi `last` hoặc đủ 5 000 dòng (`EXPORT_LIMIT`); vượt thì báo "đã xuất N ca đầu tiên… thu hẹp khoảng ngày".
- `csvCell` ([exportCsv.js:10-17](../../../fe/src/lib/exportCsv.js#L10-L17)): chống **CSV injection** (ô bắt đầu bằng `= + - @` thêm dấu `'` để Excel không chạy như công thức); cột `text: true` (SĐT) xuất `="0901…"` để Excel **không bỏ số 0 đầu**; ô có dấu phẩy / ngoặc kép / xuống dòng được bọc `"…"`.
- `downloadCsv` ([exportCsv.js:29-39](../../../fe/src/lib/exportCsv.js#L29-L39)): thêm **BOM UTF-8** để Excel đọc đúng tiếng Việt, tạo `Blob` → URL tạm → thẻ `<a download>` ảo → `click()` → thu hồi URL sau 1 giây.
- `try / catch / finally`: lỗi thì báo, và **luôn** tắt trạng thái `exporting` ở `finally`.

## 6. Ngoại lệ

| Ngoại lệ | FE hiển thị |
|---|---|
| 2.1 Không tìm thấy thú cưng | "Không tìm thấy thú cưng nào." → gõ từ khóa khác |
| Gõ < 2 ký tự | không tìm (gợi ý "từ 2 ký tự" ở phụ đề panel) |
| Thú cưng chưa có đợt khám | "Thú cưng này chưa có đợt khám nào." |
| `?petId=` sai / đã xóa | `AsyncView` của `Timeline` báo lỗi "Không tìm thấy hồ sơ thú cưng" (`APPT_1201`) |
| 6.1 URL ảnh hết hạn | "Liên kết xem … đã hết hạn." + nút "Xem ảnh" để xin lại |
| (Ca đã xử lý) khoảng ngày sai / > 366 ngày | khối đỏ, không gọi API, nút Xuất CSV khóa |

## 7. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `Timeline` | [HistoryLookup.js:10](../../../fe/src/components/shared/HistoryLookup.js#L10) | Thông tin thú cưng + các đợt khám |
| `HistoryLookup` | [HistoryLookup.js:23](../../../fe/src/components/shared/HistoryLookup.js#L23) | Ô tìm (tên / mã / SĐT chủ nuôi), phân trang, chọn thú cưng qua `?petId=` |
| `ProcessedVisitsView` | [ProcessedVisitsView.js:54](../../../fe/src/components/shared/ProcessedVisitsView.js#L54) | Lọc, thống kê, danh sách, xuất CSV |
| `RANGES`, `daysBetween` | [ProcessedVisitsView.js:22](../../../fe/src/components/shared/ProcessedVisitsView.js#L22), [:47](../../../fe/src/components/shared/ProcessedVisitsView.js#L47) | Khoảng ngày nhanh, đếm ngày |
| `csvCell`, `toCsv`, `downloadCsv`, `fetchAllPages` | [exportCsv.js](../../../fe/src/lib/exportCsv.js) | Tạo và tải tệp CSV |

## 8. Thử tận tay

1. `letan_hoa` → **Tra cứu bệnh án** → gõ "l" (không tìm), gõ "lu" → kết quả → **Xem bệnh án**: thấy cả ca đang khám dở (nếu có), khác với `khach_lan` ở UC-12.
2. `bs_tien` đang khám một ca → bấm **Bệnh án trước đây** → mở `/vet/history?petId=…` đúng thú cưng đó. Bấm Back → quay lại hồ sơ khám.
3. Gõ đủ số điện thoại của `khach_lan` vào ô tìm → ra Lu và Milo; tab Network thấy `ownerPhone=` thay cho `keyword=`. Xóa bớt một số → "Không tìm thấy thú cưng nào."
4. `letan_hoa` → **Ca đã xử lý** → bấm "7 ngày", lọc một Bác sĩ, tích "Chỉ ca tôi tiếp nhận" → **Xuất Excel (CSV)** → mở bằng Excel: tiếng Việt đúng, SĐT giữ số 0.

## 9. Tự kiểm tra

1. Hai trang `Reception/HistoryPage` và `Veterinarian/HistoryPage` khác nhau ở đâu? Logic nằm ở đâu?
2. Vì sao cần cả `useDebounced` lẫn `skip`? Nếu bỏ điều kiện `>= 2` ở biến `found` thì sai thế nào?
3. Vì sao `petId` lấy từ URL thay vì `useState`? Lợi gì cho nút "Bệnh án trước đây"?
4. Cùng một API `medical-history`, vì sao Lễ tân thấy ca đã hủy còn chủ nuôi không?
5. Trang "Ca đã xử lý" đếm số ca hoàn tất bằng cách nào khi không có API thống kê?
6. `csvCell` xử lý ba vấn đề gì của Excel?
7. Một ô nhập duy nhất, FE biết người dùng đang tìm theo SĐT bằng cách nào? Vì sao không gửi cả `keyword` lẫn `ownerPhone`?
