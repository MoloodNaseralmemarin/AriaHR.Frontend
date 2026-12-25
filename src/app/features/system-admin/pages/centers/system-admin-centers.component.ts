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
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { RowLinkDirective } from '../../../../shared/directives/row-link.directive';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { toAsciiDigits } from '../../../../shared/utils/time.util';

type CenterFilter = 'all' | 'active' | 'inactive';
type CenterSort = 'name' | 'newest' | 'type' | 'status';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-system-admin-centers',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    ListToolbarComponent,
    ListPaginationComponent,
    ListResultsMetaComponent,
    ViewDetailsActionComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    StatusBadgeComponent,
    DeleteConfirmationComponent,
    RowLinkDirective,
    PersianDigitsPipe,
  ],
  templateUrl: './system-admin-centers.component.html',
  styleUrl: './system-admin-centers.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminCentersComponent implements OnInit {
  private readonly organizationService = inject(OrganizationService);
  private readonly notificationService = inject(NotificationService);

  readonly query = signal('');
  readonly filter = signal<CenterFilter>('all');
  readonly page = signal(1);
  readonly pageSize = PAGE_SIZE;
  readonly sort = signal<CenterSort>('newest');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly organizations = signal<OrganizationListItemDto[]>([]);

  /** Center awaiting status confirmation; its badge never changes before the API responds. */
  readonly pendingStatus = signal<OrganizationListItemDto | null>(null);
  /** Id of the center whose status request is in flight. */
  readonly updatingId = signal<string | null>(null);

  readonly summary = computed(() => {
    const list = this.organizations();
    return { total: list.length, active: list.filter((item) => item.isActive).length, inactive: list.filter((item) => !item.isActive).length };
  });

  readonly filteredOrganizations = computed(() => {
    const text = toAsciiDigits(this.query().trim()).toLowerCase();
    const currentFilter = this.filter();

    return this.organizations().filter((org) => {
      const managerName = this.getManagerFullName(org);
      const phone = org.centerPhone ?? '';
      const searchHaystack = toAsciiDigits(
        `${org.name ?? ''} ${org.code ?? ''} ${managerName} ${phone} ${org.managerMobile ?? ''}`
      ).toLowerCase();

      const matchesText = !text || searchHaystack.includes(text);
      const matchesFilter =
        currentFilter === 'all' ||
        (currentFilter === 'active' && org.isActive) ||
        (currentFilter === 'inactive' && !org.isActive);

      return matchesText && matchesFilter;
    });
  });

  readonly sortedOrganizations = computed(() => {
    const list = [...this.filteredOrganizations()];
    switch (this.sort()) {
      case 'name': return list.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'fa'));
      case 'type': return list.sort((a, b) => this.getTypeLabel(a).localeCompare(this.getTypeLabel(b), 'fa'));
      case 'status': return list.sort((a, b) => Number(b.isActive) - Number(a.isActive));
      case 'newest':
      default: return list.sort((a, b) => new Date(b.createdAtUtc ?? 0).getTime() - new Date(a.createdAtUtc ?? 0).getTime());
    }
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.sortedOrganizations().length / this.pageSize)));

  readonly currentPage = computed(() =>
    Math.min(Math.max(1, this.page()), this.totalPages())
  );

  readonly paginatedOrganizations = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.sortedOrganizations().slice(start, start + this.pageSize);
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
        next: (data) => {
          this.organizations.set(data ?? []);
          this.page.set(1);
        },
        error: (error) => {
          this.organizations.set([]);
          this.error.set(parseApiError(error).message);
        },
      });
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.page.set(1);
  }

  setFilter(filter: CenterFilter): void {
    this.filter.set(filter);
    this.page.set(1);
  }

  setSort(sort: CenterSort): void {
    this.sort.set(sort);
    this.page.set(1);
  }

  get resultStart(): number { return this.sortedOrganizations().length ? (this.currentPage() - 1) * this.pageSize + 1 : 0; }
  get resultEnd(): number { return Math.min(this.currentPage() * this.pageSize, this.sortedOrganizations().length); }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages()) return;
    this.page.set(page);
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

  /**
   * Opens the activation dialog for inactive centers. Deactivation is only
   * available from the center details page, where a reason can be entered.
   */
  requestStatusChange(org: OrganizationListItemDto): void {
    if (this.updatingId() || org.isActive) return;
    this.pendingStatus.set(org);
  }

  cancelStatusChange(): void {
    if (!this.updatingId()) {
      this.pendingStatus.set(null);
    }
  }

  /** Activates an inactive center in place, then updates only that row and its filter results. */
  confirmStatusChange(): void {
    const org = this.pendingStatus();
    if (!org || org.isActive || this.updatingId()) return;

    this.updatingId.set(org.id);

    this.organizationService
      .updateOrganizationStatus(org.id, { isActive: true, reason: null })
      .pipe(finalize(() => this.updatingId.set(null)))
      .subscribe({
        next: (updated) => {
          const isActive = updated && typeof updated.isActive === 'boolean' ? updated.isActive : true;
          this.organizations.update((list) =>
            list.map((item) => (item.id === org.id ? { ...item, isActive } : item))
          );
          this.pendingStatus.set(null);
          this.notificationService.showSuccess('مرکز با موفقیت فعال شد.');
        },
        error: (error) => {
          // Keep the previous status; only report the failure.
          this.pendingStatus.set(null);
          this.notificationService.showError(parseApiError(error).message);
        },
      });
  }
}
