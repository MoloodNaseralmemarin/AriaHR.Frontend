import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationResponseDto } from '../../../organizations/models/organization-response.dto';
import { CenterStatusUpdateDto } from '../../../organizations/models/center-status-update.dto';
import { UpdateOrganizationDto } from '../../../organizations/models/update-organization.dto';
import {
  ORGANIZATION_TYPE_OPTIONS,
  OrganizationType,
  getOrganizationTypeLabel,
} from '../../../organizations/models/organization-type.enum';
import { parseApiError } from '../../../../core/http/api-error.util';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

const IRAN_PHONE_PATTERN = /^0\d{2,3}-?\d{7,8}$/;

@Component({
  selector: 'app-system-admin-center-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    PageHeaderComponent,
    StatusBadgeComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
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
  private readonly fb = inject(FormBuilder);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly center = signal<OrganizationResponseDto | null>(null);

  readonly isUpdatingStatus = signal(false);
  readonly statusError = signal<string | null>(null);
  readonly deactivationReason = signal<string>('');
  readonly isStatusDialogOpen = signal(false);
  readonly pendingStatus = signal<boolean | null>(null);

  readonly isEditOpen = signal(false);
  readonly isSavingEdit = signal(false);
  readonly editError = signal<string | null>(null);

  readonly organizationTypeOptions = ORGANIZATION_TYPE_OPTIONS;

  readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    code: ['', [Validators.required, Validators.maxLength(50)]],
    type: [OrganizationType.Clinic, [Validators.required]],
    phone: ['', [Validators.pattern(IRAN_PHONE_PATTERN)]],
    nationalIdentifier: ['', [Validators.maxLength(20)]],
    address: ['', [Validators.maxLength(500)]],
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const centerId = params.get('id');
      if (!centerId) {
        this.error.set('شناسه مرکز معتبر نیست.');
        this.loading.set(false);
        return;
      }
      this.loadCenterDetails(centerId);
    });
  }

  loadCenterDetails(centerId?: string): void {
    const id = centerId ?? this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.error.set('شناسه مرکز معتبر نیست.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    this.organizationService
      .getOrganization(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (organization) => {
          this.center.set(organization);
          this.error.set(null);
        },
        error: (err) => {
          this.center.set(null);
          this.error.set(parseApiError(err).message);
        },
      });
  }

  getTypeLabel(center: OrganizationResponseDto): string {
    return getOrganizationTypeLabel(center.organizationType ?? center.type);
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

  getLoginEligibilityLabel(center: OrganizationResponseDto): string {
    if (!center.managerMobile) {
      return 'شماره موبایل مدیر ثبت نشده است';
    }
    return center.isManagerLoginEnabled
      ? 'حساب مدیر فعال و مجاز به ورود'
      : 'حساب مدیر برای ورود فعال نیست';
  }

  openEdit(): void {
    const center = this.center();
    if (!center) {
      return;
    }

    this.editError.set(null);
    this.editForm.reset({
      name: center.name ?? '',
      code: center.code ?? '',
      type: center.organizationType ?? center.type ?? OrganizationType.Clinic,
      phone: center.phone ?? '',
      nationalIdentifier: center.nationalIdentifier ?? '',
      address: center.address ?? '',
    });
    this.isEditOpen.set(true);
  }

  closeEdit(): void {
    if (this.isSavingEdit()) {
      return;
    }
    this.isEditOpen.set(false);
    this.editError.set(null);
  }

  saveEdit(): void {
    const center = this.center();
    if (!center || this.isSavingEdit()) {
      return;
    }

    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    const value = this.editForm.getRawValue();
    const request: UpdateOrganizationDto = {
      name: (value.name ?? '').trim(),
      code: (value.code ?? '').trim(),
      type: Number(value.type) as OrganizationType,
      phone: value.phone?.trim() || null,
      nationalIdentifier: value.nationalIdentifier?.trim() || null,
      address: value.address?.trim() || null,
    };

    this.isSavingEdit.set(true);
    this.editError.set(null);

    this.organizationService
      .updateOrganization(center.id, request)
      .pipe(finalize(() => this.isSavingEdit.set(false)))
      .subscribe({
        next: (updated) => {
          this.center.set(updated);
          this.isEditOpen.set(false);
        },
        error: (err) => this.editError.set(parseApiError(err).message),
      });
  }

  requestStatusChange(nextActive: boolean): void {
    const center = this.center();
    if (!center || this.isUpdatingStatus()) {
      return;
    }

    this.statusError.set(null);
    if (nextActive) {
      this.deactivationReason.set('');
    }
    this.pendingStatus.set(nextActive);
    this.isStatusDialogOpen.set(true);
  }

  cancelStatusChange(): void {
    if (this.isUpdatingStatus()) {
      return;
    }
    this.isStatusDialogOpen.set(false);
    this.pendingStatus.set(null);
  }

  confirmStatusChange(): void {
    const center = this.center();
    const nextActive = this.pendingStatus();
    if (!center || nextActive === null || this.isUpdatingStatus()) {
      return;
    }

    const reason = this.deactivationReason().trim();
    if (!nextActive) {
      if (!reason) {
        this.statusError.set('دلیل غیرفعال‌سازی الزامی است.');
        return;
      }
      if (reason.length < 5) {
        this.statusError.set('دلیل غیرفعال‌سازی باید حداقل ۵ کاراکتر باشد.');
        return;
      }
    }

    const request: CenterStatusUpdateDto = {
      isActive: nextActive,
      reason: nextActive ? null : reason,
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
          this.pendingStatus.set(null);
        },
        error: (err) => {
          this.statusError.set(parseApiError(err).message);
        },
      });
  }
}
