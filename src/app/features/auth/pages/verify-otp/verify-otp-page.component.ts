import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  QueryList,
  ViewChildren,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';

import { AuthService, OtpVerifyResponse } from '../../../../core/auth/auth.service';
import { TrustedDeviceFlowService } from '../../../employee/services/trusted-device-flow.service';
import {
  isValidIranianMobile,
  maskMobileNumber,
  normalizeMobileNumber,
  toPersianDigits,
} from '../../../../shared/utils/mobile-number.util';

type SubmitState = 'idle' | 'loading' | 'error';

const COUNTDOWN_SECONDS = 120;
const OTP_LENGTH = 4;

/** Digits of any typed or pasted text, accepting Persian, Arabic-Indic and ASCII digits. */
function extractRawDigits(raw: string): string[] {
  return [...normalizeMobileNumber(raw)].slice(0, OTP_LENGTH);
}

@Component({
  selector: 'app-verify-otp-page',
  standalone: true,
  templateUrl: './verify-otp-page.component.html',
  styleUrl: './verify-otp-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyOtpPageComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly trustedDeviceFlow = inject(TrustedDeviceFlowService, { optional: true });

  @ViewChildren('otpInput') otpInputs!: QueryList<ElementRef<HTMLInputElement>>;

  /**
   * The normalized mobile number being verified. It only ever comes from the
   * login flow (router navigation state) — never from a placeholder value.
   */
  readonly mobileNumber = signal('');

  readonly digits = signal<string[]>(['', '', '', '']);
  readonly submitState = signal<SubmitState>('idle');
  readonly errorMessage = signal('');
  readonly countdown = signal(COUNTDOWN_SECONDS);
  readonly hasFailedAttempt = signal(false);

  private timerRef: ReturnType<typeof setInterval> | null = null;

  /** Persian digits with the middle digits masked; the stored number stays intact. */
  readonly maskedMobileNumber = computed(() => {
    const mobile = this.mobileNumber();
    return mobile ? toPersianDigits(maskMobileNumber(mobile)) : '';
  });

  readonly formattedCountdown = computed(() => {
    const total = this.countdown();
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    const padMin = minutes < 10 ? `0${minutes}` : `${minutes}`;
    const padSec = seconds < 10 ? `0${seconds}` : `${seconds}`;
    return toPersianDigits(`${padMin}:${padSec}`);
  });

  readonly fullCode = computed(() => normalizeMobileNumber(this.digits().join('')));

  readonly isCodeComplete = computed(() => this.fullCode().length === OTP_LENGTH);

  readonly isSubmitDisabled = computed(
    () => !this.isCodeComplete() || this.submitState() === 'loading'
  );

  ngOnInit(): void {
    const state = history.state as { mobileNumber?: unknown } | null;
    const mobile =
      typeof state?.mobileNumber === 'string' ? normalizeMobileNumber(state.mobileNumber) : '';

    // Direct visits and any invalid/placeholder value must not reach an OTP request.
    if (!isValidIranianMobile(mobile)) {
      void this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }

    this.mobileNumber.set(mobile);
    this.startCountdown();
  }

  ngAfterViewInit(): void {
    if (!this.mobileNumber()) {
      return;
    }

    setTimeout(() => {
      const firstInput = this.otpInputs.first?.nativeElement;
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
      }
    });
  }

  ngOnDestroy(): void {
    this.clearCountdown();
  }

  getDigitLabel(index: number): string {
    const labels = ['اول', 'دوم', 'سوم', 'چهارم'];
    return labels[index] || `${index + 1}`;
  }

  onFocus(event: FocusEvent): void {
    const input = event.target as HTMLInputElement;
    input?.select();
  }

  onDigitInput(event: Event, index: number): void {
    const input = event.target as HTMLInputElement;
    const rawDigits = extractRawDigits(input.value);

    if (rawDigits.length > 1) {
      this.handleMultiDigitInsert(rawDigits, index);
      return;
    }

    const lastChar = rawDigits.length > 0 ? rawDigits[rawDigits.length - 1] : '';
    input.value = lastChar;

    const currentDigits = [...this.digits()];
    currentDigits[index] = lastChar;
    this.digits.set(currentDigits);

    if (currentDigits.every((d) => !d)) {
      this.hasFailedAttempt.set(false);
    }

    if (this.submitState() === 'error') {
      this.submitState.set('idle');
      this.errorMessage.set('');
    }

    // Auto focus next box if a digit was entered
    if (lastChar && index < OTP_LENGTH - 1) {
      const inputsArray = this.otpInputs.toArray();
      const nextInput = inputsArray[index + 1]?.nativeElement;
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
      }
    }

    // Auto submit on last digit ONLY if fresh entry (no previous failed attempt)
    if (!this.hasFailedAttempt() && this.isCodeComplete()) {
      this.onSubmit();
    }
  }

  private handleMultiDigitInsert(rawDigits: string[], startIndex: number): void {
    const inputsArray = this.otpInputs.toArray();
    const currentDigits = [...this.digits()];

    if (rawDigits.length >= OTP_LENGTH) {
      for (let i = 0; i < OTP_LENGTH; i++) {
        currentDigits[i] = rawDigits[i];
      }
      this.digits.set(currentDigits);
      const targetInput = inputsArray[OTP_LENGTH - 1]?.nativeElement;
      targetInput?.focus();
      targetInput?.select();
    } else {
      for (let i = 0; i < rawDigits.length; i++) {
        const targetIdx = startIndex + i;
        if (targetIdx < OTP_LENGTH) {
          currentDigits[targetIdx] = rawDigits[i];
        }
      }
      this.digits.set(currentDigits);
      const nextIdx = Math.min(startIndex + rawDigits.length, OTP_LENGTH - 1);
      const targetInput = inputsArray[nextIdx]?.nativeElement;
      targetInput?.focus();
      targetInput?.select();
    }

    if (this.submitState() === 'error') {
      this.submitState.set('idle');
      this.errorMessage.set('');
    }

    if (!this.hasFailedAttempt() && this.isCodeComplete()) {
      this.onSubmit();
    }
  }

  onKeyDown(event: KeyboardEvent, index: number): void {
    const inputsArray = this.otpInputs.toArray();

    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.isCodeComplete()) {
        this.onSubmit();
      }
      return;
    }

    // Input container uses dir="ltr" (Box 0 is left, Box 3 is right)
    // ArrowRight moves focus visually right (towards index + 1)
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (index < OTP_LENGTH - 1) {
        const nextInput = inputsArray[index + 1]?.nativeElement;
        nextInput?.focus();
        nextInput?.select();
      }
      return;
    }

    // ArrowLeft moves focus visually left (towards index - 1)
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (index > 0) {
        const prevInput = inputsArray[index - 1]?.nativeElement;
        prevInput?.focus();
        prevInput?.select();
      }
      return;
    }

    if (event.key === 'Backspace') {
      if (!this.digits()[index] && index > 0) {
        event.preventDefault();
        const prevInput = inputsArray[index - 1]?.nativeElement;
        const currentDigits = [...this.digits()];
        currentDigits[index - 1] = '';
        this.digits.set(currentDigits);
        if (currentDigits.every((d) => !d)) {
          this.hasFailedAttempt.set(false);
        }
        prevInput?.focus();
        prevInput?.select();
      }
    }
  }

  onPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const clipboardData = event.clipboardData?.getData('text') || '';
    const rawDigits = extractRawDigits(clipboardData);

    if (rawDigits.length === 0) return;

    const inputsArray = this.otpInputs.toArray();
    const targetElement = event.target as HTMLInputElement;
    let startIndex = inputsArray.findIndex(
      (ref) => ref.nativeElement === targetElement
    );
    if (startIndex === -1) {
      startIndex = 0;
    }

    this.handleMultiDigitInsert(rawDigits, startIndex);
  }

  onChangeMobileNumber(): void {
    void this.router.navigate(['/login']);
  }

  onResendOtp(): void {
    if (this.countdown() > 0) return;

    const mobile = this.mobileNumber();
    if (!isValidIranianMobile(mobile)) {
      void this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }

    this.submitState.set('loading');
    this.authService.resendOtp(mobile).subscribe({
      next: () => {
        this.submitState.set('idle');
        this.digits.set(['', '', '', '']);
        this.hasFailedAttempt.set(false);
        this.startCountdown();
        const inputsArray = this.otpInputs.toArray();
        const firstInput = inputsArray[0]?.nativeElement;
        firstInput?.focus();
        firstInput?.select();
      },
      error: () => {
        this.submitState.set('error');
        this.errorMessage.set('ارسال مجدد کد با خطا مواجه شد.');
      },
    });
  }

  async onSubmit(event?: Event): Promise<void> {
    event?.preventDefault();

    if (this.isSubmitDisabled() || this.submitState() === 'loading') return;

    const currentPhone = this.mobileNumber();
    if (!isValidIranianMobile(currentPhone)) {
      void this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }

    if (!this.isCodeComplete()) {
      return;
    }

    this.submitState.set('loading');
    this.errorMessage.set('');

    let device: Awaited<ReturnType<TrustedDeviceFlowService['ensureDevice']>> | undefined;
    const flow = this.trustedDeviceFlow;

    // Device binding is a prerequisite for an employee's first login. Do not
    // silently continue with OTP verification when crypto/storage is unavailable.
    if (!flow) {
      this.submitState.set('error');
      this.errorMessage.set('سرویس شناسایی دستگاه در دسترس نیست. صفحه را تازه‌سازی کنید و دوباره تلاش کنید.');
      this.focusOtpForRetry();
      return;
    }

    try {
      device = (await flow.ensureDevice()) ?? undefined;
    } catch {
      device = undefined;
    }

    if (!device) {
      this.submitState.set('error');
      this.errorMessage.set(
        flow.lastError() || 'ساخت شناسه امن دستگاه انجام نشد. دسترسی مرورگر به ذخیره‌سازی امن را بررسی و دوباره تلاش کنید.',
      );
      this.focusOtpForRetry();
      return;
    }

    this.authService.verifyOtp(currentPhone, this.fullCode(), device).subscribe({
      next: (res: OtpVerifyResponse) => {
        if (res.success) {
          if (device) {
            flow?.persistForAuthenticatedUser(device);
          }
          const targetRoute = this.authService.getDefaultDashboardRoute();
          if (targetRoute === '/login') {
            this.hasFailedAttempt.set(true);
            this.submitState.set('error');
            this.errorMessage.set('نقش کاربر مشخص نیست. ورود انجام نشد.');
            this.focusOtpForRetry();
            return;
          }

          this.digits.set(['', '', '', '']);
          this.router.navigate([targetRoute]);
        } else {
          this.hasFailedAttempt.set(true);
          this.submitState.set('error');
          this.errorMessage.set(res.message || 'کد وارد شده معتبر نیست.');
          this.focusOtpForRetry();
        }
      },
      error: () => {
        this.hasFailedAttempt.set(true);
        this.submitState.set('error');
        this.errorMessage.set('تایید کد با خطا مواجه شد. دوباره تلاش کنید.');
        this.focusOtpForRetry();
      },
    });
  }

  /** Returns focus to the first code box after a failed attempt so retrying is immediate. */
  private focusOtpForRetry(): void {
    const firstInput = this.otpInputs.first?.nativeElement;
    if (firstInput) {
      firstInput.focus();
      firstInput.select();
    }
  }

  private startCountdown(): void {
    this.clearCountdown();
    this.countdown.set(COUNTDOWN_SECONDS);
    this.timerRef = setInterval(() => {
      const current = this.countdown();
      if (current <= 1) {
        this.countdown.set(0);
        this.clearCountdown();
      } else {
        this.countdown.set(current - 1);
      }
    }, 1000);
  }

  private clearCountdown(): void {
    if (this.timerRef) {
      clearInterval(this.timerRef);
      this.timerRef = null;
    }
  }
}
