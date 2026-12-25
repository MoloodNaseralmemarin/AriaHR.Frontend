import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { EmployeeService } from '../../services/employee.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { parseApiError } from '../../../../core/http/api-error.util';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { RowLinkDirective } from '../../../../shared/directives/row-link.directive';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { normalizePersianDigits } from '../../../../shared/utils/mobile-number.util';

type EmployeeFilter = 'all' | 'active' | 'inactive';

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
    ToastComponent,
    DeleteConfirmationComponent,
    RowLinkDirective,
    JalaliPipe,
    PersianDigitsPipe,
  ],
  templateUrl: './employee-list.component.html',
  styleUrls: ['./employee-list.component.css'],
})
export class EmployeeListComponent implements OnInit {
  private readonly employeeService = inject(EmployeeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly imageUrls = signal<Map<string, string>>(new Map());
  private imageSubscriptions = new Subscription();
  private imageRequestVersion = 0;

  readonly employees = signal<EmployeeResponseDto[]>([]);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelImageRequests();
      this.revokeImageUrls();
    });
  }

  readonly basePath = signal<string>('/center-manager/employees');
  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly activeFilter = signal<EmployeeFilter>('all');
  readonly page = signal(1);
  readonly pageSize = 10;

  readonly toastMessage = signal<string | null>(null);
  readonly toastTone = signal<ToastTone>('success');
  readonly actionError = signal<string | null>(null);

  /** Employee awaiting status confirmation; never changed until the API succeeds. */
  readonly pendingStatus = signal<EmployeeResponseDto | null>(null);

  /** Id of the employee whose status request is in flight. */
  readonly processingId = signal<string | null>(null);
  readonly processingAction = signal<'status' | null>(null);

  readonly isConfirmBusy = computed(
    () => this.processingAction() === 'status' && this.processingId() === this.pendingStatus()?.id
  );

  readonly filters: { value: EmployeeFilter; label: string }[] = [
    { value: 'all', label: 'همه' },
    { value: 'active', label: 'فعال' },
    { value: 'inactive', label: 'غیرفعال' },
  ];

  filteredEmployees = computed<EmployeeResponseDto[]>(() => {
    let list = this.employees();
    const filter = this.activeFilter();
    const query = this.searchTerm().trim().toLowerCase();

    if (filter === 'active') {
      list = list.filter((e) => e.isActive);
    } else if (filter === 'inactive') {
      list = list.filter((e) => !e.isActive);
    }

    if (query) {
      const asciiQuery = normalizePersianDigits(query).toLowerCase();
      list = list.filter((e) => {
        const fullName = `${e.firstName ?? ''} ${e.lastName ?? ''}`.toLowerCase();
        const personnelCode = (e.personnelCode ?? '').toLowerCase();
        const nationalCode = (e.nationalCode ?? '').toLowerCase();
        const phoneNumber = (e.phoneNumber ?? '').toLowerCase();
        const email = (e.email ?? '').toLowerCase();

        return (
          fullName.includes(query) ||
          personnelCode.includes(asciiQuery) ||
          nationalCode.includes(asciiQuery) ||
          phoneNumber.includes(asciiQuery) ||
          email.includes(query)
        );
      });
    }

    return list;
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredEmployees().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(Math.max(1, this.page()), this.totalPages()));
  readonly paginatedEmployees = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredEmployees().slice(start, start + this.pageSize);
  });

  get resultStart(): number { return this.filteredEmployees().length ? (this.currentPage() - 1) * this.pageSize + 1 : 0; }
  get resultEnd(): number { return Math.min(this.currentPage() * this.pageSize, this.filteredEmployees().length); }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) this.page.set(page);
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

    this.employeeService.getEmployees().subscribe({
      next: (data) => {
        const list = data || [];
        this.employees.set(list);
        this.isLoading.set(false);
        this.loadImages(list);
      },
      error: (err) => {
        this.errorMessage.set(parseApiError(err).message);
        this.isLoading.set(false);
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

  /** Opens the confirmation dialog; the employee status is untouched until confirmed. */
  requestToggleActive(employee: EmployeeResponseDto): void {
    if (this.processingId()) return;
    this.actionError.set(null);
    this.pendingStatus.set(employee);
  }

  cancelToggleActive(): void {
    if (!this.processingId()) {
      this.pendingStatus.set(null);
    }
  }

  /** Runs activate/deactivate from the list without leaving the page or its filters. */
  confirmToggleActive(reason?: string): void {
    const employee = this.pendingStatus();
    if (!employee || this.processingId()) return;

    const action$ = employee.isActive
      ? this.employeeService.deactivateEmployee(employee.id, reason)
      : this.employeeService.activateEmployee(employee.id);

    this.processingId.set(employee.id);
    this.processingAction.set('status');

    action$
      .pipe(
        finalize(() => {
          this.processingId.set(null);
          this.processingAction.set(null);
        })
      )
      .subscribe({
        next: (updated) => {
          const nextState =
            updated && typeof updated.isActive === 'boolean' ? updated.isActive : !employee.isActive;
          this.employees.update((list) =>
            list.map((e) => (e.id === employee.id ? { ...e, isActive: nextState } : e))
          );
          this.pendingStatus.set(null);
          this.showToast(
            nextState ? 'کارمند با موفقیت فعال شد.' : 'کارمند با موفقیت غیرفعال شد.',
            'success'
          );
        },
        error: (err) => {
          // Leave the current status in place; only report the failure.
          this.pendingStatus.set(null);
          this.actionError.set(parseApiError(err).message);
        },
      });
  }

  showToast(msg: string, tone: ToastTone = 'success'): void {
    this.toastMessage.set(msg);
    this.toastTone.set(tone);
    setTimeout(() => this.toastMessage.set(null), 3000);
  }
}
