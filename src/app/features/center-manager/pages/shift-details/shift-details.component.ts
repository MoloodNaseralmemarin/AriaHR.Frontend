import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpContext } from '@angular/common/http';
import { finalize } from 'rxjs';

import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';
import {
  MIN_DEACTIVATION_REASON_LENGTH,
  formatDurationMinutes,
  isOvernightRange,
  normalizeTimeString,
  resolveShiftDurationMinutes,
} from '../../utils/shift-form.util';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { NotificationService } from '../../../../core/services/notification.service';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { DeleteConfirmationComponent } from '../../../../shared/components/delete-confirmation/delete-confirmation.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

@Component({
  selector: 'app-center-shift-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    PageHeaderComponent,
    StatusBadgeComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
    DeleteConfirmationComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './shift-details.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShiftDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly shiftService = inject(ShiftService);
  private readonly toast = inject(NotificationService);
  private readonly silentContext = new HttpContext().set(SILENT_API_ERROR, true);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly shift = signal<ShiftDto | null>(null);

  readonly isUpdatingStatus = signal(false);
  readonly statusError = signal<string | null>(null);
  readonly deactivationReason = signal('');
  readonly isStatusDialogOpen = signal(false);

  readonly statusDialogDescription = computed(() => {
    const shift = this.shift();
    if (!shift) return '';

    return shift.isActive
      ? `با غیرفعال کردن «${shift.name}»، این شیفت دیگر برای برنامه‌ریزی و تخصیص‌های جدید قابل انتخاب نخواهد بود. دلیل ثبت‌شده در سوابق شیفت نگهداری می‌شود.`
      : `با فعال کردن مجدد «${shift.name}»، این شیفت دوباره برای برنامه‌ریزی و تخصیص‌های جدید قابل انتخاب خواهد بود.`;
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => this.loadShiftDetails(params.get('id')));
  }

  loadShiftDetails(id = this.route.snapshot.paramMap.get('id')): void {
    if (!id) {
      this.error.set('شناسه شیفت معتبر نیست.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.shiftService
      .getShiftById(id, this.silentContext)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (shift) => {
          this.shift.set(shift);
          this.statusError.set(null);
          this.deactivationReason.set('');
        },
        error: (err) => {
          this.shift.set(null);
          this.error.set(parseApiError(err).message || 'دریافت اطلاعات شیفت انجام نشد.');
        },
      });
  }

  onDeactivationReasonInput(event: Event): void {
    this.deactivationReason.set((event.target as HTMLTextAreaElement).value);
    if (this.statusError()) this.statusError.set(null);
  }

  requestStatusChange(): void {
    const shift = this.shift();
    if (!shift || this.isUpdatingStatus()) return;

    this.statusError.set(null);
    if (shift.isActive && this.deactivationReason().trim().length < MIN_DEACTIVATION_REASON_LENGTH) {
      this.statusError.set('برای غیرفعال کردن شیفت، دلیل معتبر وارد کنید (حداقل ۳ کاراکتر).');
      return;
    }

    this.isStatusDialogOpen.set(true);
  }

  cancelStatusChange(): void {
    if (!this.isUpdatingStatus()) this.isStatusDialogOpen.set(false);
  }

  confirmStatusChange(): void {
    const shift = this.shift();
    if (!shift || this.isUpdatingStatus()) return;

    const nextIsActive = !shift.isActive;
    const reason = this.deactivationReason().trim();

    this.isUpdatingStatus.set(true);
    this.statusError.set(null);

    const action$ = nextIsActive
      ? this.shiftService.activateShift(shift.id, this.silentContext)
      : this.shiftService.deactivateShift(shift.id, reason, this.silentContext);

    action$
      .pipe(finalize(() => this.isUpdatingStatus.set(false)))
      .subscribe({
        next: (updatedShift) => {
          this.shift.set({ ...shift, ...updatedShift, isActive: nextIsActive });
          this.deactivationReason.set('');
          this.isStatusDialogOpen.set(false);
          this.toast.showSuccess(
            nextIsActive ? 'شیفت با موفقیت فعال شد.' : 'شیفت با موفقیت غیرفعال شد.'
          );
        },
        error: (err) => {
          this.isStatusDialogOpen.set(false);
          this.statusError.set(parseApiError(err).message);
        },
      });
  }

  getStatusLabel(isActive: boolean): string {
    return isActive ? 'فعال' : 'غیرفعال';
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
}
