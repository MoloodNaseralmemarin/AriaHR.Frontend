import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpContext } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import {
  formatAttendanceTime,
  getAttendanceStatusMeta,
  toApiDate,
} from '../../../../shared/utils/attendance-status.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { AttendanceService } from '../../../employee/services/attendance.service';
import { AttendanceRecordDto } from '../../../employee/models/employee-attendance.models';
import { EmployeeService } from '../../../employees/services/employee.service';
import { WorkLocationService } from '../../services/work-location.service';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { validateAttendanceRange } from '../../utils/attendance-range.util';

interface EmployeeOption {
  id: string;
  name: string;
}

interface AttendanceRow {
  record: AttendanceRecordDto;
  employeeName: string;
  avatarInitials: string;
  checkInDate: string;
  checkInTime: string;
  statusLabel: string;
  statusTone: ReturnType<typeof getAttendanceStatusMeta>['tone'];
  method: string;
  locationName: string;
  notes: string;
}

@Component({
  selector: 'app-incomplete-attendance',
  standalone: true,
  imports: [
    CommonModule,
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
  private readonly attendanceService = inject(AttendanceService);
  private readonly authService = inject(AuthService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly employeeService = inject(EmployeeService);
  private readonly workLocationService = inject(WorkLocationService);

  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly records = signal<AttendanceRecordDto[]>([]);
  readonly searchTerm = signal('');
  readonly selectedEmployeeId = signal<string>('');

  readonly employees = signal<EmployeeOption[]>([]);
  readonly workLocationNames = signal<Map<string, string>>(new Map());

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
      const employeeName = record.employeeFullName?.trim() || 'کارمند بدون نام';
      const status = getAttendanceStatusMeta(record.status);
      const locationName =
        (record.workLocationId ? this.workLocationNames().get(record.workLocationId) : null) || '—';
      return {
        record,
        employeeName,
        avatarInitials: toInitials(employeeName),
        checkInDate: record.checkInTime || '',
        checkInTime: formatAttendanceTime(record.checkInTime),
        statusLabel: status.label,
        statusTone: status.tone,
        method: record.method?.trim() || '—',
        locationName,
        notes: record.notes?.trim() || '—',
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
    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;
    if (!organizationId) {
      return;
    }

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
      date?: string;
      startDate?: string;
      endDate?: string;
      employeeId?: string;
    } = { organizationId };

    if (startDate === endDate) {
      query.date = startDate;
    } else {
      query.startDate = startDate;
      query.endDate = endDate;
    }

    const employeeId = this.selectedEmployeeId().trim();
    if (employeeId) {
      query.employeeId = employeeId;
    }

    const silentContext = new HttpContext().set(SILENT_API_ERROR, true);

    this.attendanceService
      .getIncompleteAttendance(query, silentContext)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (records) => this.records.set(records ?? []),
        error: (error) => {
          this.records.set([]);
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
    this.loadAttendance();
  }

  resetToToday(): void {
    this.rangeForm.reset({ startDate: this.today, endDate: this.today });
    this.rangeError.set(null);
    this.appliedStartDate.set(this.today);
    this.appliedEndDate.set(this.today);
    this.loadAttendance();
  }

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
  }

  onEmployeeChange(value: string): void {
    this.selectedEmployeeId.set(value);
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
