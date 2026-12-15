package com.vetclinic.clinical.service;

import com.vetclinic.clinical.dto.response.MedicalHistoryEntry;
import com.vetclinic.common.dto.PageResponse;
import java.util.UUID;

/** Bệnh án điện tử trọn đời của thú cưng (UC-12, UC-13, FR-62, FR-63). */
public interface MedicalHistoryService {

    /**
     * Timeline các đợt khám, mới nhất trước. Nhân sự y tế và lễ tân thấy mọi đợt khám; chủ nuôi chỉ thấy thú cưng của
     * mình và chỉ các đợt đã hoàn tất (COMPLETED); thú cưng của người khác trả PET_NOT_FOUND.
     */
    PageResponse<MedicalHistoryEntry> getHistory(UUID petId, int page, int size);
}
