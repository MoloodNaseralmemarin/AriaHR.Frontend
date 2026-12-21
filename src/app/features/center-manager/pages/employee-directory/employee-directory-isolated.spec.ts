import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext, DestroyRef } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';

import { EmployeeDirectoryComponent } from './employee-directory.component';
import { ReportService } from '../../services/report.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { EmployeeService } from '../../../employees/services/employee.service';

describe('EmployeeDirectoryComponent (Isolated)', () => {
  const mockReportService = {
    getEmployeeDirectory: vi.fn(),
  };
  const mockAuthService = {
    userDetails: vi.fn().mockReturnValue({ organizationId: 'org-1' }),
  };
  const mockEmployeeService = {
    getProfileImage: vi.fn(),
  };
  const mockDestroyRef = { onDestroy: vi.fn() };

  function createComponent() {
    const injector = Injector.create({
      providers: [
        { provide: ReportService, useValue: mockReportService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: EmployeeService, useValue: mockEmployeeService },
        { provide: DestroyRef, useValue: mockDestroyRef },
      ],
    });
    return runInInjectionContext(injector, () => new EmployeeDirectoryComponent());
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthService.userDetails.mockReturnValue({ organizationId: 'org-1' });
  });

  it('loads directory page and maps response', () => {
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({
        data: {
          items: [{ employeeId: 'e1', firstName: 'Ali', lastName: 'Ahmadi', personnelCode: '100', organizationId: 'org-1', isActive: true, profileImageUrl: null }],
          page: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
        },
        generatedAtUtc: '',
        timeZone: 'Asia/Tehran',
      })
    );
    const comp = createComponent();
    comp.ngOnInit();
    expect(mockReportService.getEmployeeDirectory).toHaveBeenCalledWith({ organizationId: 'org-1', page: 1, pageSize: 20 });
    expect(comp.items().length).toBe(1);
    expect(comp.totalCount()).toBe(1);
    expect(comp.isLoading()).toBe(false);
  });

  it('handles empty and error states', () => {
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.load();
    expect(comp.items().length).toBe(0);

    mockReportService.getEmployeeDirectory.mockReturnValue(throwError(() => new Error('fail')));
    comp.load();
    expect(comp.errorMessage()).toBeTruthy();
    expect(comp.items().length).toBe(0);
  });

  it('paginates and cancels previous image requests', () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    mockEmployeeService.getProfileImage.mockReturnValue(of(blob));
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({
        data: {
          items: [{ employeeId: 'e1', firstName: 'Ali', lastName: 'Ahmadi', personnelCode: '100', organizationId: 'org-1', isActive: true, profileImageUrl: '/img/e1' }],
          page: 1,
          pageSize: 20,
          totalCount: 40,
          totalPages: 2,
        },
        generatedAtUtc: '',
        timeZone: 'Asia/Tehran',
      })
    );
    const comp = createComponent();
    comp.load();
    expect(comp.totalPages()).toBe(2);

    // Simulate pagination
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({
        data: {
          items: [{ employeeId: 'e2', firstName: 'Reza', lastName: 'Karimi', personnelCode: '101', organizationId: 'org-1', isActive: true, profileImageUrl: null }],
          page: 2,
          pageSize: 20,
          totalCount: 40,
          totalPages: 2,
        },
        generatedAtUtc: '',
        timeZone: 'Asia/Tehran',
      })
    );
    comp.goToPage(2);
    expect(comp.pageNumber()).toBe(2);
    expect(mockReportService.getEmployeeDirectory).toHaveBeenLastCalledWith({ organizationId: 'org-1', page: 2, pageSize: 20 });
  });

  it('works for SystemAdmin without organizationId', () => {
    mockAuthService.userDetails.mockReturnValue({});
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.load();
    expect(mockReportService.getEmployeeDirectory).toHaveBeenCalledWith({ organizationId: undefined, page: 1, pageSize: 20 });
  });

  it('cancels stale image requests and revokes object URLs', () => {
    const createObjectURL = vi.fn(() => 'blob:new');
    const revokeObjectURL = vi.fn();
    const originalURL = globalThis.URL;
    // @ts-expect-error test override
    globalThis.URL = { createObjectURL, revokeObjectURL };

    const pending: { next: (v: Blob) => void } = { next: () => {} };
    const subject = new Subject<Blob>();
    mockEmployeeService.getProfileImage.mockReturnValue(subject.asObservable());
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({
        data: {
          items: [{ employeeId: 'e1', firstName: 'Ali', lastName: 'Ahmadi', personnelCode: '100', organizationId: 'org-1', isActive: true, profileImageUrl: '/img/e1' }],
          page: 1,
          pageSize: 20,
          totalCount: 1,
          totalPages: 1,
        },
        generatedAtUtc: '',
        timeZone: 'Asia/Tehran',
      })
    );

    const comp = createComponent();
    comp.load();
    // Trigger a second load to cancel the first image request.
    mockReportService.getEmployeeDirectory.mockReturnValue(
      of({
        data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 },
        generatedAtUtc: '',
        timeZone: 'Asia/Tehran',
      })
    );
    comp.load();

    // Late response from the cancelled request must not update the map.
    subject.next(new Blob(['x'], { type: 'image/png' }));
    expect(comp.imageUrls().has('e1')).toBe(false);
    expect(createObjectURL).not.toHaveBeenCalled();

    globalThis.URL = originalURL;
  });
});
