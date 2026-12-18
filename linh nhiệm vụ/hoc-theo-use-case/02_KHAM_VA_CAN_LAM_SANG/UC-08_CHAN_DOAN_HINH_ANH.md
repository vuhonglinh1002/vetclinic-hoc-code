# UC-08. Thực hiện chẩn đoán hình ảnh và trả kết quả (KTV CĐHA)

> Đặc tả gốc: [DAC_TA_USE_CASE_COT_LOI.md – UC-08](../../../docs/DAC_TA_USE_CASE_COT_LOI.md#uc-08-thực-hiện-chẩn-đoán-hình-ảnh-và-trả-kết-quả) · Quy tắc: BR-10, BR-11, **BR-14** (1–10 tệp JPEG/PNG/DICOM, ≤ 20 MB mỗi tệp, ≤ 60 MB tổng), BR-16, BR-18 / BR-19.
> **Đọc [UC-07](UC-07_XET_NGHIEM.md) trước.** UC-08 dùng lại y nguyên hàng đợi (`QueuePage`) và khung trang nhập (`EntryPage`) với `kind="imaging"`. File này chỉ giải thích **phần khác**: huy hiệu liên phòng, form tải ảnh, gửi `multipart`, và cách hiển thị ảnh bằng URL ký tạm.

## 1. Màn hình

| Mục | Hàng đợi phòng CĐHA | Nhập kết quả |
|---|---|---|
| URL | `/imaging/queue` (trang mặc định của `ktv_cdha_dung`) | `/imaging/entry/:detailId` |
| Route | [App.js:90](../../../fe/src/App.js#L90) `ParaclinicQueuePage kind="imaging"` | [App.js:91](../../../fe/src/App.js#L91) `ParaclinicEntryPage kind="imaging"` |
| Bảo vệ | `imaging(...)` = `RequireRole role="IMAGING_TECHNICIAN"` [App.js:46](../../../fe/src/App.js#L46) | như bên trái |
| Cấu hình | `ROOM.imaging` [QueuePage.js:15](../../../fe/src/pages/Paraclinic/QueuePage.js#L15): `load: paraclinicApi.imagingQueue`, `queueType: 'IMAGING'`, `base: '/imaging'` | |

## 2. So sánh nhanh với UC-07

| Bước | UC-07 Xét nghiệm | UC-08 CĐHA |
|---|---|---|
| Hàng đợi | `GET /clinical/lab-queue` | `GET /clinical/imaging-queue` |
| Cột cuối bảng chờ | "Giai đoạn" (`QUEUE_STAGE`) | **"Liên phòng"** (`LAB_BADGE`) |
| Gọi / Bắt đầu / Hủy | giống hệt | giống hệt |
| "Đã lấy mẫu" | có | **không** (điều kiện `kind === 'lab'`) |
| Form | `LabForm`: bảng chỉ số → JSON | `ImagingForm`: mô tả + kết luận + **tệp ảnh** → `multipart/form-data` |
| Hiển thị kết quả | `LabResultsTable` | `ImagingResults` + `AttachmentView` (URL ký tạm) |

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
  actor KTV as KTV CĐHA
  participant QP as QueuePage (kind=imaging)
  participant EP as EntryPage → ImagingForm
  participant CL as client.js (api.upload)
  participant GW as Gateway → clinical-service
  KTV->>QP: mở /imaging/queue
  QP->>GW: GET /clinical/imaging-queue
  Note over QP: cột "Liên phòng": "Lab đang lấy mẫu" / "Đã lấy mẫu, sẵn sàng chụp"
  KTV->>QP: "Gọi" → "Bắt đầu" (như UC-07)
  KTV->>EP: "Nhập kết quả"
  KTV->>EP: chọn tệp (pick: kiểm tra số lượng, đuôi, 20 MB)
  KTV->>EP: "Lưu kết quả và hoàn tất" (submit: kiểm tra mô tả, kết luận, ≥ 1 tệp)
  EP->>CL: paraclinicApi.saveImagingResult → new FormData()
  CL->>GW: POST /clinical/imaging-results/{id} (multipart, không đặt Content-Type)
  Note over GW: kiểm tra magic-byte, lưu tệp vào volume theo file_key, lưu kết quả, dịch vụ COMPLETED; đủ CLS → RESULTS_READY
  EP->>QP: navigate(/imaging/queue, replace)
  Note over GW,EP: Bác sĩ xem ảnh: GET /imaging-attachments/{id}/url → URL ký tạm 1 giờ → <img src>
```

## 4. Đi từng bước

### Bước 1–2: Hàng đợi kèm trạng thái liên phòng (EX-09)

[QueuePage.js:109-111](../../../fe/src/pages/Paraclinic/QueuePage.js#L109-L111)

```js
{ title: kind === 'imaging' ? 'Liên phòng' : 'Giai đoạn', render: (g) => (kind === 'imaging'
    ? (g.head.labStatus ? <Badge map={LAB_BADGE} value={g.head.labStatus} /> : <span className="ui-muted">—</span>)
    : <Badge map={QUEUE_STAGE} value={g.head.stage || 'QUEUED'} />) },
```
- Cùng một cột, nội dung đổi theo `kind`.
- `labStatus` do backend tính cho **cùng đợt khám**: thú cưng còn đang ở phòng XN hay đã lấy mẫu xong.

| `labStatus` | Huy hiệu (`LAB_BADGE`, [labels.js:32-35](../../../fe/src/lib/labels.js#L32-L35)) | KTV CĐHA nên làm gì |
|---|---|---|
| `SAMPLING` | vàng "Lab đang lấy mẫu" | thú cưng đang ở phòng XN → **gọi phiếu khác** (luồng 2.a) |
| `SAMPLE_COLLECTED` | xanh "Đã lấy mẫu, sẵn sàng chụp" | gọi vào chụp |
| không có | "—" | ca không làm XN song song |

Huy hiệu này đổi khi KTV XN bấm "Đã lấy mẫu" (UC-07 bước 5). Trang CĐHA thấy được nhờ `usePolling` 15 giây hoặc nút "Làm mới".

### Bước 3–6: Gọi lượt, bắt đầu thực hiện
Dùng chung `callNext` / `call` / `start` của [QueuePage.js:60-72](../../../fe/src/pages/Paraclinic/QueuePage.js#L60-L72). Khác UC-07 duy nhất ở `room.queueType = 'IMAGING'` khi "Gọi số tiếp theo". Nhiều dịch vụ CĐHA cùng ca (siêu âm + X-quang) **chung một phiếu** → `groupByTicket` gom, gọi và bắt đầu một lần. Xem giải thích chi tiết ở [UC-07 mục 5](UC-07_XET_NGHIEM.md#5-đi-từng-bước).

### Bước 7: Nhập mô tả, kết luận, đính kèm tệp — `ImagingForm`

[EntryPage.js:58-96](../../../fe/src/pages/Paraclinic/EntryPage.js#L58-L96). Ba hằng số ở đầu file [dòng 12-14](../../../fe/src/pages/Paraclinic/EntryPage.js#L12-L14):

```js
const MAX_FILE = 20 * 1024 * 1024;          // 20 MB mỗi tệp (BR-14)
const MAX_FILES = 10;                       // tối đa 10 tệp
const ALLOWED = /\.(jpe?g|png|dcm)$/i;      // đuôi .jpg .jpeg .png .dcm, không phân biệt hoa thường
```

State của form: `description`, `conclusion`, `files` (mảng `File`), `error` (một câu lỗi đỏ chung).

**Chọn tệp — `pick`** [EntryPage.js:64-76](../../../fe/src/pages/Paraclinic/EntryPage.js#L64-L76)

```js
const pick = (event) => {
  const list = Array.from(event.target.files || []);                        // FileList → mảng thường
  if (list.length > MAX_FILES) {
    setError(`Chỉ được đính kèm tối đa ${MAX_FILES} tệp mỗi kết quả (đã chọn ${list.length} tệp).`);
    setFiles([]);
    event.target.value = '';                                                // xóa lựa chọn trên ô input
    return;
  }
  const bad = list.find((file) => !ALLOWED.test(file.name) || file.size > MAX_FILE);
  setError(bad ? `Tệp "${bad.name}" không hợp lệ: chỉ nhận JPEG, PNG hoặc DICOM, tối đa 20 MB mỗi tệp.` : '');
  setFiles(bad ? [] : list);
  if (bad) event.target.value = '';
};
```
Giải thích kỹ:
1. `event.target.files` là `FileList` (không có `.find`, `.map`), nên đổi sang mảng bằng `Array.from`.
2. **Kiểm tra ngay lúc chọn**: báo lỗi sớm, không chờ tới lúc bấm Lưu (tệp ảnh có thể rất nặng, tải lên rồi mới bị từ chối là phí thời gian).
3. Có **một** tệp sai → bỏ **cả lựa chọn** (`setFiles([])`) và xóa `event.target.value`. Không xóa thì ô input vẫn hiện tên tệp cũ, và chọn lại đúng tệp đó sẽ **không kích hoạt `onChange`** (giá trị không đổi).
4. Ô input còn có `accept=".jpg,.jpeg,.png,.dcm,image/jpeg,image/png,application/dicom"` ([dòng 92](../../../fe/src/pages/Paraclinic/EntryPage.js#L92)) để hộp chọn tệp của hệ điều hành lọc sẵn. Nhưng `accept` chỉ là gợi ý (người dùng vẫn chọn "All files" được), nên vẫn phải kiểm tra bằng `ALLOWED`.
5. FE chỉ xem **đuôi tệp**. Đổi tên `virus.exe` thành `anh.png` vẫn qua FE → **backend kiểm tra magic-byte** (mấy byte đầu của tệp) mới chặn được. Phụ đề của form nói rõ điều này ([dòng 86](../../../fe/src/pages/Paraclinic/EntryPage.js#L86)).
6. Gợi ý dưới ô: "3/10 tệp đã chọn" ([dòng 92](../../../fe/src/pages/Paraclinic/EntryPage.js#L92)).

**Giới hạn tổng 60 MB**: FE **không** cộng tổng dung lượng. Backend cấu hình `spring.servlet.multipart.max-request-size: 60MB`; vượt thì `GlobalExceptionHandler` trả `CLIN_1324` (tệp không hợp lệ). Đây là chỗ có thể bổ sung ở FE (cộng `file.size` trong `pick`) nếu muốn báo sớm hơn.

### Bước 8: Xác nhận hoàn tất — `submit` và gửi `multipart`

[EntryPage.js:77-85](../../../fe/src/pages/Paraclinic/EntryPage.js#L77-L85)

```js
const submit = async (event) => {
  event.preventDefault();
  if (!description.trim()) { setError('Nhập mô tả kết quả.'); return; }
  if (!conclusion.trim()) { setError('Nhập kết luận chẩn đoán.'); return; }
  if (!files.length) { setError('Đính kèm ít nhất một tệp ảnh.'); return; }                  // BR-14: tối thiểu 1 tệp
  if (files.length > MAX_FILES) { setError(`Chỉ được đính kèm tối đa ${MAX_FILES} tệp mỗi kết quả.`); return; }
  setError('');
  if (await action.run(() => paraclinicApi.saveImagingResult(detailId, { description: description.trim(), conclusion: conclusion.trim(), files }))) onDone();
};
```
- Kiểm tra lần lượt, dừng ở lỗi đầu tiên. `noValidate` trên `<form>` tắt kiểm tra mặc định của trình duyệt để mọi lỗi hiện cùng một kiểu.
- Hai kiểu thông báo trong form: `error` (lỗi FE, khối đỏ [dòng 89](../../../fe/src/pages/Paraclinic/EntryPage.js#L89)) và `action.notice` (lỗi từ backend, [dòng 88](../../../fe/src/pages/Paraclinic/EntryPage.js#L88)).

**Đóng gói tệp — `saveImagingResult`** [endpoints.js:150-156](../../../fe/src/api/endpoints.js#L150-L156)

```js
saveImagingResult: (detailId, { description, conclusion, files }) => {
  const form = new FormData();
  form.append('description', description);
  form.append('conclusion', conclusion || '');
  files.forEach((file) => form.append('files', file));       // cùng tên 'files' nhiều lần → backend nhận List<MultipartFile>
  return api.upload(`${CLIN}/imaging-results/${detailId}`, form);
},
```
**`api.upload` và `send`** [client.js:98](../../../fe/src/api/client.js#L98), [client.js:66-71](../../../fe/src/api/client.js#L66-L71)

```js
upload: (path, form) => request(path, { method: 'POST', form }),
…
if (form) { /* trình duyệt tự đặt boundary cho multipart */ } else if (body !== undefined) headers['Content-Type'] = 'application/json';
return await fetch(buildUrl(path, query), { method, headers, body: form || (…JSON.stringify(body)…) });
```
Điểm quan trọng: khi gửi `FormData`, **không được tự đặt `Content-Type`**. Trình duyệt phải tự đặt `multipart/form-data; boundary=----xyz` (chuỗi `boundary` ngăn cách các phần). Tự ghi `Content-Type: multipart/form-data` thì thiếu `boundary` và backend không đọc được tệp. `api.upload` vẫn đi qua `request`, nên vẫn có token và tự refresh khi gặp 401 như mọi lời gọi khác.

**Một request, một giao dịch**: mô tả + kết luận + mọi tệp đi chung một request. Backend lưu hết hoặc không lưu gì (bảo đảm tối thiểu: "không có bản ghi kết quả dở dang"). Thành công → `onDone()` = về `/imaging/queue`; phía backend dịch vụ `COMPLETED`, đóng phiếu, và nếu là CLS cuối thì ca `RESULTS_READY` + phiếu ưu tiên cho Bác sĩ.

### Sau UC-08: Bác sĩ xem ảnh — `ImagingResults` và `AttachmentView`

[MedicalEntry.js:72-78](../../../fe/src/components/shared/MedicalEntry.js#L72-L78): mỗi kết quả hiện Mô tả / Kết luận / Thực hiện lúc + danh sách tệp, mỗi tệp một `AttachmentView`.

**`AttachmentView`** [MedicalEntry.js:16-60](../../../fe/src/components/shared/MedicalEntry.js#L16-L60)

```js
const refreshDelay = (expiresAt) => Math.max(5000, new Date(expiresAt).getTime() - Date.now() - 60000);   // dòng 9
…
export function AttachmentView({ attachment, onDemand = false }) {
  const [requested, setRequested] = useState(!onDemand);             // mặc định: xin URL ngay; onDemand: chờ người dùng bấm
  const [signed, setSigned] = useState(null);                        // { url, expiresAt }
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  …
  useEffect(() => {
    if (!requested) return undefined;                                // chưa được yêu cầu thì không gọi API
    let cancelled = false; let timer;
    const expire = () => { setSigned(null); setRequested(false); setExpired(true); };
    const load = () => paraclinicApi.attachmentUrl(attachment.id).then((result) => {
      if (cancelled) return;
      setSigned(result); setFailed(false);
      timer = onDemand
        ? setTimeout(expire, Math.max(5000, new Date(result.expiresAt).getTime() - Date.now()))   // hết hạn: ẩn ảnh, báo người dùng
        : setTimeout(load, refreshDelay(result.expiresAt));          // màn hình khám: tự xin URL mới trước hạn 1 phút
    }).catch(() => { if (cancelled) return; setFailed(true); if (onDemand) setRequested(false); });
    load();
    return () => { cancelled = true; clearTimeout(timer); };         // dọn dẹp khi rời trang
  }, [attachment.id, requested, onDemand]);
```

**Hai chế độ của cùng một component:**

| | Mặc định (`onDemand = false`) | `onDemand` |
|---|---|---|
| Dùng ở | Màn hình khám của Bác sĩ (`VisitPage`) | Bệnh án: UC-12 (chủ nuôi), UC-13 (nhân viên), do `MedicalEntry` truyền vào |
| Xin URL | Ngay khi hiện | Chỉ khi bấm **"Xem ảnh …"** (JPEG / PNG) hoặc **"Lấy tệp …"** (DICOM) |
| Hết hạn 1 giờ | Tự xin lại, Bác sĩ không nhận ra | Ẩn ảnh, hiện "Liên kết xem … đã hết hạn." + nút để bấm lại |
| Lý do | Bác sĩ cần ảnh trước mắt suốt ca khám | Bệnh án có thể có hàng chục ảnh qua nhiều lần khám: tải hết vừa chậm vừa cấp quyền xem những tệp không ai mở |

Vì sao phức tạp vậy:
- Thẻ `<img src>` **không gửi được header `Authorization`**. Nên FE gọi API (có token) để xin một **URL ký tạm** dạng `/files/imaging/...?exp=...&sig=...`, hạn 1 giờ. Gateway cho `/files/**` đi qua không cần token; chữ ký `sig` chứng minh URL do server cấp.
- URL hết hạn sau 1 giờ → ở màn hình khám, hẹn giờ xin lại **trước hạn 1 phút** (tối thiểu 5 giây để không gọi dồn dập). Bác sĩ để trang mở lâu vẫn xem được ảnh.
- Ảnh vẫn lỗi (vd. máy tính ngủ, hẹn giờ bị trễ) → `onImageError` ([dòng 41-44](../../../fe/src/components/shared/MedicalEntry.js#L41-L44)) trên thẻ `img`: chế độ mặc định tự xin URL mới; chế độ `onDemand` báo lỗi và hiện lại nút "Xem ảnh".
- `cancelled` + `clearTimeout` trong hàm dọn dẹp: rời trang thì dừng hẹn giờ và bỏ qua kết quả đến muộn (tránh cập nhật state của component đã gỡ).
- `previewable` ([dòng 21](../../../fe/src/components/shared/MedicalEntry.js#L21)): chỉ JPEG/PNG hiện ảnh xem trước; **DICOM chỉ có link "Tải …"** (trình duyệt không vẽ được DICOM). Có kèm dung lượng KB.
- URL **không lưu ở đâu cả** (không localStorage): mỗi lần mở trang xin mới.

### Luồng 2.a / 5.a
- **2.a** Khách vắng hoặc thú cưng đang ở phòng XN (huy hiệu "Lab đang lấy mẫu"): bấm "Gọi" phiếu khác, phiếu kia giữ chỗ.
- **5.a** Hủy dịch vụ CĐHA: `CancelDialog` y như UC-07 (bắt buộc chọn `CUSTOMER` / `CLINIC` + lý do), xem [UC-07 luồng 3.a](UC-07_XET_NGHIEM.md#luồng-3a-hủy-dịch-vụ-xét-nghiệm).

## 5. Ngoại lệ

| Ngoại lệ đặc tả | Mã | FE hiển thị / xử lý |
|---|---|---|
| 6.1 Phiếu đã được KTV khác bắt đầu | `CLIN_1313` | thông báo đỏ, `refresh` |
| 8.1 Quá 10 tệp | FE (+ backend `CLIN_1324`) | "Chỉ được đính kèm tối đa 10 tệp mỗi kết quả (đã chọn N tệp)." |
| 8.1 Sai đuôi / > 20 MB một tệp | FE | `Tệp "x.gif" không hợp lệ: chỉ nhận JPEG, PNG hoặc DICOM, tối đa 20 MB mỗi tệp.` |
| 8.1 Nội dung tệp không phải ảnh (đổi đuôi) | `CLIN_1324` | message backend (magic-byte) |
| 8.1 Tổng > 60 MB | `CLIN_1324` | message backend (FE chưa kiểm tổng) |
| Thiếu mô tả / kết luận / tệp | FE | khối đỏ trong form |
| Ảnh không tải được | FE | "Không tải được tệp …" (`AttachmentView`) |

## 6. Bảng hàm

| Tên | File:dòng | Làm gì |
|---|---|---|
| `ROOM.imaging` | [QueuePage.js:15](../../../fe/src/pages/Paraclinic/QueuePage.js#L15) | Cấu hình phòng CĐHA |
| cột "Liên phòng" | [QueuePage.js:109-111](../../../fe/src/pages/Paraclinic/QueuePage.js#L109-L111) | Huy hiệu `LAB_BADGE` |
| `MAX_FILE`, `MAX_FILES`, `ALLOWED` | [EntryPage.js:12-14](../../../fe/src/pages/Paraclinic/EntryPage.js#L12-L14) | Giới hạn BR-14 ở FE |
| `ImagingForm` | [EntryPage.js:58](../../../fe/src/pages/Paraclinic/EntryPage.js#L58) | Form mô tả / kết luận / tệp |
| `pick` | [EntryPage.js:64](../../../fe/src/pages/Paraclinic/EntryPage.js#L64) | Kiểm tra tệp lúc chọn |
| `submit` | [EntryPage.js:77](../../../fe/src/pages/Paraclinic/EntryPage.js#L77) | Kiểm tra và gửi |
| `saveImagingResult` | [endpoints.js:150](../../../fe/src/api/endpoints.js#L150) | Đóng gói `FormData` |
| `api.upload` | [client.js:98](../../../fe/src/api/client.js#L98) | POST multipart (không tự đặt Content-Type) |
| `refreshDelay` | [MedicalEntry.js:9](../../../fe/src/components/shared/MedicalEntry.js#L9) | Tính lúc xin lại URL |
| `AttachmentView` | [MedicalEntry.js:16](../../../fe/src/components/shared/MedicalEntry.js#L16) | Hiện ảnh bằng URL ký tạm (tải ngay, hoặc `onDemand`: bấm mới tải) |
| `ImagingResults` | [MedicalEntry.js:72](../../../fe/src/components/shared/MedicalEntry.js#L72) | Danh sách kết quả CĐHA |

## 7. Thử tận tay

1. Bác sĩ chỉ định cho cùng một ca **một XN + một siêu âm**; thu ngân thu tiền.
2. `ktv_cdha_dung` → `/imaging/queue`: cột "Liên phòng" hiện "—". `ktv_lab_minh` bấm **Bắt đầu** → sau ≤ 15 giây CĐHA thấy "Lab đang lấy mẫu"; Lab bấm **Đã lấy mẫu** → "Đã lấy mẫu, sẵn sàng chụp".
3. CĐHA **Gọi** → **Bắt đầu** → **Nhập kết quả**. Thử chọn 11 tệp, thử một tệp `.gif`, thử đổi đuôi `.txt` thành `.png` (FE cho qua, backend chặn).
4. Nhập mô tả + kết luận + 2 ảnh PNG → lưu. Đăng nhập `bs_tien`, mở hồ sơ ca: thấy ảnh xem trước và link tải. Mở DevTools → Network: ảnh tải từ `/files/imaging/...?exp=…&sig=…` không có header `Authorization`.

## 8. Tự kiểm tra

1. Sau khi phát hiện tệp sai trong `pick`, vì sao phải gán `event.target.value = ''`?
2. Thuộc tính `accept` của ô chọn tệp đã lọc định dạng, sao vẫn cần `ALLOWED`? Và sao backend vẫn phải kiểm magic-byte?
3. Khi gửi `FormData`, vì sao `client.js` cố ý **không** đặt `Content-Type`?
4. Vì sao không dùng thẳng `/api/v1/clinical/imaging-attachments/{id}` làm `src` cho thẻ `img`?
5. `AttachmentView` xin lại URL lúc nào ở màn hình khám, và lúc nào ở bệnh án (`onDemand`)? Hàm dọn dẹp trong `useEffect` để làm gì?
6. Huy hiệu "Lab đang lấy mẫu" giúp KTV CĐHA quyết định điều gì?
