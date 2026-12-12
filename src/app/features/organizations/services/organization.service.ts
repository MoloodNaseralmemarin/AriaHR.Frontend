import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { BranchListItemDto } from '../models/branch-list-item.dto';
import { CenterStatusUpdateDto } from '../models/center-status-update.dto';
import { CreateOrganizationDto } from '../models/create-organization.dto';
import { OrganizationCountResponseDto } from '../models/organization-count-response.dto';
import { OrganizationDashboardSummaryDto } from '../models/organization-dashboard-summary.dto';
import { OrganizationListItemDto } from '../models/organization-list-item.dto';
import { OrganizationResponseDto } from '../models/organization-response.dto';
import { RecentOrganizationDto } from '../models/recent-organization.dto';
import { UpdateCenterDto } from '../models/update-center.dto';
import { UpdateOrganizationDto } from '../models/update-organization.dto';
import { AttendanceMethodResponseDto } from '../models/attendance-method.dto';

/**
 * API service for the Organization module.
 *
 * Organizations: `/api/organizations` (OrganizationsController).
 * Centers (branches): `/api/centers` (CentersController).
 */
@Injectable({
  providedIn: 'root',
})
export class OrganizationService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/organizations`;
  private readonly centersUrl = `${environment.apiUrl}/api/centers`;

  /**
   * Lists organizations (SystemAdmin only).
   * GET /api/organizations
   *
   * Pass an `HttpContext` (for example with `SILENT_API_ERROR`) when the page
   * already renders the failure itself.
   */
  getOrganizations(context?: HttpContext): Observable<OrganizationListItemDto[]> {
    return this.http.get<OrganizationListItemDto[]>(this.apiUrl, { context });
  }

  /**
   * Gets a single organization by id.
   * GET /api/organizations/{id}
   */
  getOrganization(organizationId: string): Observable<OrganizationResponseDto> {
    return this.http.get<OrganizationResponseDto>(`${this.apiUrl}/${organizationId}`);
  }

  /**
   * Lists the centers (branches) of an organization.
   * GET /api/organizations/{organizationId}/centers
   */
  getOrganizationCenters(organizationId: string): Observable<BranchListItemDto[]> {
    return this.http.get<BranchListItemDto[]>(
      `${this.apiUrl}/${organizationId}/centers`
    );
  }

  /**
   * Creates an organization together with its manager account.
   * POST /api/organizations
   *
   * Pass an `HttpContext` (for example `inlineFormErrors().context`) when the
   * caller renders the backend's validation errors inline, so the shared
   * interceptor does not repeat the same message as a toast.
   */
  createOrganization(
    request: CreateOrganizationDto,
    context?: HttpContext
  ): Observable<OrganizationResponseDto> {
    return this.http.post<OrganizationResponseDto>(this.apiUrl, request, { context });
  }

  /**
   * Updates an existing organization (center). SystemAdmin only.
   * PUT /api/organizations/{organizationId}
   *
   * Pass an `HttpContext` (for example `inlineFormErrors().context`) when the
   * caller renders the backend's validation errors inline, so the shared
   * interceptor does not repeat the same message as a toast.
   */
  updateOrganization(
    organizationId: string,
    request: UpdateOrganizationDto,
    context?: HttpContext
  ): Observable<OrganizationResponseDto> {
    return this.http.put<OrganizationResponseDto>(`${this.apiUrl}/${organizationId}`, request, {
      context,
    });
  }

  /**
   * Dashboard summary of organizations (SystemAdmin only).
   * GET /api/organizations/dashboard-summary
   */
  getDashboardSummary(): Observable<OrganizationDashboardSummaryDto> {
    return this.http.get<OrganizationDashboardSummaryDto>(`${this.apiUrl}/dashboard-summary`);
  }

  /**
   * Recently created organizations (SystemAdmin only).
   * GET /api/organizations/recent
   */
  getRecentOrganizations(): Observable<RecentOrganizationDto[]> {
    return this.http.get<RecentOrganizationDto[]>(`${this.apiUrl}/recent`);
  }

  /**
   * Total number of organizations (SystemAdmin only).
   * GET /api/organizations/count
   */
  getOrganizationCount(): Observable<OrganizationCountResponseDto> {
    return this.http.get<OrganizationCountResponseDto>(`${this.apiUrl}/count`);
  }

  /**
   * Updates a center (branch). CenterManager is restricted to their own organization.
   * PUT /api/centers/{centerId}
   */
  updateCenter(centerId: string, request: UpdateCenterDto): Observable<BranchListItemDto> {
    return this.http.put<BranchListItemDto>(`${this.centersUrl}/${centerId}`, request);
  }

  /**
   * Activates or deactivates a center (branch).
   * PATCH /api/centers/{centerId}/status
   */
  updateCenterStatus(
    centerId: string,
    request: CenterStatusUpdateDto
  ): Observable<BranchListItemDto> {
    return this.http.patch<BranchListItemDto>(
      `${this.centersUrl}/${centerId}/status`,
      request
    );
  }

  /**
   * Activates or deactivates an organization (center).
   * PATCH /api/organizations/{organizationId}/status
   */
  updateOrganizationStatus(
    organizationId: string,
    request: CenterStatusUpdateDto
  ): Observable<OrganizationResponseDto> {
    return this.http.patch<OrganizationResponseDto>(
      `${this.apiUrl}/${organizationId}/status`,
      request
    );
  }

  /**
   * Gets the center-level attendance method.
   * GET /api/organizations/{organizationId}/attendance-method
   */
  getAttendanceMethod(organizationId: string): Observable<AttendanceMethodResponseDto> {
    return this.http.get<AttendanceMethodResponseDto>(
      `${this.apiUrl}/${organizationId}/attendance-method`
    );
  }

  /**
   * Updates the center-level attendance method.
   * PATCH /api/organizations/{organizationId}/attendance-method
   */
  updateAttendanceMethod(
    organizationId: string,
    attendanceMethod: number
  ): Observable<AttendanceMethodResponseDto> {
    return this.http.patch<AttendanceMethodResponseDto>(
      `${this.apiUrl}/${organizationId}/attendance-method`,
      { attendanceMethod }
    );
  }
}
