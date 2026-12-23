import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '../../../../environments/environment';
import { CenterManagerDashboardDto } from '../models/center-manager-dashboard.dto';

@Injectable({
  providedIn: 'root',
})
export class CenterManagerDashboardService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/center-manager/dashboard`;

  /**
   * Fetches metrics for the Center Manager Dashboard.
   * Endpoint: GET /api/center-manager/dashboard
   *
   * A center with no employees is a valid state, so a null or partial payload
   * is normalized to a fully populated DTO with zero values instead of being
   * surfaced as missing data.
   */
  getDashboardMetrics(): Observable<CenterManagerDashboardDto> {
    return this.http.get<CenterManagerDashboardDto | null>(this.apiUrl).pipe(
      map((data) => normalizeDashboardMetrics(data))
    );
  }
}

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function normalizeDashboardMetrics(data: CenterManagerDashboardDto | null | undefined): CenterManagerDashboardDto {
  if (!data || typeof data !== 'object') {
    return {
      activeEmployeesCount: 0,
      presentTodayCount: 0,
      absentTodayCount: 0,
      approvedLeaveTodayCount: 0,
      lateArrivalsTodayCount: 0,
      pendingLeaveRequestsCount: 0,
      pendingAttendanceCorrectionRequestsCount: 0,
      unapprovedShiftsCount: 0,
    };
  }

  return {
    activeEmployeesCount: toNumber((data as any).activeEmployeesCount),
    presentTodayCount: toNumber((data as any).presentTodayCount),
    absentTodayCount: toNumber((data as any).absentTodayCount),
    approvedLeaveTodayCount: toNumber((data as any).approvedLeaveTodayCount),
    lateArrivalsTodayCount: toNumber((data as any).lateArrivalsTodayCount),
    pendingLeaveRequestsCount: toNumber((data as any).pendingLeaveRequestsCount),
    pendingAttendanceCorrectionRequestsCount: toNumber((data as any).pendingAttendanceCorrectionRequestsCount),
    unapprovedShiftsCount: toNumber((data as any).unapprovedShiftsCount),
  };
}