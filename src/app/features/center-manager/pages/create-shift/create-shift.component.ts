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
import { Router, RouterLink } from '@angular/router';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { EMPTY, Observable, Subscription, finalize, of, switchMap } from 'rxjs';

import { ShiftService } from '../../services/shift.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { CurrentUserDto } from '../../../../core/auth/auth.models';
import { CreateShiftDto } from '../../models/create-shift.dto';
import { ToastComponent } from '../../../../shared/components/toast/toast.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { TimeInputComponent } from '../../../../shared/components/time-input/time-input.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import {
  MAX_SHIFT_NAME_LENGTH,
  applyShiftApiError,
  computeDurationMinutes,
  formatDurationMinutes,
  isOvernightRange,
  nonBlankShiftNameValidator,
  normalizeTimeString,
  shiftNameErrorMessage,
  time24hValidator,
} from '../../utils/shift-form.util';

export { normalizeTimeString } from '../../utils/shift-form.util';

type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

@Component({
  selector: 'app-create-shift',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    ToastComponent,
    PageHeaderComponent,
    TimeInputComponent,
    PersianDigitsPipe,
  ],
  templateUrl: './create-shift.component.html',
  styleUrls: ['./create-shift.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateShiftComponent implements OnInit, OnDestroy {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly shiftService = inject(ShiftService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly silentContext = new HttpContext().set(SILENT_API_ERROR, true);
  private readonly subscriptions = new Subscription();

  readonly maxNameLength = MAX_SHIFT_NAME_LENGTH;
  readonly submitState = signal<SubmitState>('idle');
  readonly errorMessage = signal<string | null>(null);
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
    this.subscriptions.add(
      this.loadCurrentUserIfMissing().subscribe({
        error: () => {
          // Failure handled gracefully during submission
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /**
   * The organization of a shift comes from the authenticated manager's profile
   * (`/api/auth/me`), never from user input, so a manager can only create shifts
   * for the center they belong to.
   */
  private loadCurrentUserIfMissing(): Observable<CurrentUserDto | null> {
    const existing = this.authService.userDetails();
    if (existing?.organizationId) {
      return of(existing);
    }

    // A cached profile without an organization can be stale (it was stored
    // before the manager was assigned to a center, or before the backend started
    // returning the field), so ask /api/auth/me again instead of reporting the
    // manager as disconnected based on cached data.
    return this.authService.getCurrentUser();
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

  /** true when startTime and endTime are identical, once both are valid */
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

  onSubmit(): void {
    if (this.isSubmitting()) return;

    this.errorMessage.set(null);
    this.clearAllServerErrors();

    // Normalize input times before validation check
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

    const value = this.form.getRawValue();
    const trimmedName = value.name.trim();

    this.subscriptions.add(
      this.loadCurrentUserIfMissing()
        .pipe(
          switchMap((user) => {
            if (!user) {
              // AuthService turns a failed /api/auth/me (expired session, server or
              // network failure) into null; that is not the same as a manager who
              // genuinely belongs to no center, so never claim the latter.
              this.errorMessage.set(
                'دریافت اطلاعات حساب شما انجام نشد. اتصال به سرور و وضعیت نشست را بررسی کنید و دوباره تلاش کنید.'
              );
              return EMPTY;
            }

            const orgId = user.organizationId;

            if (!orgId) {
              this.errorMessage.set(
                'شما به هیچ مرکزی متصل نیستید و امکان ثبت شیفت را ندارید.'
              );
              return EMPTY;
            }

            const request: CreateShiftDto = {
              name: trimmedName,
              startTime: normalizedStart,
              endTime: normalizedEnd,
              isActive: value.isActive,
              organizationId: orgId,
            };

            this.submitState.set('submitting');

            return this.shiftService.createShift(request, this.silentContext);
          }),
          finalize(() => {
            if (this.submitState() === 'submitting') {
              this.submitState.set('idle');
            }
          })
        )
        .subscribe({
          next: () => {
            this.submitState.set('success');
            this.showSuccessToast.set(true);
            this.router.navigate(['/center-manager/shifts']);
          },
          error: (err) => {
            this.submitState.set('error');
            this.errorMessage.set(
              applyShiftApiError(
                this.form.controls,
                err,
                'ثبت شیفت با خطا مواجه شد. لطفاً دوباره تلاش کنید.'
              )
            );
          },
        })
    );
  }
}
