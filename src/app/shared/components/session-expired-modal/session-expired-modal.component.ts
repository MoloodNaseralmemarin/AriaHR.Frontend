import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth/auth.service';
import { SessionTimerService } from '../../../core/services/session-timer.service';

/**
 * Persistent, non-dismissible notice shown when the session countdown reaches
 * zero. It is rendered once at the application root, so it stays above every
 * dashboard and survives navigation.
 *
 * The user cannot close it with Escape, a backdrop click, or a timeout. The
 * only way out is the primary action, which runs the normal logout cleanup.
 */
@Component({
  selector: 'app-session-expired-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (timer.expired()) {
      <div
        class="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
        role="presentation"
      >
        <div
          #dialog
          class="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-right shadow-2xl"
          dir="rtl"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="session-expired-title"
          aria-describedby="session-expired-message"
        >
          <div class="flex items-start gap-3.5">
            <div
              class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600"
              aria-hidden="true"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div class="min-w-0">
              <h3 id="session-expired-title" class="text-base font-bold text-slate-900">
                پایان مهلت نشست
              </h3>
              <p class="mt-1 text-xs leading-5 text-slate-500">
                برای ادامه کار، دوباره وارد حساب خود شوید.
              </p>
            </div>
          </div>

          <p
            id="session-expired-message"
            class="mt-5 rounded-xl border border-rose-100 bg-rose-50/70 px-4 py-3 text-sm font-medium leading-6 text-rose-800"
          >
            مهلت نشست شما به پایان رسیده است.
          </p>

          <button
            #actionButton
            type="button"
            (click)="onReLogin()"
            class="mt-5 w-full cursor-pointer rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 active:bg-rose-800"
          >
            خروج و ورود مجدد
          </button>
        </div>
      </div>
    }
  `,
})
export class SessionExpiredModalComponent implements OnDestroy {
  readonly authService = inject(AuthService);
  readonly timer = inject(SessionTimerService);

  private readonly injector = inject(Injector);
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private readonly actionButton = viewChild<ElementRef<HTMLButtonElement>>('actionButton');

  private wasOpen = false;
  private previousFocus: HTMLElement | null = null;
  private previousBodyOverflow = '';
  private readonly keydownHandler = (event: KeyboardEvent) => this.onDocumentKeydown(event);

  constructor() {
    effect(() => {
      const isOpen = this.timer.expired();
      if (isOpen) {
        this.onOpen();
      } else if (this.wasOpen) {
        this.onClose();
      }
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', this.keydownHandler, true);
    }
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.keydownHandler, true);
    }
    if (this.wasOpen) {
      this.restorePage();
    }
  }

  onReLogin(): void {
    this.authService.logout();
  }

  private onOpen(): void {
    if (!this.wasOpen) {
      this.wasOpen = true;
      this.previousFocus =
        typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      if (typeof document !== 'undefined') {
        this.previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    }

    const button = this.actionButton()?.nativeElement;
    if (button && document.activeElement !== button) {
      afterNextRender(() => button.focus({ preventScroll: true }), { injector: this.injector });
    }
  }

  private onClose(): void {
    this.wasOpen = false;
    this.restorePage();
    this.previousFocus?.focus?.({ preventScroll: true });
    this.previousFocus = null;
  }

  private restorePage(): void {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = this.previousBodyOverflow;
    }
  }

  private onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.timer.expired()) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    const root = this.dialog()?.nativeElement;
    if (!root) {
      return;
    }

    const focusable = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );

    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey && (active === first || !root.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !root.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }
}
