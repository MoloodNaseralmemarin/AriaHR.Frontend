import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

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
 * Functional HTTP interceptor that attaches the stored Bearer token to backend
 * requests and ends the session on a rejected token.
 *
 * The session is ended through `AuthService.expireSession()`, which is
 * idempotent: a page that fires several parallel requests gets one cleanup, one
 * message and one redirect when the token is no longer valid.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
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
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        isBackendRequest(req.url) &&
        !isSessionEndpoint(req.url)
      ) {
        authService.expireSession();
      }
      return throwError(() => error);
    })
  );
};

/** True for the auth endpoints that handle their own 401 response. */
function isSessionEndpoint(url: string): boolean {
  return SESSION_ENDPOINTS.some((endpoint) => url.includes(endpoint));
}
