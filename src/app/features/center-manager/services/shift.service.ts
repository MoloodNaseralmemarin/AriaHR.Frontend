import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ShiftDto } from '../models/shift.dto';
import { CreateShiftDto } from '../models/create-shift.dto';
import { UpdateShiftDto } from '../models/update-shift.dto';

/**
 * Feature API service for Center Manager shift operations.
 *
 * Strictly follows ARIAHR_ANGULAR_API_STANDARD.md: components must never call
 * HttpClient directly — this service is the single authoritative entry point.
 *
 * Every method accepts an optional `HttpContext` so screens that render errors
 * inline can pass `SILENT_API_ERROR` and avoid showing the same failure twice.
 */
@Injectable({
  providedIn: 'root',
})
export class ShiftService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/scheduling/shifts`;

  /** Retrieves the active shift definitions of the authenticated organization. */
  getShifts(context?: HttpContext): Observable<ShiftDto[]> {
    return context
      ? this.http.get<ShiftDto[]>(this.apiUrl, { context })
      : this.http.get<ShiftDto[]>(this.apiUrl);
  }

  /** Retrieves a specific shift definition by ID. */
  getShiftById(id: string, context?: HttpContext): Observable<ShiftDto> {
    const url = `${this.apiUrl}/${id}`;
    return context
      ? this.http.get<ShiftDto>(url, { context })
      : this.http.get<ShiftDto>(url);
  }

  /** Creates a new shift definition. */
  createShift(request: CreateShiftDto, context?: HttpContext): Observable<ShiftDto> {
    return context
      ? this.http.post<ShiftDto>(this.apiUrl, request, { context })
      : this.http.post<ShiftDto>(this.apiUrl, request);
  }

  /** Updates an existing shift definition. */
  updateShift(
    id: string,
    request: UpdateShiftDto,
    context?: HttpContext
  ): Observable<ShiftDto> {
    const url = `${this.apiUrl}/${id}`;
    return context
      ? this.http.put<ShiftDto>(url, request, { context })
      : this.http.put<ShiftDto>(url, request);
  }

  /** Activates a shift definition. */
  activateShift(id: string, context?: HttpContext): Observable<ShiftDto> {
    const url = `${this.apiUrl}/${id}/activate`;
    return context
      ? this.http.patch<ShiftDto>(url, null, { context })
      : this.http.patch<ShiftDto>(url, null);
  }

  /**
   * Soft-deletes a shift definition (`DELETE /api/scheduling/shifts/{id}`).
   * The backend returns HTTP 409 when the shift is referenced by assignments.
   */
  deleteShift(id: string, context?: HttpContext): Observable<void> {
    const url = `${this.apiUrl}/${id}`;
    return context
      ? this.http.delete<void>(url, { context })
      : this.http.delete<void>(url);
  }

  /**
   * Deactivates a shift definition. The backend requires a non-blank reason
   * with at least 3 characters and returns the updated `ShiftDto`.
   */
  deactivateShift(
    id: string,
    reason: string,
    context?: HttpContext
  ): Observable<ShiftDto> {
    const url = `${this.apiUrl}/${id}/deactivate`;
    const body = { reason };
    return context
      ? this.http.patch<ShiftDto>(url, body, { context })
      : this.http.patch<ShiftDto>(url, body);
  }
}
