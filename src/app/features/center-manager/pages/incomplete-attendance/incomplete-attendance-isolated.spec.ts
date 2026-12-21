import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext, DestroyRef } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';

import { IncompleteAttendanceComponent } from './incomplete-attendance.component';
import { ReportService } from '../../services/report.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { EmployeeService } from '../../../employees/services/employee.service';
import { WorkLocationService } from '../../services/work-location.service';

describe('IncompleteAttendanceComponent (Isolated)', () => {
  const mockReportService = { getIncompleteAttendance: vi.fn() };
  const mockAuthService = { userDetails: vi.fn().mockReturnValue({ organizationId: 'org-1' }) };
  const mockPersianDateService = { toJalaliString: vi.fn().mockReturnValue('1405/02/15') };
  const mockEmployeeService = { getEmployees: vi.fn().mockReturnValue(of([])) };
  const mockWorkLocationService = { getWorkLocations: vi.fn().mockReturnValue(of([])) };
  const mockDestroyRef = { onDestroy: vi.fn() };

  function createComponent() {
    const injector = Injector.create({
      providers: [
        { provide: FormBuilder, useValue: new FormBuilder() },
        { provide: NonNullableFormBuilder, useValue: new FormBuilder().nonNullable },
        { provide: ReportService, useValue: mockReportService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: PersianDateService, useValue: mockPersianDateService },
        { provide: EmployeeService, useValue: mockEmployeeService },
        { provide: WorkLocationService, useValue: mockWorkLocationService },
        { provide: DestroyRef, useValue: mockDestroyRef },
      ],
    });
    return runInInjectionContext(injector, () => new IncompleteAttendanceComponent());
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthService.userDetails.mockReturnValue({ organizationId: 'org-1' });
    mockEmployeeService.getEmployees.mockReturnValue(of([]));
    mockWorkLocationService.getWorkLocations.mockReturnValue(of([]));
    mockPersianDateService.toJalaliString.mockReturnValue('1405/02/15');
  });

  it('loads attendance with organization and date params', () => {
    mockReportService.getIncompleteAttendance.mockReturnValue(
      of({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.ngOnInit();
    expect(mockReportService.getIncompleteAttendance).toHaveBeenCalled();
    const query = mockReportService.getIncompleteAttendance.mock.calls[0][0];
    expect(query.organizationId).toBe('org-1');
    expect(query.startDate).toBeTruthy();
    expect(query.endDate).toBeTruthy();
    expect(comp.isLoading()).toBe(false);
  });

  it('handles empty and error states', () => {
    mockReportService.getIncompleteAttendance.mockReturnValue(
      of({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.loadAttendance();
    expect(comp.records().length).toBe(0);

    mockReportService.getIncompleteAttendance.mockReturnValue(throwError(() => new Error('fail')));
    comp.loadAttendance();
    expect(comp.errorMessage()).toBeTruthy();
    expect(comp.records().length).toBe(0);
  });

  it('paginates', () => {
    mockReportService.getIncompleteAttendance.mockReturnValue(
      of({ data: { items: [], page: 2, pageSize: 20, totalCount: 40, totalPages: 2 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.pageNumber.set(2);
    comp.loadAttendance();
    const query = mockReportService.getIncompleteAttendance.mock.calls[0][0];
    expect(query.page).toBe(2);
  });

  it('filters by employee id', () => {
    mockReportService.getIncompleteAttendance.mockReturnValue(
      of({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.selectedEmployeeId.set('emp-1');
    comp.loadAttendance();
    const query = mockReportService.getIncompleteAttendance.mock.calls[0][0];
    expect(query.employeeId).toBe('emp-1');
  });

  it('loads employees and work locations for SystemAdmin without organizationId', () => {
    mockAuthService.userDetails.mockReturnValue({});
    mockEmployeeService.getEmployees.mockReturnValue(of([{ id: 'e1', firstName: 'Ali', lastName: 'Ahmadi' }]));
    mockWorkLocationService.getWorkLocations.mockReturnValue(of([{ id: 'w1', name: 'Loc' }]));
    mockReportService.getIncompleteAttendance.mockReturnValue(
      of({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '', timeZone: 'Asia/Tehran' })
    );
    const comp = createComponent();
    comp.ngOnInit();
    expect(mockEmployeeService.getEmployees).toHaveBeenCalledWith(undefined);
    expect(mockWorkLocationService.getWorkLocations).toHaveBeenCalledWith(undefined);
    expect(comp.employees().length).toBe(1);
    expect(comp.workLocationNames().get('w1')).toBe('Loc');
  });
});
