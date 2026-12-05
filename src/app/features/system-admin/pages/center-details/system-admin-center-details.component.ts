import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationResponseDto } from '../../../organizations/models/organization-response.dto';
import { CenterStatusUpdateDto } from '../../../organizations/models/center-status-update.dto';
import {
  CENTER_ATTENDANCE_METHOD_OPTIONS,
  CenterAttendanceMethod,
  getCenterAttendanceMethodLabel,
  toApiAttendanceMethodValue,
  toCenterAttendanceMethod,
} from '../../../organizations/models/attendance-method.dto';
import { WorkLocationService } from '../../../center-manager/services/work-location.service';
import {
  OrganizationType,
  getOrganizationTypeLabel,
} from '../../../organizations/models/organization-type.enum';
import { parseApiError } from '../../../../core/http/api-error.util';
import { NotificationService } from '../../../../core/services/notification.service';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

/**
 * `GET /api/organizations/{id}` plus the optional manager-contact fields shown on
 * the system-admin details screen. Not every endpoint returns all of them.
 */
type CenterDetails = Partial<OrganizationResponseDto> & {
  id: string;
  isActive: boolean;
  /** Optional contact/organisation fields returned by the details endpoint. */
  email?: string | null;
  organizationId?: string | null;
  managerEmail?: string | null;
};

@Component({
  selector: 'app-system-admin-center-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    PageHeaderComponent,
    StatusBadgeComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
    DeleteConfirmationComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './system-admin-center-details.component.html',
  styleUrl: './system-admin-center-details.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminCenterDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly organizationService = inject(OrganizationService);
  private readonly workLocationService = inject(WorkLocationService);
  private readonly toast = inject(NotificationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly center = signal<CenterDetails | null>(null);

  // Center-level attendance authentication method (independent per center).
  readonly attendanceMethod = signal<CenterAttendanceMethod>('GPS_AND_QR');
  readonly savedAttendanceMethod = signal<CenterAttendanceMethod | null>(null);
  readonly attendanceMethodOptions = CENTER_ATTENDANCE_METHOD_OPTIONS;
  readonly isLoadingMethod = signal(false);
  readonly isSavingMethod = signal(false);
  readonly methodError = signal<string | null>(null);

  /**
   * Number of active work locations with QR attendance enabled, or `null` when
   * the QR configuration could not be read (unknown — never blocks the admin
   * on a network/permission error, the backend still validates the update).
   */
  readonly qrEnabledWorkLocationCount = signal<number | null>(null);

  readonly qrConfigurationIncomplete = computed(
    () => this.qrEnabledWorkLocationCount() === 0
  );

  readonly methodRequiresQrConfiguration = computed(
    () => this.attendanceMethod() === 'GPS_AND_QR' && this.qrConfigurationIncomplete()
  );

  readonly methodIsDirty = computed(
    () => this.savedAttendanceMethod() !== null && this.attendanceMethod() !== this.savedAttendanceMethod()
  );

  readonly canSaveMethod = computed(
    () =>
      this.savedAttendanceMethod() !== null &&
      this.methodIsDirty() &&
      !this.isLoadingMethod() &&
      !this.isSavingMethod() &&
      !this.methodRequiresQrConfiguration()
  );

  readonly isUpdatingStatus = signal(false);
  readonly statusError = signal<string | null>(null);
  readonly deactivationReason = signal<string>('');
  readonly isStatusDialogOpen = signal(false);

  readonly statusDialogDescription = computed(() => {
    const center = this.center();
    if (!center) {
      return '';
    }
    return center.isActive
      ? `با غیرفعال کردن «${center.name ?? 'این مرکز'}»، دسترسی مدیر و کارکنان آن محدود می‌شود. دلیل ثبت‌شده در سابقه مرکز نگهداری خواهد شد.`
      : `با فعال کردن مجدد «${center.name ?? 'این مرکز'}»، دسترسی مدیر و کارکنان آن به سامانه بازگردانده می‌شود.`;
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe(() => this.loadCenterDetails());
  }

  loadCenterDetails(): void {
    const centerId = this.route.snapshot.paramMap.get('id');

    if (!centerId) {
      this.error.set('شناسه مرکز معتبر نیست.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    this.organizationService
      .getOrganization(centerId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (organization) => {
          this.center.set(organization);
          this.statusError.set(null);
          this.deactivationReason.set('');
          this.loadAttendanceMethod(organization);
        },
        error: (err) => {
          this.center.set(null);
          this.savedAttendanceMethod.set(null);
          this.qrEnabledWorkLocationCount.set(null);
          this.error.set(parseApiError(err).message);
        },
      });
  }

  /** Reads the persisted attendance method of the center plus its QR configuration. */
  loadAttendanceMethod(center: CenterDetails): void {
    this.isLoadingMethod.set(true);
    this.methodError.set(null);

    this.organizationService
      .getAttendanceMethod(center.id)
      .pipe(finalize(() => this.isLoadingMethod.set(false)))
      .subscribe({
        next: (response) => {
          const method = toCenterAttendanceMethod(response?.attendanceMethod);
          if (!method) {
            // Never guess the authentication method of a center.
            this.savedAttendanceMethod.set(null);
            this.methodError.set(
              'روش اعتبارسنجی تردد این مرکز قابل خواندن نیست. تا رفع مشکل، تغییر آن ممکن نیست.'
            );
            return;
          }
          this.attendanceMethod.set(method);
          this.savedAttendanceMethod.set(method);
        },
        error: (err) => {
          this.savedAttendanceMethod.set(null);
          this.methodError.set(parseApiError(err).message);
        },
      });

    this.loadQrConfiguration(center);
  }

  /**
   * Counts the active work locations of the center whose QR attendance is
   * enabled, so the admin cannot switch a center to `GPS_AND_QR` while no QR
   * code can be scanned there. A failed read leaves the count unknown.
   */
  private loadQrConfiguration(center: CenterDetails): void {
    this.qrEnabledWorkLocationCount.set(null);

    this.workLocationService
      .getWorkLocations(center.organizationId ?? center.id)
      .subscribe({
        next: (locations) => {
          const enabled = (locations ?? []).filter(
            (location) => location.isActive && location.qrCodeEnabled
          ).length;
          this.qrEnabledWorkLocationCount.set(enabled);
        },
        error: () => {
          // Unknown configuration: the backend remains the final validator.
          this.qrEnabledWorkLocationCount.set(null);
        },
      });
  }

  onAttendanceMethodChange(method: CenterAttendanceMethod): void {
    this.attendanceMethod.set(method);
    if (this.methodError()) {
      this.methodError.set(null);
    }
  }

  /** Saves the selected method; blocked while the QR configuration is incomplete. */
  saveAttendanceMethod(): void {
    const center = this.center();
    if (!center || !this.canSaveMethod()) {
      return;
    }

    const method = this.attendanceMethod();
    this.isSavingMethod.set(true);
    this.methodError.set(null);

    this.organizationService
      .updateAttendanceMethod(center.id, toApiAttendanceMethodValue(method))
      .pipe(finalize(() => this.isSavingMethod.set(false)))
      .subscribe({
        next: () => {
          this.savedAttendanceMethod.set(method);
          this.toast.showSuccess(
            `روش اعتبارسنجی تردد مرکز به «${getCenterAttendanceMethodLabel(method)}» تغییر کرد.`
          );
        },
        error: (err) => {
          this.methodError.set(parseApiError(err).message);
        },
      });
  }

  getAttendanceMethodLabel(method: CenterAttendanceMethod): string {
    return getCenterAttendanceMethodLabel(method);
  }

  onDeactivationReasonInput(event: Event): void {
    this.deactivationReason.set((event.target as HTMLTextAreaElement).value);
    if (this.statusError()) {
      this.statusError.set(null);
    }
  }

  /** Validates the reason, then asks for confirmation before changing state. */
  requestStatusChange(): void {
    const center = this.center();
    if (!center || this.isUpdatingStatus()) {
      return;
    }

    this.statusError.set(null);

    if (center.isActive && !this.deactivationReason().trim()) {
      this.statusError.set('برای غیرفعال کردن مرکز، دلیل غیرفعال‌سازی را وارد کنید.');
      return;
    }

    this.isStatusDialogOpen.set(true);
  }

  cancelStatusChange(): void {
    if (this.isUpdatingStatus()) {
      return;
    }
    this.isStatusDialogOpen.set(false);
  }

  confirmStatusChange(): void {
    const center = this.center();
    if (!center || this.isUpdatingStatus()) {
      return;
    }

    const request: CenterStatusUpdateDto = {
      isActive: !center.isActive,
      reason: center.isActive ? this.deactivationReason().trim() : null,
    };

    this.isUpdatingStatus.set(true);
    this.statusError.set(null);

    this.organizationService
      .updateOrganizationStatus(center.id, request)
      .pipe(finalize(() => this.isUpdatingStatus.set(false)))
      .subscribe({
        next: (updated) => {
          this.center.set(updated);
          this.deactivationReason.set('');
          this.isStatusDialogOpen.set(false);
          this.toast.showSuccess(
            request.isActive ? 'مرکز با موفقیت فعال شد.' : 'مرکز با موفقیت غیرفعال شد.'
          );
        },
        error: (err) => {
          this.isStatusDialogOpen.set(false);
          this.statusError.set(parseApiError(err).message);
        },
      });
  }

  getDisplayValue(value: string | null | undefined): string {
    if (!value || !value.trim()) {
      return 'ثبت نشده';
    }
    return value.trim();
  }

  getStatusLabel(isActive: boolean): string {
    return isActive ? 'فعال' : 'غیرفعال';
  }

  getManagerFullName(center: CenterDetails): string {
    const fullName = [center.managerFirstName, center.managerLastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' ');

    return fullName || 'ثبت نشده';
  }

  getTypeLabel(center: CenterDetails): string {
    const type = (center.organizationType ?? center.type ?? null) as
      | OrganizationType
      | null
      | undefined;
    return getOrganizationTypeLabel(type);
  }
}
