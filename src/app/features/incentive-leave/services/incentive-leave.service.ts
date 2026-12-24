import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '../../../../environments/environment';
import {
  CreateIncentiveLeaveEntitlementRequest,
  UpdateIncentiveLeaveEntitlementRequest,
  CreateIncentiveLeaveUsageRequest,
  IncentiveLeaveEntitlement,
  IncentiveLeaveUsage,
  IncentiveLeaveBalanceResponse,
} from '../models/incentive-leave.model';

@Injectable({
  providedIn: 'root',
})
export class IncentiveLeaveService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/requests/incentive-leave`;

  // ---------- Entitlements ----------

  createEntitlement(request: CreateIncentiveLeaveEntitlementRequest): Observable<IncentiveLeaveEntitlement> {
    return this.http.post<IncentiveLeaveEntitlement>(`${this.baseUrl}/entitlements`, request);
  }

  // Alias
  createIncentiveLeaveEntitlement(request: CreateIncentiveLeaveEntitlementRequest): Observable<IncentiveLeaveEntitlement> {
    return this.createEntitlement(request);
  }

  getEntitlements(
    paramsOrEmployeeId?: string | { employeeId?: string; organizationId?: string },
    organizationId?: string
  ): Observable<IncentiveLeaveEntitlement[]> {
    let employeeId: string | undefined;
    let orgId: string | undefined;
    if (typeof paramsOrEmployeeId === 'string') {
      employeeId = paramsOrEmployeeId;
      orgId = organizationId;
    } else if (paramsOrEmployeeId) {
      employeeId = paramsOrEmployeeId.employeeId;
      orgId = paramsOrEmployeeId.organizationId;
    }

    let params = new HttpParams();
    if (employeeId) params = params.set('employeeId', employeeId);
    if (orgId) params = params.set('organizationId', orgId);

    return this.http.get<any>(`${this.baseUrl}/entitlements`, params.keys().length ? { params } : {}).pipe(
      map((res) => this.normalizeList<IncentiveLeaveEntitlement>(res))
    );
  }

  getEntitlementsByEmployee(employeeId: string, organizationId?: string): Observable<IncentiveLeaveEntitlement[]> {
    return this.getEntitlements(employeeId, organizationId);
  }

  getEntitlement(id: string): Observable<IncentiveLeaveEntitlement> {
    return this.http.get<IncentiveLeaveEntitlement>(`${this.baseUrl}/entitlements/${id}`);
  }

  getEntitlementById(id: string): Observable<IncentiveLeaveEntitlement> {
    return this.getEntitlement(id);
  }

  getEntitlementDetails(id: string): Observable<IncentiveLeaveEntitlement> {
    return this.getEntitlement(id);
  }

  updateEntitlement(id: string, request: UpdateIncentiveLeaveEntitlementRequest): Observable<IncentiveLeaveEntitlement> {
    return this.http.put<IncentiveLeaveEntitlement>(`${this.baseUrl}/entitlements/${id}`, request);
  }

  update(id: string, request: UpdateIncentiveLeaveEntitlementRequest): Observable<IncentiveLeaveEntitlement> {
    return this.updateEntitlement(id, request);
  }

  deactivateEntitlement(id: string, reasonOrBody: string | { reason: string }): Observable<IncentiveLeaveEntitlement | void> {
    const body = typeof reasonOrBody === 'string' ? { reason: reasonOrBody } : reasonOrBody;
    return this.http.patch<any>(`${this.baseUrl}/entitlements/${id}/deactivate`, body);
  }

  deactivate(id: string, reason: string): Observable<any> {
    return this.deactivateEntitlement(id, reason);
  }

  getEntitlementBalance(id: string): Observable<IncentiveLeaveBalanceResponse> {
    return this.http.get<IncentiveLeaveBalanceResponse>(`${this.baseUrl}/entitlements/${id}/balance`);
  }

  getBalance(id: string): Observable<IncentiveLeaveBalanceResponse> {
    return this.getEntitlementBalance(id);
  }

  getBalanceByEntitlementId(id: string): Observable<IncentiveLeaveBalanceResponse> {
    return this.getEntitlementBalance(id);
  }

  // ---------- Usages ----------

  createUsage(request: CreateIncentiveLeaveUsageRequest): Observable<IncentiveLeaveUsage> {
    return this.http.post<IncentiveLeaveUsage>(`${this.baseUrl}/usages`, request);
  }

  createIncentiveLeaveUsage(request: CreateIncentiveLeaveUsageRequest): Observable<IncentiveLeaveUsage> {
    return this.createUsage(request);
  }

  getUsages(
    paramsOrFilters?:
      | string
      | { employeeId?: string; entitlementId?: string; organizationId?: string }
  ): Observable<IncentiveLeaveUsage[]> {
    let employeeId: string | undefined;
    let entitlementId: string | undefined;
    let orgId: string | undefined;

    if (typeof paramsOrFilters === 'string') {
      // allow passing entitlementId as first string? ambiguous; treat as employeeId for compatibility
      employeeId = paramsOrFilters;
    } else if (paramsOrFilters) {
      employeeId = paramsOrFilters.employeeId;
      entitlementId = paramsOrFilters.entitlementId;
      orgId = paramsOrFilters.organizationId;
    }

    let params = new HttpParams();
    if (employeeId) params = params.set('employeeId', employeeId);
    if (entitlementId) params = params.set('entitlementId', entitlementId);
    if (orgId) params = params.set('organizationId', orgId);

    return this.http.get<any>(`${this.baseUrl}/usages`, params.keys().length ? { params } : {}).pipe(
      map((res) => this.normalizeList<IncentiveLeaveUsage>(res))
    );
  }

  getUsagesByEmployee(employeeId: string, entitlementId?: string, organizationId?: string): Observable<IncentiveLeaveUsage[]> {
    return this.getUsages({ employeeId, entitlementId, organizationId });
  }

  getUsagesByEntitlement(entitlementId: string, employeeId?: string, organizationId?: string): Observable<IncentiveLeaveUsage[]> {
    return this.getUsages({ employeeId, entitlementId, organizationId });
  }

  approveUsage(id: string): Observable<IncentiveLeaveUsage> {
    return this.http.post<IncentiveLeaveUsage>(`${this.baseUrl}/usages/${id}/approve`, {});
  }

  approve(id: string): Observable<IncentiveLeaveUsage> {
    return this.approveUsage(id);
  }

  rejectUsage(id: string, reason: string): Observable<IncentiveLeaveUsage> {
    return this.http.post<IncentiveLeaveUsage>(`${this.baseUrl}/usages/${id}/reject`, { reason });
  }

  reject(id: string, reason: string): Observable<IncentiveLeaveUsage> {
    return this.rejectUsage(id, reason);
  }

  cancelUsage(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/usages/${id}`);
  }

  cancel(id: string): Observable<void> {
    return this.cancelUsage(id);
  }

  deleteUsage(id: string): Observable<void> {
    return this.cancelUsage(id);
  }

  private normalizeList<T>(res: any): T[] {
    if (Array.isArray(res)) return res as T[];
    if (res && Array.isArray(res.items)) return res.items as T[];
    if (res && Array.isArray(res.data)) return res.data as T[];
    if (res && Array.isArray(res.value)) return res.value as T[];
    if (res && Array.isArray(res.results)) return res.results as T[];
    return [];
  }
}
