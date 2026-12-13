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
        class="flex items-center gap-2 text-sm font-bold transition-colors drop-shadow"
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
        return 'text-amber-800';
      case 'critical':
        return 'text-rose-800 animate-pulse';
      case 'expired':
        return 'text-rose-900';
      default:
        return 'text-blue-800';
    }
  }
}
