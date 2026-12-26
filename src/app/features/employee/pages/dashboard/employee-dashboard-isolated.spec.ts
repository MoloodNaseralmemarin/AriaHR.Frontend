import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';

import { EmployeeDashboardComponent } from './employee-dashboard.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { AttendanceService } from '../../services/attendance.service';
import { LeaveRequestService } from '../../services/leave-request.service';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { NotificationService, AppNotification } from '../../../../core/services/notification.service';
import { CurrentUserDto, AuthUserDto } from '../../../../core/auth/auth.models';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  AttendanceWorkLocationDto,
  DeviceStatusDto,
} from '../../models/employee-attendance.models';
import { LeaveRequestDto } from '../../models/leave-request.model';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('EmployeeDashboardComponent (Isolated Tests)', () => {
  let userDetailsSignal: ReturnType<typeof signal<CurrentUserDto | null>>;
  let currentUserSignal: ReturnType<typeof signal<AuthUserDto | null>>;
  let mockAuthService: {
    userDetails: typeof userDetailsSignal;
    currentUser: typeof currentUserSignal;
    getCurrentUser: ReturnType<typeof vi.fn>;
  };
  let mockAttendanceService: {
    getCurrentAttendance: ReturnType<typeof vi.fn>;
    getMyAttendanceHistory: ReturnType<typeof vi.fn>;
    getWorkLocations: ReturnType<typeof vi.fn>;
    getDeviceStatus: ReturnType<typeof vi.fn>;
    scanAttendance: ReturnType<typeof vi.fn>;
  };
  let mockLeaveRequestService: {
    getLeaveRequests: ReturnType<typeof vi.fn>;
  };
  let mockPersianDateService: {
    getTodayFormatted: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: {
    notifications: ReturnType<typeof signal<readonly AppNotification[]>>;
    showError: ReturnType<typeof vi.fn>;
    dismiss: ReturnType<typeof vi.fn>;
  };
  let mockFlow: {
    registering: ReturnType<typeof signal<boolean>>;
    createAttendanceProof: ReturnType<typeof vi.fn>;
    lastError: ReturnType<typeof signal<string | null>>;
    markRevoked: ReturnType<typeof vi.fn>;
  };
  let injector: Injector;

  const todayIso = new Date().toISOString().split('T')[0];

  const openRecord: AttendanceRecordDto = {
    id: 'att-1',
    organizationId: 'org-1',
    employeeId: 'emp-1',
    checkInTime: new Date().toISOString(),
    method: 'QRCode',
    status: 'Present',
    isWithinGeofence: true,
    createdAtUtc: new Date().toISOString(),
  };

  function createComponent(): EmployeeDashboardComponent {
    let component!: EmployeeDashboardComponent;
    runInInjectionContext(injector, () => {
      component = new EmployeeDashboardComponent();
    });
    return component;
  }

  function mockValidReading(): void {
    Object.defineProperty(global.navigator, 'geolocation', {
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: { latitude: 35.6892, longitude: 51.389, accuracy: 10 },
            timestamp: 1763281800000,
          } as unknown as GeolocationPosition);
        }),
      },
      configurable: true,
      writable: true,
    });
  }

  const workLocation: AttendanceWorkLocationDto = {
    workLocationId: 'wl-gps',
    name: 'بیمارستان سینا',
    address: 'خیابان ولیعصر',
    latitude: 35.6892,
    longitude: 51.389,
    allowedRadiusInMeters: 200,
    attendanceVerificationMode: 'GPS_ONLY',
    gpsRequired: true,
    qrCodeRequired: false,
    qrCodeEnabled: false,
    qrRotationIntervalMinutes: 5,
  };

  const approvedStatus: DeviceStatusDto = {
    deviceId: 'device-1',
    deviceName: 'گوشی کارمند',
    deviceType: 'android',
    approvalStatus: 'Approved',
    isCurrentDeviceTrusted: true,
    isAttendanceAllowed: true,
    statusMessage: 'دستگاه جاری تأیید شده است.',
  };

  beforeEach(() => {
    userDetailsSignal = signal<CurrentUserDto | null>(null);
    currentUserSignal = signal<AuthUserDto | null>(null);

    mockAuthService = {
      userDetails: userDetailsSignal,
      currentUser: currentUserSignal,
      getCurrentUser: vi.fn().mockReturnValue(of(null)),
    };

    mockAttendanceService = {
      getCurrentAttendance: vi.fn().mockReturnValue(of(openRecord)),
      getMyAttendanceHistory: vi.fn().mockReturnValue(of([])),
      getWorkLocations: vi.fn().mockReturnValue(of([])),
      getDeviceStatus: vi.fn().mockReturnValue(of({ approvalStatus: 'Approved', isAttendanceAllowed: true, isCurrentDeviceTrusted: true })),
      scanAttendance: vi.fn(),
    };

    mockLeaveRequestService = {
      getLeaveRequests: vi.fn().mockReturnValue(
        of([
          {
            id: 'leave-1',
            leaveType: 'daily',
            startDate: '1403-02-10',
            durationText: '1 روز',
            reason: 'شخصی',
            status: 'pending',
            createdAt: '1403-02-09',
          } as LeaveRequestDto,
        ])
      ),
    };

    mockPersianDateService = {
      getTodayFormatted: vi.fn().mockReturnValue('دوشنبه ۱۴ اردیبهشت ۱۴۰۳'),
    };

    mockNotificationService = {
      notifications: signal<readonly AppNotification[]>([]),
      showError: vi.fn(),
      dismiss: vi.fn(),
    };

    mockFlow = {
      registering: signal(false),
      createAttendanceProof: vi.fn().mockResolvedValue({
        deviceIdentifier: 'dev-1',
        challengeId: 'challenge-1',
        signature: 'signature-base64',
      }),
      lastError: signal<string | null>(null),
      markRevoked: vi.fn(),
    };

    injector = Injector.create({
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: AttendanceService, useValue: mockAttendanceService },
        { provide: LeaveRequestService, useValue: mockLeaveRequestService },
        { provide: PersianDateService, useValue: mockPersianDateService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: TrustedDeviceFlowService, useValue: mockFlow },
      ],
    });
  });

  it('should initialize and call APIs on ngOnInit', () => {
    const component = createComponent();
    component.ngOnInit();

    expect(mockAuthService.getCurrentUser).toHaveBeenCalled();
    expect(mockAttendanceService.getCurrentAttendance).toHaveBeenCalled();
    expect(mockLeaveRequestService.getLeaveRequests).toHaveBeenCalled();
    expect(component.isLoadingUser()).toBe(false);
    expect(component.isLoadingAttendance()).toBe(false);
    expect(component.isLoadingLeaves()).toBe(false);
  });

  it('should compute employee full name from userDetails (firstName + lastName)', () => {
    userDetailsSignal.set({
      id: 'emp-123',
      firstName: 'علی',
      lastName: 'رضایی',
      phoneNumber: '09121112233',
      roles: ['Employee'],
      organizationId: 'org-1',
    });

    const component = createComponent();
    expect(component.employeeName()).toBe('علی رضایی');
  });

  it('should compute employee name from AuthUserDto.fullName if userDetails is missing', () => {
    currentUserSignal.set({
      id: 'emp-123',
      fullName: 'مریم احمدی',
      roles: ['Employee'],
    });

    const component = createComponent();
    expect(component.employeeName()).toBe('مریم احمدی');
  });

  it('should fallback to "کارمند" when all name properties are null or empty', () => {
    userDetailsSignal.set({
      id: 'emp-123',
      firstName: '',
      lastName: '',
      phoneNumber: '09121112233',
      roles: ['Employee'],
      organizationId: 'org-1',
    });

    const component = createComponent();
    expect(component.employeeName()).toBe('کارمند');
  });

  it('should handle API errors gracefully', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(
      throwError(() => new Error('API Error'))
    );
    mockAttendanceService.getMyAttendanceHistory.mockReturnValue(throwError(() => new Error('API Error')));
    mockAttendanceService.getWorkLocations.mockReturnValue(throwError(() => new Error('API Error')));
    mockAttendanceService.getDeviceStatus.mockReturnValue(throwError(() => new Error('API Error')));
    mockLeaveRequestService.getLeaveRequests.mockReturnValue(
      throwError(() => new Error('API Error'))
    );

    const component = createComponent();
    component.ngOnInit();

    expect(component.attendanceError()).toBe(true);
    expect(component.isLoadingAttendance()).toBe(false);
    expect(component.isLoadingLeaves()).toBe(false);
  });

  it('should return correct badge tones for attendance and leave request status', () => {
    const component = createComponent();
    component.ngOnInit();

    expect(component.attendanceStatusTone()).toBe('success');
    expect(component.getLeaveStatusTone('pending')).toBe('warning');
    expect(component.getLeaveStatusTone('approved')).toBe('success');
    expect(component.getLeaveStatusTone('rejected')).toBe('danger');
    expect(component.getLeaveStatusTone('cancelled')).toBe('neutral');
  });

  it('should detect a daily approved leave covering today', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(null));
    mockLeaveRequestService.getLeaveRequests.mockReturnValue(
      of([
        {
          id: 'leave-1',
          leaveType: 'daily',
          startDate: todayIso,
          endDate: todayIso,
          durationText: '1 روز',
          reason: 'شخصی',
          status: 'approved',
          categoryName: 'مرخصی استحقاقی',
          createdAt: todayIso,
        } as LeaveRequestDto,
      ])
    );

    const component = createComponent();
    component.ngOnInit();

    expect(component.isAttendanceBlocked()).toBe(true);
    expect(component.leaveRestrictionBannerMessage()).toBe(
      'شما امروز در مرخصی هستید و امکان ثبت تردد ندارید.'
    );
    expect(component.activeLeaveInfo()?.leaveCategoryName).toBe('مرخصی استحقاقی');
  });

  it('should setup countdown timer when on hourly leave', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(null));
    mockLeaveRequestService.getLeaveRequests.mockReturnValue(
      of([
        {
          id: 'leave-1',
          leaveType: 'hourly',
          startDate: todayIso,
          date: todayIso,
          startTime: '10:00',
          endTime: '23:59:59',
          durationText: '2 ساعت',
          reason: 'شخصی',
          status: 'approved',
          categoryName: 'مرخصی ساعتی',
          createdAt: todayIso,
        } as LeaveRequestDto,
      ])
    );

    const component = createComponent();
    component.ngOnInit();

    expect(component.isAttendanceBlocked()).toBe(true);
    expect(component.remainingCountdown()).not.toBeNull();
    component.ngOnDestroy();
  });

  it('should derive the live timer from the server check-in timestamp', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T15:45:10.000Z'));

    const component = createComponent();
    component.currentRecord.set({
      ...openRecord,
      checkInTime: '2026-01-01T12:00:00.000Z',
      checkOutTime: null,
    });
    (component as unknown as { syncWorkTimer: () => void }).syncWorkTimer();

    expect(component.liveWorkDuration()).toBe('03:45:10');

    component.ngOnDestroy();
    vi.useRealTimers();
  });

  it('should freeze the final timer after check-out', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T18:20:00.000Z'));

    const component = createComponent();
    component.currentRecord.set({
      ...openRecord,
      checkInTime: '2026-01-01T08:00:00.000Z',
      checkOutTime: '2026-01-01T16:20:00.000Z',
    });
    (component as unknown as { syncWorkTimer: () => void }).syncWorkTimer();

    expect(component.liveWorkDuration()).toBe('08:20:00');

    component.ngOnDestroy();
    vi.useRealTimers();
  });

  it('should map attendance states to the premium circle labels', () => {
    const component = createComponent();
    component.isLoadingAttendance.set(false);
    component.attendanceError.set(false);
    component.viewState.set('ready');

    expect(component.circleStateClass()).toBe('state-checkin');
    expect(component.attendanceCircleLabel()).toBe('ثبت ورود');

    component.viewState.set('gettingLocation');
    expect(component.circleStateClass()).toBe('state-gps state-checkin');
    expect(component.attendanceCircleLabel()).toBe('در حال بررسی موقعیت مکانی...');

    component.viewState.set('scanner');
    expect(component.circleStateClass()).toBe('state-qr');
    expect(component.attendanceCircleLabel()).toBe('در انتظار اسکن QR محل کار');

    component.viewState.set('ready');
    component.currentRecord.set(openRecord);
    expect(component.circleStateClass()).toBe('state-checkout');
    expect(component.attendanceCircleLabel()).toBe('ثبت خروج');

    component.currentRecord.set({
      ...openRecord,
      checkOutTime: new Date().toISOString(),
      status: 'Completed',
    });
    expect(component.circleStateClass()).toBe('state-checkin');
    expect(component.attendanceCircleLabel()).toBe('ثبت ورود');
  });

  it('should allow a new check-in right after a check-out on the same day', () => {
    const component = createComponent();
    component.isLoadingAttendance.set(false);
    component.viewState.set('ready');
    component.currentRecord.set({
      ...openRecord,
      checkOutTime: new Date().toISOString(),
      status: 'Completed',
    });

    expect(component.hasActiveCheckIn()).toBe(false);
    expect(component.isCheckedOut()).toBe(true);
    expect(component.isAttendanceActionAllowed()).toBe(true);
    expect(component.attendanceButtonLabel()).toBe('ثبت ورود');
    expect(component.attendanceButtonState()).toBe('checkin');
  });

  it('should total every finished session of the day and keep the open session separate', () => {
    const component = createComponent();

    const at = (hours: number, minutes: number): string => {
      const date = new Date();
      date.setHours(hours, minutes, 0, 0);
      return date.toISOString();
    };

    component.history.set([
      { ...openRecord, id: 'session-2', checkInTime: at(10, 30), checkOutTime: at(12, 0) },
      { ...openRecord, id: 'session-1', checkInTime: at(8, 0), checkOutTime: at(10, 0) },
    ]);
    component.currentRecord.set({
      ...openRecord,
      id: 'session-3',
      checkInTime: at(13, 0),
      checkOutTime: null,
    });

    expect(component.todaySessions().length).toBe(3);
    expect(component.activeSession()?.id).toBe('session-3');
    expect(component.completedTodaySessions().length).toBe(2);
    expect(component.todayCompletedMinutes()).toBe(210);
    expect(component.todayWorkDuration()).toBe('3 ساعت و 30 دقیقه');
    expect(component.todayCheckInTime()).toBe('08:00');
    expect(component.todayCheckOutTime()).toBe('12:00');
    expect(component.hasActiveCheckIn()).toBe(true);
    expect(component.sessionRows().filter((row) => row.isOpen).length).toBe(1);
  });

  describe('trusted-device status', () => {
    it('requests device status once during dashboard initialization', () => {
      const component = createComponent();
      component.ngOnInit();

      expect(mockAttendanceService.getDeviceStatus).toHaveBeenCalledTimes(1);
      expect(component.isLoadingDeviceStatus()).toBe(false);
    });

    it('shows an approved device and allows attendance', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      const component = createComponent();
      component.isLoadingAttendance.set(false);
      component.viewState.set('ready');
      component.ngOnInit();

      expect(component.deviceStatusKey()).toBe('approved');
      expect(component.deviceStatusLabel()).toBe('دستگاه تأیید شده');
      expect(component.deviceStatusTone()).toBe('success');
      expect(mockNotificationService.showError).not.toHaveBeenCalled();
      expect(component.isAttendanceActionAllowed()).toBe(true);
    });

    it('shows an unregistered device as a normal state, not a server error', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        of({
          approvalStatus: 'Unknown',
          isCurrentDeviceTrusted: false,
          isAttendanceAllowed: false,
          statusMessage: 'هیچ دستگاه ثبت‌شده‌ای یافت نشد.',
        }),
      );
      const component = createComponent();
      component.isLoadingAttendance.set(false);
      component.viewState.set('ready');
      component.ngOnInit();

      expect(component.deviceStatusKey()).toBe('unregistered');
      expect(component.deviceStatusLabel()).toBe('دستگاه ثبت نشده');
      expect(component.deviceStatusTone()).toBe('neutral');
      expect(mockNotificationService.showError).not.toHaveBeenCalled();
      // The first successful check-in registers the device on the server.
      expect(component.isAttendanceActionAllowed()).toBe(true);
    });

    it('shows a pending device as waiting for approval and blocks attendance', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        of({
          deviceId: 'device-2',
          approvalStatus: 'Pending',
          pendingRequestStatus: 'Pending',
          isCurrentDeviceTrusted: false,
          isAttendanceAllowed: false,
          statusMessage: 'دستگاه در انتظار تأیید مدیر مرکز است.',
        }),
      );
      const component = createComponent();
      component.isLoadingAttendance.set(false);
      component.viewState.set('ready');
      component.ngOnInit();

      expect(component.deviceStatusKey()).toBe('pending');
      expect(component.deviceStatusLabel()).toBe('در انتظار تأیید مدیر مرکز');
      expect(component.deviceStatusTone()).toBe('warning');
      expect(component.isDeviceAttendanceBlocked()).toBe(true);
      expect(component.isAttendanceActionAllowed()).toBe(false);
    });

    it('shows a pending replacement without displaying the device as approved', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        of({
          ...approvedStatus,
          pendingRequestStatus: 'Pending',
        }),
      );
      const component = createComponent();
      component.isLoadingAttendance.set(false);
      component.viewState.set('ready');
      component.ngOnInit();

      expect(component.deviceStatusKey()).toBe('pending-replacement');
      expect(component.deviceStatusLabel()).toBe('درخواست تغییر دستگاه در انتظار تأیید');
      expect(component.deviceStatusTone()).toBe('warning');
      // The backend still allows attendance with the previously approved device.
      expect(component.isAttendanceActionAllowed()).toBe(true);
    });

    it('treats a revoked device as not trusted and blocks attendance', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        of({
          deviceId: 'device-1',
          approvalStatus: 'Revoked',
          isCurrentDeviceTrusted: false,
          isAttendanceAllowed: false,
          statusMessage: 'دستگاه جاری تأیید نشده است.',
        }),
      );
      const component = createComponent();
      component.isLoadingAttendance.set(false);
      component.viewState.set('ready');
      component.ngOnInit();

      expect(component.deviceStatusKey()).toBe('revoked');
      expect(component.deviceStatusLabel()).toBe('دستگاه لغو شده');
      expect(component.deviceStatusTone()).toBe('danger');
      expect(component.isDeviceAttendanceBlocked()).toBe(true);
      expect(component.isAttendanceActionAllowed()).toBe(false);
    });

    it('handles HTTP 500 without changing the last known device to unregistered', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValueOnce(of(approvedStatus));
      const component = createComponent();
      component.ngOnInit();

      mockAttendanceService.getDeviceStatus.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 500, statusText: 'Server Error', error: null })),
      );
      component.loadDeviceStatus();

      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'خطایی در سرور رخ داد. لطفاً چند لحظه بعد دوباره تلاش کنید.',
      );
      expect(component.deviceStatusKey()).toBe('approved');
      expect(component.deviceStatusLabel()).toBe('دستگاه تأیید شده');
      expect(component.isLoadingDeviceStatus()).toBe(false);
    });

    it('handles HTTP 401 with the session-expired message', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized', error: null })),
      );
      const component = createComponent();
      component.ngOnInit();

      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'نشست شما منقضی شده است. لطفاً دوباره وارد حساب خود شوید.',
      );
      expect(component.deviceStatus()).toBeNull();
    });

    it('handles HTTP 403 with the access message', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403, statusText: 'Forbidden', error: null })),
      );
      const component = createComponent();
      component.ngOnInit();

      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'شما دسترسی لازم برای انجام این عملیات را ندارید.',
      );
      expect(component.deviceStatusKey()).toBe('unknown');
      expect(component.deviceStatusLabel()).toBe('وضعیت دستگاه نامشخص');
    });

    it('handles a network failure as an error, not as an unregistered device', () => {
      mockAttendanceService.getDeviceStatus.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error', error: null })),
      );
      const component = createComponent();
      component.ngOnInit();

      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'ارتباط با سرور برقرار نشد. اتصال اینترنت خود را بررسی کنید و دوباره تلاش کنید.',
      );
      expect(component.deviceStatusKey()).toBe('unknown');
      expect(component.isAttendanceActionAllowed()).toBe(true);
    });

    it('retries device status after a failure', () => {
      mockAttendanceService.getDeviceStatus
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500, error: null })))
        .mockReturnValueOnce(of(approvedStatus));
      const component = createComponent();
      component.ngOnInit();
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);

      component.loadDeviceStatus();

      expect(mockAttendanceService.getDeviceStatus).toHaveBeenCalledTimes(2);
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      expect(component.deviceStatusKey()).toBe('approved');
    });

    it('does not send duplicate device-status requests while one is in flight', () => {
      const subject = new Subject<DeviceStatusDto>();
      mockAttendanceService.getDeviceStatus.mockReturnValue(subject.asObservable());
      const component = createComponent();
      component.ngOnInit();

      component.loadDeviceStatus();
      component.loadDeviceStatus();

      expect(mockAttendanceService.getDeviceStatus).toHaveBeenCalledTimes(1);
      expect(component.isLoadingDeviceStatus()).toBe(true);

      subject.next(approvedStatus);
      subject.complete();

      expect(component.isLoadingDeviceStatus()).toBe(false);
      expect(component.deviceStatus()?.approvalStatus).toBe('Approved');
    });

    it('blocks attendance and shows no success when the backend rejects a revoked device', async () => {
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance.mockReturnValue(
        throwError(() => ({
          status: 403,
          error: { success: false, code: 'DEVICE_REVOKED', message: null },
        })),
      );
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('error');
      expect(component.lastResult()).toBeNull();
      expect(component.checkInSuccessVisible()).toBe(false);
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.showError.mock.calls[0][0]).toContain('دستگاه');
      expect(mockFlow.markRevoked).toHaveBeenCalledTimes(1);
      component.ngOnDestroy();
    });

    it('does not send an unsigned attendance request when proof creation fails', async () => {
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockFlow.createAttendanceProof.mockResolvedValue(null);
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(mockAttendanceService.scanAttendance).not.toHaveBeenCalled();
      expect(component.viewState()).toBe('error');
      expect(component.checkInSuccessVisible()).toBe(false);
      component.ngOnDestroy();
    });

    it('does not use a small allowed radius as the GPS accuracy limit', async () => {
      const successResponse: AttendanceScanResponseDto = {
        success: true,
        code: 'ATTENDANCE_REGISTERED',
        message: 'حضور شما با موفقیت ثبت شد',
        data: { attendanceAction: 'CheckIn', workLocationId: 'wl-gps', isReplay: false },
      };
      mockAttendanceService.getWorkLocations.mockReturnValue(
        of([{ ...workLocation, allowedRadiusInMeters: 5, maxGpsAccuracyInMeters: 100 }]),
      );
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);
      expect(component.viewState()).toBe('success');
      expect(mockNotificationService.showError).not.toHaveBeenCalled();
      component.ngOnDestroy();
    });

    it('refreshes device status after a successful attendance action', async () => {
      const successResponse: AttendanceScanResponseDto = {
        success: true,
        code: 'ATTENDANCE_REGISTERED',
        message: 'حضور شما با موفقیت ثبت شد',
        data: { attendanceAction: 'CheckIn', workLocationId: 'wl-gps', isReplay: false },
      };
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('success');
      expect(component.lastResult()?.success).toBe(true);
      expect(mockAttendanceService.getDeviceStatus).toHaveBeenCalledTimes(2);
      expect(mockNotificationService.showError).not.toHaveBeenCalled();
      component.ngOnDestroy();
    });

    it('shows exactly one Alert with the backend message when check-in fails', async () => {
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance.mockReturnValue(
        throwError(() => ({
          status: 400,
          error: {
            success: false,
            code: 'OUTSIDE_ALLOWED_RADIUS',
            message: 'شما بیرون از شعاع مجاز محل کار هستید.',
          },
        })),
      );
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('error');
      expect(component.lastResult()).toBeNull();
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'شما بیرون از شعاع محل کار انتخاب‌شده هستید.',
      );
      component.ngOnDestroy();
    });

    it('shows exactly one Alert with the server message when check-out fails', async () => {
      mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance.mockReturnValue(
        throwError(() => ({
          status: 422,
          error: {
            success: false,
            code: 'UNKNOWN_CHECKOUT_ERROR',
            message: 'ثبت خروج در این زمان مجاز نیست.',
          },
        })),
      );
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('error');
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.showError).toHaveBeenCalledWith(
        'ثبت خروج در این زمان مجاز نیست.',
      );
      component.ngOnDestroy();
    });

    it('does not show an error Alert after a successful check-out', async () => {
      const successResponse: AttendanceScanResponseDto = {
        success: true,
        code: 'ATTENDANCE_REGISTERED',
        message: 'خروج شما با موفقیت ثبت شد',
        data: { attendanceAction: 'CheckOut', workLocationId: 'wl-gps', isReplay: false },
      };
      mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
      mockValidReading();

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('success');
      expect(mockNotificationService.showError).not.toHaveBeenCalled();
      component.ngOnDestroy();
    });

    it('notifies a GPS permission error through the Alert service only', async () => {
      mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      Object.defineProperty(global.navigator, 'geolocation', {
        value: {
          getCurrentPosition: vi.fn((_success: PositionCallback, error?: PositionErrorCallback) => {
            error?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
          }),
        },
        configurable: true,
        writable: true,
      });

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('error');
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.showError.mock.calls[0][0]).toContain('موقعیت مکانی');
      component.ngOnDestroy();
    });

    it('keeps the GPS reading and QR token after a retryable failure', async () => {
      const qrLocation: AttendanceWorkLocationDto = {
        ...workLocation,
        workLocationId: 'wl-qr',
        attendanceVerificationMode: 'QR_CODE_AND_GPS',
        qrCodeRequired: true,
        qrCodeEnabled: true,
      };
      const successResponse: AttendanceScanResponseDto = {
        success: true,
        code: 'ATTENDANCE_REGISTERED',
        message: 'حضور شما با موفقیت ثبت شد',
        data: { attendanceAction: 'CheckIn', workLocationId: 'wl-qr', isReplay: false },
      };
      mockAttendanceService.getCurrentAttendance.mockReturnValue(of(null));
      mockAttendanceService.getWorkLocations.mockReturnValue(of([qrLocation]));
      mockAttendanceService.getDeviceStatus.mockReturnValue(of(approvedStatus));
      mockAttendanceService.scanAttendance
        .mockReturnValueOnce(
          throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error', error: null })),
        )
        .mockReturnValueOnce(of(successResponse));
      mockValidReading();
      const geoSpy = navigator.geolocation.getCurrentPosition as unknown as ReturnType<typeof vi.fn>;

      const component = createComponent();
      component.ngOnInit();
      component.onStartScan();
      await flush();
      expect(component.viewState()).toBe('scanner');

      component.onQrScanned('qr-token-1');
      await flush();
      expect(component.viewState()).toBe('error');
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);

      component.onStartScan();
      await flush();

      expect(component.viewState()).toBe('success');
      expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(2);
      expect(mockAttendanceService.scanAttendance.mock.calls[1][0].qrCodeToken).toBe('qr-token-1');
      expect(geoSpy).toHaveBeenCalledTimes(1);
      expect(mockNotificationService.showError).toHaveBeenCalledTimes(1);
      component.ngOnDestroy();
    });
  });
});
