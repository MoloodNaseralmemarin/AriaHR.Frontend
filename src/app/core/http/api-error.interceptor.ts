import {
  HttpContext,
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { isBackendRequest } from '../auth/auth.interceptor';
import { NotificationService } from '../services/notification.service';
import { parseApiError } from './api-error.util';

/**
 * Opt-out flag for background requests (for example the sidebar unread badge)
 * whose failure must not interrupt the user with a global error toast.
 */
export const SILENT_API_ERROR = new HttpContextToken<boolean>(() => false);

/**
 * Marks a request whose caller renders business/validation failures inline
 * (under the affected field or in the form's own error area).
 *
 * When set, 400/409/422 responses are not repeated as a global toast, while
 * unexpected failures (network, 403, 5xx) still notify the user globally.
 * This is the single opt-out that removes duplicated error feedback; callers
 * must keep displaying the parsed message themselves.
 */
export const INLINE_API_ERRORS = new HttpContextToken<boolean>(() => false);

/** Request options for a call that handles its 4xx errors inline. */
export function inlineFormErrors(): { context: HttpContext } {
  return { context: new HttpContext().set(INLINE_API_ERRORS, true) };
}

/**
 * Centralized API error presentation.
 *
 * Every failed backend request is converted from ASP.NET Core ProblemDetails
 * (or a legacy/network error) into one Persian message and shown through the
 * shared notification service. The original error is always rethrown so
 * components can still react to specific status codes and map validation
 * errors onto their form controls.
 */
export const apiErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const notifications = inject(NotificationService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && isBackendRequest(req.url)) {
        const info = parseApiError(error);
        if (!req.context.get(SILENT_API_ERROR) && shouldNotify(info.status, req, router.url)) {
          notifications.showError(info.message);
        }
      }
      return throwError(() => error);
    })
  );
};

/**
 * 401 is owned by the auth interceptor and `AuthService.expireSession()`, which
 * clears the session, shows one message and redirects. Reporting it here too
 * would stack a toast for every parallel request that failed.
 * Form-level 4xx failures reported inline are not repeated as a toast.
 */
function shouldNotify(status: number, request: { context: HttpContext }, currentUrl: string): boolean {
  if (status === 401) {
    return false;
  }
  if (request.context.get(INLINE_API_ERRORS) && isHandledInline(status)) {
    return false;
  }
  return true;
}

/** Statuses a form renders itself: validation, business rules and conflicts. */
function isHandledInline(status: number): boolean {
  return status === 400 || status === 409 || status === 422;
}
