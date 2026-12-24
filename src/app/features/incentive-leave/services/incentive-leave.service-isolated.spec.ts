import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';

import { IncentiveLeaveService } from './incentive-leave.service';
import { environment } from '../../../../environments/environment';

describe('IncentiveLeaveService (Isolated)', () => {
  const mockHttp = { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() };
  const base = `${environment.apiUrl}/api/requests/incentive-leave`;

  function create() {
    const injector = Injector.create([{ provide: HttpClient, useValue: mockHttp }]);
    return runInInjectionContext(injector, () => new IncentiveLeaveService());
  }

  beforeEach(() => vi.clearAllMocks());

  it('createEntitlement POSTs to /entitlements', () => {
    mockHttp.post.mockReturnValue(of({ id: 'e1' }));
    const svc = create();
    const req = { employeeId: 'emp', period: 2 as const, unit: 1 as const, allocatedAmount: 8, effectiveStartDate: '2026-01-01' };
    svc.createEntitlement(req as any).subscribe();
    expect(mockHttp.post).toHaveBeenCalledWith(`${base}/entitlements`, req);
  });

  it('getEntitlements GETs with query params', () => {
    mockHttp.get.mockReturnValue(of([]));
    const svc = create();
    svc.getEntitlements('emp1', 'org1').subscribe();
    expect(mockHttp.get).toHaveBeenCalledWith(`${base}/entitlements`, { params: expect.any(Object) });
  });

  it('getEntitlement GETs by id', () => {
    mockHttp.get.mockReturnValue(of({ id: 'e1' }));
    const svc = create();
    svc.getEntitlement('e1').subscribe();
    expect(mockHttp.get).toHaveBeenCalledWith(`${base}/entitlements/e1`);
  });

  it('updateEntitlement PUTs', () => {
    mockHttp.put.mockReturnValue(of({ id: 'e1' }));
    const svc = create();
    svc.updateEntitlement('e1', { allocatedAmount: 10 } as any).subscribe();
    expect(mockHttp.put).toHaveBeenCalledWith(`${base}/entitlements/e1`, { allocatedAmount: 10 });
  });

  it('deactivateEntitlement PATCHes with reason', () => {
    mockHttp.patch.mockReturnValue(of({}));
    const svc = create();
    svc.deactivateEntitlement('e1', 'done').subscribe();
    expect(mockHttp.patch).toHaveBeenCalledWith(`${base}/entitlements/e1/deactivate`, { reason: 'done' });
  });

  it('getBalance GETs balance', () => {
    mockHttp.get.mockReturnValue(of({ entitlementId: 'e1' }));
    const svc = create();
    svc.getEntitlementBalance('e1').subscribe();
    expect(mockHttp.get).toHaveBeenCalledWith(`${base}/entitlements/e1/balance`);
  });

  it('createUsage POSTs to /usages', () => {
    mockHttp.post.mockReturnValue(of({ id: 'u1' }));
    const svc = create();
    const req = { entitlementId: 'e1', usageType: 1 as const, amount: 2, date: '2026-01-02', idempotencyKey: 'k1' };
    svc.createUsage(req as any).subscribe();
    expect(mockHttp.post).toHaveBeenCalledWith(`${base}/usages`, req);
  });

  it('getUsages GETs with params', () => {
    mockHttp.get.mockReturnValue(of([]));
    const svc = create();
    svc.getUsages({ employeeId: 'emp1', entitlementId: 'e1' }).subscribe();
    expect(mockHttp.get).toHaveBeenCalledWith(`${base}/usages`, { params: expect.any(Object) });
  });

  it('approveUsage POSTs approve', () => {
    mockHttp.post.mockReturnValue(of({ id: 'u1' }));
    const svc = create();
    svc.approveUsage('u1').subscribe();
    expect(mockHttp.post).toHaveBeenCalledWith(`${base}/usages/u1/approve`, {});
  });

  it('rejectUsage POSTs reject with reason', () => {
    mockHttp.post.mockReturnValue(of({ id: 'u1' }));
    const svc = create();
    svc.rejectUsage('u1', 'no').subscribe();
    expect(mockHttp.post).toHaveBeenCalledWith(`${base}/usages/u1/reject`, { reason: 'no' });
  });

  it('cancelUsage DELETEs', () => {
    mockHttp.delete.mockReturnValue(of(void 0));
    const svc = create();
    svc.cancelUsage('u1').subscribe();
    expect(mockHttp.delete).toHaveBeenCalledWith(`${base}/usages/u1`);
  });
});
