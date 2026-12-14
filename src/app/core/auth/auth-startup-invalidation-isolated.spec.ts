import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { NotificationService } from '../services/notification.service';
import { AuthService } from './auth.service';
import { AuthApiService } from './auth-api.service';
import { SessionTimerService } from '../services/session-timer.service';

/**
 * Minimal in-memory Web Storage implementation.
 *
 * Node >= 22.4 defines a `localStorage`/`sessionStorage` global that stays
 * undefined without `--localstorage-file`, and in this runner jsdom does not
 * expose its own storage either, so `localStorage` would be undefined and the
 * service's `typeof localStorage !== 'undefined'` guards would silently skip
 * persistence. A real Storage stub keeps the assertions meaningful.
 */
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

/** Builds an unsigned JWT whose `exp` is `offsetSeconds` from now. */
function makeJwt(offsetSeconds: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const payload = { exp: Math.floor(Date.now() / 1000) + offsetSeconds };
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('AuthService Startup Invalidation (Isolated Unit Tests)', () => {
  let authService: AuthService;
  let authApiMock: { logout: ReturnType<typeof vi.fn>; sendOtp: ReturnType<typeof vi.fn>; verifyOtp: ReturnType<typeof vi.fn>; getCurrentUser: ReturnType<typeof vi.fn> };
  let routerMock: { navigate: ReturnType<typeof vi.fn> };
  let notificationMock: { showError: ReturnType<typeof vi.fn> };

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
    sessionStorage.clear();
    vi.clearAllMocks();

    authApiMock = {
      logout: vi.fn().mockReturnValue(of({ success: true })),
      sendOtp: vi.fn().mockReturnValue(of({ success: true })),
      verifyOtp: vi.fn().mockReturnValue(of({ success: true })),
      getCurrentUser: vi.fn().mockReturnValue(of(null)),
    };

    routerMock = {
      navigate: vi.fn(),
    };

    notificationMock = {
      showError: vi.fn(),
    };

    const injector = createEnvironmentInjector([
      { provide: AuthApiService, useValue: authApiMock },
      { provide: Router, useValue: routerMock },
      { provide: NotificationService, useValue: notificationMock },
      { provide: SessionTimerService, useClass: SessionTimerService },
      { provide: AuthService, useClass: AuthService },
    ], {} as EnvironmentInjector);

    authService = injector.get(AuthService);
  });

  it('keeps a still-valid session on startup without ending it', () => {
    // A token whose `exp` is one hour in the future.
    authService.saveAuthentication(makeJwt(3600), 'mock-refresh-token', {
      id: '123',
      mobileNumber: '09123456789',
      roles: ['Employee'],
    });

    expect(authService.isAuthenticated()).toBe(true);

    authService.invalidateSessionOnStartup();

    expect(authService.isAuthenticated()).toBe(true);
    expect(authService.token()).not.toBeNull();
    expect(localStorage.getItem('aria_hr_access_token')).not.toBeNull();
    expect(authApiMock.logout).not.toHaveBeenCalled();
  });

  it('clears an expired session synchronously on startup', () => {
    authService.saveAuthentication(makeJwt(-60), 'mock-refresh-token', {
      id: '123',
      mobileNumber: '09123456789',
      roles: ['Employee'],
    });

    expect(authService.isTokenExpired()).toBe(true);

    authService.invalidateSessionOnStartup();

    expect(authService.isAuthenticated()).toBe(false);
    expect(authService.token()).toBeNull();
    expect(authService.currentUser()).toBeNull();
    expect(authService.userDetails()).toBeNull();
    expect(localStorage.getItem('aria_hr_access_token')).toBeNull();
    expect(localStorage.getItem('aria_hr_refresh_token')).toBeNull();
    expect(localStorage.getItem('aria_hr_user')).toBeNull();
    expect(sessionStorage.getItem('aria_hr_access_token')).toBeNull();
    expect(authApiMock.logout).not.toHaveBeenCalled();
  });

  it('does nothing when no token is stored', () => {
    expect(authService.token()).toBeNull();

    authService.invalidateSessionOnStartup();

    expect(authService.isAuthenticated()).toBe(false);
    expect(authApiMock.logout).not.toHaveBeenCalled();
  });
});
