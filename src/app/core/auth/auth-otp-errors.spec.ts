import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { AuthService, OtpRequestResponse, OtpVerifyResponse } from './auth.service';

describe('AuthService OTP error messages', () => {
  let authService: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    authService.clearClientSession();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('surfaces the ProblemDetails detail when verify-otp rejects an invalid code', () => {
    let result: OtpVerifyResponse | undefined;

    authService.verifyOtp('09120000001', '9999').subscribe((res) => (result = res));

    const req = httpMock.expectOne(`${environment.apiUrl}/api/auth/verify-otp`);
    req.flush(
      { title: 'اعتبارسنجی ناموفق', status: 400, detail: 'کد وارد شده معتبر نیست.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(result?.success).toBe(false);
    expect(result?.message).toBe('کد وارد شده معتبر نیست.');
  });

  it('surfaces the ProblemDetails detail when verify-otp reports an expired code', () => {
    let result: OtpVerifyResponse | undefined;

    authService.verifyOtp('09120000001', '1234').subscribe((res) => (result = res));

    const req = httpMock.expectOne(`${environment.apiUrl}/api/auth/verify-otp`);
    req.flush(
      { title: 'اعتبارسنجی ناموفق', status: 400, detail: 'کد تایید منقضی شده است.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(result?.success).toBe(false);
    expect(result?.message).toBe('کد تایید منقضی شده است.');
  });

  it('surfaces the ProblemDetails detail when send-otp is rejected', () => {
    let result: OtpRequestResponse | undefined;

    authService.requestOtp('09120000001').subscribe((res) => (result = res));

    const req = httpMock.expectOne(`${environment.apiUrl}/api/auth/send-otp`);
    req.flush(
      { title: 'ارسال ناموفق', status: 400, detail: 'سرویس پیامک در دسترس نیست.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(result?.success).toBe(false);
    expect(result?.message).toBe('سرویس پیامک در دسترس نیست.');
  });

  it('falls back to the OTP message when the backend sends no usable message', () => {
    let result: OtpVerifyResponse | undefined;

    authService.verifyOtp('09120000001', '9999').subscribe((res) => (result = res));

    const req = httpMock.expectOne(`${environment.apiUrl}/api/auth/verify-otp`);
    req.error(new ProgressEvent('error'));

    expect(result?.success).toBe(false);
    expect(result?.message).toBe('تایید کد با خطا مواجه شد. دوباره تلاش کنید.');
  });
});
