package com.vetclinic.appointment.service;

import com.vetclinic.appointment.client.AuthClient;
import com.vetclinic.appointment.config.BookingProperties;
import com.vetclinic.common.dto.ApiResponse;
import com.vetclinic.common.exception.AppException;
import com.vetclinic.common.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * Quy tắc về khung giờ: hợp lệ hay không, đã qua chưa, và sức chứa.
 * Sức chứa mỗi khung = N_active × 2 (FR-16, BR-03), N_active = số Bác sĩ ACTIVE lấy qua OpenFeign từ auth-service tại thời điểm cần
 * (không lưu cố định).
 */
@Component
@RequiredArgsConstructor
public class SlotPolicy {

    /**
     * Hệ số k trong công thức Capacity = N_active × k (FR-16, BR-03): mỗi Bác sĩ nhận tối đa 2 lịch hẹn trong một khung 30 phút, vì chu kỳ
     * khám 2 pha cho phép Bác sĩ khám sơ bộ ca này rồi chuyển sang ca kế tiếp trong lúc ca trước chờ kết quả cận lâm sàng.
     * Ví dụ 3 Bác sĩ ACTIVE => 6 chỗ mỗi khung.
     */
    public static final int APPOINTMENTS_PER_DOCTOR_PER_SLOT = 2;

    private final BookingProperties properties;
    private final Clock clock;
    private final AuthClient authClient;

    public LocalDateTime getCurrentDateTime() {
        return LocalDateTime.now(clock);
    }

    public LocalDate getToday() {
        return LocalDate.now(clock);
    }

    public LocalTime getEndTime(LocalTime start) {
        return start.plusMinutes(properties.slotMinutes());
    }

    /** Giờ bắt đầu phải đúng một trong các khung chuẩn. */
    public LocalTime requireSlot(LocalTime start) {
        if (!properties.parseSlotStartTimes().contains(start)) {
            throw new AppException(ErrorCode.INVALID_APPOINTMENT_SLOT,
                    "Khung giờ phải là một trong các khung 30 phút trong ngày làm việc (08:00-11:30, 13:30-17:00)");
        }
        return start;
    }

    /** Ngày phải từ hôm nay đến hết thời hạn đặt trước. */
    public void assertDateInRange(LocalDate date) {
        LocalDate today = getToday();
        if (date.isBefore(today)) {
            throw new AppException(ErrorCode.INVALID_INPUT_DATA, "Không thể chọn ngày trong quá khứ");
        }
        if (date.isAfter(today.plusDays(properties.maxAdvanceDays()))) {
            throw new AppException(ErrorCode.INVALID_INPUT_DATA,
                    "Chỉ được đặt lịch trước tối đa " + properties.maxAdvanceDays() + " ngày");
        }
    }

    /** Khung giờ của ngày hôm nay đã bắt đầu thì không đặt được nữa. */
    public boolean isPast(LocalDate date, LocalTime start) {
        LocalDateTime now = getCurrentDateTime();
        return date.isBefore(now.toLocalDate())
                || (date.isEqual(now.toLocalDate()) && !start.isAfter(now.toLocalTime()));
    }

    /** Kiểm tra đủ điều kiện để đặt vào (ngày, khung giờ) này. */
    public void assertBookable(LocalDate date, LocalTime start) {
        requireSlot(start);
        assertDateInRange(date);
        if (isPast(date, start)) {
            throw new AppException(ErrorCode.INVALID_INPUT_DATA, "Khung giờ này đã qua, vui lòng chọn khung giờ khác");
        }
    }

    /**
     * Sức chứa tối đa của một khung giờ = COUNT(bác sĩ ACTIVE) × {@link #APPOINTMENTS_PER_DOCTOR_PER_SLOT}. Bằng 0 nghĩa là chưa có
     * bác sĩ nào hoạt động, mọi khung giờ đều kín.
     */
    public int getActiveDoctorCapacity() {
        ApiResponse<Long> response = authClient.getActiveDoctorCount();
        if (response == null || response.getData() == null) {
            throw new AppException(ErrorCode.SERVICE_UNAVAILABLE);
        }
        long doctors = Math.max(response.getData(), 0L);
        return (int) Math.min(doctors * APPOINTMENTS_PER_DOCTOR_PER_SLOT, Integer.MAX_VALUE);
    }
}
