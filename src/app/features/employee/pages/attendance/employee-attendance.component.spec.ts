import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { EmployeeAttendanceComponent } from './employee-attendance.component';
import { AttendanceService } from '../../services/attendance.service';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { AttendanceAuthenticationConfigDto } from '../../models/attendance-authentication-config.dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
} from '../../models/employee-attendance.models';

describe('EmployeeAttendanceComponent (Isolated Unit Tests)', () => {
  let component: EmployeeAttendanceComponent;
  let mockAttendanceService: {
    getCurrentAttendance: ReturnType<typeof vi.fn>;
    getMyAttendanceHistory: ReturnType<typeof vi.fn>;
    scanAttendance: ReturnType<typeof vi.fn>;
    getAttendanceAuthenticationConfig: ReturnType<typeof vi.fn>;
  };
  let mockOrganizationService: { getAttendanceMethod: ReturnType<typeof vi.fn> };
  let mockPersianDateService: { getTodayFormatted: ReturnType<typeof vi.fn> };

  function authConfig(mode: 'GPS_ONLY' | 'QR_CODE_AND_GPS'): AttendanceAuthenticationConfigDto {
    return {
      organizationId: 'org-1',
      attendanceMethod: mode === 'GPS_ONLY' ? 'GpsOnly' : 'GpsAndQr',
      attendanceVerificationMode: mode,
      gpsRequired: true,
      qrCodeRequired: mode === 'QR_CODE_AND_GPS',
      workLocationId: 'wl-1',
      workLocationName: 'بیمارستان سینا',
      latitude: 35.6892,
      longitude: 51.389,
      allowedRadiusInMeters: 200,
      maxGpsAccuracyInMeters: 100,
      workLocations: [],
    };
  }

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

  const successResponse: AttendanceScanResponseDto = {
    success: true,
    code: 'ATTENDANCE_REGISTERED',
    message: 'حضور شما با موفقیت ثبت شد',
    data: {
      attendanceAction: 'CheckIn',
      workLocationName: 'بیمارستان سینا',
      isReplay: false,
    },
  };

  /** Installs a geolocation implementation on `navigator`. */
  function mockGeolocation(
    implementation: (success: PositionCallback, error: PositionErrorCallback) => void,
  ): void {
    Object.defineProperty(global.navigator, 'geolocation', {
      value: { getCurrentPosition: vi.fn(implementation) },
      configurable: true,
      writable: true,
    });
  }

  function mockValidReading(): void {
    mockGeolocation((success) => {
      success({
        coords: { latitude: 35.6892, longitude: 51.389, accuracy: 12.34 },
        timestamp: 1763281800000,
      } as unknown as GeolocationPosition);
    });
  }

  function createComponent(): EmployeeAttendanceComponent {
    const injector = Injector.create({
      providers: [
        { provide: AttendanceService, useValue: mockAttendanceService },
        { provide: OrganizationService, useValue: mockOrganizationService },
        {
          provide: AuthService,
          useValue: { userDetails: () => ({ organizationId: 'org-1' }) },
        },
        { provide: PersianDateService, useValue: mockPersianDateService },
        {
          provide: DestroyRef,
          useValue: { onDestroy: () => () => undefined } as unknown as DestroyRef,
        },
      ],
    });

    let comp!: EmployeeAttendanceComponent;
    runInInjectionContext(injector, () => {
      comp = new EmployeeAttendanceComponent();
    });
    return comp;
  }

  beforeEach(() => {
    mockAttendanceService = {
      getCurrentAttendance: vi.fn().mockReturnValue(of(null)),
      getMyAttendanceHistory: vi.fn().mockReturnValue(of([])),
      scanAttendance: vi.fn(),
      getAttendanceAuthenticationConfig: vi.fn().mockReturnValue(of(authConfig('QR_CODE_AND_GPS'))),
    };

    mockOrganizationService = {
      // `Both` (legacy) = GPS + QR Code center.
      getAttendanceMethod: vi
        .fn()
        .mockReturnValue(of({ organizationId: 'org-1', attendanceMethod: 'Both' })),
    };

    mockAttendanceService = {
      getCurrentAttendance: vi.fn().mockReturnValue(of(null)),
      getMyAttendanceHistory: vi.fn().mockReturnValue(of([])),
      scanAttendance: vi.fn(),
      getAttendanceAuthenticationConfig: vi.fn().mockReturnValue(of(authConfig('QR_CODE_AND_GPS'))),
    };

    mockPersianDateService = {
      getTodayFormatted: vi.fn().mockReturnValue('چهارشنبه، ۲۳ مهر ۱۴۰۵'),
    };

    component = createComponent();
  });

  it('should load the current record, history and assigned work location on init', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));
    mockAttendanceService.getMyAttendanceHistory.mockReturnValue(of([openRecord]));

    component.ngOnInit();

    expect(mockAttendanceService.getCurrentAttendance).toHaveBeenCalled();
    expect(mockAttendanceService.getMyAttendanceHistory).toHaveBeenCalled();
    expect(mockAttendanceService.getAttendanceAuthenticationConfig).toHaveBeenCalled();
    expect(component.authConfig()?.workLocationId).toBe('wl-1');
    expect(component.currentRecord()).toEqual(openRecord);
    expect(component.isCheckedIn()).toBe(true);
    expect(component.authMethod()).toBe('QR_CODE_AND_GPS');
    expect(component.requiresQrCode()).toBe(true);
    expect(component.viewState()).toBe('ready');
  });

  it('should expose check-out as the next action while a check-in is open', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));

    component.ngOnInit();

    expect(component.nextActionLabel()).toBe('ثبت خروج');
  });

  it('GPS_ONLY: should go straight to confirmation and never open the scanner', () => {
    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(of(authConfig('GPS_ONLY')));
    mockValidReading();

    component.ngOnInit();
    expect(component.requiresQrCode()).toBe(false);

    component.onStartScan();

    expect(component.gpsVerified()).toBe(true);
    expect(component.viewState()).toBe('confirming');
    // The camera is only reachable through the `scanner` state.
    expect(component.viewState()).not.toBe('scanner');
  });

  it('GPS_ONLY: should submit without a QR token', () => {
    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(of(authConfig('GPS_ONLY')));
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onConfirmAttendance();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.qrCodeToken).toBeUndefined();
    expect(payload.latitude).toBe(35.6892);
    expect(payload.longitude).toBe(51.389);
    expect(payload.gpsAccuracyInMeters).toBe(12.3);
    expect(payload.locationTimestampUtc).toBe(new Date(1763281800000).toISOString());
    expect(payload.attendanceAction).toBe('CheckIn');
    expect(typeof payload.idempotencyKey).toBe('string');
    expect(component.viewState()).toBe('success');
  });

  it('GPS_AND_QR: should open the scanner only after a valid GPS reading', () => {
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();

    expect(component.gpsVerified()).toBe(true);
    expect(component.viewState()).toBe('scanner');

    component.onQrScanned('sample-qr-token');

    expect(component.viewState()).toBe('confirming');
    expect(mockAttendanceService.scanAttendance).not.toHaveBeenCalled();
  });

  it('GPS_AND_QR: should reject a QR token that arrives before GPS validation', () => {
    component.ngOnInit();

    component.onQrScanned('sample-qr-token');

    expect(component.viewState()).toBe('ready');
    expect((component as unknown as { scannedQrToken: string | null }).scannedQrToken).toBeNull();
  });

  it('GPS_AND_QR: should submit GPS data together with the scanned QR token', () => {
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onQrScanned('sample-qr-token');
    component.onConfirmAttendance();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.qrCodeToken).toBe('sample-qr-token');
    expect(payload.gpsAccuracyInMeters).toBe(12.3);
    expect(payload.attendanceAction).toBe('CheckIn');
    expect(component.viewState()).toBe('success');
    expect(component.lastResult()).toEqual(successResponse);
  });

  it('GPS_AND_QR: should refuse to submit without a QR token', () => {
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();

    (component as unknown as { submitAttendance: (p: unknown) => void }).submitAttendance({
      coords: { latitude: 35.6, longitude: 51.3, accuracy: 10 },
      timestamp: Date.now(),
    });

    expect(mockAttendanceService.scanAttendance).not.toHaveBeenCalled();
    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toContain('کد QR');
  });

  it('GPS_AND_QR: check-out must follow the same authentication rules', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();

    expect(component.viewState()).toBe('scanner');

    component.onQrScanned('checkout-token');
    component.onConfirmAttendance();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.attendanceAction).toBe('CheckOut');
    expect(payload.qrCodeToken).toBe('checkout-token');
    expect(payload.latitude).toBe(35.6892);
  });

  it('should fall back to the center method when the work location cannot be read', () => {
    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(
      throwError(() => ({ status: 404, error: null })),
    );
    mockOrganizationService.getAttendanceMethod.mockReturnValue(
      of({ organizationId: 'org-1', attendanceMethod: 'GpsOnly' }),
    );

    component.ngOnInit();

    expect(mockOrganizationService.getAttendanceMethod).toHaveBeenCalledWith('org-1');
    expect(component.authMethod()).toBe('GPS_ONLY');
    expect(component.requiresQrCode()).toBe(false);
  });

  it('should fail closed to QR_CODE_AND_GPS when neither method can be read', () => {
    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(
      throwError(() => ({ status: 403, error: null })),
    );
    mockOrganizationService.getAttendanceMethod.mockReturnValue(
      throwError(() => ({ status: 403, error: null })),
    );
    mockValidReading();

    component.ngOnInit();

    expect(component.authMethod()).toBe('QR_CODE_AND_GPS');
    expect(component.requiresQrCode()).toBe(true);

    component.onStartScan();
    expect(component.viewState()).toBe('scanner');
  });

  it('should set error state when geolocation is denied', () => {
    mockGeolocation((_success, error) => {
      error({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
    });

    component.ngOnInit();
    component.onStartScan();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toContain('دسترسی به موقعیت مکانی فعال نیست');
  });

  it('should report an unavailable GPS position', () => {
    mockGeolocation((_success, error) => {
      error({ code: 2, POSITION_UNAVAILABLE: 2 } as GeolocationPositionError);
    });

    component.ngOnInit();
    component.onStartScan();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toContain('GPS');
  });

  it('should handle scanner errors and cancellation', () => {
    component.onScannerError('دسترسی به دوربین فعال نیست.');

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('دسترسی به دوربین فعال نیست.');

    component.onScannerCancel();
    expect(component.viewState()).toBe('ready');
  });

  it('should cancel confirmation and clear the GPS validation', () => {
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    expect(component.gpsVerified()).toBe(true);

    component.onCancelConfirmation();

    expect(component.viewState()).toBe('ready');
    expect(component.pendingPosition).toBeNull();
    expect(component.gpsVerified()).toBe(false);
  });

  it('should prevent duplicate submission while confirming', () => {
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onQrScanned('qr-token');
    component.onConfirmAttendance();
    component.onConfirmAttendance();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);
  });

  it('should map the QR_CODE_EXPIRED backend code to a Persian message', () => {
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          success: false,
          code: 'QR_CODE_EXPIRED',
          message: 'QR token expired',
        },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onQrScanned('qr-token');
    component.onConfirmAttendance();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe(
      'کد QR منقضی شده است. لطفاً کد جدید محل کار را اسکن کنید.',
    );
  });

  it('should mark the GPS reading as outside the allowed radius when the backend rejects the geofence', () => {
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          success: false,
          code: 'OUTSIDE_ALLOWED_RADIUS',
          message: 'outside',
        },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onQrScanned('qr-token');
    component.onConfirmAttendance();

    expect(component.gpsVerified()).toBe(false);
    expect(component.gpsOutsideRadius()).toBe(true);
    expect(component.gpsStatus().label).toBe('خارج از محدوده مجاز');
  });

  it('should map a QR code that belongs to another center', () => {
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          success: false,
          code: 'EMPLOYEE_NOT_AUTHORIZED',
          message: 'forbidden',
        },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onQrScanned('other-center-token');
    component.onConfirmAttendance();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('شما مجاز به ثبت تردد در این محل کار نیستید.');
  });

  it('GPS_ONLY: should auto-acquire the reading on load and stay on the ready screen', () => {
    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(of(authConfig('GPS_ONLY')));
    mockValidReading();

    component.ngOnInit();

    expect(component.requiresQrCode()).toBe(false);
    expect(component.gpsVerified()).toBe(true);
    expect(component.viewState()).toBe('ready');
    expect(component.startButtonLabel()).toBe('ثبت ورود');
  });

  it('should re-apply the method and clear the attempt when the work location changes', () => {
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    expect(component.viewState()).toBe('scanner');

    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(of(authConfig('GPS_ONLY')));
    component.refreshWorkLocation();

    expect(component.authMethod()).toBe('GPS_ONLY');
    expect(component.requiresQrCode()).toBe(false);
    expect(component.qrScanned()).toBe(false);
    expect(component.viewState()).not.toBe('scanner');
  });

  it('should flag a missing assigned work location instead of guessing it', () => {
    mockAttendanceService.getAttendanceAuthenticationConfig.mockReturnValue(
      of({
        organizationId: 'org-1',
        attendanceMethod: 'GpsOnly',
        attendanceVerificationMode: 'GPS_ONLY',
        gpsRequired: true,
        qrCodeRequired: false,
        workLocationId: null,
        workLocationName: null,
        latitude: null,
        longitude: null,
        allowedRadiusInMeters: null,
        maxGpsAccuracyInMeters: 100,
        workLocations: [],
      }),
    );

    component.ngOnInit();

    expect(component.workLocationState()).toBe('missing');
    expect(component.authConfig()?.workLocationId).toBeNull();
    expect(component.workLocationMethodLabel()).not.toBe('');
  });

  it('should show the approved-leave restriction message', () => {
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'خطای مرخصی',
          detail: 'امکان ثبت تردد در بازه مرخصی تأییدشده وجود ندارد.',
          errorCode: 'ATTENDANCE_BLOCKED_BY_APPROVED_LEAVE',
        },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onStartScan();
    component.onQrScanned('qr-token');
    component.onConfirmAttendance();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('امکان ثبت تردد در بازه مرخصی تأییدشده وجود ندارد.');
  });
});
