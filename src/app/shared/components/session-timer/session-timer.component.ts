import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth/auth.service';
import { SessionTimerService } from '../../../core/services/session-timer.service';

@Component({
  selector: 'app-session-timer',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (authService.isAuthenticated() && timer.isVisible()) {
      <div
        class="flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur transition-colors"
        [class]="stateClasses()"
        role="timer"
        aria-live="polite"
        [attr.aria-label]="'زمان باقی‌مانده نشست: ' + timer.formatted()"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span class="tabular-nums tracking-wide">{{ timer.formatted() }}</span>
      </div>
    }
  `,
})
export class SessionTimerComponent {
  readonly authService = inject(AuthService);
  readonly timer = inject(SessionTimerService);

  stateClasses(): string {
    switch (this.timer.state()) {
      case 'warning':
        return 'border-amber-200 bg-amber-50 text-amber-700';
      case 'critical':
        return 'border-rose-200 bg-rose-50 text-rose-700 animate-pulse';
      case 'expired':
        return 'border-rose-300 bg-rose-100 text-rose-800';
      default:
        return 'border-blue-200 bg-blue-50 text-blue-700';
    }
  }
}
