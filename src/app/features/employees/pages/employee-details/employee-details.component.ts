import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { EmployeeService } from '../../services/employee.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';
import { parseApiError } from '../../../../core/http/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

@Component({
  selector: 'app-employee-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    PageHeaderComponent,
    StatusBadgeComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
    JalaliPipe,
    PersianDigitsPipe,
  ],
  templateUrl: './employee-details.component.html',
  styleUrls: ['./employee-details.component.css'],
})
export class EmployeeDetailsComponent implements OnInit, OnDestroy {
  private readonly employeeService = inject(EmployeeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  readonly basePath = signal<string>('/center-manager/employees');

  readonly employee = signal<EmployeeResponseDto | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  /** Object URL for the authenticated profile-image request. */
  readonly profileImageUrl = signal<string | null>(null);

  /** Human-readable organization name from the signed-in session (never the raw id). */
  readonly organizationName = computed<string | null>(() => {
    const details = this.authService.userDetails();
    const employeeOrganizationId = this.employee()?.organizationId;
    if (!details || !details.organizationName?.trim()) {
      return null;
    }
    if (
      employeeOrganizationId &&
      details.organizationId &&
      employeeOrganizationId !== details.organizationId
    ) {
      return null;
    }
    return details.organizationName.trim();
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('شناسه کارمند نامعتبر است.');
      this.isLoading.set(false);
      return;
    }

    this.loadEmployee(id);
  }

  retryLoad(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('شناسه کارمند نامعتبر است.');
      return;
    }
    this.loadEmployee(id);
  }

  loadEmployee(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.employeeService.getEmployeeById(id).subscribe({
      next: (employee) => {
        this.employee.set(employee);
        this.isLoading.set(false);
        this.loadProfileImage(employee);
      },
      error: (err) => {
        this.errorMessage.set(parseApiError(err).message);
        this.isLoading.set(false);
      },
    });
  }

  /** `<img src>` cannot send the Bearer token, so fetch the image and use a blob URL. */
  private loadProfileImage(employee: EmployeeResponseDto): void {
    if (!employee.profileImageUrl) {
      this.clearProfileImage();
      return;
    }

    this.employeeService.getProfileImage(employee.id).subscribe({
      next: (blob) => {
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          this.clearProfileImage();
          this.profileImageUrl.set(URL.createObjectURL(blob));
        }
      },
      error: () => {
        // 404 means the employee has no image; the initials fallback is fine.
        this.clearProfileImage();
      },
    });
  }

  getFullName(emp: EmployeeResponseDto): string {
    const name = `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim();
    return name || 'کارمند';
  }

  getGenderLabel(gender?: string | null): string {
    if (!gender) return 'تعیین نشده';
    if (gender === 'Male' || gender === 'مرد') return 'مرد';
    if (gender === 'Female' || gender === 'زن') return 'زن';
    return gender;
  }

  getLeaveStatusLabel(emp: EmployeeResponseDto): string {
    if (!emp.isOnApprovedLeave) {
      return 'در مرخصی نیست';
    }
    return emp.currentLeaveType ? `در مرخصی (${emp.currentLeaveType})` : 'در مرخصی';
  }

  getLeaveTimeRange(emp: EmployeeResponseDto): string | null {
    if (!emp.isOnApprovedLeave || !emp.leaveStartTime || !emp.leaveEndTime) {
      return null;
    }
    return `${emp.leaveStartTime.slice(0, 5)} تا ${emp.leaveEndTime.slice(0, 5)}`;
  }

  getDeviceStatusLabel(status?: string | null): string {
    switch (status) {
      case 'Active':
        return 'فعال';
      case 'Pending':
        return 'در انتظار تأیید';
      case 'Replaced':
        return 'جایگزین شده';
      case 'Revoked':
        return 'لغو شده';
      case 'Deactivated':
        return 'غیرفعال';
      default:
        return 'نامشخص';
    }
  }

  getDeviceStatusTone(status?: string | null): 'success' | 'warning' | 'neutral' | 'danger' {
    switch (status) {
      case 'Active':
        return 'success';
      case 'Pending':
        return 'warning';
      case 'Replaced':
        return 'neutral';
      case 'Revoked':
      case 'Deactivated':
        return 'danger';
      default:
        return 'neutral';
    }
  }

  getDeviceTypeLabel(type?: string | null): string {
    switch ((type ?? '').toLowerCase()) {
      case 'android':
        return 'اندروید';
      case 'ios':
        return 'iOS';
      case 'web':
        return 'وب';
      case 'windows':
        return 'ویندوز';
      default:
        return type || 'نامشخص';
    }
  }

  ngOnDestroy(): void {
    this.clearProfileImage();
  }

  onProfileImageError(): void {
    this.clearProfileImage();
  }

  private clearProfileImage(): void {
    const current = this.profileImageUrl();
    if (current && typeof URL !== 'undefined') {
      URL.revokeObjectURL(current);
    }
    this.profileImageUrl.set(null);
  }
}
