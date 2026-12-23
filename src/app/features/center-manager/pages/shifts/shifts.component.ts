import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { Subscription, finalize } from 'rxjs';

import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { toAsciiDigits } from '../../../../shared/utils/time.util';
import { parseApiError, resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';

import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';
import {
  MIN_DEACTIVATION_REASON_LENGTH,
  formatDurationMinutes,
  isOvernightRange,
  normalizeTimeString,
  resolveShiftDurationMinutes,
} from '../../utils/shift-form.util';

type ShiftFilter = 'all' | 'active' | 'inactive';

@Component({
  selector: 'app-center-shifts',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    DeleteConfirmationComponent,
    PageHeaderComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    ToastComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './shifts.component.html',
  styleUrls: ['./shifts.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShiftsComponent implements OnInit, OnDestroy {
  private readonly shiftService = inject(ShiftService);
  private readonly silentContext = new HttpContext().set(SILENT_API_ERROR, true);
  private readonly subscriptions = new Subscription();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly shifts = signal<ShiftDto[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly activeFilter = signal<ShiftFilter>('all');

  readonly togglingId = signal<string | null>(null);
  readonly pendingStatus = signal<ShiftDto | null>(null);
  readonly pendingDelete = signal<ShiftDto | null>(null);
  readonly deletingId = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);

  readonly toastMessage = signal<string | null>(null);
  readonly toastTone = signal<ToastTone>('success');

  readonly filters: { value: ShiftFilter; label: string }[] = [
    { value: 'all', label: 'همه' },
    { value: 'active', label: 'فعال' },
    { value: 'inactive', label: 'غیرفعال' },
  ];

  readonly hasAnyShifts = computed(() => this.shifts().length > 0);

  readonly filteredShifts = computed<ShiftDto[]>(() => {
    let list = this.shifts();
    const filter = this.activeFilter();

    if (filter === 'active') {
      list = list.filter((shift) => shift.isActive);
    } else if (filter === 'inactive') {
      list = list.filter((shift) => !shift.isActive);
    }

    const query = toAsciiDigits(this.searchTerm().trim()).toLowerCase();
    if (query) {
      list = list.filter((shift) => {
        const name = toAsciiDigits(shift.name ?? '').toLowerCase();
        const start = normalizeTimeString(shift.startTime);
        const end = normalizeTimeString(shift.endTime);
        return name.includes(query) || start.includes(query) || end.includes(query);
      });
    }

    return list;
  });

  readonly isConfirmBusy = computed(
    () => !!this.togglingId() && this.togglingId() === this.pendingStatus()?.id
  );

  readonly isDeleteBusy = computed(
    () => !!this.deletingId() && this.deletingId() === this.pendingDelete()?.id
  );

  ngOnInit(): void {
    this.loadShifts();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  loadShifts(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.subscriptions.add(
      this.shiftService
        .getShifts(this.silentContext)
        .pipe(finalize(() => this.isLoading.set(false)))
        .subscribe({
          next: (data) => {
            this.shifts.set(data || []);
          },
          error: (err) => {
            this.shifts.set([]);
            this.errorMessage.set(
              resolveApiErrorMessage(err, 'خطا در دریافت لیست شیفت‌ها. لطفاً دوباره تلاش کنید.')
            );
          },
        })
    );
  }

  onSearchInput(value: string): void {
    this.searchTerm.set(value);
  }

  setFilter(filter: ShiftFilter): void {
    this.activeFilter.set(filter);
  }

  /** Opens the confirmation dialog; the API call only runs after confirmation. */
  requestStatusChange(shift: ShiftDto): void {
    if (this.togglingId()) return;

    this.actionError.set(null);
    this.pendingStatus.set(shift);
  }

  confirmStatusChange(reason?: string): void {
    const shift = this.pendingStatus();
    if (!shift || this.togglingId()) return;

    const nextIsActive = !shift.isActive;
    const trimmedReason = (reason ?? '').trim();

    if (!nextIsActive && trimmedReason.length < MIN_DEACTIVATION_REASON_LENGTH) {
      this.pendingStatus.set(null);
      this.actionError.set('برای غیرفعال کردن شیفت، دلیل معتبر وارد کنید (حداقل ۳ کاراکتر).');
      return;
    }

    this.togglingId.set(shift.id);

    const action$ = nextIsActive
      ? this.shiftService.activateShift(shift.id, this.silentContext)
      : this.shiftService.deactivateShift(shift.id, trimmedReason, this.silentContext);

    this.subscriptions.add(
      action$
        .pipe(finalize(() => this.togglingId.set(null)))
        .subscribe({
          next: (updatedShift) => {
            const nextShift: ShiftDto = updatedShift
              ? { ...shift, ...updatedShift }
              : { ...shift, isActive: nextIsActive };
            this.shifts.update((list) =>
              list.map((item) => (item.id === shift.id ? nextShift : item))
            );
            this.pendingStatus.set(null);
            this.showToast(
              nextShift.isActive ? 'شیفت با موفقیت فعال شد.' : 'شیفت با موفقیت غیرفعال شد.'
            );
          },
          error: (err) => {
            // Keep the previous status; only report the failure.
            this.pendingStatus.set(null);
            this.actionError.set(
              resolveApiErrorMessage(
                err,
                nextIsActive
                  ? 'فعال‌سازی شیفت انجام نشد. لطفاً دوباره تلاش کنید.'
                  : 'غیرفعال‌سازی شیفت انجام نشد. لطفاً دوباره تلاش کنید.'
              )
            );
          },
        })
    );
  }

  cancelStatusChange(): void {
    if (!this.togglingId()) {
      this.pendingStatus.set(null);
    }
  }

  /** Opens the delete dialog; nothing is removed from the API until the user confirms. */
  requestDelete(shift: ShiftDto): void {
    if (this.deletingId()) return;

    this.actionError.set(null);
    this.pendingDelete.set(shift);
  }

  confirmDelete(): void {
    const shift = this.pendingDelete();
    if (!shift || this.deletingId()) return;

    this.deletingId.set(shift.id);

    this.subscriptions.add(
      this.shiftService
        .deleteShift(shift.id, this.silentContext)
        .pipe(finalize(() => this.deletingId.set(null)))
        .subscribe({
          next: () => {
            this.pendingDelete.set(null);
            this.shifts.update((list) => list.filter((item) => item.id !== shift.id));
            this.showToast('شیفت با موفقیت حذف شد.');
          },
          error: (err) => {
            // Never show a success message when deletion fails; keep the row.
            this.pendingDelete.set(null);
            const info = parseApiError(err);
            const fallback =
              info.status === 409
                ? 'این شیفت به کارکنان تخصیص داده شده است و امکان حذف آن وجود ندارد.'
                : 'حذف شیفت انجام نشد. لطفاً دوباره تلاش کنید.';
            this.actionError.set(resolveApiErrorMessage(err, fallback));
          },
        })
    );
  }

  cancelDelete(): void {
    if (!this.deletingId()) {
      this.pendingDelete.set(null);
    }
  }

  displayTime(value: string): string {
    return normalizeTimeString(value);
  }

  isOvernight(shift: ShiftDto): boolean {
    return isOvernightRange(shift.startTime, shift.endTime);
  }

  durationLabel(shift: ShiftDto): string {
    return formatDurationMinutes(resolveShiftDurationMinutes(shift));
  }

  rowLabel(shift: ShiftDto): string {
    return `${shift.name}، از ${this.displayTime(shift.startTime)} تا ${this.displayTime(
      shift.endTime
    )}`;
  }

  private showToast(message: string, tone: ToastTone = 'success'): void {
    this.toastMessage.set(message);
    this.toastTone.set(tone);
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
      this.toastTimer = null;
    }, 3000);
  }
}
