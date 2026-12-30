import { Injectable, inject, signal } from '@angular/core';

import { AuthService } from '../auth/auth.service';
import { CURRENT_RELEASE } from '../config/release-notes.config';

const STORAGE_PREFIX = 'aria_hr_release_viewed_version';
const AUTO_CLOSE_MS = 9000;
const SHOW_DELAY_MS = 600;

@Injectable({ providedIn: 'root' })
export class ReleaseNotificationService {
  private readonly authService = inject(AuthService);

  private readonly isOpenState = signal(false);
  readonly isOpen = this.isOpenState.asReadonly();
  readonly release = CURRENT_RELEASE;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending = false;

  /** Stable per-user key so different users track their own last viewed version. */
  private storageKey(): string {
    const id =
      this.authService.userDetails()?.id ??
      this.authService.currentUser()?.mobileNumber ??
      this.authService.currentUser()?.id ??
      'anonymous';
    return `${STORAGE_PREFIX}:${id}`;
  }

  private lastViewedVersion(): string | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(this.storageKey());
    } catch {
      return null;
    }
  }

  /**
   * Shows the modal only for the allowed roles and only when the user has not
   * yet viewed the current release version.
   */
  tryShow(allowedRoles: string[] = ['CenterManager']): void {
    const role = this.authService.getUserRole();
    if (!role || !allowedRoles.includes(role)) return;
    if (this.lastViewedVersion() === this.release.version) return;
    if (this.isOpenState() || this.pending) return;

    this.pending = true;
    setTimeout(() => {
      this.pending = false;
      if (this.lastViewedVersion() === this.release.version) return;
      if (this.isOpenState()) return;
      this.open();
    }, SHOW_DELAY_MS);
  }

  open(): void {
    this.isOpenState.set(true);
    this.clearTimer();
    this.timer = setTimeout(() => this.dismiss(), AUTO_CLOSE_MS);
  }

  dismiss(): void {
    this.clearTimer();
    this.isOpenState.set(false);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey(), this.release.version);
      }
    } catch {
      // Ignore storage failures; the modal still closes for this session.
    }
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}