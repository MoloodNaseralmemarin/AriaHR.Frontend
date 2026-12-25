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
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { ListResultsMetaComponent } from '../../../../shared/components/list-results-meta/list-results-meta.component';
import { ListPaginationComponent } from '../../../../shared/components/list-pagination/list-pagination.component';
import { ViewDetailsActionComponent } from '../../../../shared/components/view-details-action/view-details-action.component';
import { RecordDetailsDialogComponent, RecordDetailItem } from '../../../../shared/components/record-details-dialog/record-details-dialog.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { toAsciiDigits } from '../../../../shared/utils/time.util';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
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
    ListToolbarComponent,
    ListResultsMetaComponent,
    ListPaginationComponent,
    ViewDetailsActionComponent,
    RecordDetailsDialogComponent,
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
  readonly selectedShift = signal<ShiftDto | null>(null);
  readonly isLoading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly activeFilter = signal<ShiftFilter>('all');
  readonly page = signal(1);
  readonly pageSize = 10;

  readonly togglingId = signal<string | null>(null);
  readonly pendingStatus = signal<ShiftDto | null>(null);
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

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredShifts().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(Math.max(1, this.page()), this.totalPages()));
  readonly paginatedShifts = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredShifts().slice(start, start + this.pageSize);
  });

  get resultStart(): number { return this.filteredShifts().length ? (this.currentPage() - 1) * this.pageSize + 1 : 0; }
  get resultEnd(): number { return Math.min(this.currentPage() * this.pageSize, this.filteredShifts().length); }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) this.page.set(page);
  }

  readonly isConfirmBusy = computed(
    () => !!this.togglingId() && this.togglingId() === this.pendingStatus()?.id
  );

  showShiftDetails(shift: ShiftDto): void {
    this.selectedShift.set(shift);
  }

  shiftDetails(shift: ShiftDto): RecordDetailItem[] {
    return [
      { label: 'نام شیفت', value: shift.name || '—' },
      { label: 'ساعت شروع', value: normalizeTimeString(shift.startTime) || '—' },
      { label: 'ساعت پایان', value: normalizeTimeString(shift.endTime) || '—' },
      { label: 'مدت شیفت (دقیقه)', value: String(shift.durationMinutes ?? '—') },
      { label: 'وضعیت', value: shift.isActive ? 'فعال' : 'غیرفعال' },
      { label: 'دلیل غیرفعال‌سازی', value: shift.deactivationReason || '—' },
      { label: 'تاریخ غیرفعال‌سازی', value: shift.deactivatedAtUtc || '—' },
    ];
  }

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

  clearFilters(): void {
    this.searchTerm.set('');
    this.activeFilter.set('all');
    this.page.set(1);
  }

  onSearchInput(value: string): void {
    this.searchTerm.set(value);
    this.page.set(1);
  }

  setFilter(filter: ShiftFilter): void {
    this.activeFilter.set(filter);
    this.page.set(1);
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
