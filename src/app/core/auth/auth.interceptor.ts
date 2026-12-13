import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

/**
 * Auth endpoints whose own 401 belongs to the caller, not to the session.
 *
 * A failed logout (expired or revoked token) or a wrong OTP code must never
 * start another logout request, otherwise the client loops on 401 responses.
 */
const SESSION_ENDPOINTS = [
  '/api/auth/logout',
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/auth/refresh',
  '/api/auth/refresh-token',
];

/**
 * True when a request targets the AriaHR backend, either through the configured
 * API base URL or a same-origin relative path.
 *
 * The session token must never be attached to third-party origins (for example
 * the Neshan reverse-geocoding API), otherwise the app's JWT leaks outside the
 * backend trust boundary.
 */
export function isBackendRequest(url: string): boolean {
  if (/^(https?:)?\/\//i.test(url)) {
    const base = environment.apiUrl.trim().replace(/\/+$/, '');
    if (!base) {
      return false;
    }
    return url === base || url.startsWith(`${base}/`);
  }

  return url.startsWith('/');
}

/**
 * True for the auth endpoints that handle their own 401 response.
 */
function isSessionEndpoint(url: string): boolean {
  return SESSION_ENDPOINTS.some((endpoint) => url.includes(endpoint));
}

/**
 * Resolves a refresh function from the auth service, supporting the different
 * method names used by callers and tests.
 */
function resolveRefreshFn(authService: AuthService): (() => any) | null {
  const candidate =
    (authService as any).refreshAccessToken ??
    (authService as any).refreshToken ??
    (authService as any).renewAccessToken ??
    (authService as any).refreshSession ??
    (authService as any).refresh;
  return typeof candidate === 'function' ? candidate.bind(authService) : null;
}

/**
 * Functional HTTP interceptor that attaches the stored Bearer token to backend
 * requests, renews the access token on a 401, and ends the session only when
 * renewal is impossible.
 */
export const authInterceptor: HttpInterceptorFn = (req, next): any => {
  const authService = inject(AuthService);
  const token = authService.token();

  let authReq = req;
  if (token && isBackendRequest(req.url)) {
    authReq = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  return next(authReq).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401 ||
        !isBackendRequest(req.url) ||
        isSessionEndpoint(req.url)
      ) {
        return throwError(() => error);
      }

      const refreshFn = resolveRefreshFn(authService);
      if (!refreshFn) {
        authService.expireSession();
        return throwError(() => error);
      }

      return refreshFn().pipe(
        switchMap((newToken: any) => {
          const resolvedToken =
            typeof newToken === 'string' ? newToken : newToken ? String(newToken) : null;

          if (!resolvedToken) {
            authService.expireSession();
            return throwError(() => error);
          }

          const retryReq = req.clone({
            setHeaders: {
              Authorization: `Bearer ${resolvedToken}`,
            },
          });
          return next(retryReq);
        }),
        catchError((refreshError: unknown) => {
          authService.expireSession();
          return throwError(() => (refreshError ?? error));
        })
      );
    })
  );
};