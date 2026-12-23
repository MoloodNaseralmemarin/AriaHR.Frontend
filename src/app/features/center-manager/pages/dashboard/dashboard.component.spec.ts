import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext, signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';

import { DashboardComponent } from './dashboard.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthUserDto, CurrentUserDto } from '../../../../core/auth/auth.models';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { CenterManagerDashboardService } from '../../services/center-manager-dashboard.service';
import { CenterManagerDashboardDto } from '../../models/center-manager-dashboard.dto';
import { ShiftService } from '../../services/shift.service';
import { EmployeeService } from '../../../employees/services/employee.service';
import { AttendanceService } from '../../../employee/services/attendance.service';
import { LeaveRequestService } from '../../../employee/services/leave-request.service';
import { NotificationService as NotificationsApiService } from '../../../notifications/services/notification.service';
import { toApiDate } from '../../../../shared/utils/attendance-status.util';

describe('Center Manager DashboardComponent', () => {
  const sampleUser: CurrentUserDto = {
    id: '12345678-1234-1234-1234-1234567890ab',
    firstName: 'محمد',
    lastName: 'رضایی',
    phoneNumber: '09123456789',
    roles: ['CenterManager'],
    organizationId: '87654321-4321-4321-4321-ba0987654321',
    organizationName: 'مرکز تخصصی پارس',
  };

  const sampleMetrics: CenterManagerDashboardDto = {
    activeEmployeesCount: 10,
    presentTodayCount: 8,
    absentTodayCount: 1,
    approvedLeaveTodayCount: 1,
    lateArrivalsTodayCount: 0,
    pendingLeaveRequestsCount: 2,
    pendingAttendanceCorrectionRequestsCount: 0,
    unapprovedShiftsCount: 0,
  };

  const sampleEmployee = {
    id: 'emp-1',
    userId: 'usr-1',
    organizationId: 'org-1',
    firstName: 'سارا',
    lastName: 'احمدی',
    phoneNumber: '09120000000',
    personnelCode: '1001',
    nationalCode: '0012345678',
    birthDate: '1990-01-01',
    hireDate: '2020-01-01',
    isActive: true,
  };

  let userDetailsSignal: ReturnType<typeof signal<CurrentUserDto | null>>;
  let currentUserSignal: ReturnType<typeof signal<AuthUserDto | null>>;
  let mockAuthService: any;
  let mockPersianDateService: any;
  let mockDashboardService: any;
  let mockShiftService: any;
  let mockEmployeeService: any;
  let mockAttendanceService: any;
  let mockLeaveService: any;
  let mockNotificationsService: any;
  let injector: Injector;
  const todayIso = toApiDate(new Date());

  beforeEach(() => {
    userDetailsSignal = signal<CurrentUserDto | null>(sampleUser);
    currentUserSignal = signal<AuthUserDto | null>(null);

    mockAuthService = {
      userDetails: userDetailsSignal,
      currentUser: currentUserSignal,
      getCurrentUser: vi.fn().mockReturnValue(of(sampleUser)),
    };

    mockPersianDateService = {
      getTodayFormatted: vi.fn().mockReturnValue('یکشنبه ۴ آبان ۱۴۰۴'),
      getRelativeTime: vi.fn().mockReturnValue('۲ ساعت پیش'),
    };

    mockDashboardService = {
      getDashboardMetrics: vi.fn().mockReturnValue(of(sampleMetrics)),
    };

    mockShiftService = {
      getShifts: vi.fn().mockReturnValue(
        of([
          { id: 's2', name: 'شیفت عصر', startTime: '16:00', endTime: '22:00', isActive: true },
          { id: 's1', name: 'شیفت صبح', startTime: '08:00', endTime: '16:00', isActive: true },
        ])
      ),
    };

    mockEmployeeService = {
      getEmployees: vi.fn().mockReturnValue(of([sampleEmployee])),
    };

    mockAttendanceService = {
      getPendingCorrectionRequests: vi.fn().mockReturnValue(of([])),
      getOrganizationAttendance: vi.fn().mockReturnValue(
        of([
          {
            id: 'att-1',
            organizationId: 'org-1',
            employeeId: 'emp-1',
            checkInTime: `${todayIso}T08:15:00`,
            method: 'Qr',
            status: 'Present',
            isWithinGeofence: true,
            createdAtUtc: `${todayIso}T08:15:00`,
          },
        ])
      ),
    };

    mockLeaveService = {
      getAllLeaveRequests: vi.fn().mockReturnValue(of([])),
    };

    mockNotificationsService = {
      getInbox: vi.fn().mockReturnValue(
        of([
          { id: 'n1', title: 'پیام جدید', content: '', createdAt: '2026-05-05T09:00:00Z', isRead: false },
          { id: 'n2', title: 'پیام قدیمی', content: '', createdAt: '2026-05-04T09:00:00Z', isRead: true },
        ])
      ),
    };

    injector = Injector.create({
      providers: [
        { provide: DestroyRef, useValue: { onDestroy: () => () => undefined } },
        { provide: AuthService, useValue: mockAuthService },
        { provide: PersianDateService, useValue: mockPersianDateService },
        { provide: CenterManagerDashboardService, useValue: mockDashboardService },
        { provide: ShiftService, useValue: mockShiftService },
        { provide: EmployeeService, useValue: mockEmployeeService },
        { provide: AttendanceService, useValue: mockAttendanceService },
        { provide: LeaveRequestService, useValue: mockLeaveService },
        { provide: NotificationsApiService, useValue: mockNotificationsService },
      ],
    });
  });

  function createComponent(): DashboardComponent {
    return runInInjectionContext(injector, () => new DashboardComponent());
  }

  it('loads every dashboard section from its real API service', () => {
    const component = createComponent();
    component.ngOnInit();

    expect(mockDashboardService.getDashboardMetrics).toHaveBeenCalledTimes(1);
    expect(mockShiftService.getShifts).toHaveBeenCalledTimes(1);
    expect(mockEmployeeService.getEmployees).toHaveBeenCalledTimes(1);
    expect(mockAttendanceService.getOrganizationAttendance).toHaveBeenCalledTimes(1);
    expect(mockLeaveService.getAllLeaveRequests).toHaveBeenCalledTimes(1);
    expect(mockNotificationsService.getInbox).toHaveBeenCalledTimes(1);

    expect(component.metrics()).toEqual(sampleMetrics);
    expect(component.metricsLoading()).toBe(false);
    expect(component.todayShifts().map((shift) => shift.id)).toEqual(['s1', 's2']);
    expect(component.employeeRows()[0].status).toBe('present');
    expect(component.employeeRows()[0].checkInTime).toBe('08:15');
  });

  it('requests today attendance for the manager organization only', () => {
    const component = createComponent();
    component.ngOnInit();

    const query = mockAttendanceService.getOrganizationAttendance.mock.calls[0][0];
    expect(query.organizationId).toBe(sampleUser.organizationId);
    expect(query.startDate).toBe(query.endDate);
  });

  it('shows at most three recent notifications and counts unread inbox items', () => {
    const component = createComponent();
    component.ngOnInit();

    expect(component.notifications().length).toBe(2);
    expect(component.notifications()[0].id).toBe('n1');
    expect(component.unreadNotificationsCount()).toBe(1);
  });

  it('limits the employee preview but keeps the real active total', () => {
    mockEmployeeService.getEmployees.mockReturnValue(
      of(
        Array.from({ length: 8 }, (_, index) => ({
          ...sampleEmployee,
          id: `emp-${index}`,
          userId: `usr-${index}`,
          firstName: `کارمند${index}`,
        }))
      )
    );
    mockAttendanceService.getOrganizationAttendance.mockReturnValue(of([]));

    const component = createComponent();
    component.ngOnInit();

    expect(component.employeeRows().length).toBe(8);
    expect(component.previewEmployeeRows().length).toBe(5);
    expect(component.hasMoreEmployees()).toBe(true);
  });

  it('keeps other sections alive when the metrics API fails', () => {
    mockDashboardService.getDashboardMetrics.mockReturnValue(
      throwError(() => new Error('API Error'))
    );

    const component = createComponent();
    component.ngOnInit();

    expect(component.metrics()).toBeNull();
    expect(component.metricsError()).not.toBeNull();
    expect(component.metricsLoading()).toBe(false);
    expect(component.todayShifts().length).toBe(2);
    expect(component.employeeRows().length).toBe(1);
  });

  it('retries dashboard metrics after a failure', () => {
    mockDashboardService.getDashboardMetrics
      .mockReturnValueOnce(throwError(() => new Error('First failure')))
      .mockReturnValueOnce(of(sampleMetrics));

    const component = createComponent();
    component.ngOnInit();
    expect(component.metricsError()).not.toBeNull();

    component.loadDashboardMetrics();
    expect(component.metricsError()).toBeNull();
    expect(component.metrics()).toEqual(sampleMetrics);
  });

  it('shows an error instead of data when employees or attendance fail', () => {
    mockEmployeeService.getEmployees.mockReturnValue(throwError(() => new Error('offline')));

    const component = createComponent();
    component.ngOnInit();

    expect(component.employeeRows()).toEqual([]);
    expect(component.employeesError()).not.toBeNull();
    expect(component.employeesLoading()).toBe(false);
  });

  it('shows an empty notification state without fabricating messages', () => {
    mockNotificationsService.getInbox.mockReturnValue(of([]));

    const component = createComponent();
    component.ngOnInit();

    expect(component.notifications()).toEqual([]);
    expect(component.notificationsError()).toBeNull();
    expect(component.unreadNotificationsCount()).toBe(0);
  });

  it('reports a notification API failure and allows retrying', () => {
    mockNotificationsService.getInbox
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(of([]));

    const component = createComponent();
    component.ngOnInit();
    expect(component.notificationsError()).not.toBeNull();

    component.loadNotifications();
    expect(component.notificationsError()).toBeNull();
  });

  it('exposes only actionable items backed by API counts', () => {
    const component = createComponent();
    component.ngOnInit();

    expect(component.pendingLeaveRequestsCount()).toBe(2);
    expect(component.hasActionItems()).toBe(true);
  });

  it('computes the manager and center name from the authenticated profile', () => {
    const component = createComponent();

    expect(component.managerName).toBe('محمد رضایی');
    expect(component.centerName).toBe('مرکز تخصصی پارس');
  });

  it('falls back to neutral labels when no profile is available', () => {
    userDetailsSignal.set(null);
    currentUserSignal.set(null);
    const component = createComponent();

    expect(component.managerName).toBe('مدیر مرکز');
    expect(component.centerName).toBe('تعیین نشده');
  });

  it('uses the Persian date service for the header date', () => {
    const component = createComponent();

    expect(component.persianDate).toBe('یکشنبه ۴ آبان ۱۴۰۴');
  });

  it('shows an empty employee state without an error when no employees are registered', () => {
    mockEmployeeService.getEmployees.mockReturnValue(of([]));
    mockAttendanceService.getOrganizationAttendance.mockReturnValue(of([]));
    mockLeaveService.getAllLeaveRequests.mockReturnValue(of([]));

    const component = createComponent();
    component.ngOnInit();

    expect(component.employeesLoading()).toBe(false);
    expect(component.employeesError()).toBeNull();
    expect(component.previewEmployeeRows()).toEqual([]);
    expect(component.activeEmployeeCount()).toBe(0);
  });

  it('keeps the employee state empty when the API returns null', () => {
    mockEmployeeService.getEmployees.mockReturnValue(of(null as any));
    mockAttendanceService.getOrganizationAttendance.mockReturnValue(of(null as any));
    mockLeaveService.getAllLeaveRequests.mockReturnValue(of(null as any));

    const component = createComponent();
    component.ngOnInit();

    expect(component.employeesError()).toBeNull();
    expect(component.previewEmployeeRows()).toEqual([]);
  });

  it('renders employees with missing optional fields without undefined or NaN', () => {
    mockEmployeeService.getEmployees.mockReturnValue(
      of([
        {
          id: 'emp-2',
          userId: 'usr-2',
          organizationId: 'org-1',
          firstName: null,
          lastName: undefined,
          phoneNumber: null,
          personnelCode: null,
          nationalCode: null,
          birthDate: null,
          hireDate: null,
          isActive: undefined,
        } as any,
      ])
    );
    mockAttendanceService.getOrganizationAttendance.mockReturnValue(of([]));
    mockLeaveService.getAllLeaveRequests.mockReturnValue(of([]));

    const component = createComponent();
    component.ngOnInit();

    expect(component.employeeRows()).toHaveLength(1);
    expect(component.employeeRows()[0].fullName).toBe('کارمند بدون نام');
    expect(component.employeeRows()[0].initials).toBe('؟');
  });

  it('reports an employee API failure separately from an empty list', () => {
    mockEmployeeService.getEmployees.mockReturnValue(throwError(() => new Error('offline')));

    const component = createComponent();
    component.ngOnInit();

    expect(component.previewEmployeeRows()).toEqual([]);
    expect(component.employeesError()).not.toBeNull();
  });

  it('keeps the employee section loading until its API resolves', () => {
    mockEmployeeService.getEmployees.mockReturnValue(new Observable(() => {}));
    mockAttendanceService.getOrganizationAttendance.mockReturnValue(new Observable(() => {}));
    mockLeaveService.getAllLeaveRequests.mockReturnValue(new Observable(() => {}));

    const component = createComponent();
    component.ngOnInit();

    expect(component.employeesLoading()).toBe(true);
  });
});
