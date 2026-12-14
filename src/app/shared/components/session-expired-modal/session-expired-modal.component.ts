import { Component, inject, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth/auth.service';
import { SessionTimerService } from '../../../core/services/session-timer.service';

@Component({
  selector: 'app-session-expired-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (timer.expired()) {
      <div
        class="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-expired-title"
      >
        <div
          class="w-full max-w-sm rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl space-y-5 text-right"
          dir="rtl"
        >
          <div class="flex items-center gap-3.5">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div>
              <h3 id="session-expired-title" class="text-base font-bold text-slate-900">
                پایان نشست
              </h3>
              <p class="mt-0.5 text-xs text-slate-500">لطفاً برای ادامه دوباره وارد شوید</p>
            </div>
          </div>

          <p class="text-sm font-medium text-slate-700 leading-relaxed">
            مهلت نشست شما به پایان رسیده است.
          </p>

          <button
            type="button"
            (click)="onReLogin()"
            class="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 active:bg-rose-800 shadow-xs cursor-pointer"
          >
            خروج و ورود مجدد
          </button>
        </div>
      </div>
    }
  `,
})
export class SessionExpiredModalComponent {
  readonly authService = inject(AuthService);
  readonly timer = inject(SessionTimerService);

  // Prevent dismissal via Escape key.
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (this.timer.expired()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  onReLogin(): void {
    this.authService.logout();
  }
}
