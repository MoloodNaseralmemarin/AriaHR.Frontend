import { Injectable, signal, computed, OnDestroy } from '@angular/core';

/** Timestamp (ISO string) of the backend-provided session end. */
const STORAGE_KEY = 'aria_hr_session_expires_at';
/** Session warning starts below this value (30 minutes). */
const WARNING_THRESHOLD_MS = 30 * 60 * 1000;
/** Session is critical below this value (5 minutes). */
const CRITICAL_THRESHOLD_MS = 5 * 60 * 1000;

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}

/**
 * Formats the remaining time as HH:MM:SS.
 *
 * Seconds are rounded up, so a fresh 8-hour session shows `08:00:00` for its
 * whole first second instead of immediately dropping to `07:59:59`.
 */
export function formatSessionRemaining(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.ceil(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export type SessionState = 'idle' | 'normal' | 'warning' | 'critical' | 'expired';

/**
 * Single source of truth for the authentication session countdown.
 *
 * The expiration timestamp comes from the backend (explicit value or the JWT
 * `exp` claim) and is persisted, so a page refresh keeps the same remaining
 * time. One interval is shared by every consumer, and the timestamp is
 * synchronized across tabs through `BroadcastChannel` and `storage` events.
 */
@Injectable({ providedIn: 'root' })
export class SessionTimerService implements OnDestroy {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private expiryChannel: BroadcastChannel | null = null;
  private readonly expiredCallbacks: Array<() => void> = [];
  private storageListener: ((event: StorageEvent) => void) | null = null;
  private visibilityListener: (() => void) | null = null;
  private expiryNotified = false;

  readonly expiresAt = signal<Date | null>(this.readStorage());
  readonly remainingMs = signal<number>(this.computeRemaining(this.expiresAt()));
  readonly expired = signal<boolean>(this.isAlreadyExpired(this.expiresAt()));

  readonly state = computed<SessionState>(() => {
    if (!this.expiresAt()) {
      return 'idle';
    }
    if (this.expired() || this.remainingMs() <= 0) {
      return 'expired';
    }
    const remaining = this.remainingMs();
    if (remaining < CRITICAL_THRESHOLD_MS) {
      return 'critical';
    }
    if (remaining < WARNING_THRESHOLD_MS) {
      return 'warning';
    }
    return 'normal';
  });

  readonly formatted = computed<string>(() => formatSessionRemaining(this.remainingMs()));

  readonly isVisible = computed<boolean>(() => this.expiresAt() !== null);

  /** Registers a callback invoked once when the session becomes expired. */
  onExpired(callback: () => void): void {
    this.expiredCallbacks.push(callback);
  }

  constructor() {
    if (typeof window !== 'undefined') {
      this.storageListener = (event: StorageEvent) => {
        if (event.key !== STORAGE_KEY) {
          return;
        }
        this.applyExpiration(event.newValue);
      };
      window.addEventListener('storage', this.storageListener);

      this.visibilityListener = () => {
        if (document.visibilityState === 'visible') {
          this.syncRemaining();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);

      try {
        this.expiryChannel = new BroadcastChannel('aria_hr_session');
        this.expiryChannel.onmessage = (event: MessageEvent) => {
          this.applyExpiration(event.data?.expiresAt ?? null);
        };
      } catch {
        this.expiryChannel = null;
      }
    }

    this.syncRemaining();
    if (this.expiresAt() && !this.expired()) {
      this.ensureInterval();
    }
  }

  /** Sets the session expiration timestamp (source of truth from backend). */
  setExpiration(value: Date | string | null): void {
    let date: Date | null = null;
    if (value) {
      date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) {
        date = null;
      }
    }

    this.expiryNotified = false;
    this.expired.set(false);
    this.expiresAt.set(date);
    this.remainingMs.set(this.computeRemaining(date));
    this.persist(date);
    this.broadcast(date);

    if (!date) {
      this.stopInterval();
      return;
    }

    if (this.computeRemaining(date) > 0) {
      this.ensureInterval();
    } else {
      this.expired.set(true);
      this.stopInterval();
      this.notifyExpired();
    }
  }

  /** Clears the session timer (used on logout). */
  clear(): void {
    this.expiryNotified = false;
    this.expired.set(false);
    this.expiresAt.set(null);
    this.remainingMs.set(0);
    this.persist(null);
    this.broadcast(null);
    this.stopInterval();
  }

  ngOnDestroy(): void {
    this.stopInterval();
    if (typeof window !== 'undefined') {
      if (this.storageListener) {
        window.removeEventListener('storage', this.storageListener);
      }
      if (this.visibilityListener) {
        document.removeEventListener('visibilitychange', this.visibilityListener);
      }
    }
    if (this.expiryChannel) {
      try {
        this.expiryChannel.close();
      } catch {
        // ignore
      }
      this.expiryChannel = null;
    }
  }

  private readStorage(): Date | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    return date;
  }

  private persist(date: Date | null): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    if (date) {
      localStorage.setItem(STORAGE_KEY, date.toISOString());
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  private broadcast(date: Date | null): void {
    if (this.expiryChannel) {
      try {
        this.expiryChannel.postMessage({ expiresAt: date ? date.toISOString() : null });
      } catch {
        // ignore
      }
    }
  }

  private applyExpiration(value: string | null): void {
    let date: Date | null = null;
    if (value) {
      date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        date = null;
      }
    }

    const alreadyExpired = this.isAlreadyExpired(date);
    this.expiresAt.set(date);
    this.remainingMs.set(this.computeRemaining(date));

    if (!date) {
      this.expiryNotified = false;
      this.expired.set(false);
      this.stopInterval();
      return;
    }

    if (alreadyExpired) {
      if (!this.expired()) {
        this.expired.set(true);
        this.notifyExpired();
      }
      this.stopInterval();
      return;
    }

    this.expiryNotified = false;
    this.expired.set(false);
    this.ensureInterval();
  }

  private isAlreadyExpired(date: Date | null): boolean {
    if (!date) {
      return false;
    }
    return date.getTime() <= Date.now();
  }

  private computeRemaining(date: Date | null): number {
    if (!date) {
      return 0;
    }
    return Math.max(0, date.getTime() - Date.now());
  }

  private syncRemaining(): void {
    const date = this.expiresAt();
    const remaining = this.computeRemaining(date);
    this.remainingMs.set(remaining);
    if (date && remaining <= 0 && !this.expired()) {
      this.expired.set(true);
      this.stopInterval();
      this.notifyExpired();
    }
  }

  private notifyExpired(): void {
    if (this.expiryNotified) {
      return;
    }
    this.expiryNotified = true;
    // Defer to avoid reentrancy during signal updates.
    setTimeout(() => {
      for (const cb of this.expiredCallbacks) {
        try {
          cb();
        } catch {
          // ignore
        }
      }
    }, 0);
  }

  private ensureInterval(): void {
    if (this.intervalId) {
      return;
    }
    this.intervalId = setInterval(() => {
      const remaining = this.computeRemaining(this.expiresAt());
      this.remainingMs.set(remaining);
      if (remaining <= 0) {
        this.expired.set(true);
        this.stopInterval();
        this.notifyExpired();
      }
    }, 1000);
  }

  private stopInterval(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}
