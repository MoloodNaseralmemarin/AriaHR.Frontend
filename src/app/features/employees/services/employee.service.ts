import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay, tap } from 'rxjs/operators';

import { environment } from '../../../../environments/environment';
import { EmployeeResponseDto } from '../models/employee-response.dto';
import { CreateEmployeeDto } from '../models/create-employee.dto';
import { UpdateEmployeeDto } from '../models/update-employee.dto';

@Injectable({
  providedIn: 'root',
})
export class EmployeeService {
  private readonly http = inject(HttpClient);
  private readonly orgEmployeesUrl = `${environment.apiUrl}/api/organizations/employees`;

  /** Authenticated image blobs are cached as object URLs for the session. */
  private readonly profileImageUrls = new Map<string, string>();

  getEmployees(organizationId?: string | null): Observable<EmployeeResponseDto[]> {
    const options = organizationId
      ? { params: { organizationId } }
      : {};

    return this.http
      .get<EmployeeResponseDto[]>(this.orgEmployeesUrl, options)
      .pipe(map((employees) => (employees ?? []).map((employee) => this.normalize(employee))));
  }

  getEmployeeById(id: string): Observable<EmployeeResponseDto> {
    return this.http
      .get<EmployeeResponseDto>(`${this.orgEmployeesUrl}/${id}`)
      .pipe(map((employee) => this.normalize(employee)));
  }

  createEmployee(request: CreateEmployeeDto): Observable<EmployeeResponseDto> {
    const formData = new FormData();
    formData.append('firstName', request.firstName);
    formData.append('lastName', request.lastName);
    formData.append('phoneNumber', request.phoneNumber);
    formData.append('personnelCode', request.personnelCode);
    formData.append('nationalCode', request.nationalCode);
    formData.append('birthDate', request.birthDate);
    formData.append('hireDate', request.hireDate);
    if (request.gender) formData.append('gender', request.gender);
    formData.append('organizationId', request.organizationId);

    if (request.profileImage) {
      formData.append('profileImage', request.profileImage);
    }

    return this.http
      .post<EmployeeResponseDto>(this.orgEmployeesUrl, formData)
      .pipe(map((employee) => this.normalize(employee)));
  }

  updateEmployee(id: string, request: UpdateEmployeeDto): Observable<EmployeeResponseDto> {
    const formData = new FormData();
    formData.append('organizationId', request.organizationId);
    formData.append('personnelCode', request.personnelCode);
    formData.append('nationalCode', request.nationalCode);
    formData.append('birthDate', request.birthDate);
    if (request.gender) formData.append('gender', request.gender);
    formData.append('hireDate', request.hireDate);
    formData.append('isActive', String(request.isActive));

    if (request.removeProfileImage !== undefined) {
      formData.append('removeProfileImage', String(request.removeProfileImage));
    }

    if (request.profileImage) {
      formData.append('profileImage', request.profileImage);
    }

    return this.http
      .put<EmployeeResponseDto>(`${this.orgEmployeesUrl}/${id}`, formData)
      .pipe(
        tap(() => this.invalidateProfileImage(id)),
        map((employee) => this.normalize(employee))
      );
  }

  deleteEmployee(id: string): Observable<void> {
    return this.http.delete<void>(`${this.orgEmployeesUrl}/${id}`).pipe(
      tap(() => this.invalidateProfileImage(id))
    );
  }

  activateEmployee(id: string): Observable<EmployeeResponseDto> {
    return this.http
      .post<EmployeeResponseDto>(`${this.orgEmployeesUrl}/${id}/activate`, {})
      .pipe(map((employee) => this.normalize(employee)));
  }

  deactivateEmployee(id: string): Observable<EmployeeResponseDto> {
    return this.http
      .post<EmployeeResponseDto>(`${this.orgEmployeesUrl}/${id}/deactivate`, {})
      .pipe(map((employee) => this.normalize(employee)));
  }

  /**
   * Loads a profile image as an authenticated blob so the request carries the
   * bearer token, unlike a plain <img src>. Returns null when unavailable.
   */
  getProfileImageUrl(id: string): Observable<string | null> {
    const cached = this.profileImageUrls.get(id);
    if (cached) {
      return of(cached);
    }

    return this.http
      .get(`${this.orgEmployeesUrl}/${id}/profile-image`, { responseType: 'blob' })
      .pipe(
        map((blob) => {
          if (!blob || blob.size === 0) {
            return null;
          }
          const url = URL.createObjectURL(blob);
          this.profileImageUrls.set(id, url);
          return url;
        }),
        catchError(() => of(null)),
        shareReplay({ bufferSize: 1, refCount: true })
      );
  }

  private 	invalidateProfileImage(id: string): void {
    const cached = this.profileImageUrls.get(id);
    if (cached) {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(cached);
      }
      this.profileImageUrls.delete(id);
    }
  }

  private normalize(employee: EmployeeResponseDto): EmployeeResponseDto {
    return {
      ...employee,
      profileImageUrl: employee.profileImageUrl
        ? this.toAbsoluteUrl(employee.profileImageUrl)
        : null,
    };
  }

  private toAbsoluteUrl(url: string): string {
    if (/^https?:\/\//i.test(url) || url.startsWith('blob:')) {
      return url;
    }
    return `${environment.apiUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  }
}
