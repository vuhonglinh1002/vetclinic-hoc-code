# UC-07: Thực hiện xét nghiệm và trả kết quả — học chi tiết từng file, từng method

> Tài liệu này chỉ trích **code có thật trong đồ án** (đã đối chiếu với mã nguồn hiện tại, số dòng `Lnnn` là số dòng thật).
> Nên đọc kèm: [README.md](README.md) (bản tóm tắt cùng thư mục) và [00_DUONG_DI_CHUNG](../00_DUONG_DI_CHUNG/README.md) (đường đi chung Gateway → Controller → Service).
> Đặc tả gốc: `docs/new docs/DAC_TA_USE_CASE_COT_LOI.md`, mục **UC-07** (dòng 478–493).

---

## 0. Cách học tài liệu này

1. Đọc **mục 1** để nắm UC-07 nói gì (10 bước, 2 rẽ nhánh, 3 ngoại lệ).
2. Đọc **mục 2** (bối cảnh trước UC-07) và **mục 3** (bản đồ file) để biết "có những file nào".
3. Đọc **mục 4** theo thứ tự A → K: mỗi mục là một thao tác của KTV, đi từ màn hình FE đến CSDL/Redis/RabbitMQ.
4. Đọc **mục 5–8** để gom lại: trạng thái, dữ liệu thay đổi, mã lỗi, test.
5. Làm **mục 10** (tự kiểm tra) mà không nhìn đáp án.

Ký hiệu: **[Khởi]** = phần của Khởi, **[Hiển]** = phần của Hiển (Redis Lua, outbox, listener phát phiếu).

---

## 1. UC-07 nói gì

| Mục | Nội dung |
|---|---|
| Tác nhân chính | Kỹ thuật viên Xét nghiệm (`LAB_TECHNICIAN`, ví dụ `ktv_lab_minh`, phòng P201) |
| Điều kiện tiên quyết | Đã đăng nhập đúng vai trò (BR-11); đợt khám ở **Chờ kết quả** (`WAITING_RESULTS`) và đã có **phiếu xếp hàng phòng Xét nghiệm** (BR-16) |
| Hậu điều kiện | (1) Kết quả đủ chỉ số được lưu **kèm khoảng tham chiếu theo loài, chụp lại lúc đó** (BR-13). (2) Dịch vụ xét nghiệm → **Đã hoàn thành**; phiếu đóng khi mọi dịch vụ trong phiếu xong hoặc hủy. (3) Nếu **mọi** dịch vụ cận lâm sàng (XN + CĐHA) đã xong/hủy → đợt khám → **Đã có kết quả** (`RESULTS_READY`) và phát **phiếu ưu tiên** cho Bác sĩ phụ trách |
| Bảo đảm tối thiểu | Lưu thất bại thì trạng thái dịch vụ, phiếu và đợt khám **giữ nguyên** |
| Quy tắc liên quan | BR-10, BR-11, BR-12, BR-13, BR-16, BR-18, BR-19 |

### 1.1. Luồng chính (10 bước) ↔ API ↔ method

| Bước UC | Hệ thống / KTV làm gì | API (qua Gateway :8080) | Method xử lý chính |
|---|---|---|---|
| 1 | KTV mở *Hàng đợi phòng Xét nghiệm*, bấm *Gọi lượt* | `GET /api/v1/clinical/lab-queue` rồi `POST /api/v1/clinical/queue-tickets/{ticketId}/call` | `ParaclinicServiceImpl.getQueue` rồi `QueueTicketServiceImpl.call` |
| 2 | Ghi nhận lượt gọi, báo chủ nuôi kèm số phòng | (cùng lời gọi trên, chạy tiếp bên trong) | `QueueTicketServiceImpl.callTicket` → `QueueRedisRepository.call` → `call_ticket.lua` → `PatientCalledEvent` |
| 3–4 | Bấm *Bắt đầu thực hiện*: phiếu → **Đang phục vụ**, các chỉ định → **Đang thực hiện** | `POST /api/v1/clinical/queue-tickets/{ticketId}/start` | `QueueTicketServiceImpl.start` |
| 5–6 | *Xác nhận đã lấy mẫu*: ghi mốc "Đã lấy mẫu" | `POST /api/v1/clinical/service-details/{detailId}/sample-collected` | `ParaclinicServiceImpl.markSampleCollected` |
| 7–8 | *Nhập kết quả*: hiện danh sách chỉ số + đơn vị + khoảng tham chiếu theo loài | `GET /api/v1/clinical/service-details/{detailId}/lab-form` | `ParaclinicServiceImpl.getLabForm` |
| 9–10 | Nhập đủ chỉ số, xác nhận → lưu, hoàn thành, đóng phiếu, kiểm tra chuyển `RESULTS_READY` | `POST /api/v1/clinical/lab-results/{detailId}` | `ParaclinicServiceImpl.submitLabResults` → `VisitSupport.evaluateParaclinicalCompletion` |

### 1.2. Rẽ nhánh và ngoại lệ trong đặc tả ↔ code

| Mã trong UC | Nội dung | Được xử lý ở đâu |
|---|---|---|
| **1.a** | Khách vắng khi gọi số → gọi phiếu khác, phiếu vắng **giữ nguyên vị trí** | `call_ticket.lua` chỉ tăng `calledCount` + ghi `lastCalledAt`, **không** đổi thứ tự/trạng thái (mục 4.B) |
| **3.a** | Hủy dịch vụ xét nghiệm chưa xong, nhập lý do (`CLINIC` hoặc `CUSTOMER`) | `ParaclinicServiceImpl.cancel` (mục 4.K) |
| **4.1** | Phiếu đã được KTV khác bắt đầu → từ chối, tải lại hàng đợi | `QueueTicketServiceImpl.start` ném `CLIN_1313` (mục 4.C) |
| **9.1** | Thiếu chỉ số bắt buộc / giá trị không hợp lệ → từ chối, báo chỉ số cần bổ sung | DTO validation (`SYS_1001`) + kiểm tra đủ gói trong `submitLabResults` (mục 4.F) |
| **10.1** | Chưa cấu hình khoảng tham chiếu cho loài → từ chối hoàn tất | `LAB_REFERENCE_NOT_FOUND` = `CLIN_1323` (mục 4.F) |

---

## 2. Bối cảnh: cái gì đã xảy ra TRƯỚC khi KTV có việc để làm

UC-07 không tự sinh ra việc. Chuỗi trước đó (không thuộc UC-07 nhưng **bắt buộc phải hiểu** để biết dữ liệu đầu vào đến từ đâu):

```
UC-06  Bác sĩ chỉ định "Tổng phân tích máu"  →  tạo visit_service_details (PENDING) + service_invoices (PENDING);
                                                  đợt khám IN_PROGRESS → WAITING_RESULTS
UC-10  Lễ tân thu tiền hóa đơn XN              →  service_invoices → PAID, ghi outbox ServiceInvoicePaidEvent (cùng giao dịch)
        OutboxRelay (500 ms) gửi RabbitMQ  ──►  QueueIssuerListener.onInvoicePaid (clinical tự nhận) [Hiển]
        └─ phát PHIẾU phòng LABORATORY trên Redis (issue_ticket.lua), gộp các dịch vụ XN cùng lần thu thành 1 phiếu
UC-07  ◄── KTV thấy phiếu trong hàng đợi phòng Xét nghiệm
```

Đoạn phát phiếu nằm trong [QueueIssuerListener.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueIssuerListener.java#L66) `issueForPaidInvoices` (L66–L103). Với nhánh phòng XN/CĐHA (L89–L100):

```java
List<UUID> ticketable = visit.getStatus() != VisitStatus.WAITING_RESULTS ? List.of() : detailIds.stream()
        .filter(id -> details.containsKey(id) && details.get(id).getStatus() == ServiceDetailStatus.PENDING
                && !alreadyTicketed.contains(id)).toList();
if (!ticketable.isEmpty()) {
    queue.issue(visit, type, null, priority, e.paidAt(), e.cashierId(), ticketable,
            QueueCoordinator.buildRoomKey(visit.getId(), type, ticketable), null);
}
```

Ý nghĩa: chỉ phát phiếu cho dịch vụ còn `PENDING`, ca còn `WAITING_RESULTS`, và chưa có phiếu (chống phát trùng bằng `buildRoomKey`). **Dịch vụ chưa nộp tiền thì không có phiếu, nên không hiện trong hàng đợi của KTV.**

**Dữ liệu seed** dùng để thử ([docs/schema_init.sql](../../../docs/schema_init.sql) dòng ~801–825): 4 chỉ số `WBC, RBC, HGB, PLT`; gói `LAB_CBC` gồm cả 4; khoảng tham chiếu theo loài, ví dụ **chó** WBC 6.00–17.00, RBC 5.50–8.50, HGB 12.00–18.00, PLT 200–500; **mèo** WBC 5.50–19.50, PLT 300–700.

---

## 3. Bản đồ file (đầy đủ) — mở theo thứ tự này khi đọc code

### 3.1. Frontend (`fe/src`)

| # | File | Method / thành phần | Vai trò trong UC-07 |
|---|---|---|---|
| 1 | [App.js](../../../fe/src/App.js#L87) | route `/lab/queue`, `/lab/entry/:detailId` (L87–L88) | Hai màn hình của KTV Lab |
| 2 | [constants/accessPolicy.js](../../../fe/src/constants/accessPolicy.js) | `ROLES.LAB_TECHNICIAN` (`home: '/lab/queue'`), `ROOM_ROLES` | Đăng nhập xong KTV Lab được đưa về `/lab/queue` |
| 3 | [pages/Paraclinic/QueuePage.js](../../../fe/src/pages/Paraclinic/QueuePage.js#L50) | `ROOM` (L13), `groupByTicket` (L38), `QueuePage` (L50), `call` (L63), `start` (L66), `sample` (L69), `CancelDialog` (L22) | Màn hình **hàng đợi**: Gọi / Bắt đầu / Đã lấy mẫu / Hủy |
| 4 | [pages/Paraclinic/EntryPage.js](../../../fe/src/pages/Paraclinic/EntryPage.js#L30) | `useQueueItem` (L16), `LabForm` (L30), `submit` (L34), `EntryPage` (L98) | Màn hình **nhập kết quả** |
| 5 | [api/endpoints.js](../../../fe/src/api/endpoints.js#L133) | `queueTicketsApi.call/start/callNext` (L133–L136), `paraclinicApi.labQueue/sampleCollected/cancel/labForm/saveLabResults` (L142–L149) | Ánh xạ hàm FE → URL |
| 6 | [lib/labels.js](../../../fe/src/lib/labels.js) | `QUEUE_STAGE`, `TICKET_PRIORITY`, `LAB_BADGE` | Nhãn tiếng Việt cho giai đoạn / ưu tiên |
| 7 | [contexts/NotificationContext](../../../fe/src/contexts/) | `useNotificationEvents` | Nhận thông báo STOMP để tự làm mới hàng đợi |

### 3.2. Gateway

| File | Dòng | Vai trò |
|---|---|---|
| [api-gateway/.../application.yml](../../../vetclinic-backend/api-gateway/src/main/resources/application.yml#L21) | L21–L24 | Route `clinical-service`: `Path=/api/v1/clinical/**,...` → `lb://clinical-service`. Không có trong whitelist ⇒ **bắt buộc JWT** |
| `JwtAuthenticationFilter` (cùng module) | – | Kiểm JWT, gắn `X-User-Id`, `X-User-Roles` (xem 00_DUONG_DI_CHUNG) |

### 3.3. clinical-service — luồng chính (`vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/`)

| # | File | Method (dòng) | Vai trò |
|---|---|---|---|
| 1 | [controller/ParaclinicController.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/ParaclinicController.java#L34) | `getLabQueue` L34, `markSampleCollected` L47, `cancel` L64, `getLabForm` L73, `getLabResults` L80, `submitLabResults` L90 | Cổng HTTP của hàng đợi phòng, lấy mẫu, form, lưu kết quả, hủy |
| 2 | [controller/QueueTicketController.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/QueueTicketController.java#L32) | `callNext` L32, `call` L39, `start` L57 | Cổng HTTP của thao tác trên phiếu |
| 3 | [service/impl/QueueTicketServiceImpl.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/QueueTicketServiceImpl.java#L81) | `callNext` L81, `call` L97, `callTicket` L109, `start` L138, `assertCanServe` L184, `resolveStation` L196, `findRoomNumber` L215 | Gọi số, bắt đầu phiếu |
| 4 | [service/impl/ParaclinicServiceImpl.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L139) | `getQueue` L139, `toItems` L180, `findLatestActions` L211, `determineLabStage` L220, `markSampleCollected` L249, `cancel` L286, `getLabForm` L329, `getLabResults` L354, `submitLabResults` L365, `lockForAction` L513, `assertOperator` L521, `setStatus` L532 | Phần nghiệp vụ XN: đọc hàng đợi, lấy mẫu, form, lưu kết quả, hủy |
| 5 | [service/VisitSupport.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitSupport.java#L64) | `lock` L64, `transition` L82, `recordDetailHistory` L104, `settleInvoiceOfCancelled` L137, `evaluateParaclinicalCompletion` L230 | Khóa đợt khám, đổi trạng thái, ghi lịch sử, quy tắc T06 |
| 6 | [service/VisitAssembler.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitAssembler.java#L98) | `findLabResults` L98, `toServiceDetail` L102, `toLabResultResponse` L125 | Entity → DTO, tính nhãn LOW/NORMAL/HIGH |
| 7 | [constant/LabEvaluation.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/constant/LabEvaluation.java#L56) | `of` L56 | Thuật toán so sánh với khoảng tham chiếu |
| 8 | [queue/QueueCoordinator.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueCoordinator.java#L75) **[Hiển]** | `findOpenTickets` L75, `findRoomTicket` L85, `refreshRoomTicketOf` L187, `startRoomTicketAfterCommit` L201, `endTicket` L212, `recordHistory` L218, `runAfterCommit` L250 | Cầu nối giao dịch MySQL ↔ Redis |
| 9 | [queue/QueueRedisRepository.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueRedisRepository.java#L87) **[Hiển]** | `call` L87, `start` L96, `finish` L103, `findTicket` L155, `findWaitingTickets` L160, `findTickets` L165, `executeWithRedisGuard` L224 | Gọi Lua + đọc Redis |
| 10 | [resources/queue/lua/](../../../vetclinic-backend/clinical-service/src/main/resources/queue/lua/) **[Hiển]** | `call_ticket.lua`, `start_ticket.lua`, `finish_ticket.lua` | Ba script nguyên tử dùng trong UC-07 |
| 11 | [queue/QueueKeys.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueKeys.java#L38) | `buildQueueKey` L38, `buildTicketKey` L59, `buildVisitKey` L50, `calculateScore` L68 | Quy ước tên khóa Redis |
| 12 | [queue/TicketView.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/TicketView.java#L39), `CallResult`, `QueueOutcome` | `TicketView.from` L39 | Đọc Hash Redis thành đối tượng Java |
| 13 | [queue/QueueIssuerListener.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueIssuerListener.java#L123) **[Hiển]** | `onResultsReady` L123 | Phát phiếu Bác sĩ `priority 1` sau T06 |
| 14 | [event/ClinicalRabbitConfig.java](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/event/ClinicalRabbitConfig.java#L28) | `RESULTS_READY_QUEUE` L28 | Queue + DLQ + binding `visit.results_ready` của clinical |

### 3.4. clinical-service — dữ liệu

| Loại | File | Ghi chú |
|---|---|---|
| Entity | [VisitServiceDetail](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/entity/VisitServiceDetail.java) | Chỉ định dịch vụ, `status`, có `@Version` |
| Entity | [VisitServiceDetailHistory](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/entity/VisitServiceDetailHistory.java) | Lịch sử thao tác (`action`) — nguồn để **suy ra** giai đoạn |
| Entity | [LabTestResult](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/entity/LabTestResult.java) | Một chỉ số = một dòng; có `minValueSnapshot`, `maxValueSnapshot` |
| Entity | [LabTestItem](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/entity/LabTestItem.java), [LabTestReferenceRange](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/entity/LabTestReferenceRange.java), [ServiceLabTestItem](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/entity/ServiceLabTestItem.java) | Danh mục chỉ số, khoảng tham chiếu theo loài (khóa kép `lab_test_item_id` + `species_id`), gói gồm những chỉ số nào |
| Entity | `PetVisit`, `PetVisitStatusHistory`, `QueueTicketHistory`, `ServiceCategory` (có `hasCode`, `isParaclinical`, `isInRoom`) | Đợt khám, lịch sử trạng thái, lịch sử phiếu, nhóm dịch vụ |
| Repository | [VisitServiceDetailRepository](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/repository/VisitServiceDetailRepository.java#L25) | `findByIdForUpdate` L25, `findInProgressByQueueType` L33, `countByVisitAndKindAndStatuses` L42 |
| Repository | [PetVisitRepository](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/repository/PetVisitRepository.java#L32) | `findByIdForUpdate` L32, `findWithPetById` L35, `existsByDoctorIdAndStatus` L92 |
| Repository | `LabTestResultRepository` (L125), `LabTestItemRepository` (L106), `LabTestReferenceRangeRepository` (`findByLabTestItemIdAndSpeciesId`, `findByLabTestItemIdIn`), `ServiceLabTestItemRepository.findItemIdsByServiceId`, `VisitServiceDetailHistoryRepository.findByVisitServiceDetailIdInOrderByIdAsc`, `QueueTicketHistoryRepository` | Truy vấn |
| Enum | `ServiceDetailStatus` (`OPEN = PENDING, IN_PROGRESS`), `ServiceDetailAction`, `TicketStatus`, `QueueType`, `ServiceKind`, `VisitStatus` (+ ma trận chuyển trạng thái L20–L34), `LabEvaluation` | |
| DTO vào | [LabResultRequest](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/LabResultRequest.java), [LabResultItemRequest](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/LabResultItemRequest.java), [CancelServiceRequest](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/CancelServiceRequest.java) | Có `@Valid` |
| DTO ra | `QueueItemResponse`, `QueueTicketResponse`, `ServiceDetailResponse`, `LabTestItemResponse`, `ReferenceRangeResponse`, `LabResultResponse` | |

### 3.5. common-library, notification-service, CSDL

| File | Vai trò |
|---|---|
| [common/event/PatientCalledEvent](../../../vetclinic-backend/common-library/src/main/java/com/vetclinic/common/event/PatientCalledEvent.java) | Sự kiện "gọi số" (`visit.patient_called`), **không qua outbox** |
| [common/event/DomainEventRabbitPublisher](../../../vetclinic-backend/common-library/src/main/java/com/vetclinic/common/event/DomainEventRabbitPublisher.java#L30) | `publish` L30: bắt sự kiện nội bộ **sau commit**, đẩy lên RabbitMQ |
| [common/event/ParaclinicalResultsReadyEvent](../../../vetclinic-backend/common-library/src/main/java/com/vetclinic/common/event/ParaclinicalResultsReadyEvent.java) | Sự kiện "đủ kết quả CLS" (`visit.results_ready`), **qua outbox** |
| `common/event/EventRouting` | Hằng routing key `VISIT_PATIENT_CALLED`, `VISIT_RESULTS_READY` |
| `common/event/outbox/OutboxWriter`, `OutboxRelay` | Ghi sự kiện cùng giao dịch / gửi RabbitMQ mỗi 500 ms |
| `common/exception/ErrorCode`, `AppException`, `GlobalExceptionHandler` | Mã lỗi và chuyển lỗi thành `ApiResponse` |
| `common/security/SecurityUtils`, `RoleCode` | `getCurrentUserId()`, `getCurrentRole()` |
| [notification/event/NotificationEventListener](../../../vetclinic-backend/notification-service/src/main/java/com/vetclinic/notification/event/NotificationEventListener.java#L216) | `onPatientCalled` L216, `onResultsReady` L295 |
| `notification/service/NotificationDispatcher` | `sendToUser` (L28), `sendToRole` (L34) → STOMP |
| [docs/schema_init.sql](../../../docs/schema_init.sql#L394) | `service_lab_test_items` L394, `lab_test_reference_ranges` L404, `visit_service_detail_histories` L543, `lab_test_results` L559 (có `UNIQUE (visit_service_detail_id, lab_test_item_id)`) |

---

## 4. Đi từng bước (A → K)

Mọi request đều qua: **FE → Gateway (kiểm JWT) → clinical-service (`HeaderAuthenticationFilter` dựng quyền) → `@PreAuthorize` ở Controller → Service**. Phần này chỉ nói đoạn *sau* Controller.

### A. Xem hàng đợi phòng Xét nghiệm — `GET /api/v1/clinical/lab-queue`

**FE:** `QueuePage` gọi `room.load()` = `paraclinicApi.labQueue` ([QueuePage.js:14,52](../../../fe/src/pages/Paraclinic/QueuePage.js#L52)). Trang tự làm mới theo hai cách: `usePolling(queue.refresh, 15000)` (15 giây) và `useNotificationEvents(..., ['PATIENT_CALLED','TICKET_ISSUED'])` (đẩy từ WebSocket).

**Controller** ([ParaclinicController.java:34](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/ParaclinicController.java#L34)):

```java
@GetMapping("/lab-queue")
@PreAuthorize("hasAnyRole('LAB_TECHNICIAN','VETERINARIAN','ADMIN')")
public ResponseEntity<ApiResponse<List<QueueItemResponse>>> getLabQueue() {
    return ResponseEntity.ok(ApiResponse.success(paraclinicService.getQueue(QueueType.LABORATORY)));
}
```

**Service** — `ParaclinicServiceImpl.getQueue` (L139–L168), `@Transactional(readOnly = true)`:

1. `requireParaclinical(queueType)` (L173): hàng đợi `DOCTOR` không dùng API này → `SYS_1001`.
2. **Phiếu đang chờ:** `redis.findWaitingTickets(LocalDate.now(clock), queueType, null)` (L143) → đọc ZSET `queue:{yyyyMMdd}:LABORATORY:ALL` (theo thứ tự score), rồi đọc Hash `ticket:{id}` của từng phiếu ([QueueRedisRepository L160](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueRedisRepository.java#L160)).
3. **Phiếu đang phục vụ** (`IN_SERVICE`): phiếu này đã **rời** ZSET (do `start_ticket.lua` `ZREM`), nên không đọc được bằng bước 2. Code tìm gián tiếp (L145–L151): lấy các chỉ định `IN_PROGRESS` của phòng (`detailRepository.findInProgressByQueueType`) → suy ra `visitId` → `queue.findOpenTickets(visitId)` (đọc tập `queue:visit:{visitId}`) → giữ phiếu cùng loại hàng đợi.
4. Sắp xếp (L155–L157): `priority` giảm dần, rồi `issuedAt`, rồi `ticketNo`.
5. Mỗi phiếu **bung** thành các dòng dịch vụ còn mở (L161–L166): chỉ giữ dịch vụ có `status ∈ OPEN` (`PENDING`, `IN_PROGRESS`) — dịch vụ đã hủy/xong của phiếu không hiện.
6. `toItems` (L180–L208) ghép thông tin thú cưng, loài, mã đợt khám; riêng phòng Lab tính **giai đoạn** bằng `determineLabStage`.

**Giai đoạn không có cột riêng**, suy ra từ `action` mới nhất của lịch sử:

```java
// ParaclinicServiceImpl L211-L228
private Map<UUID, ServiceDetailAction> findLatestActions(List<UUID> detailIds) {
    Map<UUID, ServiceDetailAction> latest = new HashMap<>();
    for (VisitServiceDetailHistory h : detailHistoryRepository.findByVisitServiceDetailIdInOrderByIdAsc(detailIds)) {
        latest.put(h.getVisitServiceDetailId(), h.getAction());   // đã sắp theo id tăng dần: dòng cuối thắng
    }
    return latest;
}
static String determineLabStage(VisitServiceDetail d, ServiceDetailAction latestAction) {
    if (d.getStatus() == ServiceDetailStatus.PENDING) return "QUEUED";
    if (d.getStatus() != ServiceDetailStatus.IN_PROGRESS) return null;
    return latestAction == ServiceDetailAction.SAMPLE_COLLECTED ? "ANALYZING" : "SAMPLING";
}
```

| `status` | action mới nhất | `stage` | Hiển thị FE |
|---|---|---|---|
| `PENDING` | `ORDERED` | `QUEUED` | Xếp hàng |
| `IN_PROGRESS` | `START_PROCESSING` | `SAMPLING` | Đang lấy mẫu |
| `IN_PROGRESS` | `SAMPLE_COLLECTED` | `ANALYZING` | Đang phân tích |

Redis lỗi khi đọc → `executeWithRedisGuard` (L224) đổi `DataAccessException` thành `AppException(QUEUE_UNAVAILABLE)` = `CLIN_1318` (503).

**FE gom nhóm:** `groupByTicket` (QueuePage.js L38) gộp các dòng cùng `ticketId` thành **một phiếu** (một lần Gọi, một lần Bắt đầu cho cả phiếu). Dòng `IN_PROGRESS` vào panel "Đang thực hiện", còn lại vào "Hàng đợi" (L77–L78).

---

### B. Gọi số — `POST /api/v1/clinical/queue-tickets/{ticketId}/call` (bước UC 1–2)

**FE:** nút "Gọi" / "Gọi lại" → `call(group)` (QueuePage.js L63) → `queueTicketsApi.call(ticketId)`. (Nút "Gọi số tiếp theo" → `callNext` → `POST .../call-next?queueType=LABORATORY`, cùng đường nhưng tự lấy phiếu đứng đầu.)

**Controller:** [QueueTicketController.java:39](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/QueueTicketController.java#L39) — `@PreAuthorize("hasAnyRole('VETERINARIAN','LAB_TECHNICIAN','IMAGING_TECHNICIAN')")` → `queueTicketService.call(id)`.

**Service** — [QueueTicketServiceImpl](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/QueueTicketServiceImpl.java#L97):

```java
// L97-L107
public QueueTicketResponse call(UUID ticketId) {
    UUID userId = SecurityUtils.getCurrentUserId();
    TicketView ticket = redis.findTicket(ticketId).orElseThrow(() -> new AppException(ErrorCode.TICKET_NOT_FOUND)); // CLIN_1312
    assertCanServe(ticket.queueType());          // LABORATORY chỉ LAB_TECHNICIAN, IMAGING chỉ IMAGING_TECHNICIAN, DOCTOR chỉ VETERINARIAN
    String room = findRoomNumber(userId);        // Feign sang auth-service, NGOÀI transaction
    if (ticket.queueType() == QueueType.DOCTOR && !userId.equals(ticket.doctorId())) throw ... NOT_ASSIGNED_DOCTOR;
    return callTicket(ticket, userId, room);
}
```

- `assertCanServe` (L184): `switch (type)` so với `SecurityUtils.getCurrentRole()`; sai → `ACCESS_DENIED` (`SYS_1003`).
- `findRoomNumber` (L215): `authClient.getUser(userId)` lấy `roomNumber` (ví dụ P201) để hiển thị cho khách. **Lỗi thì trả `null`**, không làm hỏng việc gọi số. Cố ý gọi Feign **ngoài** transaction (quy tắc của đồ án).

`callTicket` (L109–L130):

```java
if (ticket.status() != TicketStatus.WAITING) throw new AppException(ErrorCode.TICKET_NOT_WAITING);       // CLIN_1313
CallResult result = redis.call(ticket.id());     // call_ticket.lua
if (result.outcome() == QueueOutcome.NOT_FOUND)  throw new AppException(ErrorCode.TICKET_NOT_FOUND);
if (result.outcome() != QueueOutcome.OK)         throw new AppException(ErrorCode.TICKET_NOT_WAITING);
PetVisit visit = readTx.execute(s -> visitRepository.findWithPetById(ticket.visitId()).orElseThrow(...VISIT_NOT_FOUND));
Instant now = clock.instant();
eventPublisher.publishEvent(new PatientCalledEvent(UUID.randomUUID(), now, userId, "CALLED",
        resolveStation(ticket.queueType()),           // LABORATORY -> "LAB"
        visit.getId(), visit.getVisitCode(), visit.getPet().getId(), visit.getDoctorId(), ticket.id(), ticket.ticketNo(), room));
return toResponse(ticket, now, visit, room);
```

Vì sao **kiểm hai lần** (trạng thái ở Java rồi `result.outcome()` ở Lua)? Giữa lúc đọc phiếu và lúc chạy Lua, KTV khác có thể đã bắt đầu phiếu. Lua mới là nơi quyết định cuối cùng (nguyên tử). Test: `call_aTicketThatVanishedOrWasStartedBetweenTheReadAndTheLuaScript_isRefused`.

**Lua** — [call_ticket.lua](../../../vetclinic-backend/clinical-service/src/main/resources/queue/lua/call_ticket.lua) (toàn bộ, 9 dòng):

```lua
local status = redis.call('HGET', KEYS[1], 'status')
if not status then return { 'NOT_FOUND', '0' } end
if status ~= 'WAITING' then return { 'NOT_WAITING', '0' } end
local n = redis.call('HINCRBY', KEYS[1], 'calledCount', 1)
redis.call('HSET', KEYS[1], 'lastCalledAt', ARGV[1])
return { 'OK', tostring(n) }
```

⇒ **"Gọi" chỉ đổi 2 trường Hash** (`calledCount`, `lastCalledAt`). Không đụng ZSET (`ZADD/ZREM` không có), không đổi `status`. Đây chính là luồng rẽ nhánh **1.a**: gọi phiếu A mà khách vắng, bấm gọi phiếu B, A vẫn đứng nguyên chỗ. Phía Java, `QueueRedisRepository.call` (L87) truyền `clock.millis()` làm `ARGV[1]` và `parseOutcome` (L216) đổi chuỗi thành `QueueOutcome`.

**Vì sao `PatientCalledEvent` gửi thẳng, không qua outbox:** `eventPublisher.publishEvent` là sự kiện nội bộ của Spring; [DomainEventRabbitPublisher.publish](../../../vetclinic-backend/common-library/src/main/java/com/vetclinic/common/event/DomainEventRabbitPublisher.java#L30) (`@TransactionalEventListener(AFTER_COMMIT, fallbackExecution = true)`) đẩy lên RabbitMQ với routing key `visit.patient_called`. `call` không có transaction ghi → `fallbackExecution = true` làm sự kiện gửi ngay. Mất một lần gọi chỉ làm màn hình chưa cập nhật (KTV bấm lại là xong), không sai dữ liệu nên **không cần** outbox. Chỉ có 2 sự kiện đi đường này: `PatientCalledEvent` và `QueueTicketIssuedEvent`.

**notification-service** — [NotificationEventListener.onPatientCalled](../../../vetclinic-backend/notification-service/src/main/java/com/vetclinic/notification/event/NotificationEventListener.java#L216) (L216–L243):

- `station = "LAB"` → `place = "phòng Xét nghiệm"`; có `roomNumber` thì `"phòng Xét nghiệm (phòng P201)"`.
- Gửi **chủ nuôi**: `dispatcher.sendToUser(owner, "Mời vào ...", Severity.CRITICAL)` — nội dung "Mời số {ticketNo} ({tên thú cưng}) vào ...".
- Gửi **nhân viên**: `dispatcher.sendToRole(RoleCode.LAB_TECHNICIAN, ...)` để các màn hình KTV tự làm mới (đó là lý do FE nghe `PATIENT_CALLED`).
- `processed.runOnce("push:" + eventId, ...)`: chống xử lý trùng cùng một sự kiện.

---

### C. Bắt đầu phiếu — `POST /api/v1/clinical/queue-tickets/{ticketId}/start` (bước UC 3–4, ngoại lệ 4.1)

**Controller:** [QueueTicketController.java:57](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/QueueTicketController.java#L57), `hasAnyRole('LAB_TECHNICIAN','IMAGING_TECHNICIAN')`.

**Service** — [QueueTicketServiceImpl.start](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/QueueTicketServiceImpl.java#L138) (L138–L179). Method **không** `@Transactional`; phần ghi chạy trong `tx.execute(...)` (`TransactionTemplate`, `READ_COMMITTED`, khởi tạo ở constructor L73–L74).

*Tiền kiểm (ngoài transaction, L140–L149):*

```java
TicketView peek = redis.findTicket(ticketId).orElseThrow(... TICKET_NOT_FOUND);    // CLIN_1312
if (peek.queueType() == QueueType.DOCTOR) throw new AppException(INVALID_INPUT_DATA, "Phiếu phòng Bác sĩ bắt đầu bằng ...");
assertCanServe(peek.queueType());
if (peek.status() != TicketStatus.WAITING) throw new AppException(TICKET_NOT_WAITING);   // CLIN_1313
```

*Trong transaction (L150–L178), theo đúng thứ tự khóa:*

```java
List<UUID> detailIds = peek.vsdIds().stream().sorted().toList();              // (1) SẮP XẾP id
List<VisitServiceDetail> details = detailIds.stream()
        .map(id -> detailRepository.findByIdForUpdate(id).orElseThrow(...SERVICE_DETAIL_NOT_FOUND)).toList();  // (2) khóa từng chỉ định
PetVisit visit = support.lock(peek.visitId());                                // (3) rồi MỚI khóa đợt khám
if (visit.getStatus() != VisitStatus.WAITING_RESULTS) throw INVALID_STATUS_TRANSITION;   // CLIN_1305
boolean started = false;
for (VisitServiceDetail d : details) {
    if (d.getStatus() == ServiceDetailStatus.PENDING) {
        d.setStatus(ServiceDetailStatus.IN_PROGRESS);
        detailRepository.save(d);
        support.recordDetailHistory(d.getId(), PENDING, IN_PROGRESS, ServiceDetailAction.START_PROCESSING, userId, null);
        started = true;
    }
}
if (!started) throw new AppException(ErrorCode.TICKET_NOT_WAITING, "Phiếu không còn dịch vụ nào chờ thực hiện");
queue.startRoomTicketAfterCommit(ticketId);                                    // (4) Lua sau commit
```

Điểm cần thuộc:

1. **Vì sao khóa "chỉ định trước, đợt khám sau", và sắp xếp id:** mọi thao tác cận lâm sàng (`start`, `markSampleCollected`, `submitLabResults`, `cancel`, …) đều khóa theo **cùng một thứ tự**. Nếu thao tác A khóa chỉ định→đợt khám còn B khóa đợt khám→chỉ định thì hai bên chờ nhau mãi (deadlock). Sắp xếp `id` để hai phiếu cùng chứa nhiều chỉ định cũng khóa theo thứ tự thống nhất.
2. **Ngoại lệ 4.1 (hai KTV cùng bấm "Bắt đầu"):** người đầu đổi chỉ định sang `IN_PROGRESS`; người sau chờ khóa, sau đó thấy không còn `PENDING` → `started == false` → `CLIN_1313`. FE (`action.run`) hiện lỗi và `queue.refresh()`.
3. **Bắt đầu cả phiếu:** vòng `for` chuyển **mọi** chỉ định `PENDING` của phiếu (kể cả khi phiếu gộp nhiều dịch vụ XN) — đúng bước UC 4 "chuyển các chỉ định trong phiếu sang Đang thực hiện".
4. **Lịch sử:** `recordDetailHistory` ghi `START_PROCESSING` → đây chính là tín hiệu để `determineLabStage` ra `SAMPLING`.
5. **Redis chạy SAU commit:** [QueueCoordinator.startRoomTicketAfterCommit](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueCoordinator.java#L201) → `runAfterCommit` (L250) đăng ký `TransactionSynchronization.afterCommit`. Nếu rollback thì Lua **không bao giờ chạy**, Redis và MySQL không lệch. Lua lỗi sau commit chỉ ghi log (`runIgnoringErrors`, L264); MySQL vẫn đúng, `QueueRebuildJob` sửa lệch Redis về sau.

**Lua** — [start_ticket.lua](../../../vetclinic-backend/clinical-service/src/main/resources/queue/lua/start_ticket.lua) (phần dùng cho phiếu phòng):

```lua
local f = redis.call('HMGET', KEYS[1], 'status', 'queueType', 'serviceDate', 'doctorId')
if not f[1] then return 'NOT_FOUND' end
if f[1] ~= 'WAITING' then return 'NOT_WAITING' end
local owner = 'ALL'                                         -- phòng XN / CĐHA: chủ hàng đợi là 'ALL'
...                                                         -- (nhánh DOCTOR: khóa queue:busy, không áp dụng cho Lab)
redis.call('HSET', KEYS[1], 'status', 'IN_SERVICE', 'startedAt', ARGV[2])
redis.call('ZREM', 'queue:' .. f[3] .. ':' .. f[2] .. ':' .. owner, ARGV[1])
return 'OK'
```

⇒ Phiếu đổi `status = IN_SERVICE`, ghi `startedAt`, và **rời ZSET chờ**. Đó là lý do mục A phải tìm phiếu đang phục vụ qua đường vòng (chỉ định `IN_PROGRESS` → tập `queue:visit:{id}`).

**Phản hồi:** `toResponse(peek, null, withPet, null, TicketStatus.IN_SERVICE)` (L177) — trả phiếu với `status = IN_SERVICE` ngay dù Lua chưa chạy (vì Lua chạy sau commit).

---

### D. Xác nhận đã lấy mẫu — `POST /api/v1/clinical/service-details/{detailId}/sample-collected` (bước UC 5–6)

**FE:** nút "Đã lấy mẫu" chỉ hiện khi `kind === 'lab' && row.stage === 'SAMPLING'` ([QueuePage.js:89](../../../fe/src/pages/Paraclinic/QueuePage.js#L89)) → `sample(item)` (L69) → `paraclinicApi.sampleCollected(item.serviceDetailId)`.

**Controller:** [ParaclinicController.java:47](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/ParaclinicController.java#L47), `hasRole('LAB_TECHNICIAN')`.

**Service** — `ParaclinicServiceImpl.markSampleCollected` (L249–L267), `@Transactional(isolation = READ_COMMITTED)`:

```java
UUID actor = SecurityUtils.getCurrentUserId();
Ctx c = lockForAction(detailId);                 // khóa chỉ định rồi đợt khám (L513)
assertOperator(c.detail(), false);               // chỉ LAB_TECHNICIAN cho dịch vụ Lab
if (!...hasCode(ServiceCategory.LABORATORY)) throw INVALID_SERVICE_DETAIL_STATUS("Chỉ xét nghiệm mới có bước lấy mẫu");
requireDetailStatus(c.detail(), ServiceDetailStatus.IN_PROGRESS, "...");     // phải đã Bắt đầu
requireVisitWaitingResults(c.visit());                                        // CLIN_1305
if (findLatestActions(List.of(detailId)).get(detailId) == ServiceDetailAction.SAMPLE_COLLECTED)
    throw INVALID_SERVICE_DETAIL_STATUS("Đã ghi nhận lấy mẫu cho chỉ định này rồi");
support.recordDetailHistory(detailId, IN_PROGRESS, IN_PROGRESS, ServiceDetailAction.SAMPLE_COLLECTED, actor, null);
return assembler.toServiceDetail(c.detail());
```

Điểm cần thuộc:

- **Chỉ thêm 1 dòng lịch sử**, `from = to = IN_PROGRESS`. **Không có cột "đã lấy mẫu"** và `status` không đổi. Lần tải hàng đợi sau, `determineLabStage` thấy action cuối là `SAMPLE_COLLECTED` → `ANALYZING`. Lợi ích: lịch sử thao tác cũng chính là trạng thái, không có hai nguồn sự thật lệch nhau.
- **"Cập nhật trạng thái sẵn sàng liên phòng cho CĐHA" (bước UC 6):** không có lệnh "đẩy" nào. Phòng CĐHA tự đọc `determineLabBadge` ([ParaclinicServiceImpl L234](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L234)): ca còn dịch vụ Lab `IN_PROGRESS` mà chưa `SAMPLE_COLLECTED` → huy hiệu `SAMPLING`; đã lấy mẫu hết → `SAMPLE_COLLECTED` (sẵn sàng chụp); không có dịch vụ Lab đang làm → `null`.
- Chống bấm hai lần: kiểm tra action cuối (dòng "Đã ghi nhận lấy mẫu cho chỉ định này rồi").

---

### E. Mở form nhập — `GET /api/v1/clinical/service-details/{detailId}/lab-form` (bước UC 7–8)

**FE:** KTV bấm "Nhập kết quả" (`Link to /lab/entry/{detailId}`, QueuePage.js L90). `EntryPage` (EntryPage.js L98) gọi `useQueueItem` (L16) để tìm dòng trong hàng đợi, nếu `status !== 'IN_PROGRESS'` thì báo "Dịch vụ chưa được bắt đầu" (L107). Sau đó `LabForm` (L30) gọi `paraclinicApi.labForm(detailId)`.

**Service** — `ParaclinicServiceImpl.getLabForm` (L329–L352), `readOnly`:

```java
VisitServiceDetail detail = detailRepository.findById(detailId).orElseThrow(...SERVICE_DETAIL_NOT_FOUND);
assertOperator(detail, true);                                       // Lab tech hoặc Bác sĩ
if (!...hasCode(ServiceCategory.LABORATORY)) throw INVALID_SERVICE_DETAIL_STATUS("Chỉ định này không phải xét nghiệm");
PetVisit visit = visitRepository.findWithPetById(detail.getVisitId()).orElseThrow(...);
Short speciesId = visit.getPet().getSpecies().getId();
Set<Short> configured = new HashSet<>(serviceLabItemRepository.findItemIdsByServiceId(detail.getService().getId()));
List<LabTestItem> items = labTestItemRepository.findAllByOrderByCodeAsc().stream()
        .filter(i -> configured.isEmpty() || configured.contains(i.getId())).toList();
Map<Short, List<ReferenceRangeResponse>> ranges = ... rangeRepository.findByLabTestItemIdIn(...)
        .stream().filter(r -> r.getSpecies().getId().equals(speciesId))      // chỉ khoảng của LOÀI thú cưng này
        .collect(groupingBy(...));
return items.stream().map(i -> new LabTestItemResponse(i.getId(), i.getCode(), i.getName(), i.getUnit(),
        i.getDescription(), i.isActive(), ranges.getOrDefault(i.getId(), List.of()))).toList();
```

- Chỉ số của gói lấy từ `service_lab_test_items`. **Quy ước:** dịch vụ không có dòng cấu hình nào ⇒ coi như gồm **mọi** chỉ số (`configured.isEmpty()`).
- Khoảng tham chiếu **lọc theo loài** (so `species.id`): chó và mèo có khoảng khác nhau (xem seed ở mục 2).
- Chỉ số **không có khoảng cho loài đó** vẫn xuất hiện nhưng `ranges = []` (FE hiện "—"); lúc lưu sẽ gặp `CLIN_1323`.

**FE render** (EntryPage.js L43–L53): bảng Chỉ số | Khoảng tham chiếu (`range.minValue – range.maxValue unit`) | Giá trị đo (`<Input type="number" step="0.01" min="0">`) | Ghi chú.

---

### F. Lưu kết quả — `POST /api/v1/clinical/lab-results/{detailId}` (bước UC 9–10, ngoại lệ 9.1, 10.1) — **phần quan trọng nhất**

**FE** — `LabForm.submit` ([EntryPage.js:34](../../../fe/src/pages/Paraclinic/EntryPage.js#L34)): lọc các ô đã nhập; không có ô nào → "Nhập ít nhất một chỉ số."; có giá trị không phải số hoặc âm → "Giá trị đo phải là số không âm."; ngược lại dựng

```js
const items = entries.map(([id, entry]) => ({ labTestItemId: id, resultValue: Number(entry.value), notes: blankToNull(entry.notes || '') }));
paraclinicApi.saveLabResults(detailId, items)   // POST .../lab-results/{detailId}  body { results: items }
```

Thành công → `onDone()` quay về `/lab/queue` (`back`, EntryPage.js L103).

> Lưu ý: FE chỉ kiểm tra "ít nhất một chỉ số". Việc **bắt buộc đủ chỉ số của gói** nằm ở backend (xem bước (e) bên dưới). Nếu KTV nhập thiếu, backend trả `SYS_1001` kèm danh sách mã chỉ số còn thiếu, FE hiện nguyên thông báo.

**Body mẫu** (như `e2e/backend_v4.mjs:39`):

```json
{ "results": [
  { "labTestItemId": 1, "resultValue": 9.5 },
  { "labTestItemId": 2, "resultValue": 6.8, "notes": "mẫu hơi tan huyết" },
  { "labTestItemId": 3, "resultValue": 14.0 },
  { "labTestItemId": 4, "resultValue": 310 } ] }
```

**Tầng DTO** — [LabResultRequest](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/LabResultRequest.java), [LabResultItemRequest](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/dto/request/LabResultItemRequest.java). `@Valid` ở Controller (L92) kích hoạt Bean Validation trước khi vào Service:

| Trường | Ràng buộc | Lỗi |
|---|---|---|
| `results` | `@NotEmpty` ("Phải nhập ít nhất một chỉ số"), `@Size(max = 50)`, `List<@Valid ...>` | `SYS_1001` (400) |
| `labTestItemId` | `@NotNull` | `SYS_1001` |
| `resultValue` | `@NotNull`, `@DecimalMin("0.00")` (không âm), `@Digits(integer = 6, fraction = 2)` | `SYS_1001` |
| `notes` | `@Size(max = 500)` | `SYS_1001` |

`@JsonAlias("items")` / `@JsonAlias("value")`: vẫn nhận tên cũ của body (tương thích ngược).

**Controller:** [ParaclinicController.java:90](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/ParaclinicController.java#L90): `@PostMapping({"/lab-results/{id}", "/service-details/{id}/lab-results"})` (đường dẫn thứ hai là đường cũ còn giữ), `@PreAuthorize("hasRole('LAB_TECHNICIAN')")` — **chỉ KTV Lab**, Bác sĩ không nhập được.

**Service** — [ParaclinicServiceImpl.submitLabResults](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/impl/ParaclinicServiceImpl.java#L365) (L365–L428). Đọc theo từng khối:

**Khối 1 — mở giao dịch, khóa, kiểm điều kiện (L366–L376)**

```java
@Transactional(isolation = Isolation.READ_COMMITTED)
public ServiceDetailResponse submitLabResults(UUID detailId, LabResultRequest request) {
    UUID actor = SecurityUtils.getCurrentUserId();
    Ctx c = lockForAction(detailId);                          // lệnh ĐẦU TIÊN của transaction
    assertOperator(c.detail(), false);                        // đúng vai trò LAB_TECHNICIAN cho dịch vụ Lab, SYS_1003
    if (!c.detail().getService().getCategory().hasCode(ServiceCategory.LABORATORY)) throw ...; // CLIN_1322
    requireDetailStatus(c.detail(), ServiceDetailStatus.IN_PROGRESS, "Phải bắt đầu thực hiện ...");   // CLIN_1322
    requireVisitWaitingResults(c.visit());                    // CLIN_1305
```

- `lockForAction` (L513): `detailRepository.findByIdForUpdate(detailId)` (khóa chỉ định, `PESSIMISTIC_WRITE`, không fetch join để khỏi khóa lây sang bảng danh mục `services`) rồi `support.lock(detail.getVisitId())` = `visitRepository.findByIdForUpdate` (khóa đợt khám). Trả `record Ctx(detail, visit)`.
- Vì chỉ định phải `IN_PROGRESS` ⇒ **không thể lưu kết quả nếu chưa "Bắt đầu"**, và lưu xong lần hai bị chặn (chỉ định đã `COMPLETED`) — nên bấm đúp không sinh kết quả trùng.

**Khối 2 — kiểm tra đầu vào theo nghiệp vụ (L378–L387)**

```java
List<Short> itemIds = request.results().stream().map(LabResultItemRequest::labTestItemId).toList();
if (new HashSet<>(itemIds).size() != itemIds.size()) throw INVALID_INPUT_DATA("Mỗi chỉ số chỉ được nhập một lần");
Map<Short, LabTestItem> items = labTestItemRepository.findAllById(itemIds).stream().collect(toMap(LabTestItem::getId, i -> i));
Set<Short> allowed = new HashSet<>(serviceLabItemRepository.findItemIdsByServiceId(c.detail().getService().getId()));
Short speciesId = c.visit().getPet().getSpecies().getId();       // khoảng tham chiếu phụ thuộc LOÀI
```

**Khối 3 — duyệt từng chỉ số, dựng bản ghi (L389–L412)**

```java
for (LabResultItemRequest item : request.results()) {
    LabTestItem labItem = items.get(item.labTestItemId());
    if (labItem == null) throw new AppException(ErrorCode.LAB_ITEM_NOT_FOUND);                          // CLIN_1326
    if (!allowed.isEmpty() && !allowed.contains(labItem.getId()))
        throw new AppException(ErrorCode.LAB_ITEM_NOT_IN_SERVICE, "Chỉ số " + ... );                    // CLIN_1319
    LabTestReferenceRange range = rangeRepository.findByLabTestItemIdAndSpeciesId(labItem.getId(), speciesId)
            .orElseThrow(() -> new AppException(ErrorCode.LAB_REFERENCE_NOT_FOUND, "Chưa cấu hình khoảng tham chiếu ..."));  // CLIN_1323 (ngoại lệ 10.1)
    results.add(LabTestResult.builder()
            .visitServiceDetailId(detailId).labTestItem(labItem).resultValue(item.resultValue())
            .minValueSnapshot(range.getMinValue()).maxValueSnapshot(range.getMaxValue())    // BR-13: CHỤP khoảng tham chiếu
            .performedBy(actor).notes(convertBlankToNull(item.notes())).build());
}
```

- **Snapshot (BR-13):** `minValueSnapshot` / `maxValueSnapshot` được **sao chép** từ `lab_test_reference_ranges` vào dòng kết quả. Nếu Admin sửa khoảng tham chiếu tháng sau, kết quả cũ vẫn hiển thị theo khoảng của thời điểm xét nghiệm.
- `allowed.isEmpty()` = dịch vụ chưa cấu hình gói ⇒ nhận mọi chỉ số (khớp quy ước ở mục E).

**Khối 4 — bắt buộc nhập đủ gói (L413–L421) — ngoại lệ 9.1**

```java
Set<Short> missing = new HashSet<>(allowed);
missing.removeAll(items.keySet());
if (!missing.isEmpty()) {
    String codes = labTestItemRepository.findAllById(missing).stream().map(LabTestItem::getCode).sorted().collect(joining(", "));
    throw new AppException(ErrorCode.INVALID_INPUT_DATA, "Phải nhập đủ các chỉ số của gói xét nghiệm, còn thiếu: " + ...);
}
```

Ví dụ nhập WBC, RBC mà bỏ HGB, PLT → `SYS_1001`, "còn thiếu: HGB, PLT". Vì ném `AppException` trong `@Transactional` ⇒ rollback toàn bộ ⇒ chưa có gì được lưu (đúng "bảo đảm tối thiểu" của UC).

**Khối 5 — ghi và hoàn tất (L422–L427)**

```java
labResultRepository.saveAll(results);                                                          // INSERT lab_test_results x N
setStatus(c.detail(), ServiceDetailStatus.COMPLETED, ServiceDetailAction.COMPLETED, actor, null);   // L532
queue.refreshRoomTicketOf(c.visit().getId(), detailId);                                        // đóng phiếu nếu xong hết
support.evaluateParaclinicalCompletion(c.visit(), actor);                                      // T06
return assembler.toServiceDetail(c.detail());
```

- `setStatus` (L532–L537): đổi `detail.status`, `detailRepository.save`, rồi `support.recordDetailHistory(..., COMPLETED, ...)` — cả hai cùng giao dịch.
- `UNIQUE (visit_service_detail_id, lab_test_item_id)` ở CSDL là **lớp chặn cuối** cho nhập trùng (nếu hai request lọt qua đồng thời); thực tế đã bị chặn sớm hơn bởi khóa dòng + trạng thái.
- **Không lưu nhãn LOW/NORMAL/HIGH** (quy chuẩn đồ án: không lưu giá trị suy ra được) — xem mục J.

---

### G. Quy tắc T06: khi nào đợt khám sang `RESULTS_READY` — `VisitSupport.evaluateParaclinicalCompletion`

[VisitSupport.java:230](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitSupport.java#L230):

```java
public void evaluateParaclinicalCompletion(PetVisit visit, UUID actorId) {
    if (visit.getStatus() != VisitStatus.WAITING_RESULTS) return;
    long open = detailRepository.countByVisitAndKindAndStatuses(visit.getId(), ServiceKind.PARACLINICAL, ServiceDetailStatus.OPEN);
    if (open > 0) return;
    UUID doctorId = visit.getDoctorId();
    transition(visit, VisitStatus.RESULTS_READY, null,
            "Đã có đủ kết quả cận lâm sàng: hệ thống tự chuyển và phát phiếu ưu tiên vào hàng đợi Bác sĩ");
    UUID petId = visit.getPet().getId();
    outboxWriter.write(OUTBOX_AGGREGATE, visit.getId(), new ParaclinicalResultsReadyEvent(UuidV7.generate(clock), clock.instant(), null,
            visit.getId(), visit.getVisitCode(), doctorId, petId));
}
```

Từng dòng:

1. Không còn `WAITING_RESULTS` thì thoát (idempotent).
2. `countByVisitAndKindAndStatuses` ([VisitServiceDetailRepository L42](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/repository/VisitServiceDetailRepository.java#L42)) đếm chỉ định **cận lâm sàng** (`service_categories.queue_type IN ('LABORATORY','IMAGING')`) còn `PENDING`/`IN_PROGRESS`. **Gồm cả XN lẫn CĐHA** — ca có 1 XN + 1 CĐHA thì phải xong cả hai.
3. `open > 0` → chưa đủ, thoát.
4. `transition` (L82): kiểm tra `from.canTransitionTo(to)` theo ma trận [VisitStatus L22–L34](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/constant/VisitStatus.java#L22) (`WAITING_RESULTS → RESULTS_READY | COMPLETED`), đổi trạng thái, rồi `recordVisitHistory` với **`actorId = null`** ⇒ dòng `pet_visit_status_histories` có `changed_by_user_id` rỗng = **hệ thống tự chuyển**.
5. `outboxWriter.write(...)`: ghi dòng `outbox_events` **trong cùng giao dịch** (không gọi RabbitMQ trực tiếp). `actorUserId = null` trong sự kiện.

**Vì sao phải `READ_COMMITTED` và "khóa trước, đếm sau"** (kịch bản đua tranh, test bắt buộc của đồ án): ca có 1 XN + 1 CĐHA; KTV Lab và KTV CĐHA bấm "Lưu" cùng lúc.

- Nếu **đếm trước rồi mới khóa**: mỗi bên đếm thấy 1 dịch vụ còn mở (của bên kia, chưa commit) ⇒ không ai chuyển `RESULTS_READY` ⇒ ca **kẹt mãi** ở `WAITING_RESULTS`.
- Code **khóa dòng `pet_visits` trước** (trong `lockForAction`). Bên đến sau phải chờ bên đến trước commit rồi mới đếm.
- Ở mức mặc định **REPEATABLE READ** của MySQL, bên đến sau vẫn đọc "ảnh chụp" lúc bắt đầu giao dịch, nên vẫn đếm ra 1. **READ_COMMITTED** làm mỗi câu `SELECT` thấy dữ liệu mới commit nhất ⇒ đếm ra 0 ⇒ chuyển `RESULTS_READY`.

Hai điều kiện cùng phải đúng: (1) khóa trước khi đếm, (2) `READ_COMMITTED`. Đây là lý do mọi method ghi trong `ParaclinicServiceImpl` đều có `isolation = READ_COMMITTED`, và `QueueTicketServiceImpl.tx` cũng vậy.

---

### H. Đóng phiếu phòng — `QueueCoordinator.refreshRoomTicketOf`

[QueueCoordinator.java:187](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueCoordinator.java#L187):

```java
public void refreshRoomTicketOf(UUID visitId, UUID detailId) {
    findRoomTicket(visitId, detailId).ifPresent(ticket -> {
        List<VisitServiceDetail> details = detailRepository.findAllById(ticket.vsdIds());
        boolean anyPending = details.stream().anyMatch(d -> d.getStatus() == ServiceDetailStatus.PENDING);
        boolean anyOpen    = details.stream().anyMatch(d -> ServiceDetailStatus.OPEN.contains(d.getStatus()));
        if (ticket.status() == TicketStatus.WAITING && !anyPending)        endTicket(ticket, TicketStatus.CANCELLED, "Mọi dịch vụ của phiếu đã bị hủy");
        else if (ticket.status() == TicketStatus.IN_SERVICE && !anyOpen)   endTicket(ticket, TicketStatus.DONE, null);
    });
}
```

- `findRoomTicket` (L85): tìm phiếu phòng (không phải `DOCTOR`) đang mở có chứa `detailId`, đọc qua `findOpenTickets(visitId)` (tập `queue:visit:{visitId}` trên Redis).
- Phiếu **đang phục vụ** (`IN_SERVICE`) mà **không còn dịch vụ mở** ⇒ `DONE` (đúng UC: "phiếu kết thúc khi mọi dịch vụ trong phiếu đã xong hoặc hủy"). Phiếu gộp 2 dịch vụ XN: xong dịch vụ 1 thì `anyOpen` còn `true` → phiếu **chưa** đóng; xong dịch vụ 2 mới đóng.
- Phiếu **đang chờ** mà mọi dịch vụ bị hủy (không còn `PENDING`) ⇒ `CANCELLED` (đi theo luồng hủy, mục K).

`endTicket` (L212) làm hai việc **tách giao dịch**:

```java
private void endTicket(TicketView t, TicketStatus finalStatus, String reason) {
    recordHistory(t, finalStatus, reason);          // (1) ghi queue_ticket_histories TRONG giao dịch
    runAfterCommit(() -> redis.finish(t.id()));     // (2) xóa phiếu khỏi Redis SAU commit
}
```

- `recordHistory` (L218): bỏ qua nếu `histories.existsByTicketId` (idempotent); kiểm tra trùng `(queue_type, service_date, ticket_no)`; rồi `histories.save(QueueTicketHistory...)` với `finalStatus`, `calledCount`, `startedAt`, `endedAt`, `detailIds`...
- `redis.finish` → [finish_ticket.lua](../../../vetclinic-backend/clinical-service/src/main/resources/queue/lua/finish_ticket.lua): `ZREM` khỏi hàng chờ, `SREM` khỏi `queue:visit:{visitId}`, `DEL ticket:{id}`; trả 1 nếu phiếu còn tồn tại, 0 nếu đã xóa (chạy lại vẫn an toàn).

Thứ tự `refreshRoomTicketOf` → `evaluateParaclinicalCompletion` trong `submitLabResults` có ý nghĩa: phiếu phòng đóng trước, rồi mới xét chuyển `RESULTS_READY`, nên khi phiếu Bác sĩ được phát (mục I) thì phiếu phòng đã sạch.

---

### I. Sau `RESULTS_READY`: từ outbox đến phiếu Bác sĩ và thông báo **[Hiển]**

```
submitLabResults (TX) ─ghi─► outbox_events (ParaclinicalResultsReadyEvent)   // cùng TX với việc đổi RESULTS_READY
        │ commit
        ▼ OutboxRelay (mỗi 500 ms, chờ publisher confirm) ─► exchange clinic.events, routing key "visit.results_ready"
        ├─► queue "clinical-service.visit.results_ready"   ─► QueueIssuerListener.onResultsReady
        └─► queue "notification-service.visit.results_ready" ─► NotificationEventListener.onResultsReady
```

**1) Phát phiếu Bác sĩ** — [QueueIssuerListener.onResultsReady](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueIssuerListener.java#L123) (L123–L133):

```java
@RabbitListener(queues = ClinicalRabbitConfig.RESULTS_READY_QUEUE)
public void onResultsReady(ParaclinicalResultsReadyEvent event) {
    tx.executeWithoutResult(s -> {
        PetVisit visit = visitRepository.findByIdForUpdate(event.visitId()).orElse(null);
        if (visit == null || visit.getStatus() != VisitStatus.RESULTS_READY || queue.findActiveDoctorTicket(visit.getId()).isPresent()) return;
        queue.issue(visit, QueueType.DOCTOR, visit.getDoctorId(), 1, event.occurredAt(), null, List.of(),
                QueueCoordinator.buildDoctorKey(visit.getId(), true), null);
    });
}
```

- Đọc lại trạng thái từ MySQL (không tin payload) và khóa dòng đợt khám; chỉ phát khi ca vẫn `RESULTS_READY` và chưa có phiếu Bác sĩ còn hiệu lực.
- `priority = 1`, `doctorId = Bác sĩ khám chính`, `vsdIds = List.of()` (phiếu Bác sĩ không gắn dịch vụ), không thu tiền. Điểm Redis `score = (2 − priority) × 10^13 + epochMillis` ([QueueKeys.calculateScore L68](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/queue/QueueKeys.java#L68)) ⇒ phiếu `priority 1` đứng trước ca thường (`0`), chỉ sau cấp cứu (`2`).
- Khóa chống phát trùng `buildDoctorKey(visitId, true)` = `visit:{visitId}:DOCTOR:RESULTS`.
- **Phiếu giai đoạn 2 nhận SỐ MỚI** (không giữ số cũ) — thiết kế đã chốt.
- Lỗi (ví dụ Redis chết) → ném lên để RabbitMQ thử lại 3 lần rồi vào DLQ; `QueueReconcileJob` (60 giây) bù phiếu.

**2) Thông báo** — [NotificationEventListener.onResultsReady](../../../vetclinic-backend/notification-service/src/main/java/com/vetclinic/notification/event/NotificationEventListener.java#L295) (L295–L311):

- Gửi Bác sĩ khám chính (`dispatcher.sendToUser(event.doctorId(), ...)`): "Có ca đã đủ kết quả cận lâm sàng", `Severity.WARNING`.
- Gửi chủ nuôi: "Đã có kết quả cận lâm sàng ... Vui lòng quay lại phòng khám {số phòng} và chờ bác sĩ gọi số." (số phòng lấy từ `UserSummary.roomNumber` của Bác sĩ).
- `NotificationDispatcher.sendToUser/sendToRole` đẩy qua STOMP (`convertAndSendToUser` / `convertAndSend("/topic/role/...")`).

---

### J. Xem kết quả và nhãn LOW / NORMAL / HIGH — `GET /api/v1/clinical/lab-results/{detailId}`

[ParaclinicController.java:80](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/controller/ParaclinicController.java#L80) (`LAB_TECHNICIAN`, `VETERINARIAN`, `ADMIN`) → `ParaclinicServiceImpl.getLabResults` (L354) → `assembler.findLabResults` ([VisitAssembler L98](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/service/VisitAssembler.java#L98)) → `toLabResultResponse` (L125):

```java
LabEvaluation evaluation = LabEvaluation.of(r.getResultValue(), r.getMinValueSnapshot(), r.getMaxValueSnapshot());
```

[LabEvaluation.of](../../../vetclinic-backend/clinical-service/src/main/java/com/vetclinic/clinical/constant/LabEvaluation.java#L56):

```java
if (value.compareTo(min) < 0) return LOW;
if (value.compareTo(max) > 0) return HIGH;
return NORMAL;          // nằm trong khoảng, gồm cả hai đầu
```

Ví dụ với **chó**, WBC có khoảng `6.00 – 17.00`: `5.00 → LOW`, `6.00 → NORMAL` (biên dưới), `17.00 → NORMAL` (biên trên), `20.00 → HIGH`. Nhãn **không lưu ở CSDL** (bảng `lab_test_results` không có cột `evaluation`) mà tính mỗi lần trả về từ `result_value` so với **snapshot**. Test: `labEvaluation_boundariesAreInclusive`.

---

### K. Hủy dịch vụ xét nghiệm — `POST /api/v1/clinical/service-details/{detailId}/cancel` (nhánh 3.a)

**FE:** `CancelDialog` ([QueuePage.js:22](../../../fe/src/pages/Paraclinic/QueuePage.js#L22)) bắt chọn *Nguyên nhân* (`CUSTOMER` = khách tự hủy / `CLINIC` = phòng khám không làm được) và nhập *Lý do* bắt buộc → `paraclinicApi.cancel(detailId, reason, reasonType)`.

**DTO:** `CancelServiceRequest` — `reason` `@NotBlank` (≤ 500), `reasonType` `@Pattern("CUSTOMER|CLINIC")`.

**Service** — `ParaclinicServiceImpl.cancel` (L286–L314), `READ_COMMITTED`:

```java
Ctx c = lockForAction(detailId);
assertOperator(c.detail(), true);                                 // KTV đúng phòng hoặc Bác sĩ
if (category.hasCode(ServiceCategory.EXAMINATION)) throw ...     // không hủy riêng phí khám
if (!ServiceDetailStatus.OPEN.contains(c.detail().getStatus())) throw INVALID_SERVICE_DETAIL_STATUS;   // chỉ hủy PENDING / IN_PROGRESS
boolean refund = category.isParaclinical() && REASON_CLINIC.equals(resolveReasonType(reasonType));
setStatus(c.detail(), ServiceDetailStatus.CANCELLED, ServiceDetailAction.CANCELLED, actor, reason.trim());
support.settleInvoiceOfCancelled(c.detail(), refund);             // xử lý hóa đơn
queue.refreshRoomTicketOf(c.visit().getId(), detailId);            // phiếu phòng không còn dịch vụ → đóng
support.evaluateParaclinicalCompletion(c.visit(), actor);          // hủy dịch vụ cuối cũng có thể kích T06
```

`VisitSupport.settleInvoiceOfCancelled` (L137) theo **BR-18, BR-19**:

| Hóa đơn của dịch vụ | `refund` | Kết quả |
|---|---|---|
| `PENDING` (chưa thu) | – | → `CANCELLED` |
| `PAID` + khách tự hủy (`CUSTOMER`) | `false` | **giữ `PAID`**, không hoàn |
| `PAID` + phòng khám không làm được (`CLINIC`) | `true` | → `REFUNDED` + ghi outbox `ServiceInvoiceRefundedEvent` (reporting ghi dòng doanh thu âm) |
| đã `CANCELLED`/`REFUNDED` | – | không đổi |

Nếu không gửi `reasonType`, `resolveReasonType` (L320) mặc định theo vai trò: **Bác sĩ = CLINIC, kỹ thuật viên = CUSTOMER**.

Điểm hay bị hỏi: hủy dịch vụ **cuối cùng còn dở** vẫn gọi `evaluateParaclinicalCompletion` ⇒ ca có thể sang `RESULTS_READY` chỉ với các kết quả đã có.

---

## 5. Ba khái niệm xuyên suốt (nắm là hiểu cả UC)

### 5.1. MySQL là nguồn sự thật, Redis là hàng đợi; Redis chỉ chạy SAU commit

| Việc | Nơi ghi | Thời điểm |
|---|---|---|
| Đổi `status` chỉ định, ghi lịch sử, ghi kết quả, đổi trạng thái đợt khám, ghi `queue_ticket_histories`, ghi `outbox_events` | MySQL | **Trong** giao dịch |
| `start_ticket.lua`, `finish_ticket.lua` | Redis | **Sau** commit (`runAfterCommit`) |
| `call_ticket.lua` | Redis | Ngay (không có giao dịch ghi) |

Nếu giao dịch rollback thì Redis không bị đụng. Nếu Lua lỗi sau commit thì chỉ ghi log; dữ liệu nghiệp vụ đã đúng và `QueueRebuildJob` sửa Redis.

### 5.2. Thứ tự khóa cố định: chỉ định → đợt khám

Áp dụng trong `start`, `markSampleCollected`, `submitLabResults`, `cancel`, `completeInRoomService` (qua `lockForAction`/thủ công). Tránh deadlock; kết hợp `READ_COMMITTED` để T06 đếm đúng (mục G).

### 5.3. Trạng thái suy ra, không lưu thừa

- Giai đoạn Lab (`QUEUED/SAMPLING/ANALYZING`) suy ra từ `action` mới nhất.
- Nhãn `LOW/NORMAL/HIGH` suy ra khi hiển thị.
- Tiền hóa đơn suy ra bằng VIEW/`InvoiceAmounts`.
- Chỉ có **khoảng tham chiếu** là *chụp lại* (snapshot) vì nó là dữ liệu có thể đổi theo thời gian và kết quả cũ phải giữ nguyên ý nghĩa.

---

## 6. Ma trận trạng thái theo từng bước

| Sau bước | `visit_service_details.status` | `visit_service_detail_histories` (action cuối) | Phiếu Redis `status` | `pet_visits.status` |
|---|---|---|---|---|
| (đã thu tiền, phát phiếu) | `PENDING` | `ORDERED` | `WAITING` (trong ZSET) | `WAITING_RESULTS` |
| B. Gọi | `PENDING` | `ORDERED` | `WAITING` (`calledCount`+1) | `WAITING_RESULTS` |
| C. Bắt đầu | `IN_PROGRESS` | `START_PROCESSING` | `IN_SERVICE` (rời ZSET) | `WAITING_RESULTS` |
| D. Đã lấy mẫu | `IN_PROGRESS` | `SAMPLE_COLLECTED` | `IN_SERVICE` | `WAITING_RESULTS` |
| F. Lưu kết quả (còn dịch vụ CLS khác) | `COMPLETED` | `COMPLETED` | `DONE` nếu hết dịch vụ của phiếu | `WAITING_RESULTS` |
| F + G. Lưu kết quả **dịch vụ CLS cuối** | `COMPLETED` | `COMPLETED` | `DONE` | **`RESULTS_READY`** (người đổi = hệ thống) |
| I. Sau đó | – | – | phiếu `DOCTOR` mới, `priority 1`, `WAITING` | `RESULTS_READY` |

---

## 7. Dữ liệu thay đổi theo thao tác

| Thao tác | MySQL (`pet_clinic_clinical_db`) | Redis | RabbitMQ / WebSocket |
|---|---|---|---|
| Xem hàng đợi | không ghi | đọc `queue:{ngày}:LABORATORY:ALL`, `ticket:{id}`, `queue:visit:{id}` | – |
| Gọi | không ghi | `ticket:{id}`: `calledCount`+1, `lastCalledAt` | `visit.patient_called` (gửi thẳng) → STOMP cho chủ nuôi + `/topic/role/LAB_TECHNICIAN` |
| Bắt đầu | `visit_service_details.status`→`IN_PROGRESS`; thêm `visit_service_detail_histories(START_PROCESSING)` | sau commit: `ticket:{id}` `IN_SERVICE`, `startedAt`, `ZREM` | – |
| Đã lấy mẫu | thêm `visit_service_detail_histories(SAMPLE_COLLECTED)` | – | – |
| Lưu kết quả | `lab_test_results` (+N dòng); `visit_service_details`→`COMPLETED`; `visit_service_detail_histories(COMPLETED)`; `queue_ticket_histories` (+ `_items`) nếu phiếu đóng; có thể `pet_visits`→`RESULTS_READY`, `pet_visit_status_histories`, `outbox_events` | sau commit: `finish_ticket.lua` (xóa `ticket:{id}`, gỡ khỏi `queue:visit:{id}`) | nếu `RESULTS_READY`: outbox → `visit.results_ready` → phiếu Bác sĩ `priority 1` + thông báo |
| Hủy | `visit_service_details`→`CANCELLED` + history; `service_invoices`→`CANCELLED`/`REFUNDED`/giữ `PAID`; có thể `outbox_events` (`ServiceInvoiceRefundedEvent`) | sau commit: `finish_ticket.lua` nếu đóng phiếu | – |

---

## 8. Mã lỗi gặp trong UC-07 và nơi phát sinh

| Mã | HTTP | Ý nghĩa | Nơi ném |
|---|---|---|---|
| `SYS_1001` | 400 | Dữ liệu không hợp lệ: thiếu/âm/quá chữ số, trùng chỉ số, **thiếu chỉ số của gói** | Bean Validation (`@Valid`), `submitLabResults` (L380, L419) |
| `SYS_1002` | 401 | Thiếu/hết hạn JWT | Gateway |
| `SYS_1003` | 403 | Sai vai trò / sai phòng | `@PreAuthorize`, `assertCanServe` (L184), `assertOperator` (L521) |
| `CLIN_1305` | 400 | Đợt khám không còn `WAITING_RESULTS` | `start` (L160), `requireVisitWaitingResults` (L545), `transition` |
| `CLIN_1312` | 404 | Không thấy phiếu (đã đóng/hết hạn) | `call` (L100), `start` (L141) |
| `CLIN_1313` | 409 | Phiếu không còn chờ gọi / không còn dịch vụ chờ | `callTicket` (L111), `start` (L148, L173) |
| `CLIN_1318` | 503 | Redis không truy cập được | `QueueRedisRepository.executeWithRedisGuard` (L224) |
| `CLIN_1319` | 400 | Chỉ số không thuộc gói | `submitLabResults` (L396) |
| `CLIN_1321` | 404 | Không thấy chỉ định | `lockForAction`, `getLabForm` |
| `CLIN_1322` | 400 | Chỉ định sai loại/sai trạng thái (không phải XN, chưa bắt đầu, đã lấy mẫu rồi, không còn mở để hủy) | `requireDetailStatus` (L539) và các kiểm tra trong `markSampleCollected`, `cancel` |
| `CLIN_1323` | 400 | Chưa cấu hình khoảng tham chiếu cho loài (ngoại lệ 10.1) | `submitLabResults` (L400) |
| `CLIN_1326` | 404 | Chỉ số xét nghiệm không tồn tại | `submitLabResults` (L393) |
| `CLIN_1310` | 409 | Không hoàn phí khám / dịch vụ khách tự hủy | `settleInvoiceOfCancelled` |

Mọi `AppException` được `GlobalExceptionHandler` đổi thành `ApiResponse` có `errorCode`; FE hiện `message` tiếng Việt (`lib/labels.js` có bảng câu hướng dẫn thân thiện hơn cho một số mã).

---

## 9. Test và cách kiểm tra bằng tay

### 9.1. Unit test (chạy được không cần Docker)

| File | Test tiêu biểu |
|---|---|
| `ParaclinicServiceImplTest` | `queue_followsTheTicketOrder_expandsEachTicketIntoItsOpenServices_andExposesTheLabStage`, `sampleCollected_logsTheActionWithoutChangingTheStatus`, `sampleCollected_refusedForTheWrongRoleKindStateOrWhenAlreadyCollected`, `submitLab_evaluatesAgainstTheSpeciesRangeAndSnapshotsIt`, `submitLab_aConfiguredPackageRequiresEveryItem_andListsTheMissingOnes`, `submitLab_aCompletePackageIsAccepted`, `submitLab_usesTheRangeOfThePetsOwnSpecies`, `submitLab_lastOpenServiceMovesTheVisitToResultsReadyAndNotifiesTheDoctor`, `submitLab_whileAnotherServiceIsStillOpen_keepsTheVisitWaiting`, `submitLab_rejectsInvalidSubmissions`, `submitLab_rejectsAnItemThatDoesNotBelongToTheOrderedService`, `labForm_listsOnlyTheServicesItemsWithTheRangeOfThePetsSpecies`, `labEvaluation_boundariesAreInclusive` |
| `QueueTicketServiceImplTest` | `callNext_atTheLabCallsTheSharedRoomQueue`, `call_aTicketInTheMiddle_whenTheHeadIsAbsent_onlyAnnounces_theOrderNeverChanges`, `call_aTicketThatVanishedOrWasStartedBetweenTheReadAndTheLuaScript_isRefused`, `start_aRoomTicket_startsEveryPendingServiceOfIt_thenRunsTheLuaScriptAfterCommit`, `start_isRefusedForADoctorTicket_theWrongRoom_aTicketAlreadyStarted_aSecondConcurrentStart_andAVisitNoLongerWaiting` |
| `QueueCoordinatorTest` | các ca `refreshRoomTicketOf` (phiếu chờ hết dịch vụ → `CANCELLED`; phiếu đang phục vụ xong hết → `DONE`) |
| `VisitStatusTest` | ma trận chuyển trạng thái T01…T14 |

### 9.2. Chạy thật (cần Docker)

- `python scripts/queue_check.py` (gồm ca hai KTV hoàn tất cùng lúc) và `python scripts/visit_check.py`.
- `e2e/backend_v4.mjs` (dòng 39 lưu kết quả Lab, dòng 122 gọi `sample-collected`) và `e2e/features_v4.mjs`.

### 9.3. Thử tận tay

1. Đăng nhập `letan_hoa` → tiếp nhận ca cho `Lu` (chó) → thu phí khám.
2. `bs_tien` → *Bắt đầu khám* → nhập cân nặng + thân nhiệt → chỉ định "Tổng phân tích máu" → (Lễ tân) thu tiền XN.
3. `ktv_lab_minh` (mật khẩu `Admin@123`) → *Hàng đợi xét nghiệm* → **Gọi** → **Bắt đầu** → **Đã lấy mẫu** → **Nhập kết quả**. Thử để trống một chỉ số để thấy "còn thiếu: …"; thử WBC = 20 để thấy `HIGH`.
4. Đối chiếu CSDL:

```sql
SELECT action, from_status, to_status, created_at
  FROM pet_clinic_clinical_db.visit_service_detail_histories
 WHERE visit_service_detail_id = UUID_TO_BIN('<detailId>') ORDER BY id;

SELECT lab_test_item_id, result_value, min_value_snapshot, max_value_snapshot
  FROM pet_clinic_clinical_db.lab_test_results
 WHERE visit_service_detail_id = UUID_TO_BIN('<detailId>');

SELECT from_status, to_status, HEX(changed_by_user_id), notes
  FROM pet_clinic_clinical_db.pet_visit_status_histories
 WHERE visit_id = UUID_TO_BIN('<visitId>') ORDER BY id;      -- dòng RESULTS_READY: changed_by NULL

SELECT queue_type, ticket_no, final_status, called_count, started_at, ended_at
  FROM pet_clinic_clinical_db.queue_ticket_histories ORDER BY id DESC LIMIT 5;
```

5. Kiểm tra Redis (nếu mở cổng ở `docker-compose.dev.yml`): `ZRANGE queue:<yyyyMMdd>:LABORATORY:ALL 0 -1`, `HGETALL ticket:<id>`, `SMEMBERS queue:visit:<visitId>`.
6. Gọi API xem nhãn: `GET /api/v1/clinical/lab-results/<detailId>` → mỗi chỉ số có `evaluation`.

---

## 10. Tự kiểm tra (không nhìn đáp án)

1. Chuỗi nào đã diễn ra **trước** khi KTV thấy phiếu trong hàng đợi? Vì sao dịch vụ chưa nộp tiền không hiện?
2. "Đang phân tích" lưu ở cột nào? Nếu không có cột thì suy ra từ đâu?
3. Bấm "Gọi" 3 lần thì vị trí phiếu trong hàng đợi có đổi không? Script Lua nào, đổi những trường nào?
4. Vì sao `PatientCalledEvent` không qua outbox còn `ParaclinicalResultsReadyEvent` thì có?
5. Vì sao `start` khóa các chỉ định **sắp theo id** rồi mới khóa đợt khám?
6. Hai KTV cùng bấm "Bắt đầu" một phiếu: ai thắng, người thua nhận mã lỗi gì, ở dòng nào của `start`?
7. Vì sao `start_ticket.lua` / `finish_ticket.lua` chạy **sau commit** chứ không chạy trong giao dịch?
8. KTV Lab và KTV CĐHA hoàn tất hai dịch vụ cuối cùng lúc: hai điều kiện nào giúp ca không kẹt ở `WAITING_RESULTS`?
9. Vì sao phải lưu `min_value_snapshot`/`max_value_snapshot` mà **không** lưu nhãn `LOW/NORMAL/HIGH`?
10. KTV nhập WBC, RBC mà bỏ HGB, PLT. Lỗi gì, ở khối nào của `submitLabResults`, và dữ liệu nào đã được ghi?
11. Khoảng tham chiếu của mèo chưa được cấu hình cho chỉ số PLT: lỗi gì, ở đâu, và FE nhìn thấy gì ở form trước khi lưu?
12. Hủy dịch vụ XN đã thu tiền với `reasonType = CLINIC` và `CUSTOMER` khác nhau thế nào ở hóa đơn?
13. Phiếu gộp 2 dịch vụ XN: khi nào phiếu thành `DONE`?
14. Ai nhận thông báo khi ca sang `RESULTS_READY`, và phiếu Bác sĩ được phát có `priority` bao nhiêu, số có giữ như phiếu giai đoạn 1 không?

### Đáp án gợi ý

1. UC-06 chỉ định → UC-10 thu tiền → `ServiceInvoicePaidEvent` (outbox) → `QueueIssuerListener.onInvoicePaid` phát phiếu. Chưa thu tiền thì chưa có sự kiện nên chưa có phiếu (`getQueue` chỉ đọc phiếu).
2. Không có cột. Suy ra từ `action` mới nhất trong `visit_service_detail_histories` (`determineLabStage`, `findLatestActions`).
3. Không đổi. `call_ticket.lua` chỉ `HINCRBY calledCount` và `HSET lastCalledAt`.
4. Gọi số chỉ làm mới màn hình, mất cũng không sai dữ liệu. Sự kiện "đủ kết quả" kích hoạt phát phiếu cho Bác sĩ nên phải **chắc chắn đến nơi** ⇒ outbox cùng giao dịch với việc đổi `RESULTS_READY`.
5. Mọi thao tác CLS khóa cùng thứ tự để tránh deadlock; sắp `id` để thống nhất khi một phiếu có nhiều chỉ định.
6. Người đến trước đổi các chỉ định sang `IN_PROGRESS`; người sau chờ khóa, thấy không còn `PENDING` ⇒ `started == false` ⇒ `CLIN_1313` (`QueueTicketServiceImpl` L172–L174). (Nếu phiếu đã `IN_SERVICE` ngay từ lúc đọc thì bị chặn sớm hơn ở L147.)
7. Để Redis và MySQL không lệch khi rollback; Lua lỗi sau commit chỉ ghi log và có `QueueRebuildJob` sửa.
8. Khóa dòng `pet_visits` **trước** khi đếm, và dùng `READ_COMMITTED` để câu đếm thấy kết quả vừa commit của bên kia.
9. Khoảng tham chiếu có thể bị Admin đổi, kết quả cũ phải giữ nguyên ý nghĩa ⇒ chụp lại. Nhãn suy ra được từ giá trị và khoảng nên không lưu (tránh hai nguồn sự thật).
10. `SYS_1001` "Phải nhập đủ các chỉ số của gói xét nghiệm, còn thiếu: HGB, PLT" ở **Khối 4**; chưa có gì được ghi vì `AppException` làm rollback toàn bộ transaction (các `LabTestResult` mới chỉ nằm trong list, `saveAll` ở Khối 5 chưa chạy).
11. `CLIN_1323` ở `submitLabResults` (Khối 3, L399–L401). Ở form (`getLabForm`) chỉ số đó có `ranges = []` nên cột khoảng tham chiếu hiện "—".
12. `CLINIC`: hóa đơn `PAID` → `REFUNDED` + sự kiện hoàn tiền cho reporting. `CUSTOMER`: giữ `PAID`, không hoàn.
13. Khi **mọi** dịch vụ của phiếu không còn `PENDING`/`IN_PROGRESS` (`refreshRoomTicketOf`, nhánh `IN_SERVICE && !anyOpen`).
14. Bác sĩ khám chính và chủ nuôi (`NotificationEventListener.onResultsReady`). Phiếu Bác sĩ `priority 1` và nhận **số mới**.

---

## 11. Những điểm đáng lưu ý khi bảo vệ (rút ra từ chính code)

1. **FE chỉ kiểm "ít nhất một chỉ số"**, việc bắt buộc đủ gói nằm ở backend. Nên trả lời đúng: *kiểm tra nghiệp vụ không tin FE*.
2. `getLabForm` **không lọc `isActive`** của chỉ số và không kiểm trạng thái chỉ định; nó chỉ cần đúng vai trò (`assertOperator(detail, true)`) và đúng loại dịch vụ. Việc buộc phải `IN_PROGRESS` nằm ở `submitLabResults` (và FE chặn thêm ở `EntryPage` L107).
3. `assertCanServe` / `assertOperator` dùng `SecurityUtils.getCurrentRole()` (một vai trò chính). Với tài khoản **nhiều vai trò** có thể bị từ chối nhầm, vì vai trò chính là vai trò đầu tiên theo thứ tự `RoleCode`. Đây là điểm đã ghi nhận để cân nhắc đổi sang kiểm tra theo `hasRole` nếu cần.
4. "Cập nhật sẵn sàng liên phòng cho CĐHA" (bước 6 của UC) **không phải lệnh đẩy**, mà là CĐHA tự suy ra bằng `determineLabBadge` mỗi lần tải hàng đợi.
5. `PatientCalledEvent` dùng `UUID.randomUUID()` làm `eventId` (không cần UUIDv7 vì không cần thứ tự thời gian và không qua outbox).
6. Feign (`findRoomNumber`) **luôn nằm ngoài transaction** và lỗi thì trả `null`; không để lỗi auth-service làm hỏng việc gọi số.
