import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { SILENT_API_ERROR } from '../../../core/http/api-error.interceptor';
import {
  AttendanceDateRangeQuery,
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  DeviceStatusDto,
  AttendanceWorkLocationDto,
  CheckInRequestDto,
  CheckOutRequestDto,
  OrganizationAttendanceQuery,
  ScanAttendanceRequestDto,
  UpdateAttendanceStatusRequestDto,
} from '../models/employee-attendance.models';
import {
  AttendanceCorrectionRequestDto,
  ReviewAttendanceCorrectionRequestDto,
  SubmitAttendanceCorrectionRequestDto,
} from '../models/attendance-correction.models';

/**
 * Feature API service for the Attendance module.
 *
 * Mirrors `AttendanceController` (`/api/attendance`):
 * POST /scan, POST /check-in, POST /check-out, GET /current, GET /my,
 * GET / (organization attendance), PATCH /{id}/status.
 */
@Injectable({
  providedIn: 'root',
})
export class AttendanceService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/attendance`;

  /**
   * Active work locations of the signed-in employee's own center.
   * GET /api/attendance/work-locations — no organization or center id is sent;
   * the server scopes the list with the employee token.
   */
  getWorkLocations(): Observable<AttendanceWorkLocationDto[]> {
    return this.http.get<AttendanceWorkLocationDto[]>(`${this.apiUrl}/work-locations`);
  }

  /**
   * Approval status of the signed-in employee's current attendance device.
   * GET /api/attendance/device-status
   *
   * The dashboard renders failures inline with a retry button, so the global
   * error toast is suppressed to avoid two messages for one failure.
   */
  getDeviceStatus(): Observable<DeviceStatusDto> {
    const context = new HttpContext().set(SILENT_API_ERROR, true);
    return this.http.get<DeviceStatusDto>(`${this.apiUrl}/device-status`, { context });
  }

  /**
   * Registers check-in/check-out for the selected work location plus a fresh GPS reading.
   * POST /api/attendance/scan
   */
  scanAttendance(
    request: ScanAttendanceRequestDto,
    context?: HttpContext,
  ): Observable<AttendanceScanResponseDto> {
    return context
      ? this.http.post<AttendanceScanResponseDto>(`${this.apiUrl}/scan`, request, { context })
      : this.http.post<AttendanceScanResponseDto>(`${this.apiUrl}/scan`, request);
  }

  /**
   * Legacy GPS/QR check-in; returns the created record.
   * POST /api/attendance/check-in
   */
  checkIn(request: CheckInRequestDto): Observable<AttendanceRecordDto> {
    return this.http.post<AttendanceRecordDto>(`${this.apiUrl}/check-in`, request);
  }

  /**
   * Closes the active attendance record.
   * POST /api/attendance/check-out
   */
  checkOut(request: CheckOutRequestDto = {}): Observable<AttendanceRecordDto> {
    return this.http.post<AttendanceRecordDto>(`${this.apiUrl}/check-out`, request);
  }

  /**
   * Current open attendance record of the authenticated employee.
   * GET /api/attendance/current — the API answers 204 No Content when there is none.
   */
  getCurrentAttendance(): Observable<AttendanceRecordDto | null> {
    return this.http.get<AttendanceRecordDto | null>(`${this.apiUrl}/current`);
  }

  /**
   * Attendance history of the authenticated employee.
   * GET /api/attendance/my?startDate=&endDate=
   */
  getMyAttendanceHistory(query: AttendanceDateRangeQuery = {}): Observable<AttendanceRecordDto[]> {
    return this.http.get<AttendanceRecordDto[]>(`${this.apiUrl}/my`, {
      params: buildDateRangeParams(query),
    });
  }

  /**
   * Organization attendance report (CenterManager / SystemAdmin).
   * GET /api/attendance?organizationId=&startDate=&endDate=&employeeId=
   */
  getOrganizationAttendance(
    query: OrganizationAttendanceQuery = {}
  ): Observable<AttendanceRecordDto[]> {
    let params = buildDateRangeParams(query);

    // Only forward a non-empty, non-zero organization id; an invalid value
    // (null/empty/'0') would make the backend reject the whole request.
    if (query.organizationId && query.organizationId !== '0') {
      params = params.set('organizationId', query.organizationId);
    }
    if (query.employeeId) {
      params = params.set('employeeId', query.employeeId);
    }

    return this.http.get<AttendanceRecordDto[]>(this.apiUrl, { params });
  }

  /**
   * Corrects the status of an attendance record.
   * PATCH /api/attendance/{id}/status
   */
  updateAttendanceStatus(
    id: string,
    request: UpdateAttendanceStatusRequestDto
  ): Observable<AttendanceRecordDto> {
    return this.http.patch<AttendanceRecordDto>(`${this.apiUrl}/${id}/status`, request);
  }

  /**
   * Employee correction requests.
   * GET /api/attendance/correction-requests/me
   */
  getMyCorrectionRequests(): Observable<AttendanceCorrectionRequestDto[]> {
    return this.http.get<AttendanceCorrectionRequestDto[]>(`${this.apiUrl}/correction-requests/me`);
  }

  /**
   * Pending correction requests for managers.
   * GET /api/attendance/correction-requests/pending?organizationId=&centerId=
   */
  getPendingCorrectionRequests(
    organizationId?: string,
    centerId?: string
  ): Observable<AttendanceCorrectionRequestDto[]> {
    let params = new HttpParams();
    if (organizationId) {
      params = params.set('organizationId', organizationId);
    }
    if (centerId) {
      params = params.set('centerId', centerId);
    }
    return this.http.get<AttendanceCorrectionRequestDto[]>(`${this.apiUrl}/correction-requests/pending`, { params });
  }

  /**
   * Submit a correction request.
   * POST /api/attendance/correction-requests
   */
  submitCorrectionRequest(
    request: SubmitAttendanceCorrectionRequestDto
  ): Observable<AttendanceCorrectionRequestDto> {
    return this.http.post<AttendanceCorrectionRequestDto>(`${this.apiUrl}/correction-requests`, request);
  }

  /**
   * Review (approve/reject/return) a correction request.
   * POST /api/attendance/correction-requests/{id}/review
   */
  reviewCorrectionRequest(
    id: string,
    review: ReviewAttendanceCorrectionRequestDto
  ): Observable<AttendanceCorrectionRequestDto> {
    return this.http.post<AttendanceCorrectionRequestDto>(`${this.apiUrl}/correction-requests/${id}/review`, review);
  }

}

function buildDateRangeParams(query: AttendanceDateRangeQuery): HttpParams {
  let params = new HttpParams();

  if (query.startDate) {
    params = params.set('startDate', query.startDate);
  }
  if (query.endDate) {
    params = params.set('endDate', query.endDate);
  }

  return params;
}
