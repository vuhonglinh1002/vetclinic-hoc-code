package com.vetclinic.auth.controller;

import com.vetclinic.auth.constant.UserStatus;
import com.vetclinic.auth.dto.response.UserSummaryResponse;
import com.vetclinic.auth.service.UserService;
import com.vetclinic.common.dto.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Endpoint cho các service khác gọi qua OpenFeign (appointment đếm bác sĩ để tính sức chứa slot,
 * clinical lấy tên bác sĩ / chủ nuôi...). Đường dẫn {@code /internal/users/...}.
 * Nằm dưới /internal/**: CommonSecurityConfig cho phép không cần header người dùng (consumer RabbitMQ, scheduler cũng gọi được)
 * và Gateway không định tuyến path này ra ngoài, nên chỉ truy cập được từ bên trong mạng Docker.
 * Không bao giờ publish port của service ra host.
 */
@RestController
@RequestMapping("/internal/users")
@RequiredArgsConstructor
public class InternalUserController {

    private final UserService userService;

    /** MAX_APPOINTMENTS_PER_SLOT = số bác sĩ ACTIVE × 2 (BR-03, UC-01, UC-02). */
    @GetMapping("/active-doctors/count")
    public ResponseEntity<ApiResponse<Long>> countActiveDoctors() {
        return ResponseEntity.ok(ApiResponse.success(userService.countActiveDoctors()));
    }

    /** Bác sĩ theo trạng thái tài khoản (mặc định ACTIVE), kèm số phòng. */
    @GetMapping("/doctors")
    public ResponseEntity<ApiResponse<List<UserSummaryResponse>>> getDoctors(
            @RequestParam(defaultValue = "ACTIVE") UserStatus status) {
        return ResponseEntity.ok(ApiResponse.success(userService.getDoctors(status)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<UserSummaryResponse>> getUser(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.success(userService.getSummary(id)));
    }

    /** Tra cứu hàng loạt theo ?ids=a,b,c để tránh N+1 lời gọi Feign khi hiển thị danh sách. */
    @GetMapping
    public ResponseEntity<ApiResponse<List<UserSummaryResponse>>> getUsers(@RequestParam List<UUID> ids) {
        return ResponseEntity.ok(ApiResponse.success(userService.getSummaries(ids)));
    }
}
