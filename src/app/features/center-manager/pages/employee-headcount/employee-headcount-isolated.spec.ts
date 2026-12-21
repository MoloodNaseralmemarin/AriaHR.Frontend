import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { EmployeeHeadcountComponent } from './employee-headcount.component';
import { ReportService } from '../../services/report.service';
import { AuthService } from '../../../../core/auth/auth.service';

describe('EmployeeHeadcountComponent (Isolated)', () => {
  const mockReportService = {
    getEmployeeHeadcount: vi.fn(),
  };
  const mockAuthService = {
    userDetails: vi.fn().mockReturnValue({ organizationId: 'org-1' }),
  };

  function createComponent() {
    const injector = Injector.create({
      providers: [
        { provide: ReportService, useValue: mockReportService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    });
    return runInInjectionContext(injector, () => new EmployeeHeadcountComponent());
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads headcount with organizationId and maps response', () => {
    mockReportService.getEmployeeHeadcount.mockReturnValue(
      of({ data: { organizationId: 'org-1', activeCount: 2, inactiveCount: 1, totalCount: 3 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.ngOnInit();
    expect(mockReportService.getEmployeeHeadcount).toHaveBeenCalledWith('org-1');
    expect(comp.report()?.totalCount).toBe(3);
    expect(comp.isLoading()).toBe(false);
    expect(comp.errorMessage()).toBeNull();
  });

  it('handles API error and allows retry', () => {
    mockReportService.getEmployeeHeadcount.mockReturnValue(throwError(() => new Error('boom')));
    const comp = createComponent();
    comp.load();
    expect(comp.report()).toBeNull();
    expect(comp.errorMessage()).toBeTruthy();
    mockReportService.getEmployeeHeadcount.mockReturnValue(
      of({ data: { organizationId: 'org-1', activeCount: 1, inactiveCount: 0, totalCount: 1 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    comp.onRetry();
    expect(comp.report()?.totalCount).toBe(1);
  });

  it('works for SystemAdmin without organizationId', () => {
    mockAuthService.userDetails.mockReturnValue({});
    mockReportService.getEmployeeHeadcount.mockReturnValue(
      of({ data: { organizationId: null, activeCount: 5, inactiveCount: 2, totalCount: 7 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.load();
    expect(mockReportService.getEmployeeHeadcount).toHaveBeenCalledWith(undefined);
    expect(comp.report()?.totalCount).toBe(7);
  });
});
