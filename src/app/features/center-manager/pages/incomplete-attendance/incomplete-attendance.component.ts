import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpContext } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import {
  getAttendanceStatusMeta,
  toApiDate,
} from '../../../../shared/utils/attendance-status.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { EmployeeService } from '../../../employees/services/employee.service';
import { WorkLocationService } from '../../services/work-location.service';
import { ReportService } from '../../services/report.service';
import {
  IncompleteAttendanceReportItemDto,
} from '../../models/report.models';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { validateAttendanceRange } from '../../utils/attendance-range.util';

interface EmployeeOption {
  id: string;
  name: string;
}

interface AttendanceRow {
  record: IncompleteAttendanceReportItemDto;
  employeeName: string;
  avatarInitials: string;
  checkInDate: string;
  checkInTime: string;
  statusLabel: string;
  statusTone: ReturnType<typeof getAttendanceStatusMeta>['tone'];
  method: string;
  locationName: string;
}

@Component({
  selector: 'app-incomplete-attendance',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    PageHeaderComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    JalaliDatePickerComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './incomplete-attendance.component.html',
  styleUrls: ['./incomplete-attendance.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncompleteAttendanceComponent implements OnInit {
  private readonly reportService = inject(ReportService);
  private readonly authService = inject(AuthService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly employeeService = inject(EmployeeService);
  private readonly workLocationService = inject(WorkLocationService);

  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly records = signal<IncompleteAttendanceReportItemDto[]>([]);
  readonly totalCount = signal(0);
  readonly pageNumber = signal(1);
  readonly pageSize = signal(20);
  readonly totalPages = computed(() =>
    this.totalCount() === 0 || this.pageSize() <= 0
      ? 0
      : Math.ceil(this.totalCount() / this.pageSize())
  );

  readonly searchTerm = signal('');
  readonly selectedEmployeeId = signal<string>('');

    readonly employees = signal<EmployeeOption[]>([]);
  readonly workLocationNames = signal<Map<string, string>>(new Map());

  readonly imageUrls = signal<Map<string, string>>(new Map());
  private imageSubscriptions = new Subscription();
  private imageRequestVersion = 0;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelImageRequests();
      this.revokeImageUrls();
    });
  }

  private readonly today = toApiDate(new Date());
  readonly appliedStartDate = signal(this.today);
  readonly appliedEndDate = signal(this.today);

  readonly rangeForm = this.fb.group({
    startDate: [this.today, [Validators.required]],
    endDate: [this.today, [Validators.required]],
  });
  readonly rangeError = signal<string | null>(null);

  readonly appliedRangeLabel = computed(() => {
    const start = this.persianDateService.toJalaliString(
      this.appliedStartDate(),
      true,
      'YYYY-MM-DD'
    );
    const end = this.persianDateService.toJalaliString(this.appliedEndDate(), true, 'YYYY-MM-DD');
    if (!start && !end) {
      return '';
    }
    return start === end ? start : `${start} تا ${end}`;
  });

  readonly rows = computed<AttendanceRow[]>(() =>
    this.records().map((record) => {
      const employeeName = `${record.firstName ?? ''} ${record.lastName ?? ''}`.trim() || 'کارمند بدون نام';
      const status = getAttendanceStatusMeta(record.status);
      const locationName =
        (record.workLocationId ? this.workLocationNames().get(record.workLocationId) : null) || '—';
      return {
        record,
        employeeName,
        avatarInitials: toInitials(employeeName),
        checkInDate: toIranDate(record.checkInTime),
        checkInTime: toIranTime(record.checkInTime),
        statusLabel: status.label,
        statusTone: status.tone,
        method: record.method?.trim() || '—',
        locationName,
      };
    })
  );

  readonly filteredRows = computed<AttendanceRow[]>(() => {
    const term = this.searchTerm().trim().toLowerCase();
    return this.rows().filter((row) => {
      if (!term) return true;
      return row.employeeName.toLowerCase().includes(term);
    });
  });

  ngOnInit(): void {
    this.loadEmployeesAndLocations();
    this.loadAttendance();
  }

  private loadEmployeesAndLocations(): void {
    // CenterManager has an organization in the session. SystemAdmin may have none,
    // in which case the backend resolves the full accessible set.
    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;

    this.employeeService.getEmployees(organizationId).subscribe({
      next: (employees) => {
        this.employees.set(
          (employees ?? []).map((employee) => ({
            id: employee.id,
            name: `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() || 'کارمند بدون نام',
          }))
        );
      },
      error: () => {
        this.employees.set([]);
      },
    });

    this.workLocationService.getWorkLocations(organizationId).subscribe({
      next: (locations) => {
        const map = new Map<string, string>();
        (locations ?? []).forEach((location) => {
          if (location.id && location.name) {
            map.set(location.id, location.name);
          }
        });
        this.workLocationNames.set(map);
      },
      error: () => {
        this.workLocationNames.set(new Map());
      },
    });
  }

  loadAttendance(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;
    const startDate = this.appliedStartDate();
    const endDate = this.appliedEndDate();

    const query: {
      organizationId?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      pageSize?: number;
      employeeId?: string;
    } = {
      organizationId,
      startDate,
      endDate,
      page: this.pageNumber(),
      pageSize: this.pageSize(),
    };

    const employeeId = this.selectedEmployeeId().trim();
    if (employeeId) {
      query.employeeId = employeeId;
    }

    const silentContext = new HttpContext().set(SILENT_API_ERROR, true);

    this.reportService
      .getIncompleteAttendance(query, silentContext)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isLoading.set(false)))
      .subscribe({
                next: (response) => {
          const page = response?.data;
          const items = page?.items ?? [];
          this.records.set(items);
          this.totalCount.set(page?.totalCount ?? 0);
          this.loadImages(items);
        },
        error: (error) => {
          this.cancelImageRequests();
          this.revokeImageUrls();
          this.records.set([]);
          this.totalCount.set(0);
          this.errorMessage.set(parseApiError(error).message);
        },
      });
  }

  applyDateRange(): void {
    if (this.rangeForm.invalid) {
      this.rangeForm.markAllAsTouched();
      return;
    }

    const { startDate, endDate } = this.rangeForm.getRawValue();
    const validationError = validateAttendanceRange(startDate, endDate);
    if (validationError) {
      this.rangeError.set(validationError);
      return;
    }

    this.rangeError.set(null);
    this.appliedStartDate.set(startDate);
    this.appliedEndDate.set(endDate);
    this.pageNumber.set(1);
    this.loadAttendance();
  }

  resetToToday(): void {
    this.rangeForm.reset({ startDate: this.today, endDate: this.today });
    this.rangeError.set(null);
    this.appliedStartDate.set(this.today);
    this.appliedEndDate.set(this.today);
    this.pageNumber.set(1);
    this.loadAttendance();
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
  }

  onEmployeeChange(value: string): void {
    this.selectedEmployeeId.set(value);
    this.pageNumber.set(1);
    this.loadAttendance();
  }

  loadImages(items: IncompleteAttendanceReportItemDto[]): void {
    this.cancelImageRequests();
    this.revokeImageUrls();
    this.imageRequestVersion += 1;
    const version = this.imageRequestVersion;

    const uniqueEmployeeIds = new Set<string>();
    items.forEach((item) => {
      if (!item.profileImageUrl || uniqueEmployeeIds.has(item.employeeId)) return;
      uniqueEmployeeIds.add(item.employeeId);
      const sub = this.employeeService.getProfileImage(item.employeeId).subscribe({
        next: (blob) => {
          if (version !== this.imageRequestVersion) return;
          if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
          const url = URL.createObjectURL(blob);
          this.imageUrls.update((current) => {
            const next = new Map(current);
            const previous = next.get(item.employeeId);
            if (previous) {
              URL.revokeObjectURL(previous);
            }
            next.set(item.employeeId, url);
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

  getProfileImageUrl(employeeId: string): string | null {
    return this.imageUrls().get(employeeId) ?? null;
  }

  onImageError(employeeId: string): void {
    this.imageUrls.update((current) => {
      const next = new Map(current);
      const url = next.get(employeeId);
      if (url && typeof URL !== 'undefined') {
        URL.revokeObjectURL(url);
      }
      next.delete(employeeId);
      return next;
    });
  }

  goToPage(page: number): void {
    if (page < 1 || (this.totalPages() > 0 && page > this.totalPages())) {
      return;
    }
    this.pageNumber.set(page);
    this.loadAttendance();
  }

  onRetry(): void {
    this.loadAttendance();
  }
}

function toInitials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '؟';
  }
  const first = parts[0]?.charAt(0) ?? '';
  const second = parts.length > 1 ? (parts[1]?.charAt(0) ?? '') : '';
  return `${first}${second}`;
}

function toIranDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function toIranTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}
