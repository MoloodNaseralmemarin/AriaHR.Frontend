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
  private readonly toast = inject(NotificationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly center = signal<CenterDetails | null>(null);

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
        },
        error: (err) => {
          this.center.set(null);
          this.error.set(parseApiError(err).message);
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
