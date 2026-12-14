import '@angular/compiler';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { SessionTimerService, formatSessionRemaining } from './session-timer.service';

const STORAGE_KEY = 'aria_hr_session_expires_at';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** In-memory Storage: this runner does not provide one by default. */
class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  clear(): void {
    this.items.clear();
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.items.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }
}

describe('SessionTimerService (Isolated Unit Tests)', () => {
  const services: SessionTimerService[] = [];

  function createService(): SessionTimerService {
    const service = new SessionTimerService();
    services.push(service);
    return service;
  }

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T08:00:00.000Z'));
  });

  afterEach(() => {
    for (const service of services.splice(0)) {
      service.ngOnDestroy();
    }
    vi.useRealTimers();
  });

  it('formats a full 8-hour session as 08:00:00 and counts down each second', () => {
    expect(formatSessionRemaining(8 * HOUR)).toBe('08:00:00');
    // A few milliseconds short of eight hours still reads as eight hours.
    expect(formatSessionRemaining(8 * HOUR - 250)).toBe('08:00:00');
    expect(formatSessionRemaining(8 * HOUR - 1000)).toBe('07:59:59');
    expect(formatSessionRemaining(0)).toBe('00:00:00');
    expect(formatSessionRemaining(-5000)).toBe('00:00:00');
  });

  it('starts from the backend timestamp and persists it for the next load', () => {
    const service = createService();
    const backendExpiry = new Date(Date.now() + 8 * HOUR);

    service.setExpiration(backendExpiry.toISOString());

    expect(service.formatted()).toBe('08:00:00');
    expect(service.state()).toBe('normal');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(backendExpiry.toISOString());

    vi.advanceTimersByTime(1000);
    expect(service.formatted()).toBe('07:59:59');
  });

  it('restores the persisted expiration after a browser refresh', () => {
    localStorage.setItem(STORAGE_KEY, new Date(Date.now() + 5 * HOUR).toISOString());

    const service = createService();

    expect(service.isVisible()).toBe(true);
    expect(service.formatted()).toBe('05:00:00');
  });

  it('switches to warning below 30 minutes and critical below 5 minutes', () => {
    const service = createService();

    service.setExpiration(new Date(Date.now() + 31 * MINUTE));
    expect(service.state()).toBe('normal');

    service.setExpiration(new Date(Date.now() + 29 * MINUTE));
    expect(service.state()).toBe('warning');

    service.setExpiration(new Date(Date.now() + 4 * MINUTE));
    expect(service.state()).toBe('critical');

    service.setExpiration(new Date(Date.now() + 1 * MINUTE));
    expect(service.state()).toBe('critical');
  });

  it('marks the session expired at zero and notifies exactly once', () => {
    const service = createService();
    const notifications: string[] = [];
    service.onExpired(() => notifications.push('expired'));

    service.setExpiration(new Date(Date.now() + 2 * MINUTE));

    vi.advanceTimersByTime(2 * MINUTE);
    vi.runOnlyPendingTimers();

    expect(service.expired()).toBe(true);
    expect(service.state()).toBe('expired');
    expect(service.formatted()).toBe('00:00:00');
    expect(notifications).toHaveLength(1);

    // The interval is stopped, so further time produces no new notification.
    vi.advanceTimersByTime(10 * MINUTE);
    vi.runOnlyPendingTimers();
    expect(notifications).toHaveLength(1);
  });

  it('updates from another tab through the storage event', () => {
    const service = createService();
    service.setExpiration(new Date(Date.now() + 1 * HOUR));

    const updated = new Date(Date.now() + 2 * HOUR).toISOString();
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: updated }));

    expect(service.expiresAt()?.toISOString()).toBe(updated);
    expect(service.formatted()).toBe('02:00:00');
  });

  it('clears the timer and the stored timestamp on logout', () => {
    const service = createService();
    service.setExpiration(new Date(Date.now() + 3 * HOUR));

    service.clear();

    expect(service.isVisible()).toBe(false);
    expect(service.expired()).toBe(false);
    expect(service.state()).toBe('idle');
    expect(service.formatted()).toBe('00:00:00');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    vi.advanceTimersByTime(5000);
    expect(service.remainingMs()).toBe(0);
  });
});
