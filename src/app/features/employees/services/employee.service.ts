import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '../../../../environments/environment';
import { EmployeeResponseDto } from '../models/employee-response.dto';
import { CreateEmployeeDto } from '../models/create-employee.dto';
import { UpdateEmployeeDto } from '../models/update-employee.dto';

/**
 * Client for the Organization module's employee endpoints.
 *
 * All routes live under `api/organizations/employees`; the JWT is attached by
 * `authInterceptor`, so no call passes a user, role or organization from the
 * body for authorization.
 */
@Injectable({
  providedIn: 'root',
})
export class EmployeeService {
  private readonly http = inject(HttpClient);
  private readonly employeesUrl = `${environment.apiUrl}/api/organizations/employees`;

  /**
   * Turns the relative `profileImageUrl` from the DTO into an absolute URL.
   * The image itself still requires the Bearer token, so render it from a blob
   * obtained with `getProfileImage`, not from a bare `<img src>`.
   */
  resolveImageUrl(relativePath: string | null | undefined): string | null {
    if (!relativePath) {
      return null;
    }
    if (/^(https?:)?\/\//i.test(relativePath)) {
      return relativePath;
    }
    const base = environment.apiUrl.replace(/\/+$/, '');
    return `${base}${relativePath.startsWith('/') ? '' : '/'}${relativePath}`;
  }

  /**
   * Lists live employees of one organization, newest first.
   *
   * `organizationId` is a `SystemAdmin`-only query parameter; `CenterManager`
   * calls omit it and the server uses the token claim.
   */
  getEmployees(
    organizationId?: string,
    context?: HttpContext
  ): Observable<EmployeeResponseDto[]> {
    const params = organizationId
      ? new HttpParams().set('organizationId', organizationId)
      : undefined;
    return this.http
      .get<unknown>(this.employeesUrl, { params, context })
      .pipe(map((response) => normalizeEmployeeList(response)));
  }

  getEmployeeById(id: string): Observable<EmployeeResponseDto> {
    return this.http.get<EmployeeResponseDto>(`${this.employeesUrl}/${id}`);
  }

  createEmployee(
    request: CreateEmployeeDto,
    context?: HttpContext
  ): Observable<EmployeeResponseDto> {
    const formData = new FormData();
    formData.append('firstName', request.firstName);
    formData.append('lastName', request.lastName);
    formData.append('phoneNumber', request.phoneNumber);
    if (request.email) {
      formData.append('email', request.email);
    }
    formData.append('personnelCode', request.personnelCode);
    formData.append('nationalCode', request.nationalCode);
    formData.append('birthDate', request.birthDate);
    formData.append('hireDate', request.hireDate);
    if (request.gender) {
      formData.append('gender', request.gender);
    }
    if (request.organizationId) {
      formData.append('organizationId', request.organizationId);
    }

    if (request.profileImage) {
      formData.append('profileImage', request.profileImage);
    }

    return this.http.post<EmployeeResponseDto>(this.employeesUrl, formData, { context });
  }

  updateEmployee(
    id: string,
    request: UpdateEmployeeDto,
    context?: HttpContext
  ): Observable<EmployeeResponseDto> {
    const formData = new FormData();
    formData.append('personnelCode', request.personnelCode);
    formData.append('nationalCode', request.nationalCode);
    formData.append('birthDate', request.birthDate);
    formData.append('hireDate', request.hireDate);
    // An explicit empty value clears an optional gender; undefined leaves it unchanged.
    if (request.gender !== undefined && request.gender !== null) {
      formData.append('gender', request.gender);
    }
    if (request.isActive !== undefined) {
      formData.append('isActive', String(request.isActive));
    }
    if (request.organizationId) {
      formData.append('organizationId', request.organizationId);
    }

    if (request.removeProfileImage !== undefined) {
      formData.append('removeProfileImage', String(request.removeProfileImage));
    }

    if (request.profileImage) {
      formData.append('profileImage', request.profileImage);
    }

    return this.http.put<EmployeeResponseDto>(`${this.employeesUrl}/${id}`, formData, {
      context,
    });
  }

  activateEmployee(id: string): Observable<EmployeeResponseDto> {
    return this.http.post<EmployeeResponseDto>(`${this.employeesUrl}/${id}/activate`, {});
  }

  deactivateEmployee(id: string, reason?: string): Observable<EmployeeResponseDto> {
    const body = reason ? { reason } : {};
    return this.http.post<EmployeeResponseDto>(`${this.employeesUrl}/${id}/deactivate`, body);
  }

  /**
   * Downloads the profile image as a blob.
   *
   * A plain `<img src>` cannot send the Authorization header, so callers turn
   * the response into an object URL.
   */
  getProfileImage(employeeId: string): Observable<Blob> {
    return this.http.get(`${this.employeesUrl}/${employeeId}/profile-image`, {
      responseType: 'blob',
    });
  }
}

/**
 * Normalizes the employee list endpoint response.
 *
 * A center with no employees may come back as `null`, an empty array, or a
 * common envelope (`{ items }`, `{ data }`, `{ value }`, `{ employees }`).
 * Any of those is reduced to a plain array so callers never have to guard
 * against `null`/`undefined` or unexpected wrappers.
 */
export function normalizeEmployeeList(response: unknown): EmployeeResponseDto[] {
  if (Array.isArray(response)) {
    return response as EmployeeResponseDto[];
  }

  if (!response || typeof response !== 'object') {
    return [];
  }

  const record = response as Record<string, unknown>;
  for (const key of ['items', 'data', 'value', 'employees', 'results']) {
    const candidate = record[key];
    if (Array.isArray(candidate)) {
      return candidate as EmployeeResponseDto[];
    }
  }

  // Some backends return a single employee object for a one-element result.
  if (typeof record['id'] === 'string' && typeof record['firstName'] !== 'undefined') {
    return [record as unknown as EmployeeResponseDto];
  }

  return [];
}
