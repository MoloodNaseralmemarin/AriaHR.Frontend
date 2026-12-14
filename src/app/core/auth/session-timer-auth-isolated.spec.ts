import '@angular/compiler';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { NotificationService } from '../services/notification.service';
import { SessionTimerService } from '../services/session-timer.service';
import { AuthApiService } from './auth-api.service';
import { AuthService } from './auth.service';

const HOUR = 60 * 60 * 1000;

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

function makeJwt(offsetSeconds: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = { exp: Math.floor(Date.now() / 1000) + offsetSeconds };
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('Session timer and AuthService integration (Isolated Unit Tests)', () => {
  let authService: AuthService;
  let timer: SessionTimerService;
  let authApiMock: Record<string, ReturnType<typeof vi.fn>>;
  let injector: EnvironmentInjector;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T08:00:00.000Z'));

    authApiMock = {
      sendOtp: vi.fn(),
      verifyOtp: vi.fn(),
      getCurrentUser: vi.fn().mockReturnValue(of(null)),
      refreshToken: vi.fn(),
      logout: vi.fn().mockReturnValue(of(undefined)),
    };

    injector = createEnvironmentInjector(
      [
        { provide: AuthApiService, useValue: authApiMock },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: NotificationService, useValue: { showError: vi.fn() } },
        { provide: SessionTimerService, useClass: SessionTimerService },
        { provide: AuthService, useClass: AuthService },
      ],
      {} as EnvironmentInjector
    );

    authService = injector.get(AuthService);
    timer = injector.get(SessionTimerService);
  });

  afterEach(() => {
    timer.ngOnDestroy();
    vi.useRealTimers();
  });

  it('starts from 08:00:00 right after login using the backend expiration', () => {
    const expiresAt = new Date(Date.now() + 8 * HOUR).toISOString();
    authApiMock['verifyOtp'].mockReturnValue(
      of({
        success: true,
        token: makeJwt(8 * 3600),
        refreshToken: 'refresh-1',
        refreshTokenExpiresAt: expiresAt,
        user: { id: '1', roles: ['Employee'] },
      })
    );

    let success = false;
    authService.verifyOtp('09123456789', '1234').subscribe((result) => {
      success = result.success;
    });

    expect(success).toBe(true);
    expect(timer.formatted()).toBe('08:00:00');
    expect(localStorage.getItem('aria_hr_session_expires_at')).toBe(expiresAt);
  });

  it('updates the countdown when the access token is refreshed', () => {
    authService.saveAuthentication(makeJwt(3600), 'refresh-1');
    expect(timer.formatted()).toBe('01:00:00');

    const renewedExpiry = new Date(Date.now() + 6 * HOUR).toISOString();
    authApiMock['refreshToken'].mockReturnValue(
      of({
        accessToken: makeJwt(6 * 3600),
        refreshToken: 'refresh-2',
        refreshTokenExpiration: renewedExpiry,
      })
    );

    authService.refreshAccessToken().subscribe();

    expect(timer.formatted()).toBe('06:00:00');
    expect(localStorage.getItem('aria_hr_session_expires_at')).toBe(renewedExpiry);
    expect(authApiMock['refreshToken']).toHaveBeenCalledTimes(1);
  });

  it('does not revive a session when a refresh response arrives after expiry', () => {
    authService.saveAuthentication(makeJwt(1), 'refresh-1');
    expect(timer.formatted()).toBe('00:00:01');

    vi.advanceTimersByTime(1000);
    vi.runOnlyPendingTimers();

    expect(timer.expired()).toBe(true);
    expect(authService.isAuthenticated()).toBe(false);

    authService.refreshAccessToken().subscribe();

    expect(authApiMock['refreshToken']).not.toHaveBeenCalled();
    expect(authService.isAuthenticated()).toBe(false);
  });

  it('treats an already-ended stored session as a normal logout on startup', () => {
    localStorage.setItem('aria_hr_access_token', makeJwt(-60));
    localStorage.setItem('aria_hr_refresh_token', 'refresh-1');
    localStorage.setItem(
      'aria_hr_session_expires_at',
      new Date(Date.now() - 60 * 1000).toISOString()
    );

    const freshInjector = createEnvironmentInjector(
      [
        { provide: AuthApiService, useValue: authApiMock },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: NotificationService, useValue: { showError: vi.fn() } },
        { provide: SessionTimerService, useClass: SessionTimerService },
        { provide: AuthService, useClass: AuthService },
      ],
      {} as EnvironmentInjector
    );
    const freshAuth = freshInjector.get(AuthService);
    const freshTimer = freshInjector.get(SessionTimerService);

    expect(freshAuth.isAuthenticated()).toBe(false);
    expect(freshTimer.expired()).toBe(false);
    expect(freshTimer.isVisible()).toBe(false);
    expect(localStorage.getItem('aria_hr_session_expires_at')).toBeNull();

    freshTimer.ngOnDestroy();
  });
});
