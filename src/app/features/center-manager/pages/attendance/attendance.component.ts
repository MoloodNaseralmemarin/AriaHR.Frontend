import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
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
  ATTENDANCE_CORRECTION_STATUSES,
  formatAttendanceTime,
  getAttendanceStatusMeta,
  toApiDate,
} from '../../../../shared/utils/attendance-status.util';
import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { AttendanceService } from '../../../employee/services/attendance.service';
import {
  AttendanceRecordDto,
  UpdateAttendanceStatusRequestDto,
} from '../../../employee/models/employee-attendance.models';
import { resolveAttendanceErrorMessage } from '../../../employee/utils/attendance-error.util';
import { validateAttendanceRange } from '../../utils/attendance-range.util';

type AttendanceFilter = 'all' | 'open' | 'completed' | 'approved';

interface AttendanceRow {
  record: AttendanceRecordDto;
  employeeName: string;
  avatarInitials: string;
  checkIn: string;
  checkOut: string;
  status: ReturnType<typeof getAttendanceStatusMeta>;
}

@Component({
  selector: 'app-center-attendance',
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
  templateUrl: './attendance.component.html',
  styleUrls: ['./attendance.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttendanceComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly authService = inject(AuthService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly isLoading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly records = signal<AttendanceRecordDto[]>([]);
  readonly searchTerm = signal('');
  readonly activeFilter = signal<AttendanceFilter>('all');

  /** Report window that was actually requested from the API. Defaults to today. */
  private readonly today = toApiDate(new Date());
  readonly appliedStartDate = signal(this.today);
  readonly appliedEndDate = signal(this.today);

  /** Draft Jalali/Gregorian range; only applied on submit. */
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

  readonly correctionStatuses = ATTENDANCE_CORRECTION_STATUSES;
  readonly correctingRecord = signal<AttendanceRecordDto | null>(null);
  readonly isSavingCorrection = signal(false);
  readonly correctionError = signal<string | null>(null);

  readonly correctionForm = this.fb.group({
    status: ['Present', [Validators.required]],
    notes: [''],
  });

  readonly filters: { value: AttendanceFilter; label: string }[] = [
    { value: 'all', label: 'همه' },
    { value: 'open', label: 'بدون خروج' },
    { value: 'completed', label: 'پایان‌یافته' },
    { value: 'approved', label: 'تأییدشده' },
  ];

  readonly rows = computed<AttendanceRow[]>(() =>
    this.records().map((record) => {
      const employeeName = record.employeeFullName?.trim() || 'کارمند بدون نام';
      return {
        record,
        employeeName,
        avatarInitials: toInitials(employeeName),
        checkIn: formatAttendanceTime(record.checkInTime),
        checkOut: formatAttendanceTime(record.checkOutTime),
        status: getAttendanceStatusMeta(record.status),
      };
    })
  );

  readonly filteredRows = computed<AttendanceRow[]>(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const filter = this.activeFilter();

    return this.rows().filter((row) => {
      const status = (row.record.status ?? '').toLowerCase();
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'open'
            ? !row.record.checkOutTime
            : filter === 'completed'
              ? status === 'completed'
              : status === 'approved';

      const matchesSearch = !term || row.employeeName.toLowerCase().includes(term);
      return matchesFilter && matchesSearch;
    });
  });

  readonly summary = computed(() => {
    const records = this.records();
    return {
      total: records.length,
      open: records.filter((record) => !record.checkOutTime).length,
      completed: records.filter((record) => (record.status ?? '').toLowerCase() === 'completed').length,
      approved: records.filter((record) => (record.status ?? '').toLowerCase() === 'approved').length,
    };
  });

  ngOnInit(): void {
    this.loadAttendance();
  }

  loadAttendance(): void {
    // Prevent overlapping requests from rapid double submits / re-init.
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;

    // Never send an invalid organization id; fail fast with a clear message.
    if (!organizationId || organizationId === '0') {
      this.records.set([]);
      this.errorMessage.set('شناسه سازمان معتبر نیست. لطفاً دوباره وارد حساب خود شوید.');
      this.isLoading.set(false);
      return;
    }

    this.attendanceService
      .getOrganizationAttendance({
        organizationId,
        startDate: this.appliedStartDate(),
        endDate: this.appliedEndDate(),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false))
      )
      .subscribe({
        next: (records) => this.records.set(records ?? []),
        error: (error) => {
          this.records.set([]);
          this.errorMessage.set(resolveAttendanceErrorMessage(error));
        },
      });
  }

  /** Validates the picker values and triggers exactly one API request. */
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

  setFilter(filter: AttendanceFilter): void {
    this.activeFilter.set(filter);
  }

  onRetry(): void {
    this.loadAttendance();
  }

  openCorrection(record: AttendanceRecordDto): void {
    this.correctingRecord.set(record);
    this.correctionError.set(null);
    this.correctionForm.reset({
      status: ATTENDANCE_CORRECTION_STATUSES.includes(record.status) ? record.status : 'Present',
      notes: '',
    });
  }

  closeCorrection(): void {
    if (this.isSavingCorrection()) {
      return;
    }
    this.correctingRecord.set(null);
    this.correctionError.set(null);
  }

  submitCorrection(): void {
    const record = this.correctingRecord();
    if (!record || this.isSavingCorrection()) {
      return;
    }

    if (this.correctionForm.invalid) {
      this.correctionForm.markAllAsTouched();
      return;
    }

    const value = this.correctionForm.getRawValue();
    const request: UpdateAttendanceStatusRequestDto = {
      status: value.status.trim(),
      notes: value.notes.trim() || null,
    };

    this.isSavingCorrection.set(true);
    this.correctionError.set(null);

    this.attendanceService
      .updateAttendanceStatus(record.id, request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSavingCorrection.set(false))
      )
      .subscribe({
        next: (updated) => {
          this.records.update((records) =>
            records.map((item) => (item.id === updated.id ? updated : item))
          );
          this.correctingRecord.set(null);
        },
        error: (error) => this.correctionError.set(resolveAttendanceErrorMessage(error)),
      });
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
