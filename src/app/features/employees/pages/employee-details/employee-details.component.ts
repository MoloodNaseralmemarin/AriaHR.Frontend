import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { EmployeeService } from '../../services/employee.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';
import { parseApiError } from '../../../../core/http/api-error.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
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
    DeleteConfirmationComponent,
    JalaliPipe,
    PersianDigitsPipe,
  ],
  templateUrl: './employee-details.component.html',
  styleUrl: './employee-details.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDetailsComponent implements OnInit, OnDestroy {
  private readonly employeeService = inject(EmployeeService);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(NotificationService);

  readonly basePath = signal<string>('/center-manager/employees');

  readonly employee = signal<EmployeeResponseDto | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  /** Object URL for the authenticated profile-image request. */
  readonly profileImageUrl = signal<string | null>(null);

  readonly isUpdatingStatus = signal(false);
  readonly statusError = signal<string | null>(null);
  readonly deactivationReason = signal('');
  readonly isStatusDialogOpen = signal(false);

  readonly statusDialogDescription = computed(() => {
    const employee = this.employee();
    if (!employee) {
      return '';
    }
    return employee.isActive
      ? `با غیرفعال کردن «${this.getFullName(employee)}»، دسترسی این کارمند به سامانه قطع می‌شود. دلیل ثبت‌شده در سابقه کارمند نگهداری خواهد شد.`
      : `با فعال کردن مجدد «${this.getFullName(employee)}»، دسترسی این کارمند به سامانه بازگردانده می‌شود.`;
  });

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
    this.route.paramMap.subscribe((params) => this.loadEmployee(params.get('id')));
  }

  retryLoad(): void {
    this.loadEmployee(this.route.snapshot.paramMap.get('id'));
  }

  loadEmployee(id: string | null): void {
    if (!id) {
      this.errorMessage.set('شناسه کارمند نامعتبر است.');
      this.isLoading.set(false);
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.employeeService
      .getEmployeeById(id)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (employee) => {
          this.employee.set(employee);
          this.statusError.set(null);
          this.deactivationReason.set('');
          this.loadProfileImage(employee);
        },
        error: (err) => {
          this.employee.set(null);
          this.errorMessage.set(parseApiError(err).message);
        },
      });
  }

  onDeactivationReasonInput(event: Event): void {
    this.deactivationReason.set((event.target as HTMLTextAreaElement).value);
    if (this.statusError()) {
      this.statusError.set(null);
    }
  }

  /** Validates the reason, then asks for confirmation before changing state. */
  requestStatusChange(): void {
    const employee = this.employee();
    if (!employee || this.isUpdatingStatus()) {
      return;
    }

    this.statusError.set(null);

    if (employee.isActive && !this.deactivationReason().trim()) {
      this.statusError.set('برای غیرفعال کردن کارمند، دلیل غیرفعال‌سازی را وارد کنید.');
      return;
    }

    this.isStatusDialogOpen.set(true);
  }

  cancelStatusChange(): void {
    if (!this.isUpdatingStatus()) {
      this.isStatusDialogOpen.set(false);
    }
  }

  confirmStatusChange(): void {
    const employee = this.employee();
    if (!employee || this.isUpdatingStatus()) {
      return;
    }

    const nextIsActive = !employee.isActive;
    const reason = employee.isActive ? this.deactivationReason().trim() : undefined;

    this.isUpdatingStatus.set(true);
    this.statusError.set(null);

    const action$ = nextIsActive
      ? this.employeeService.activateEmployee(employee.id)
      : this.employeeService.deactivateEmployee(employee.id, reason);

    action$
      .pipe(finalize(() => this.isUpdatingStatus.set(false)))
      .subscribe({
        next: (updated) => {
          const merged: EmployeeResponseDto = {
            ...employee,
            ...(updated ?? {}),
            isActive:
              updated && typeof updated.isActive === 'boolean' ? updated.isActive : nextIsActive,
          };
          this.employee.set(merged);
          this.deactivationReason.set('');
          this.isStatusDialogOpen.set(false);
          this.toast.showSuccess(
            merged.isActive ? 'کارمند با موفقیت فعال شد.' : 'کارمند با موفقیت غیرفعال شد.'
          );
        },
        error: (err) => {
          this.isStatusDialogOpen.set(false);
          this.statusError.set(parseApiError(err).message);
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

  getStatusLabel(isActive: boolean): string {
    return isActive ? 'فعال' : 'غیرفعال';
  }

  getDisplayValue(value: string | null | undefined): string {
    if (!value || !value.trim()) {
      return 'ثبت نشده';
    }
    return value.trim();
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
