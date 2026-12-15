package com.vetclinic.auth.entity;

import com.vetclinic.auth.constant.UserStatus;
import com.vetclinic.common.security.RoleCode;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.annotations.UuidGenerator;

import java.time.Instant;
import java.util.Collection;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Tài khoản đăng nhập: CHỈ thông tin xác thực. Họ tên, SĐT, email... nằm ở {@link UserProfile}; hồ sơ nhân sự ở
 * {@link StaffProfile}; hồ sơ khách hàng ở {@link PetOwnerProfile}. Khóa chính UUIDv7 do Hibernate sinh (xếp được theo thời gian).
 */
@Entity
@Table(name = "users")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class User {

    @Id
    @UuidGenerator(style = UuidGenerator.Style.VERSION_7)
    private UUID id;

    @Column(name = "username", nullable = false, unique = true, length = 100)
    private String username;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private UserStatus status = UserStatus.ACTIVE;

    /** Mốc đăng nhập gần nhất; ghi bằng {@code UserRepository.updateLastLoginTime} (không qua entity), xem lý do ở đó. */
    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    /**
     * Một tài khoản có thể có nhiều vai trò (ví dụ Bác sĩ kiêm Quản trị viên); JWT mang danh sách này. Quan hệ N–N với {@link Role} đi qua entity
     * trung gian {@link UserRole} (bảng {@code user_roles}). Không có setter: thay cả tập hợp sẽ làm Hibernate mất dấu các phần tử cần xóa
     * ({@code orphanRemoval}); đổi vai trò bằng {@link #addRole(Role)} / {@link #replaceRoles(Collection)}.
     */
    @OneToMany(mappedBy = "user", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @BatchSize(size = 50)
    @Setter(AccessLevel.NONE)
    @Builder.Default
    private Set<UserRole> userRoles = new LinkedHashSet<>();

    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private UserProfile profile;

    /** Chỉ có với nhân viên phòng khám. */
    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private StaffProfile staffProfile;

    /** Chỉ có với khách hàng (chủ nuôi). */
    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private PetOwnerProfile petOwnerProfile;

    /** Các dòng {@code user_roles} của tài khoản (chỉ đọc). */
    public Set<UserRole> getUserRoles() {
        return Collections.unmodifiableSet(userRoles);
    }

    /** Các vai trò hiện có (chỉ đọc, giữ thứ tự gán). */
    public Set<Role> getRoles() {
        Set<Role> roles = new LinkedHashSet<>();
        for (UserRole userRole : userRoles) {
            roles.add(userRole.getRole());
        }
        return Collections.unmodifiableSet(roles);
    }

    /** Gán thêm một vai trò; đã có vai trò cùng mã thì bỏ qua. */
    public void addRole(Role role) {
        if (!hasRole(role.getCode())) {
            userRoles.add(UserRole.of(this, role));
        }
    }

    /**
     * Đặt tập vai trò mới theo kiểu so sánh: chỉ xóa dòng của vai trò bị bỏ và thêm dòng của vai trò mới; vai trò giữ nguyên không bị xóa rồi
     * thêm lại (giữ {@code assigned_at}, không vấp khóa chính).
     */
    public void replaceRoles(Collection<Role> roles) {
        Set<RoleCode> wanted = EnumSet.noneOf(RoleCode.class);
        for (Role role : roles) {
            wanted.add(role.getCode());
        }
        userRoles.removeIf(userRole -> !wanted.contains(userRole.getRole().getCode()));
        roles.forEach(this::addRole);
    }

    private boolean hasRole(RoleCode code) {
        for (UserRole userRole : userRoles) {
            if (userRole.getRole().getCode() == code) {
                return true;
            }
        }
        return false;
    }
}
