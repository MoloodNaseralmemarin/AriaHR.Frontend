import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  DeviceChallengeRequestDto,
  DeviceChallengeResponseDto,
  IssueDeviceChallengeByIdentifierRequestDto,
  RegisterTrustedDeviceRequestDto,
  TrustedDeviceDto,
} from '../models/trusted-device.models';
import {
  MyTrustedDevicesResponseDto,
} from '../models/my-trusted-devices.models';

/**
 * Feature API service for `TrustedDeviceController` (`/api/trusted-devices`).
 *
 * All endpoints use the shared HTTP client, so the Bearer token is added by
 * the auth interceptor.
 */
@Injectable({ providedIn: 'root' })
export class TrustedDeviceService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/trusted-devices`;

  /** POST /api/trusted-devices (employee only). Returns 201 with Pending status. */
  register(request: RegisterTrustedDeviceRequestDto, context?: HttpContext): Observable<TrustedDeviceDto> {
    return this.http.post<TrustedDeviceDto>(this.apiUrl, request, { context });
  }

  /** POST /api/trusted-devices/{deviceId}/activate (center manager only). 204. */
  activate(deviceId: string, context?: HttpContext): Observable<void> {
    return this.http.post<void>(
      `${this.apiUrl}/${encodeURIComponent(deviceId)}/activate`,
      {},
      { context },
    );
  }

  /** POST /api/trusted-devices/{deviceId}/deactivate (center manager only). 204. */
  deactivate(deviceId: string, reason?: string, context?: HttpContext): Observable<void> {
    return this.http.post<void>(
      `${this.apiUrl}/${encodeURIComponent(deviceId)}/deactivate`,
      reason ? { reason } : {},
      { context },
    );
  }

  /** POST /api/trusted-devices/{deviceId}/revoke (center manager only). 204. */
  revoke(deviceId: string, reason?: string, context?: HttpContext): Observable<void> {
    return this.http.post<void>(
      `${this.apiUrl}/${encodeURIComponent(deviceId)}/revoke`,
      reason ? { reason } : {},
      { context },
    );
  }

  /** POST /api/trusted-devices/{deviceId}/challenge (employee only). 200. */
  challenge(
    deviceId: string,
    request: DeviceChallengeRequestDto = {},
    context?: HttpContext,
  ): Observable<DeviceChallengeResponseDto> {
    return this.http.post<DeviceChallengeResponseDto>(
      `${this.apiUrl}/${encodeURIComponent(deviceId)}/challenge`,
      { purpose: 'Attendance', ttlSeconds: 60, ...request },
      { context },
    );
  }

  /** POST /api/trusted-devices/challenge (employee only, identifier-based). 200. */
  issueChallenge(
    request: IssueDeviceChallengeByIdentifierRequestDto,
    context?: HttpContext,
  ): Observable<DeviceChallengeResponseDto> {
    return this.http.post<DeviceChallengeResponseDto>(
      `${this.apiUrl}/challenge`,
      request,
      { context },
    );
  }

  /** GET /api/trusted-devices/my-devices (employee only). Returns the employee's own trusted devices. */
  getMyDevices(context?: HttpContext): Observable<MyTrustedDevicesResponseDto> {
    return this.http.get<MyTrustedDevicesResponseDto>(
      `${this.apiUrl}/my-devices`,
      { context },
    );
  }
}
