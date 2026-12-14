import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth/auth.service';
import { SessionTimerService } from '../../../core/services/session-timer.service';
import { PersianDigitsPipe } from '../../pipes/persian-digits.pipe';

/**
 * Compact session countdown shown in the top bar of every dashboard.
 *
 * It reads only from `SessionTimerService`, so all roles and pages share one
 * timer and one expiration timestamp.
 */
@Component({
  selector: 'app-session-timer',
  standalone: true,
  imports: [CommonModule, PersianDigitsPipe],
  template: `
    @if (authService.isAuthenticated() && timer.isVisible()) {
      <div
        class="inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 shadow-xs transition-colors duration-500"
        [ngClass]="stateClasses()"
        role="timer"
        aria-live="off"
        [attr.aria-label]="ariaLabel()"
        [attr.title]="ariaLabel()"
      >
        <svg
          class="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15.5 14" />
        </svg>

        <span class="hidden text-[11px] font-medium opacity-70 sm:inline">مهلت نشست</span>

        <span
          class="text-[13px] font-bold tabular-nums tracking-[0.08em]"
          dir="ltr"
        >{{ timer.formatted() | persianDigits }}</span>

        @if (timer.state() === 'critical') {
          <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" aria-hidden="true"></span>
        }
      </div>
    }
  `,
})
export class SessionTimerComponent {
  readonly authService = inject(AuthService);
  readonly timer = inject(SessionTimerService);

  readonly ariaLabel = computed(
    () => `زمان باقی‌مانده نشست: ${this.timer.formatted()}`
  );

  stateClasses(): string {
    switch (this.timer.state()) {
      case 'warning':
        return 'border-amber-200 bg-amber-50 text-amber-700';
      case 'critical':
        return 'border-rose-200 bg-rose-50 text-rose-700';
      case 'expired':
        return 'border-rose-300 bg-rose-100 text-rose-800';
      default:
        return 'border-blue-200 bg-blue-50 text-blue-700';
    }
  }
}
