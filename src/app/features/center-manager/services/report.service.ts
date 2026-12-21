import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  EmployeeDirectoryQuery,
  EmployeeDirectoryReportItemDto,
  EmployeeHeadcountReportDto,
  IncompleteAttendanceReportQuery,
  IncompleteAttendanceReportItemDto,
  ReportPageDto,
  ReportResponseDto,
} from '../models/report.models';

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/reports`;

  getEmployeeHeadcount(organizationId?: string): Observable<ReportResponseDto<EmployeeHeadcountReportDto>> {
    let params = new HttpParams();
    if (organizationId) {
      params = params.set('organizationId', organizationId);
    }
    return this.http.get<ReportResponseDto<EmployeeHeadcountReportDto>>(
      `${this.apiUrl}/employees/headcount`,
      { params }
    );
  }

  getEmployeeDirectory(
    query: EmployeeDirectoryQuery = {}
  ): Observable<ReportResponseDto<ReportPageDto<EmployeeDirectoryReportItemDto>>> {
    let params = new HttpParams();
    if (query.organizationId) {
      params = params.set('organizationId', query.organizationId);
    }
    if (query.page) {
      params = params.set('page', String(query.page));
    }
    if (query.pageSize) {
      params = params.set('pageSize', String(query.pageSize));
    }
    return this.http.get<ReportResponseDto<ReportPageDto<EmployeeDirectoryReportItemDto>>>(
      `${this.apiUrl}/employees/directory`,
      { params }
    );
  }

  getIncompleteAttendance(
    query: IncompleteAttendanceReportQuery = {},
    context?: HttpContext
  ): Observable<ReportResponseDto<ReportPageDto<IncompleteAttendanceReportItemDto>>> {
    let params = new HttpParams();
    if (query.organizationId) {
      params = params.set('organizationId', query.organizationId);
    }
    if (query.startDate) {
      params = params.set('startDate', query.startDate);
    }
    if (query.endDate) {
      params = params.set('endDate', query.endDate);
    }
    if (query.page) {
      params = params.set('page', String(query.page));
    }
    if (query.pageSize) {
      params = params.set('pageSize', String(query.pageSize));
    }
    if (query.employeeId) {
      params = params.set('employeeId', query.employeeId);
    }
    return this.http.get<ReportResponseDto<ReportPageDto<IncompleteAttendanceReportItemDto>>>(
      `${this.apiUrl}/attendance/incomplete`,
      { params, context }
    );
  }
}
