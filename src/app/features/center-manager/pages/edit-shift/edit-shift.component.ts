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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Subscription, finalize } from 'rxjs';

import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';
import { UpdateShiftDto } from '../../models/update-shift.dto';
import { ToastComponent } from '../../../../shared/components/toast/toast.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { TimeInputComponent } from '../../../../shared/components/time-input/time-input.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { parseApiError, resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import {
  MAX_SHIFT_NAME_LENGTH,
  applyShiftApiError,
  computeDurationMinutes,
  formatDurationMinutes,
  isOvernightRange,
  nonBlankShiftNameValidator,
  normalizeTimeString,
  resolveShiftDurationMinutes,
  shiftNameErrorMessage,
  time24hValidator,
} from '../../utils/shift-form.util';

export { normalizeTimeString } from '../../utils/shift-form.util';

type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

@Component({
  selector: 'app-edit-shift',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    ToastComponent,
    PageHeaderComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    TimeInputComponent,
    PersianDigitsPipe,
    JalaliPipe,
  ],
  templateUrl: './edit-shift.component.html',
  styleUrls: ['./edit-shift.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditShiftComponent implements OnInit, OnDestroy {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly shiftService = inject(ShiftService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly silentContext = new HttpContext().set(SILENT_API_ERROR, true);
  private readonly subscriptions = new Subscription();

  readonly maxNameLength = MAX_SHIFT_NAME_LENGTH;
  readonly shiftId = signal<string | null>(null);
  readonly shiftDetails = signal<ShiftDto | null>(null);
  readonly isLoading = signal<boolean>(true);
  readonly submitState = signal<SubmitState>('idle');
  readonly errorMessage = signal<string | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly conflictMessage = signal<string | null>(null);
  readonly showSuccessToast = signal(false);

  readonly isSubmitting = computed(() => this.submitState() === 'submitting');

  readonly form = this.fb.group({
    name: [
      '',
      [
        Validators.required,
        Validators.maxLength(MAX_SHIFT_NAME_LENGTH),
        nonBlankShiftNameValidator,
      ],
    ],
    startTime: ['', [Validators.required, time24hValidator]],
    endTime: ['', [Validators.required, time24hValidator]],
    isActive: [true],
  });

  constructor() {
    (['name', 'startTime', 'endTime'] as const).forEach((key) => {
      this.subscriptions.add(
        this.form.controls[key].valueChanges.subscribe(() => this.clearServerError(key))
      );
    });
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.loadError.set('شناسه شیفت نامعتبر است.');
      this.isLoading.set(false);
      return;
    }

    this.shiftId.set(id);
    this.loadShift(id);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  loadShift(id: string): void {
    this.isLoading.set(true);
    this.loadError.set(null);
    this.conflictMessage.set(null);
    this.submitState.set('idle');

    this.subscriptions.add(
      this.shiftService.getShiftById(id, this.silentContext).subscribe({
        next: (shift) => {
          if (shift) {
            this.shiftDetails.set(shift);
            this.form.patchValue({
              name: shift.name,
              startTime: normalizeTimeString(shift.startTime),
              endTime: normalizeTimeString(shift.endTime),
              isActive: shift.isActive,
            });
          }
          this.isLoading.set(false);
        },
        error: (err) => {
          this.isLoading.set(false);
          const info = parseApiError(err);
          this.loadError.set(
            info.status === 404
              ? 'شیفت مورد نظر یافت نشد یا حذف شده است.'
              : resolveApiErrorMessage(err, 'دریافت اطلاعات شیفت با خطا مواجه شد.')
          );
        },
      })
    );
  }

  get f() {
    return this.form.controls;
  }

  private clearServerError(name: 'name' | 'startTime' | 'endTime'): void {
    const control = this.form.controls[name];
    if (!control.errors?.['server']) return;
    const { server, ...remaining } = control.errors;
    control.setErrors(Object.keys(remaining).length > 0 ? remaining : null);
  }

  private clearAllServerErrors(): void {
    this.clearServerError('name');
    this.clearServerError('startTime');
    this.clearServerError('endTime');
  }

  timeRangeInvalid(): boolean {
    const start = normalizeTimeString(this.form.controls.startTime.value);
    const end = normalizeTimeString(this.form.controls.endTime.value);
    if (!start || !end) return false;
    if (start.length !== 5 || end.length !== 5) return false;
    return start === end;
  }

  isOvernightPreview(): boolean {
    return isOvernightRange(
      this.form.controls.startTime.value,
      this.form.controls.endTime.value
    );
  }

  previewDurationLabel(): string {
    if (this.timeRangeInvalid()) return '';
    const minutes = computeDurationMinutes(
      this.form.controls.startTime.value,
      this.form.controls.endTime.value
    );
    return minutes > 0 ? formatDurationMinutes(minutes) : '';
  }

  savedDurationLabel(): string {
    const shift = this.shiftDetails();
    return shift ? formatDurationMinutes(resolveShiftDurationMinutes(shift)) : '';
  }

  savedIsOvernight(): boolean {
    const shift = this.shiftDetails();
    return shift ? isOvernightRange(shift.startTime, shift.endTime) : false;
  }

  isControlInvalid(name: 'name' | 'startTime' | 'endTime'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  nameErrorMessage(): string | null {
    if (!this.isControlInvalid('name')) return null;
    return shiftNameErrorMessage(this.form.controls.name.errors);
  }

  requiredTimeError(name: 'startTime' | 'endTime'): string | null {
    if (!this.isControlInvalid(name)) return null;
    if (!this.form.controls[name].errors?.['required']) return null;
    return name === 'startTime' ? 'ساعت شروع الزامی است.' : 'ساعت پایان الزامی است.';
  }

  /** Reloads the server copy after a 409 conflict so the user can re-apply changes. */
  reloadAfterConflict(): void {
    const id = this.shiftId();
    this.conflictMessage.set(null);
    this.errorMessage.set(null);
    if (id) {
      this.loadShift(id);
    }
  }

  onSubmit(): void {
    if (this.isSubmitting()) return;

    this.errorMessage.set(null);
    this.conflictMessage.set(null);
    this.clearAllServerErrors();

    const rawStart = this.form.controls.startTime.value;
    const rawEnd = this.form.controls.endTime.value;
    const normalizedStart = normalizeTimeString(rawStart);
    const normalizedEnd = normalizeTimeString(rawEnd);

    if (normalizedStart !== rawStart) {
      this.form.controls.startTime.setValue(normalizedStart);
    }
    if (normalizedEnd !== rawEnd) {
      this.form.controls.endTime.setValue(normalizedEnd);
    }

    if (this.form.invalid || this.timeRangeInvalid()) {
      this.form.markAllAsTouched();
      return;
    }

    const id = this.shiftId();
    if (!id) {
      this.errorMessage.set('شناسه شیفت یافت نشد.');
      return;
    }

    const value = this.form.getRawValue();
    const request: UpdateShiftDto = {
      name: value.name.trim(),
      startTime: normalizedStart,
      endTime: normalizedEnd,
      isActive: value.isActive,
    };

    this.submitState.set('submitting');

    this.subscriptions.add(
      this.shiftService
        .updateShift(id, request, this.silentContext)
        .pipe(
          finalize(() => {
            if (this.submitState() === 'submitting') {
              this.submitState.set('idle');
            }
          })
        )
        .subscribe({
          next: (updated) => {
            this.submitState.set('success');
            if (updated) {
              this.shiftDetails.set(updated);
            }
            this.errorMessage.set(null);
            this.showSuccessToast.set(true);
            this.router.navigate(['/center-manager/shifts']);
          },
          error: (err) => {
            this.submitState.set('error');
            const info = parseApiError(err);

            if (info.status === 409) {
              // Keep the user's input; offer a reload of the latest server copy.
              this.conflictMessage.set(
                resolveApiErrorMessage(
                  err,
                  'این شیفت هم‌زمان توسط کاربر دیگری تغییر کرده است. برای جلوگیری از بازنویسی، اطلاعات را دوباره بارگذاری کنید.'
                )
              );
              return;
            }

            this.errorMessage.set(
              applyShiftApiError(
                this.form.controls,
                err,
                'ویرایش شیفت با خطا مواجه شد. لطفاً دوباره تلاش کنید.'
              )
            );
          },
        })
    );
  }
}
