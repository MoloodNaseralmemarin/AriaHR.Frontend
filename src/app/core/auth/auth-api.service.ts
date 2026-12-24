import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  CurrentUserDto,
  RefreshTokenResponseDto,
  SendOtpDto,
  SendOtpResponseDto,
  VerifyOtpDto,
  VerifyOtpResponseDto,
} from './auth.models';

@Injectable({
  providedIn: 'root',
})
export class AuthApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** Sends an OTP code to the specified phone number. */
  sendOtp(request: SendOtpDto): Observable<SendOtpResponseDto> {
    return this.http.post<SendOtpResponseDto>(
      `${this.baseUrl}/api/auth/send-otp`,
      request
    );
  }

  /** Verifies an OTP code for a given phone number. */
  verifyOtp(request: VerifyOtpDto): Observable<VerifyOtpResponseDto> {
    const payload: Record<string, unknown> = {
      phoneNumber: request.phoneNumber,
      code: request.code ?? request.otpCode ?? '',
    };
    if (request.deviceId) {
      payload['deviceId'] = request.deviceId;
    }
    if (request.deviceInfo) {
      payload['deviceInfo'] = request.deviceInfo;
    }
    if (request.deviceName) {
      payload['deviceName'] = request.deviceName;
    }
    if (request.platform) {
      payload['platform'] = request.platform;
    }
    if (request.publicKey) {
      payload['publicKey'] = request.publicKey;
    }
    if (request.keyAlgorithm) {
      payload['keyAlgorithm'] = request.keyAlgorithm;
    }
    return this.http.post<VerifyOtpResponseDto>(
      `${this.baseUrl}/api/auth/verify-otp`,
      payload
    );
  }

  /** Retrieves the currently authenticated user details. */
  getCurrentUser(): Observable<CurrentUserDto> {
    return this.http.get<CurrentUserDto>(
      `${this.baseUrl}/api/auth/me`
    );
  }

  /** Renews the access token using a refresh token. */
  refresh(refreshToken: string): Observable<RefreshTokenResponseDto> {
    return this.http.post<RefreshTokenResponseDto>(
      `${this.baseUrl}/api/auth/refresh`,
      { refreshToken }
    );
  }

  /** Alias kept for callers that expect a `refreshToken` method. */
  refreshToken(refreshToken: string): Observable<RefreshTokenResponseDto> {
    return this.refresh(refreshToken);
  }

  /** Alias kept for callers that expect a `refreshAccessToken` method. */
  refreshAccessToken(refreshToken: string): Observable<RefreshTokenResponseDto> {
    return this.refresh(refreshToken);
  }

  /**
   * Revokes the session on the backend.
   *
   * `token` is passed explicitly because logout clears client data first: the
   * shared interceptor can no longer read the stored token at request time.
   */
  logout(token?: string | null): Observable<void> {
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : undefined;

    return this.http.post<void>(
      `${this.baseUrl}/api/auth/logout`,
      {},
      { headers }
    );
  }
}