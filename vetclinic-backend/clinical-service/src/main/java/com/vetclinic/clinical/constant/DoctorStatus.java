package com.vetclinic.clinical.constant;

/**
 * Trạng thái phục vụ của Bác sĩ. KHÔNG lưu trong DB, tính động từ các ca khám (state machine SM-02).
 * Chỉ có 2 giá trị.
 */
public enum DoctorStatus {
    AVAILABLE,
    BUSY
}
