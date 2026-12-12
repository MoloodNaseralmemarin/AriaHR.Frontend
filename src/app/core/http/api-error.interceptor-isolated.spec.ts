import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { HttpContext, HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { Router } from '@angular/router';
import { throwError } from 'rxjs';

import { INLINE_API_ERRORS, apiErrorInterceptor } from './api-error.interceptor';
import { NotificationService } from '../services/notification.service';

describe('apiErrorInterceptor', () => {
  const createContext = (url = '/center-manager/dashboard') => {
    const notifications = { showError: vi.fn() };
    const router = { url };

    const injector = Injector.create({
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: Router, useValue: router },
      ],
    });

    return { notifications, injector };
  };

  const run = (
    injector: Injector,
    url: string,
    error: HttpErrorResponse,
    context?: HttpContext
  ): { received: unknown } => {
    const request = new HttpRequest('POST', url, {}, { context });
    const result: { received: unknown } = { received: null };

    runInInjectionContext(injector, () => {
      apiErrorInterceptor(request, () => throwError(() => error)).subscribe({
        error: (err) => {
          result.received = err;
        },
      });
    });

    return result;
  };

  it('shows the ProblemDetails detail and rethrows the original error', () => {
    const { injector, notifications } = createContext();
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'خطای کسب و کار',
        status: 400,
        detail: 'شرح دقیق خطای رخ داده در سیستم',
      },
    });

    const { received } = run(injector, '/api/leave-requests', error);

    expect(notifications.showError).toHaveBeenCalledOnce();
    expect(notifications.showError).toHaveBeenCalledWith('شرح دقیق خطای رخ داده در سیستم');
    expect(received).toBe(error);
  });

  it('reports validation errors when no detail is available', () => {
    const { injector, notifications } = createContext();
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'One or more validation errors occurred.',
        errors: { EndTime: ['ساعت پایان باید بعد از ساعت شروع باشد.'] },
      },
    });

    run(injector, '/api/leave-requests', error);

    expect(notifications.showError).toHaveBeenCalledWith('ساعت پایان باید بعد از ساعت شروع باشد.');
  });

  it('does not repeat a validation error as a toast when the form handles it inline', () => {
    const { injector, notifications } = createContext();
    const error = new HttpErrorResponse({
      status: 400,
      error: { detail: 'مرکزی با این نام ثبت شده است "paramter name"' },
    });

    run(
      injector,
      '/api/organizations',
      error,
      new HttpContext().set(INLINE_API_ERRORS, true)
    );

    expect(notifications.showError).not.toHaveBeenCalled();
  });

  it('still reports unexpected failures globally when inline errors are declared', () => {
    const { injector, notifications } = createContext();
    const error = new HttpErrorResponse({ status: 500 });

    run(
      injector,
      '/api/organizations',
      error,
      new HttpContext().set(INLINE_API_ERRORS, true)
    );

    expect(notifications.showError).toHaveBeenCalledWith(
      'خطایی در سرور رخ داد. لطفاً چند لحظه بعد دوباره تلاش کنید.'
    );
  });

  it('ignores third-party requests such as Neshan', () => {
    const { injector, notifications } = createContext();
    const error = new HttpErrorResponse({ status: 500, error: { detail: 'خطای سرویس نقشه' } });

    run(injector, 'https://api.neshan.org/v5/reverse?lat=1&lng=1', error);

    expect(notifications.showError).not.toHaveBeenCalled();
  });

  it('does not toast a 401 on the login page', () => {
    const { injector, notifications } = createContext('/login');
    const error = new HttpErrorResponse({ status: 401 });

    run(injector, '/api/auth/me', error);

    expect(notifications.showError).not.toHaveBeenCalled();
  });

  // The session-expired message belongs to AuthService.expireSession(), which
  // runs once per session. A toast here would repeat it for every parallel
  // request that failed with the same 401.
  it('leaves the session-expired message to the auth service away from the login page', () => {
    const { injector, notifications } = createContext('/employee/dashboard');
    const error = new HttpErrorResponse({ status: 401 });

    run(injector, '/api/leave-requests', error);

    expect(notifications.showError).not.toHaveBeenCalled();
  });
});
