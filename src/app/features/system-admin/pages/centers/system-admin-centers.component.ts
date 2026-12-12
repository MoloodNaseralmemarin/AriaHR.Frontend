import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationListItemDto } from '../../../organizations/models/organization-list-item.dto';
import { NotificationService } from '../../../../core/services/notification.service';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { getOrganizationTypeLabel } from '../../../organizations/models/organization-type.enum';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { RowLinkDirective } from '../../../../shared/directives/row-link.directive';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

@Component({
  selector: 'app-system-admin-centers',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    StatusBadgeComponent,
    DeleteConfirmationComponent,
    RowLinkDirective,
    PersianDigitsPipe
  ],
  templateUrl: './system-admin-centers.component.html',
  styleUrl: './system-admin-centers.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminCentersComponent implements OnInit {
  private readonly organizationService = inject(OrganizationService);
  private readonly notificationService = inject(NotificationService);

  readonly query = signal('');
  readonly filter = signal<'all' | 'active' | 'inactive'>('all');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly organizations = signal<OrganizationListItemDto[]>([]);

  /** Center awaiting status confirmation; its badge never changes before the API responds. */
  readonly pendingStatus = signal<OrganizationListItemDto | null>(null);
  /** Id of the center whose status request is in flight. */
  readonly updatingId = signal<string | null>(null);

  readonly filteredOrganizations = computed(() => {
    const text = this.query().trim().toLowerCase();
    const currentFilter = this.filter();

    return this.organizations().filter((org) => {
      const managerName = this.getManagerFullName(org);
      const phone = org.centerPhone ?? '';
      const searchHaystack =
        `${org.name ?? ''} ${org.code ?? ''} ${managerName} ${phone} ${org.managerMobile ?? ''}`.toLowerCase();

      const matchesText = !text || searchHaystack.includes(text);
      const matchesFilter =
        currentFilter === 'all' ||
        (currentFilter === 'active' && org.isActive) ||
        (currentFilter === 'inactive' && !org.isActive);

      return matchesText && matchesFilter;
    });
  });

  ngOnInit(): void {
    this.loadOrganizations();
  }

  loadOrganizations(): void {
    this.loading.set(true);
    this.error.set(null);

    // The page shows the failure with a retry button, so no extra toast here.
    const silentContext = new HttpContext().set(SILENT_API_ERROR, true);

    this.organizationService
      .getOrganizations(silentContext)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.organizations.set(data ?? []),
        error: (error) => {
          this.organizations.set([]);
          this.error.set(parseApiError(error).message);
        },
      });
  }

  getTypeLabel(org: OrganizationListItemDto): string {
    return getOrganizationTypeLabel(org.organizationType);
  }

  getManagerFullName(org: OrganizationListItemDto): string {
    return org.managerFullName?.trim() || '—';
  }

  getCenterPhone(org: OrganizationListItemDto): string {
    return org.centerPhone || '—';
  }

  /** Manager mobile number, shown next to the manager name. */
  getManagerMobile(org: OrganizationListItemDto): string {
    return org.managerMobile?.trim() || '—';
  }

  getStatusLabel(org: OrganizationListItemDto): string {
    return org.isActive ? 'فعال' : 'غیرفعال';
  }

  rowLinkLabel(org: OrganizationListItemDto): string {
    return `مشاهده جزئیات ${org.name?.trim() || 'مرکز'}`;
  }

  /** Opens the confirmation dialog instead of navigating away from the list. */
  requestStatusChange(org: OrganizationListItemDto): void {
    if (this.updatingId()) return;
    this.pendingStatus.set(org);
  }

  cancelStatusChange(): void {
    if (!this.updatingId()) {
      this.pendingStatus.set(null);
    }
  }

  /** Activates/deactivates in place, then updates only that row and its filter results. */
  confirmStatusChange(): void {
    const org = this.pendingStatus();
    if (!org || this.updatingId()) return;

    const nextActive = !org.isActive;
    this.updatingId.set(org.id);

    this.organizationService
      .updateOrganizationStatus(org.id, { isActive: nextActive, reason: null })
      .pipe(finalize(() => this.updatingId.set(null)))
      .subscribe({
        next: (updated) => {
          const isActive =
            updated && typeof updated.isActive === 'boolean' ? updated.isActive : nextActive;
          this.organizations.update((list) =>
            list.map((item) => (item.id === org.id ? { ...item, isActive } : item))
          );
          this.pendingStatus.set(null);
          this.notificationService.showSuccess(
            isActive ? 'مرکز با موفقیت فعال شد.' : 'مرکز با موفقیت غیرفعال شد.'
          );
        },
        error: (error) => {
          // Keep the previous status; only report the failure.
          this.pendingStatus.set(null);
          this.notificationService.showError(parseApiError(error).message);
        },
      });
  }
}
