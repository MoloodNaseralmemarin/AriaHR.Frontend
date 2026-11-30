import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { OrganizationService } from '../../../organizations/services/organization.service';
import { BranchListItemDto } from '../../../organizations/models/branch-list-item.dto';
import { CenterStatusUpdateDto } from '../../../organizations/models/center-status-update.dto';
import { parseApiError } from '../../../../core/http/api-error.util';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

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
    PersianDigitsPipe,
  ],
  templateUrl: './system-admin-center-details.component.html',
  styleUrl: './system-admin-center-details.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminCenterDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly organizationService = inject(OrganizationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly center = signal<any | null>(null);

  readonly isUpdatingStatus = signal(false);
  readonly statusError = signal<string | null>(null);
  readonly deactivationReason = signal<string>('');

  ngOnInit(): void {
    this.route.paramMap.subscribe(() => {
      this.loadCenterDetails();
    });
  }

  loadCenterDetails(): void {
    const centerId = this.route.snapshot.paramMap.get('id');
    const organizationId =
      this.route.snapshot.queryParamMap.get('organizationId') || centerId;

    if (!centerId && !organizationId) {
      this.error.set('شناسه مرکز یا سازمان معتبر نیست.');
      this.loading.set(false);
      return;
    }

    const id = centerId || organizationId!;

    this.loading.set(true);
    this.error.set(null);

    const orgService: any = this.organizationService;

    if (typeof orgService.getOrganization === 'function') {
      orgService.getOrganization(id).subscribe({
        next: (org: any) => {
          this.center.set(org);
          this.loading.set(false);
        },
        error: (err: any) => {
          this.error.set(parseApiError(err).message);
          this.loading.set(false);
        },
      });
      return;
    }

    if (typeof orgService.getOrganizationCenters === 'function' && organizationId) {
      orgService.getOrganizationCenters(organizationId).subscribe({
        next: (centers: BranchListItemDto[]) => {
          const found = centers?.find((c) => String(c.id) === String(centerId));
          if (found) {
            this.center.set(found);
          } else {
            this.error.set('مرکز مورد نظر با این شناسه یافت نشد.');
          }
          this.loading.set(false);
        },
        error: (err: any) => {
          this.error.set(parseApiError(err).message);
          this.loading.set(false);
        },
      });
      return;
    }

    this.error.set('شناسه مرکز یا سازمان معتبر نیست.');
    this.loading.set(false);
  }

  toggleStatus(): void {
    const center = this.center();
    if (!center || this.isUpdatingStatus()) {
      return;
    }

    if (center.isActive) {
      if (!this.deactivationReason().trim()) {
        this.statusError.set('دلیل غیرفعال‌سازی الزامی است.');
        return;
      }
      if (!window.confirm('آیا از غیرفعال کردن این مرکز اطمینان دارید؟')) {
        return;
      }
    } else {
      if (!window.confirm('آیا از فعال کردن مجدد این مرکز اطمینان دارید؟')) {
        return;
      }
    }

    this.isUpdatingStatus.set(true);
    this.statusError.set(null);

    const orgService: any = this.organizationService;
    const request: CenterStatusUpdateDto = {
      isActive: !center.isActive,
      reason: center.isActive ? this.deactivationReason().trim() : null,
    };

    const call =
      typeof orgService.updateOrganizationStatus === 'function'
        ? orgService.updateOrganizationStatus(center.id, request)
        : orgService.updateCenterStatus(center.id, request);

    call.pipe(finalize(() => this.isUpdatingStatus.set(false))).subscribe({
      next: (updated: any) => {
        this.center.set(updated);
        this.deactivationReason.set('');
      },
      error: (err: any) => this.statusError.set(parseApiError(err).message),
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
}