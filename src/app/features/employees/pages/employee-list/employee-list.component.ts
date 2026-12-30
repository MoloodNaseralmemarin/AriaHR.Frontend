import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription, finalize } from 'rxjs';

import { EmployeeService } from '../../services/employee.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { RowLinkDirective } from '../../../../shared/directives/row-link.directive';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { toAsciiDigits } from '../../../../shared/utils/time.util';

type EmployeeFilter = 'all' | 'active' | 'inactive';
type EmployeeSort = 'newest' | 'name' | 'personnelCode' | 'status';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-employee-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    PageHeaderComponent,
    ListToolbarComponent,
    ListResultsMetaComponent,
    ListPaginationComponent,
    ViewDetailsActionComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    DeleteConfirmationComponent,
    RowLinkDirective,
    JalaliPipe,
    PersianDigitsPipe,
  ],
  templateUrl: './employee-list.component.html',
  styleUrl: './employee-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeListComponent implements OnInit {
  private readonly employeeService = inject(EmployeeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notificationService = inject(NotificationService);
  private readonly silentContext = new HttpContext().set(SILENT_API_ERROR, true);

  readonly imageUrls = signal<Map<string, string>>(new Map());
  private imageSubscriptions = new Subscription();
  private imageRequestVersion = 0;

  readonly employees = signal<EmployeeResponseDto[]>([]);

  readonly basePath = signal<string>('/center-manager/employees');
  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly activeFilter = signal<EmployeeFilter>('all');
  readonly sort = signal<EmployeeSort>('newest');
  readonly page = signal(1);
  readonly pageSize = PAGE_SIZE;

  /** Employee awaiting activation confirmation; its badge never changes before the API responds. */
  readonly pendingStatus = signal<EmployeeResponseDto | null>(null);
  /** Id of the employee whose activation request is in flight. */
  readonly activatingId = signal<string | null>(null);

  readonly summary = computed(() => {
    const list = this.employees();
    return {
      total: list.length,
      active: list.filter((item) => item.isActive).length,
      inactive: list.filter((item) => !item.isActive).length,
    };
  });

  readonly filteredEmployees = computed<EmployeeResponseDto[]>(() => {
    let list = this.employees();
    const filter = this.activeFilter();

    if (filter === 'active') {
      list = list.filter((employee) => employee.isActive);
    } else if (filter === 'inactive') {
      list = list.filter((employee) => !employee.isActive);
    }

    const query = toAsciiDigits(this.searchTerm().trim()).toLowerCase();
    if (query) {
      list = list.filter((employee) => {
        const haystack = toAsciiDigits(
          `${employee.firstName ?? ''} ${employee.lastName ?? ''} ` +
            `${employee.personnelCode ?? ''} ${employee.nationalCode ?? ''} ` +
            `${employee.phoneNumber ?? ''} ${employee.email ?? ''}`
        ).toLowerCase();
        return haystack.includes(query);
      });
    }

    return list;
  });

  readonly sortedEmployees = computed<EmployeeResponseDto[]>(() => {
    const list = [...this.filteredEmployees()];
    switch (this.sort()) {
      case 'name':
        return list.sort((a, b) => this.getFullName(a).localeCompare(this.getFullName(b), 'fa'));
      case 'personnelCode':
        return list.sort((a, b) =>
          (a.personnelCode ?? '').localeCompare(b.personnelCode ?? '', 'fa', { numeric: true })
        );
      case 'status':
        return list.sort((a, b) => Number(b.isActive) - Number(a.isActive));
      case 'newest':
      default:
        return list.sort(
          (a, b) =>
            new Date(b.createdAtUtc ?? 0).getTime() - new Date(a.createdAtUtc ?? 0).getTime()
        );
    }
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.sortedEmployees().length / this.pageSize))
  );
  readonly currentPage = computed(() => Math.min(Math.max(1, this.page()), this.totalPages()));
  readonly paginatedEmployees = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.sortedEmployees().slice(start, start + this.pageSize);
  });

  get resultStart(): number {
    return this.sortedEmployees().length ? (this.currentPage() - 1) * this.pageSize + 1 : 0;
  }
  get resultEnd(): number {
    return Math.min(this.currentPage() * this.pageSize, this.sortedEmployees().length);
  }

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelImageRequests();
      this.revokeImageUrls();
    });
  }

  ngOnInit(): void {
    if (!this.authService.userDetails()) {
      this.authService.getCurrentUser().subscribe({
        next: () => this.loadEmployees(),
        error: () => this.loadEmployees(),
      });
    } else {
      this.loadEmployees();
    }
  }

  loadEmployees(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.employeeService
      .getEmployees(undefined, this.silentContext)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (data) => {
          const list = data || [];
          this.employees.set(list);
          this.page.set(1);
          this.loadImages(list);
        },
        error: (err) => {
          this.employees.set([]);
          this.errorMessage.set(parseApiError(err).message);
        },
      });
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.activeFilter.set('all');
    this.page.set(1);
  }

  onSearchInput(value: string): void {
    this.searchTerm.set(value);
    this.page.set(1);
  }

  setFilter(filter: EmployeeFilter): void {
    this.activeFilter.set(filter);
    this.page.set(1);
  }

  setSort(sort: EmployeeSort): void {
    this.sort.set(sort);
    this.page.set(1);
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.page.set(page);
    }
  }

  loadImages(employees: EmployeeResponseDto[]): void {
    this.cancelImageRequests();
    this.revokeImageUrls();
    this.imageRequestVersion += 1;
    const version = this.imageRequestVersion;

    employees.forEach((emp) => {
      if (!emp.profileImageUrl) return;
      const sub = this.employeeService.getProfileImage(emp.id).subscribe({
        next: (blob) => {
          if (version !== this.imageRequestVersion) return;
          if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
          const url = URL.createObjectURL(blob);
          this.imageUrls.update((current) => {
            const next = new Map(current);
            const previous = next.get(emp.id);
            if (previous) {
              URL.revokeObjectURL(previous);
            }
            next.set(emp.id, url);
            return next;
          });
        },
        error: () => {
          // Keep initials fallback on failure.
        },
      });
      this.imageSubscriptions.add(sub);
    });
  }

  cancelImageRequests(): void {
    this.imageSubscriptions.unsubscribe();
    this.imageSubscriptions = new Subscription();
  }

  revokeImageUrls(): void {
    const current = this.imageUrls();
    current.forEach((url) => {
      if (typeof URL !== 'undefined') URL.revokeObjectURL(url);
    });
    this.imageUrls.set(new Map());
  }

  getProfileImageUrl(emp: EmployeeResponseDto): string | null {
    return this.imageUrls().get(emp.id) ?? null;
  }

  getInitials(emp: EmployeeResponseDto): string {
    const name = this.getFullName(emp);
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '؟';
    const first = parts[0]?.charAt(0) ?? '';
    const second = parts.length > 1 ? parts[1]?.charAt(0) ?? '' : '';
    return `${first}${second}`;
  }

  getFullName(emp: EmployeeResponseDto): string {
    const name = `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim();
    return name || '—';
  }

  getGenderLabel(gender?: string | null): string {
    if (!gender) return 'تعیین نشده';
    if (gender === 'Male' || gender === 'مرد') return 'مرد';
    if (gender === 'Female' || gender === 'زن') return 'زن';
    return gender;
  }

  getStatusLabel(emp: EmployeeResponseDto): string {
    return emp.isActive ? 'فعال' : 'غیرفعال';
  }

  rowLinkLabel(emp: EmployeeResponseDto): string {
    return `مشاهده جزئیات ${this.getFullName(emp)}`;
  }

  /**
   * Opens the activation dialog for inactive employees. Deactivation is only
   * available from the employee details page, where a reason can be entered.
   */
  requestStatusChange(employee: EmployeeResponseDto): void {
    if (this.activatingId() || employee.isActive) return;
    this.pendingStatus.set(employee);
  }

  cancelStatusChange(): void {
    if (!this.activatingId()) {
      this.pendingStatus.set(null);
    }
  }

  /** Activates an inactive employee in place, then updates only that row. */
  confirmStatusChange(): void {
    const employee = this.pendingStatus();
    if (!employee || employee.isActive || this.activatingId()) return;

    this.activatingId.set(employee.id);

    this.employeeService
      .activateEmployee(employee.id)
      .pipe(finalize(() => this.activatingId.set(null)))
      .subscribe({
        next: (updated) => {
          const isActive = updated && typeof updated.isActive === 'boolean' ? updated.isActive : true;
          this.employees.update((list) =>
            list.map((item) => (item.id === employee.id ? { ...item, isActive } : item))
          );
          this.pendingStatus.set(null);
          this.notificationService.showSuccess('کارمند با موفقیت فعال شد.');
        },
        error: (err) => {
          // Keep the previous status; only report the failure.
          this.pendingStatus.set(null);
          this.notificationService.showError(parseApiError(err).message);
        },
      });
  }
}
