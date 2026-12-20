import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  ApproveDeviceReplacementRequestDto,
  DeviceReplacementRequestDto,
  RejectDeviceReplacementRequestDto,
  SubmitDeviceReplacementRequestDto,
} from '../models/device-replacement.models';

@Injectable({ providedIn: 'root' })
export class DeviceReplacementService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/organizations/device-replacement-requests`;

  submit(request: SubmitDeviceReplacementRequestDto): Observable<DeviceReplacementRequestDto> {
    return this.http.post<DeviceReplacementRequestDto>(this.apiUrl, request);
  }

  getPending(centerId?: string): Observable<DeviceReplacementRequestDto[]> {
    const url = centerId
      ? `${this.apiUrl}/pending?centerId=${encodeURIComponent(centerId)}`
      : `${this.apiUrl}/pending`;
    return this.http.get<DeviceReplacementRequestDto[]>(url);
  }

  getDetails(requestId: string): Observable<DeviceReplacementRequestDto> {
    return this.http.get<DeviceReplacementRequestDto>(
      `${this.apiUrl}/${encodeURIComponent(requestId)}`,
    );
  }

  approve(requestId: string, newDeviceId: string): Observable<DeviceReplacementRequestDto> {
    const body: ApproveDeviceReplacementRequestDto = { requestId, newDeviceId };
    return this.http.post<DeviceReplacementRequestDto>(
      `${this.apiUrl}/${encodeURIComponent(requestId)}/approve`,
      body,
    );
  }

  reject(requestId: string, rejectionReason: string): Observable<DeviceReplacementRequestDto> {
    const body: RejectDeviceReplacementRequestDto = { requestId, rejectionReason };
    return this.http.post<DeviceReplacementRequestDto>(
      `${this.apiUrl}/${encodeURIComponent(requestId)}/reject`,
      body,
    );
  }

  cancel(requestId: string): Observable<DeviceReplacementRequestDto> {
    return this.http.post<DeviceReplacementRequestDto>(
      `${this.apiUrl}/${encodeURIComponent(requestId)}/cancel`,
      {},
    );
  }

  getEmployeeHistory(employeeId: string, centerId?: string): Observable<DeviceReplacementRequestDto[]> {
    const base = `${this.apiUrl}/employee/${encodeURIComponent(employeeId)}`;
    const url = centerId ? `${base}?centerId=${encodeURIComponent(centerId)}` : base;
    return this.http.get<DeviceReplacementRequestDto[]>(url);
  }
}