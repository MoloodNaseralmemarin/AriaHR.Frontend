import { Injectable, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map, shareReplay } from 'rxjs/operators';

import { resolveApiErrorMessage } from '../http/api-error.util';
import { NotificationService } from '../services/notification.service';
import { SessionTimerService } from '../services/session-timer.service';
import { AuthApiService } from './auth-api.service';
import {
  AuthUserDto,
  CurrentUserDto,
  RefreshTokenResponseDto,
  SendOtpResponseDto,
  VerifyOtpResponseDto,
} from './auth.models';

export interface OtpRequestResponse {
  readonly success: boolean;
  readonly message?: string;
  readonly otpCode?: string;
}

export interface OtpVerifyResponse {
  readonly success: boolean;
  readonly message?: string;
  readonly token?: string;
  readonly user?: AuthUserDto;
}

const TOKEN_KEY = 'aria_hr_access_token';
const REFRESH_TOKEN_KEY = 'aria_hr_refresh_token';
const USER_KEY = 'aria_hr_user';
const CURRENT_USER_KEY = 'aria_hr_current_user';

/**
 * Shown once when the backend rejects the stored token. The same sentence is
 * the 401 fallback in `api-error.util`, so the user reads one consistent text.
 */
export const SESSION_EXPIRED_MESSAGE =
  'نشست شما منقضی شده است. لطفاً دوباره وارد حساب خود شوید.';

interface JwtPayload {
  readonly exp?: number;
}

/**
 * Authentication service managing user state, tokens, role detection, and API communication.
 *
 * Session rules:
 * - The access token is the single source of truth; no session survives without it.
 * - A rejected token (401) ends the session once: data is cleared, one message is
 *   shown and the user is sent to /login. Parallel 401 responses do nothing more.
 * - Logout clears client data first, so it works even when the server is
 *   unreachable or the token has already expired.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly authApiService = inject(AuthApiService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly sessionTimer = inject(SessionTimerService);

  constructor() {
    // When the session countdown expires, clear auth data (without redirecting)
    // so no further authenticated operations can run; the persistent modal handles UX.
    this.sessionTimer.onExpired(() => {
      if (this.isAuthenticated()) {
        this.handleSessionExpired();
      }
    });

    const storedExpiry = this.sessionTimer.expiresAt();
    if (storedExpiry && storedExpiry.getTime() <= Date.now()) {
      // The app was reopened after the session had already ended. Clear it and
      // let the normal login flow run instead of showing a dead-end dialog.
      this.clearClientSession();
      return;
    }

    // Older sessions stored a token but no expiration. Derive it from the
    // backend-signed JWT so the countdown stays accurate after an upgrade.
    const storedToken = this.token();
    if (storedToken && !storedExpiry) {
      const tokenExpiry = this.resolveTokenExpiration(storedToken);
      if (tokenExpiry && tokenExpiry.getTime() <= Date.now()) {
        this.clearClientSession();
        return;
      }
      this.sessionTimer.setExpiration(tokenExpiry);
    }
  }

  readonly token = signal<string | null>(this.getStoredToken());
  readonly currentUser = signal<AuthUserDto | null>(this.loadUserFromStorage());
  readonly userDetails = signal<CurrentUserDto | null>(this.loadCurrentUserFromStorage());
  readonly isAuthenticated = computed(() => !!this.token());

  private refreshInProgress: Observable<string | null> | null = null;

  /** Requests an OTP code for a given mobile number via AuthApiService. */
  requestOtp(mobileNumber: string): Observable<OtpRequestResponse> {
    return this.authApiService.sendOtp({ phoneNumber: mobileNumber }).pipe(
      map((res: SendOtpResponseDto) => ({
        success: true,
        message: res.message || 'کد تایید با موفقیت ارسال شد.',
        otpCode: res.otpCode,
      })),
      catchError((error) => {
        // ASP.NET Core returns ProblemDetails (`detail`/`title`), so reuse the
        // shared parser instead of only reading a legacy `message` field.
        return of({
          success: false,
          message: resolveApiErrorMessage(error, 'ارسال کد تایید با خطا مواجه شد.'),
        });
      })
    );
  }

  /** Verifies an OTP code for a given mobile number via AuthApiService. */
  verifyOtp(mobileNumber: string, code: string): Observable<OtpVerifyResponse> {
    const normalizedCode = code ? code.trim() : '';
    const normalizedPhone = mobileNumber ? mobileNumber.trim() : '';

    if (!normalizedPhone) {
      return of({
        success: false,
        message: 'شماره موبایل وارد نشده است.',
      });
    }

    if (!/^\d{4}$/.test(normalizedCode)) {
      return of({
        success: false,
        message: 'کد تایید باید دقیقا ۴ رقم باشد.',
      });
    }

    return this.authApiService
      .verifyOtp({ phoneNumber: normalizedPhone, code: normalizedCode, otpCode: normalizedCode })
      .pipe(
        map((res: VerifyOtpResponseDto) => {
          const isSuccess = res.success !== false;
          const accessToken = res.token || res.accessToken;

          if (isSuccess && accessToken) {
            const expiresAt = res.refreshTokenExpiresAt || res.expiresAt;
            this.saveAuthentication(accessToken, res.refreshToken, res.user, expiresAt);
            return {
              success: true,
              message: res.message || 'ورود با موفقیت انجام شد.',
              token: accessToken,
              user: res.user,
            };
          }

          return {
            success: isSuccess && !!accessToken,
            message: res.message || (isSuccess ? 'ورود با موفقیت انجام شد.' : 'کد وارد شده معتبر نیست.'),
            token: accessToken,
            user: res.user,
          };
        }),
        catchError((error) => {
          return of({
            success: false,
            message: resolveApiErrorMessage(error, 'تایید کد با خطا مواجه شد. دوباره تلاش کنید.'),
          });
        })
      );
  }

  /** Resends OTP code. */
  resendOtp(mobileNumber: string): Observable<OtpRequestResponse> {
    return this.requestOtp(mobileNumber);
  }

  /** Saves token and user info in state and persistent storage. */
  saveAuthentication(token: string, refreshToken?: string, user?: AuthUserDto, expiresAt?: string | Date | null): void {
    this.token.set(token);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TOKEN_KEY, token);
      if (refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      }
      if (user) {
        this.currentUser.set(user);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      }
    }

    // Keep the session countdown aligned with the backend-provided expiration.
    // Fall back to the access token's `exp` claim only when no explicit value exists.
    let resolvedExpiresAt: Date | string | null = expiresAt ?? null;
    if (!resolvedExpiresAt) {
      const payload = decodeJwtPayload(token);
      if (payload && typeof payload.exp === 'number') {
        resolvedExpiresAt = new Date(payload.exp * 1000);
      }
    }
    this.sessionTimer.setExpiration(resolvedExpiresAt);
  }

  /** Retrieves currently authenticated user profile from /api/auth/me and updates state. */
  getCurrentUser(): Observable<CurrentUserDto | null> {
    return this.authApiService.getCurrentUser().pipe(
      map((user: CurrentUserDto) => {
        this.userDetails.set(user);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
        }
        return user;
      }),
      catchError(() => {
        return of(null);
      })
    );
  }

  /** Returns the primary backend role string ('SystemAdmin', 'CenterManager', 'Employee') for the active session. */
  getUserRole(): string | null {
    const details = this.userDetails();
    if (details && details.roles && details.roles.length > 0) {
      return details.roles[0];
    }

    const user = this.currentUser();
    if (user && user.roles && user.roles.length > 0) {
      return user.roles[0];
    }

    // Fallback checking user object permissions/roles properties if present
    const legacyRole = (user as unknown as Record<string, unknown>)?.['role'] as string | undefined;
    if (legacyRole) {
      return legacyRole;
    }

    return null;
  }

  /** Returns the default dashboard route path based on the authenticated user's role. */
  getDefaultDashboardRoute(): string {
    const role = this.getUserRole();
    switch (role) {
      case 'SystemAdmin':
        return '/system-admin/dashboard';
      case 'CenterManager':
        return '/center-manager/dashboard';
      case 'Employee':
        return '/employee/dashboard';
      default:
        return '/login';
    }
  }

  /** Returns the stored refresh token, if any. */
  getStoredRefreshToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  /** True when a refresh token is available for the current session. */
  hasRefreshToken(): boolean {
    return !!this.getStoredRefreshToken();
  }

  /**
   * Renews the access token using the stored refresh token.
   *
   * Concurrent callers share a single in-flight request so that parallel 401
   * responses do not trigger multiple refresh calls.
   */
  refreshAccessToken(): Observable<string | null> {
    return this.performRefresh();
  }

  /** Alias for refreshAccessToken. */
  refreshToken(): Observable<string | null> {
    return this.performRefresh();
  }

  /** Alias for refreshAccessToken. */
  renewAccessToken(): Observable<string | null> {
    return this.performRefresh();
  }

  /** Alias returning a boolean success flag. */
  refreshSession(): Observable<boolean> {
    return this.performRefresh().pipe(map((token) => !!token));
  }

  /** Alias kept for callers that use a parameterless refresh name. */
  refresh(): Observable<string | null> {
    return this.performRefresh();
  }

  private performRefresh(): Observable<string | null> {
    if (this.refreshInProgress) {
      return this.refreshInProgress;
    }

    const refreshToken = this.getStoredRefreshToken();
    if (!refreshToken) {
      return of(null);
    }

    const request$ = this.authApiService.refreshToken(refreshToken).pipe(
      map((res: RefreshTokenResponseDto) => {
        const newAccessToken = res.accessToken || res.token;
        if (!newAccessToken) {
          throw new Error('Refresh response did not contain an access token.');
        }
        // A refresh that lands after the session countdown ended must not bring
        // the session back to life.
        if (!this.isAuthenticated() || this.sessionTimer.expired()) {
          throw new Error('The session ended before the refresh response arrived.');
        }
        this.saveAuthentication(
          newAccessToken,
          res.refreshToken || refreshToken,
          this.currentUser() ?? undefined,
          resolveRefreshExpiration(res)
        );
        return newAccessToken;
      }),
      catchError(() => of(null)),
      finalize(() => {
        this.refreshInProgress = null;
      }),
      shareReplay(1)
    );

    this.refreshInProgress = request$;
    return request$;
  }

  /**
   * True when the stored token is unreadable or past its `exp` claim.
   *
   * An unreadable token is treated as valid here; the backend rejects it and the
   * 401 handler ends the session, so a decoding problem never logs a user out.
   */
  isTokenExpired(token: string | null = this.token()): boolean {
    const payload = decodeJwtPayload(token);
    if (!payload || typeof payload.exp !== 'number') {
      return false;
    }

    return Date.now() >= payload.exp * 1000;
  }

  /**
   * Clears authentication data when the session countdown expires, without
   * redirecting or touching the session timer (so the persistent modal stays).
   */
  handleSessionExpired(): void {
    if (!this.isAuthenticated()) {
      // Ensure storage is clean even if state already cleared.
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REFRESH_TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(CURRENT_USER_KEY);
      }
      return;
    }
    this.token.set(null);
    this.currentUser.set(null);
    this.userDetails.set(null);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(CURRENT_USER_KEY);
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(REFRESH_TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(CURRENT_USER_KEY);
    }
  }

  /**
   * Ends the session after the backend rejected the token.
   *
   * Safe to call many times: the first call clears the token, so later calls
   * (for example from parallel 401 responses) do nothing and add no message.
   */
  expireSession(): void {
    const hadSession = this.isAuthenticated();
    this.clearClientSession();

    if (!hadSession) {
      return;
    }

    this.notifications.showError(SESSION_EXPIRED_MESSAGE);

    if (!this.router.url.startsWith('/login')) {
      void this.router.navigate(['/login'], { replaceUrl: true });
    }
  }

  /**
   * Ends the session for the current user.
   *
   * Client data is cleared first, so logout always completes: an expired token
   * or an offline backend can no longer keep the user inside a dashboard. The
   * best-effort revoke call sends the token it still holds.
   */
  logout(): void {
    const token = this.token();

    this.clearClientSession();
    void this.router.navigate(['/login'], { replaceUrl: true });

    if (token) {
      this.authApiService
        .logout(token)
        .pipe(catchError(() => of(undefined)))
        .subscribe();
    }
  }

  /** Synchronously clears all authentication signals and stored token/user items. */
  clearClientSession(): void {
    this.token.set(null);
    this.currentUser.set(null);
    this.userDetails.set(null);
    this.sessionTimer.clear();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(CURRENT_USER_KEY);
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(REFRESH_TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(CURRENT_USER_KEY);
    }
  }

  /**
   * Runs on a PWA cold start.
   *
   * An expired token is dropped before any guard runs, so no page can open with
   * invalid credentials. A still-valid session is kept: opening the app again
   * must not log the user out.
   */
  invalidateSessionOnStartup(): void {
    if (this.isTokenExpired()) {
      this.clearClientSession();
    }
  }

  /** Reads the backend-signed `exp` claim as the fallback expiration. */
  private resolveTokenExpiration(token: string | null): Date | null {
    const payload = decodeJwtPayload(token);
    if (!payload || typeof payload.exp !== 'number') {
      return null;
    }
    return new Date(payload.exp * 1000);
  }

  private getStoredToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
  }

  private loadUserFromStorage(): AuthUserDto | null {
    if (typeof localStorage === 'undefined') return null;
    const json = localStorage.getItem(USER_KEY);
    if (!json) return null;
    try {
      return JSON.parse(json) as AuthUserDto;
    } catch {
      return null;
    }
  }

  private loadCurrentUserFromStorage(): CurrentUserDto | null {
    if (typeof localStorage === 'undefined') return null;
    const json = localStorage.getItem(CURRENT_USER_KEY);
    if (!json) return null;
    try {
      return JSON.parse(json) as CurrentUserDto;
    } catch {
      return null;
    }
  }
}

/**
 * Resolves the session end from a refresh response.
 *
 * The server timestamps win; `expiresIn` (seconds) is only a fallback for
 * backends that return a relative lifetime.
 */
function resolveRefreshExpiration(res: RefreshTokenResponseDto): Date | null {
  const candidates = [res.refreshTokenExpiration, res.accessTokenExpiration];
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    const date = new Date(candidate);
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }
  if (typeof res.expiresIn === 'number' && res.expiresIn > 0) {
    return new Date(Date.now() + res.expiresIn * 1000);
  }
  return null;
}

/** Reads the payload of a JWT without verifying it; `null` when unreadable. */
function decodeJwtPayload(token: string | null): JwtPayload | null {
  if (!token) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    if (typeof atob !== 'function') {
      return null;
    }

    return JSON.parse(atob(padded)) as JwtPayload;
  } catch {
    return null;
  }
}
