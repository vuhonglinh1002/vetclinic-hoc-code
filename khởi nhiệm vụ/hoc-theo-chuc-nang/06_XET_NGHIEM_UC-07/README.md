# UC-07: Xét nghiệm (KTV Lab): gọi số → bắt đầu → lấy mẫu → nhập chỉ số → **T06** `RESULTS_READY`

> Bối cảnh: Bác sĩ đã chỉ định XN (ca sang `WAITING_RESULTS`), khách đã nộp tiền, và `QueueIssuerListener` **[Hiển]** đã phát **phiếu phòng LABORATORY** (gộp mọi dịch vụ XN của ca vào một phiếu).
> Mục tiêu: KTV `ktv_lab_minh` (phòng P201) làm hết vòng đời một chỉ định XN. Khi **mọi** dịch vụ cận lâm sàng của ca đã xong / hủy, hệ thống tự chuyển ca sang `RESULTS_READY` và phát phiếu ưu tiên 1 cho Bác sĩ khám chính.
> Phân công: luồng API, kiểm tra, khóa, ghi kết quả **[Khởi]**; Redis Lua (`call_ticket`, `start_ticket`, `finish_ticket`) và phiếu ưu tiên **[Hiển]**.
> Bản đọc chi tiết từng file / từng method (kèm số dòng, lỗi, test, câu hỏi tự kiểm tra): [01_CHI_TIET_TUNG_FILE_VA_METHOD.md](01_CHI_TIET_TUNG_FILE_VA_METHOD.md).

## 1. Các lời gọi từ FE (theo thứ tự thao tác)

| Bước | HTTP | FE ([endpoints.js](../../../fe/src/api/endpoints.js#L133)) |
|---|---|---|
| 0. Xem hàng đợi phòng | `GET /api/v1/clinical/lab-queue` | `paraclinicApi.labQueue` |
| 1. Gọi số (báo khách) | `POST /api/v1/clinical/queue-tickets/{ticketId}/call` | `queueTicketsApi.call` |
| 2. Bắt đầu phiếu | `POST /api/v1/clinical/queue-tickets/{ticketId}/start` | `queueTicketsApi.start` |
| 3. Đã lấy mẫu | `POST /api/v1/clinical/service-details/{detailId}/sample-collected` | `paraclinicApi.sampleCollected` |
| 4. Mở form nhập | `GET /api/v1/clinical/service-details/{detailId}/lab-form` | `paraclinicApi.labForm` |
| 5. Lưu kết quả | `POST /api/v1/clinical/lab-results/{detailId}` `{ "results": [{ "labTestItemId": 1, "resultValue": 12.5 }] }` | `paraclinicApi.saveLabResults` |
| (phụ) Hủy chỉ định | `POST /api/v1/clinical/service-details/{detailId}/cancel` `{ reason, reasonType: CUSTOMER/CLINIC }` | `paraclinicApi.cancel` |

## 2. Đi qua những file nào

| # | File | Method |
|---|---|---|
| 1 | [ParaclinicController.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/ParaclinicController.java#L34) | `getLabQueue` L34, `markSampleCollected` L47, `getLabForm` L73, `getLabResults` L80, `submitLabResults` L90, `cancel` L64 |
| 2 | [QueueTicketController.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/QueueTicketController.java#L39) | `call` L39, `start` L57 |
| 3 | [QueueTicketServiceImpl.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/QueueTicketServiceImpl.java#L98) | `call` L98 → `callTicket` L109; `start` L139; `assertCanServe` L184 |
| 4 | [ParaclinicServiceImpl.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L141) | `getQueue` L141, `determineLabStage` L220, `markSampleCollected` L249, `getLabForm` L331, `submitLabResults` L365, `lockForAction` L513, `assertOperator` L521, `setStatus` L532 |
| 5 | [VisitSupport.java:230](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitSupport.java#L230) | `evaluateParaclinicalCompletion` (T06) |
| 6 | [LabEvaluation.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/constant/LabEvaluation.java) + [VisitAssembler.java:127](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitAssembler.java#L127) | LOW / NORMAL / HIGH tính khi hiển thị |
| 7 | [LabResultRequest.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/LabResultRequest.java), [LabResultItemRequest.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/LabResultItemRequest.java) | `@NotEmpty`, `@DecimalMin`, `@Digits(6,2)` |
| 8 | [QueueCoordinator.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueCoordinator.java#L187) | `startRoomTicketAfterCommit`, `refreshRoomTicketOf` L187 **[Hiển]** |
| 9 | [QueueIssuerListener.java:124](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueIssuerListener.java#L124) | `onResultsReady` → phiếu DOCTOR priority 1 **[Hiển]** |
| 10 | [NotificationEventListener.java](../../../vetclinic-backend/notification-service/src/main/java/com/vetclinic/notification/event/NotificationEventListener.java#L295) | `onPatientCalled` L216, `onResultsReady` L295 |

## 3. Sơ đồ tuần tự

```mermaid
sequenceDiagram
    autonumber
    participant KTV as KTV Lab (qua Gateway)
    participant QT as QueueTicketServiceImpl
    participant PS as ParaclinicServiceImpl
    participant SP as VisitSupport
    participant DB as clinical_db
    participant RD as Redis [Hiển]
    participant MQ as RabbitMQ
    participant NO as notification

    KTV->>QT: POST /queue-tickets/{t}/call
    QT->>RD: call_ticket.lua (calledCount++, KHÔNG đổi thứ tự / trạng thái)
    QT-->>NO: PatientCalledEvent (gửi thẳng, không outbox) → "Mời Lu vào phòng P201"
    KTV->>QT: POST /queue-tickets/{t}/start
    QT->>DB: TX: FOR UPDATE các chỉ định (sắp theo id) → FOR UPDATE pet_visits
    QT->>DB: PENDING → IN_PROGRESS + history START_PROCESSING
    QT-->>RD: sau commit: start_ticket.lua (phiếu IN_SERVICE)
    KTV->>PS: POST /service-details/{d}/sample-collected
    PS->>DB: TX READ_COMMITTED: khóa → history SAMPLE_COLLECTED (status vẫn IN_PROGRESS)
    KTV->>PS: GET /service-details/{d}/lab-form
    PS-->>KTV: chỉ số của gói + khoảng tham chiếu của LOÀI thú cưng
    KTV->>PS: POST /lab-results/{d} {results}
    PS->>DB: TX READ_COMMITTED: lockForAction (chỉ định → đợt khám)
    PS->>PS: kiểm tra: đúng phòng, IN_PROGRESS, ca WAITING_RESULTS, chỉ số thuộc gói, đủ chỉ số, có khoảng tham chiếu
    PS->>DB: INSERT lab_test_results (chụp min / max)
    PS->>DB: chỉ định → COMPLETED + history COMPLETED
    PS->>RD: refreshRoomTicketOf (hết dịch vụ → phiếu DONE, sau commit)
    PS->>SP: evaluateParaclinicalCompletion(visit)
    SP->>DB: COUNT dịch vụ CLS còn PENDING / IN_PROGRESS
    alt = 0
        SP->>DB: WAITING_RESULTS → RESULTS_READY (changed_by = NULL)
        SP->>DB: outbox ParaclinicalResultsReadyEvent
    end
    PS-->>KTV: 200
    MQ->>QT: (QueueIssuerListener) phiếu DOCTOR priority 1 cho BS khám chính
    MQ->>NO: báo BS "Đã có đủ kết quả", báo chủ nuôi
```

## 4. Giải thích code

### 4.1. Hàng đợi phòng đọc từ Redis ([getQueue](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L141))

- Phiếu **đang chờ** lấy từ Sorted Set Redis `queue:{hôm nay}:LABORATORY:ALL` (thứ tự theo score); phiếu **đang làm** (`IN_SERVICE`, đã rời ZSET) tìm qua các chỉ định `IN_PROGRESS` của phòng.
- Mỗi phiếu được bung ra thành các dòng dịch vụ còn mở. Dịch vụ **chưa nộp tiền thì không có phiếu**, nên không hiện ở đây.
- **Trạng thái con** (cột "Giai đoạn") **không lưu cột riêng**, mà suy ra từ `action` mới nhất trong `visit_service_detail_histories` ([determineLabStage](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L220)):
  - `PENDING` → `QUEUED`
  - `IN_PROGRESS` + action cuối `START_PROCESSING` → `SAMPLING` (đang lấy mẫu)
  - `IN_PROGRESS` + action cuối `SAMPLE_COLLECTED` → `ANALYZING` (đang phân tích)

  Lợi ích: không có hai nguồn sự thật dễ lệch nhau, và lịch sử thao tác cũng chính là trạng thái.
- Redis lỗi khi đọc → `CLIN_1318` (503).

### 4.2. Gọi số ([QueueTicketServiceImpl.callTicket](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/QueueTicketServiceImpl.java#L109))

```java
if (ticket.status() != TicketStatus.WAITING) throw new AppException(ErrorCode.TICKET_NOT_WAITING);  // CLIN_1313
CallResult result = redis.call(ticket.id());   // call_ticket.lua: chỉ tăng calledCount + lastCalledAt
eventPublisher.publishEvent(new PatientCalledEvent(UUID.randomUUID(), now, userId, "CALLED", "LAB", visit.getId(), ...,
        ticket.id(), ticket.ticketNo(), room));   // gửi THẲNG, không qua outbox (D9)
```

- **"Gọi" không đổi trạng thái hay thứ tự** (EX-05..07): khách vắng thì KTV gọi ca khác, rồi gọi lại ca này sau. Số lần gọi hiện trên màn hình.
- **Vì sao không qua outbox:** đây chỉ là thông báo làm mới màn hình, mất một lần cũng không hỏng dữ liệu (KTV bấm gọi lại là xong). `eventPublisher.publishEvent` (sự kiện nội bộ của Spring) được [DomainEventRabbitPublisher](../../../vetclinic-backend/common-library/src/main/java/com/vetclinic/common/event/DomainEventRabbitPublisher.java) bắt bằng `@TransactionalEventListener(AFTER_COMMIT, fallbackExecution = true)`, rồi `rabbitTemplate.convertAndSend("clinic.events", "visit.patient_called", event)`. Ở đây không có giao dịch nên gửi ngay. Chỉ 2 sự kiện đi đường này: `PatientCalledEvent` và `QueueTicketIssuedEvent`. `eventId` dùng `UUID.randomUUID()` vì không cần chống trùng theo thứ tự thời gian.
- `assertCanServe`: phiếu LABORATORY chỉ `LAB_TECHNICIAN` thao tác được; phiếu IMAGING chỉ `IMAGING_TECHNICIAN`.

### 4.3. Bắt đầu phiếu: khóa theo thứ tự cố định ([start, L139](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/QueueTicketServiceImpl.java#L139))

```java
List<UUID> detailIds = peek.vsdIds().stream().sorted().toList();          // SẮP XẾP id
details = detailIds.stream().map(id -> detailRepository.findByIdForUpdate(id)...).toList();   // khóa chỉ định trước
PetVisit visit = support.lock(peek.visitId());                             // rồi mới khóa đợt khám
if (visit.getStatus() != WAITING_RESULTS) throw CLIN_1305;
for (d : details) if (d.getStatus() == PENDING) { d.setStatus(IN_PROGRESS); recordDetailHistory(..., START_PROCESSING); }
if (!started) throw new AppException(TICKET_NOT_WAITING, "Phiếu không còn dịch vụ nào chờ thực hiện");
queue.startRoomTicketAfterCommit(ticketId);                                // start_ticket.lua sau commit
```

- **Chống deadlock:** mọi thao tác CLS đều khóa theo **cùng một thứ tự**: chỉ định (sắp theo id) → đợt khám. Nếu thao tác A khóa chỉ định rồi đợt khám, còn thao tác B khóa đợt khám rồi chỉ định, hai bên có thể chờ nhau mãi (deadlock).
- Hai KTV cùng bấm "Bắt đầu": người thứ hai chờ khóa, sau đó thấy không còn dịch vụ `PENDING` và nhận `CLIN_1313`.

### 4.4. Ghi nhận lấy mẫu ([markSampleCollected, L249](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L249))

`@Transactional(isolation = READ_COMMITTED)` → `lockForAction` → chỉ LAB, phải `IN_PROGRESS`, ca phải `WAITING_RESULTS`, chưa ghi lần nào. Chỉ thêm 1 dòng lịch sử `SAMPLE_COLLECTED` (status giữ `IN_PROGRESS`).

Phòng CĐHA nhìn thấy huy hiệu **"Đã lấy mẫu"** (EX-09, [determineLabBadge](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L234)), để biết khách đã rảnh và có thể gọi sang chụp.

### 4.5. Form nhập ([getLabForm, L331](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L331))

- Chỉ số của gói lấy từ `service_lab_test_items` (gói "Tổng phân tích máu" gồm WBC, RBC, HGB...).
- Khoảng tham chiếu lọc **theo loài** của thú cưng (`lab_test_reference_ranges`, BR-23): bạch cầu chó và mèo có khoảng bình thường khác nhau.

### 4.6. Lưu kết quả ([submitLabResults, L365-428](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L365))

```java
@Transactional(isolation = Isolation.READ_COMMITTED)
public ServiceDetailResponse submitLabResults(UUID detailId, LabResultRequest request) {
    Ctx c = lockForAction(detailId);                  // FOR UPDATE chỉ định → đợt khám (lệnh đầu tiên của TX)
    assertOperator(c.detail(), false);                // chỉ LAB_TECHNICIAN
    requireDetailStatus(c.detail(), IN_PROGRESS, ...); requireVisitWaitingResults(c.visit());
    // (a) mỗi chỉ số một lần; (b) chỉ số tồn tại → CLIN_1326; (c) thuộc gói → CLIN_1319
    // (d) có khoảng tham chiếu cho loài → CLIN_1323
    results.add(LabTestResult.builder()...resultValue(item.resultValue())
            .minValueSnapshot(range.getMinValue()).maxValueSnapshot(range.getMaxValue())   // BR-24: CHỤP khoảng tham chiếu
            .performedBy(actor).build());
    // (e) phải nhập ĐỦ chỉ số của gói → SYS_1001 "còn thiếu: ..."
    labResultRepository.saveAll(results);
    setStatus(c.detail(), COMPLETED, ServiceDetailAction.COMPLETED, actor, null);
    queue.refreshRoomTicketOf(c.visit().getId(), detailId);   // [Hiển] hết dịch vụ → phiếu DONE (sau commit)
    support.evaluateParaclinicalCompletion(c.visit(), actor); // T06
    return assembler.toServiceDetail(c.detail());
}
```

- **Chụp min / max (BR-24):** Admin sửa khoảng tham chiếu tháng sau thì kết quả cũ **không đổi nhãn**.
- **Không lưu nhãn LOW / NORMAL / HIGH:** [LabEvaluation.of(value, min, max)](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/constant/LabEvaluation.java) tính khi trả về (quy chuẩn: không lưu giá trị suy ra được).
- `UNIQUE(visit_service_detail_id, lab_test_item_id)` trong CSDL chặn nhập trùng khi bấm đúp. Lần thứ hai còn bị chặn sớm hơn vì chỉ định đã `COMPLETED`.

### 4.7. T06 và vì sao **READ_COMMITTED** ([VisitSupport.evaluateParaclinicalCompletion](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitSupport.java#L230))

```java
if (visit.getStatus() != VisitStatus.WAITING_RESULTS) return;
long open = detailRepository.countByVisitAndKindAndStatuses(visit.getId(), PARACLINICAL, ServiceDetailStatus.OPEN);
if (open > 0) return;
transition(visit, VisitStatus.RESULTS_READY, null, "Đã có đủ kết quả cận lâm sàng: hệ thống tự chuyển ...");   // actor NULL = hệ thống
outboxWriter.write("VISIT", visit.getId(), new ParaclinicalResultsReadyEvent(...));
```

**Kịch bản đua tranh** (test bắt buộc của đồ án): ca có 1 XN + 1 CĐHA; KTV Lab và KTV CĐHA bấm "Lưu" **cùng lúc**.
- Nếu **đếm trước rồi mới khóa**: mỗi bên đếm được 1 dịch vụ còn mở (của bên kia, chưa commit), nên không ai chuyển `RESULTS_READY`, và ca **kẹt mãi**.
- Code làm ngược lại: **khóa dòng `pet_visits` trước** (trong `lockForAction`). Bên thứ hai phải chờ bên thứ nhất commit rồi mới đếm.
- Ở mức mặc định **REPEATABLE READ** của MySQL, bên thứ hai vẫn đọc **ảnh chụp cũ** (lúc bắt đầu giao dịch), nên vẫn đếm ra 1. Vì vậy phải dùng **READ_COMMITTED**: mỗi câu SELECT thấy dữ liệu **mới commit nhất**, đếm ra 0 và chuyển `RESULTS_READY`.

### 4.8. Sau `RESULTS_READY`

- `QueueIssuerListener.onResultsReady` **[Hiển]**: phiếu DOCTOR **priority 1**, không thu tiền, đứng đầu hàng BS khám chính (chỉ sau ca cấp cứu priority 2). Lưu ý: phiếu GĐ2 nhận **số mới**, đây là thiết kế đã chốt.
- notification `onResultsReady`: báo Bác sĩ và chủ nuôi.

## 5. Dữ liệu thay đổi

| Thao tác | Bảng |
|---|---|
| Gọi | Redis `ticket:{id}` (calledCount, lastCalledAt) |
| Bắt đầu | `visit_service_details` (`IN_PROGRESS`), `visit_service_detail_histories` (`START_PROCESSING`); Redis phiếu `IN_SERVICE` |
| Lấy mẫu | `visit_service_detail_histories` (`SAMPLE_COLLECTED`) |
| Lưu kết quả | `lab_test_results` (+N), chỉ định `COMPLETED` + history; `queue_ticket_histories` (phiếu DONE); có thể thêm `pet_visits` → `RESULTS_READY` + `pet_visit_status_histories` + `outbox_events` |

## 6. Mã lỗi

`SYS_1003` (sai phòng / sai vai trò) · `CLIN_1312` (không thấy phiếu) · `CLIN_1313` (phiếu không còn chờ / không còn dịch vụ chờ) · `CLIN_1321` (không thấy chỉ định) · `CLIN_1322` (chỉ định sai trạng thái / không phải XN / đã lấy mẫu rồi) · `CLIN_1305` (ca không còn `WAITING_RESULTS`) · `CLIN_1319` (chỉ số không thuộc gói) · `CLIN_1323` (thiếu khoảng tham chiếu cho loài) · `CLIN_1326` (chỉ số không tồn tại) · `SYS_1001` (thiếu chỉ số / nhập trùng / giá trị âm) · `CLIN_1318` (Redis lỗi).

## 7. Thử tận tay

1. Chuẩn bị: Lễ tân tiếp nhận → thu phí khám → `bs_tien` khám GĐ1, nhập sinh hiệu, chỉ định "Tổng phân tích máu" → thu tiền XN.
2. Đăng nhập `ktv_lab_minh` → Hàng đợi XN → Gọi → Bắt đầu → Đã lấy mẫu → Nhập kết quả (thử để trống một chỉ số để thấy thông báo "còn thiếu").
3. Kiểm tra:
```sql
SELECT action, from_status, to_status, created_at FROM pet_clinic_clinical_db.visit_service_detail_histories
 WHERE visit_service_detail_id = UUID_TO_BIN('<detailId>') ORDER BY id;
SELECT lab_test_item_id, result_value, min_value_snapshot, max_value_snapshot FROM pet_clinic_clinical_db.lab_test_results
 WHERE visit_service_detail_id = UUID_TO_BIN('<detailId>');
SELECT from_status, to_status, HEX(changed_by_user_id), notes FROM pet_clinic_clinical_db.pet_visit_status_histories
 WHERE visit_id = UUID_TO_BIN('<visitId>') ORDER BY id;     -- dòng RESULTS_READY có changed_by NULL
```
4. `GET /api/v1/clinical/lab-results/<detailId>` → mỗi chỉ số có `evaluation` LOW / NORMAL / HIGH.

Script: `python scripts/visit_check.py`, `python scripts/queue_check.py` (gồm ca hai KTV hoàn tất cùng lúc).

## 8. Tự kiểm tra

1. "Đang phân tích" được lưu ở cột nào? Nếu không có cột thì suy ra từ đâu?
2. Vì sao phải chụp `min_value_snapshot` / `max_value_snapshot`?
3. Hai KTV (Lab, CĐHA) hoàn tất cùng lúc: hai điều kiện nào giúp ca không kẹt ở `WAITING_RESULTS`?
4. Vì sao mọi thao tác CLS đều khóa "chỉ định trước, đợt khám sau"?
5. Vì sao `PatientCalledEvent` được gửi thẳng mà không qua outbox?
6. Bấm "Gọi" 3 lần thì vị trí phiếu trong hàng đợi có đổi không?
