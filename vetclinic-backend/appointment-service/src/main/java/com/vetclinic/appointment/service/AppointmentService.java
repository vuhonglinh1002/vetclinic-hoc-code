package com.vetclinic.appointment.service;

import com.vetclinic.appointment.dto.request.CancelAppointmentRequest;
import com.vetclinic.appointment.dto.request.CreateAppointmentRequest;
import com.vetclinic.appointment.dto.request.RescheduleAppointmentRequest;
import com.vetclinic.appointment.dto.response.AppointmentHistoryResponse;
import com.vetclinic.appointment.dto.response.AppointmentResponse;
import com.vetclinic.common.dto.PageResponse;

import java.util.UUID;
import java.util.List;

public interface AppointmentService {

    /** UC-01 (chủ nuôi, trạng thái PENDING) và UC-02 (lễ tân, CONFIRMED ngay). */
    AppointmentResponse create(CreateAppointmentRequest request);

    PageResponse<AppointmentResponse> search(AppointmentFilter filter);

    AppointmentResponse getById(UUID id);

    List<AppointmentHistoryResponse> getHistory(UUID id);

    /** UC-03: PENDING -> CONFIRMED (lễ tân duyệt). */
    AppointmentResponse confirm(UUID id);

    /** UC-P03 / UC-03: hủy (chủ nuôi tự hủy) hoặc từ chối (lễ tân). PENDING / CONFIRMED -> CANCELLED. */
    AppointmentResponse cancel(UUID id, CancelAppointmentRequest request);

    /** UC-P03: đổi ngày / khung giờ, giữ nguyên trạng thái. */
    AppointmentResponse reschedule(UUID id, RescheduleAppointmentRequest request);

    /** EX-01: lễ tân xác nhận vắng mặt. CONFIRMED -> NO_SHOW, chỉ khi đã quá giờ hẹn + thời gian chờ. */
    AppointmentResponse markNoShow(UUID id);

    // ------------------------------------------------------------------ không cần người dùng đăng nhập

    /** Tiến trình quét tự động. Trả về true nếu đã chuyển NO_SHOW. Idempotent. */
    boolean markNoShowBySystem(UUID id);

    /**
     * Tiến trình quét tự động: lịch PENDING đã quá giờ KẾT THÚC khung hẹn mà chưa ai duyệt thì hủy để trả suất. Trả về true
     * nếu đã hủy. Idempotent.
     */
    boolean expirePendingBySystem(UUID id);

    /** Consumer của VisitCheckedInEvent. CONFIRMED -> CHECKED_IN. Idempotent. */
    void markCheckedIn(UUID appointmentId, UUID actorUserId, String visitCode);

    /** Cho clinical-service tra cứu lịch hẹn trước khi check-in (không kiểm tra chủ sở hữu). */
    AppointmentResponse getForInternal(UUID id);

    /**
     * Consumer của {@code UserProfileUpdatedEvent}: cập nhật snapshot tên / SĐT chủ nuôi trên mọi lịch hẹn của {@code ownerId}.
     * Trả số lịch đã cập nhật.
     */
    int refreshOwnerSnapshot(UUID ownerId, String ownerName, String ownerPhone);

    /**
     * Consumer của {@code PetUpdatedEvent}: cập nhật snapshot tên thú cưng; nếu thú cưng được chuyển sang chủ khác thì các lịch còn hiệu lực
     * (chờ duyệt / đã duyệt) đi theo chủ mới. Trả tổng số lịch đã cập nhật.
     */
    int refreshPetSnapshot(UUID petId, String petName, UUID ownerId, String ownerName, String ownerPhone);
}
