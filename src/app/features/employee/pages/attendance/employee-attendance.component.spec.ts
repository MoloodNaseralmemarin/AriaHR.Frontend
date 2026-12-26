import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { EmployeeAttendanceComponent } from './employee-attendance.component';
import { AttendanceService } from '../../services/attendance.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  AttendanceWorkLocationDto,
} from '../../models/employee-attendance.models';

describe('EmployeeAttendanceComponent (Isolated Unit Tests)', () => {
  let component: EmployeeAttendanceComponent;
  let mockAttendanceService: {
    getCurrentAttendance: ReturnType<typeof vi.fn>;
    getMyAttendanceHistory: ReturnType<typeof vi.fn>;
    getWorkLocations: ReturnType<typeof vi.fn>;
    scanAttendance: ReturnType<typeof vi.fn>;
  };
  let mockPersianDateService: { getTodayFormatted: ReturnType<typeof vi.fn> };

  function workLocation(
    mode: 'GPS_ONLY' | 'QR_CODE_AND_GPS',
    overrides: Partial<AttendanceWorkLocationDto> = {},
  ): AttendanceWorkLocationDto {
    const qrRequired = mode === 'QR_CODE_AND_GPS';
    return {
      workLocationId: qrRequired ? 'wl-qr' : 'wl-gps',
      name: qrRequired ? 'شعبه مرکزی' : 'بیمارستان سینا',
      address: 'خیابان ولیعصر',
      latitude: 35.6892,
      longitude: 51.389,
      allowedRadiusInMeters: 200,
      attendanceVerificationMode: mode,
      gpsRequired: true,
      qrCodeRequired: qrRequired,
      qrCodeEnabled: qrRequired,
      qrRotationIntervalMinutes: 5,
      ...overrides,
    };
  }

  const openRecord: AttendanceRecordDto = {
    id: 'att-1',
    organizationId: 'org-1',
    employeeId: 'emp-1',
    checkInTime: new Date().toISOString(),
    workLocationId: 'wl-open',
    method: 'GpsOnly',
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

  function mockValidReading(accuracy = 12.34): void {
    mockGeolocation((success) => {
      success({
        coords: { latitude: 35.6892, longitude: 51.389, accuracy },
        timestamp: 1763281800000,
      } as unknown as GeolocationPosition);
    });
  }

  function createComponent(): EmployeeAttendanceComponent {
    const injector = Injector.create({
      providers: [
        { provide: AttendanceService, useValue: mockAttendanceService },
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
      getWorkLocations: vi.fn().mockReturnValue(of([workLocation('QR_CODE_AND_GPS')])),
      scanAttendance: vi.fn(),
    };

    mockPersianDateService = {
      getTodayFormatted: vi.fn().mockReturnValue('چهارشنبه، ۲۳ مهر ۱۴۰۵'),
    };

    component = createComponent();
  });

  it('should load the current record, history and work location list on init', () => {
    component.ngOnInit();

    expect(mockAttendanceService.getCurrentAttendance).toHaveBeenCalled();
    expect(mockAttendanceService.getMyAttendanceHistory).toHaveBeenCalled();
    expect(mockAttendanceService.getWorkLocations).toHaveBeenCalled();
    expect(component.workLocations().length).toBe(1);
    expect(component.workLocationState()).toBe('loaded');
    expect(component.viewState()).toBe('ready');
  });

  it('should never select a work location for the employee', () => {
    component.ngOnInit();

    expect(component.selectedWorkLocation()).toBeNull();
    expect(component.requiresQrCode()).toBe(false);
    expect(component.primaryDisabled()).toBe(true);
  });

  it('should report an empty list and keep check-in disabled', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([]));

    component.ngOnInit();

    expect(component.workLocationState()).toBe('empty');
    expect(component.hasWorkLocations()).toBe(false);
    expect(component.primaryDisabled()).toBe(true);
  });

  it('should expose the mode of the selected location', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');

    expect(component.selectedModeLabel()).toBe('فقط موقعیت مکانی (GPS)');
    expect(component.requiresQrCode()).toBe(false);
  });

  it('should show coordinates when the address is empty', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(
      of([workLocation('GPS_ONLY', { address: null })]),
    );

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');

    expect(component.selectedAddressLabel()).toBe('35.6892, 51.389');
  });

  it('should refuse to start without a selected location', () => {
    component.ngOnInit();
    component.onStartScan();

    expect(mockAttendanceService.scanAttendance).not.toHaveBeenCalled();
    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('یک محل کار انتخاب کنید و دوباره تلاش کنید.');
  });

  it('GPS_ONLY: should submit workLocationId and no QR token', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();

    expect(component.viewState()).toBe('confirming');
    expect(component.requiresQrCode()).toBe(false);

    component.onConfirmAttendance();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.workLocationId).toBe('wl-gps');
    expect(payload.qrCodeToken).toBeUndefined();
    expect(payload.latitude).toBe(35.6892);
    expect(payload.gpsAccuracyInMeters).toBe(12.3);
    expect(payload.locationTimestampUtc).toBe(new Date(1763281800000).toISOString());
    expect(payload.attendanceAction).toBe('CheckIn');
    expect(typeof payload.idempotencyKey).toBe('string');
    expect(component.viewState()).toBe('success');
  });

  it('QR_CODE_AND_GPS: should open the scanner and send the token', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('QR_CODE_AND_GPS')]));
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-qr');
    expect(component.requiresQrCode()).toBe(true);

    component.onStartScan();
    expect(component.viewState()).toBe('scanner');

    component.onQrScanned('sample-qr-token');
    expect(component.viewState()).toBe('confirming');

    component.onConfirmAttendance();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.workLocationId).toBe('wl-qr');
    expect(payload.qrCodeToken).toBe('sample-qr-token');
  });

  it('should not open the scanner for a GPS_ONLY location', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();

    expect(component.viewState()).not.toBe('scanner');
  });

  it('should send the open check-in location on check-out', () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.attendanceAction).toBe('CheckOut');
    expect(payload.workLocationId).toBe('wl-open');
  });

  it('should reload the location list and clear the selection when the location is invalid', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { success: false, code: 'WORK_LOCATION_INACTIVE', message: 'inactive' },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    expect(component.selectedWorkLocation()).toBeNull();
    expect(mockAttendanceService.getWorkLocations).toHaveBeenCalledTimes(2);
    expect(component.errorMessage()).toBe('این محل کار بسته است. محل کار دیگری انتخاب کنید.');
    expect(component.canRetry()).toBe(false);
  });

  it('does not reject a small radius because of normal GPS accuracy', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(
      of([workLocation('GPS_ONLY', { allowedRadiusInMeters: 5, maxGpsAccuracyInMeters: 100 })]),
    );
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading(8);

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();

    expect(component.viewState()).toBe('confirming');
    expect(component.gpsVerified()).toBe(true);
    component.onConfirmAttendance();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.workLocationId).toBe('wl-gps');
    expect(payload.gpsAccuracyInMeters).toBe(8);
  });

  it('maps insufficient GPS accuracy to lowAccuracy and not to outside the radius', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(
      of([workLocation('GPS_ONLY', { allowedRadiusInMeters: 5, maxGpsAccuracyInMeters: 100 })]),
    );
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          success: false,
          code: 'LOCATION_ACCURACY_INSUFFICIENT',
          message: 'accuracy insufficient',
          data: { geofenceOutcome: 'Uncertain' },
        },
      })),
    );
    mockValidReading(8);

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    expect(component.gpsPhase()).toBe('lowAccuracy');
    expect(component.gpsOutsideRadius()).toBe(false);
    expect(component.errorMessage()).toContain('دقت موقعیت مکانی');
    expect(component.errorMessage()).not.toContain('بیرون از شعاع');
    expect(component.canRetry()).toBe(true);
  });

  it('maps an expired GPS reading to a separate stale state', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { success: false, code: 'LOCATION_DATA_EXPIRED', message: 'expired' },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    expect(component.gpsPhase()).toBe('stale');
    expect(component.gpsOutsideRadius()).toBe(false);
    expect(component.errorMessage()).toContain('قدیمی');
  });

  it('should mark the GPS reading as outside the radius and allow a retry', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { success: false, code: 'OUTSIDE_ALLOWED_RADIUS', message: 'outside' },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    expect(component.gpsVerified()).toBe(false);
    expect(component.gpsOutsideRadius()).toBe(true);
    expect(component.canRetry()).toBe(true);
    expect(component.errorMessage()).toBe('شما بیرون از شعاع محل کار انتخاب‌شده هستید.');
  });

  it('should map every listed backend code to a message', () => {
    const codes = [
      'WORK_LOCATION_REQUIRED',
      'WORK_LOCATION_NOT_FOUND',
      'WORK_LOCATION_INACTIVE',
      'WORK_LOCATION_ACCESS_DENIED',
      'WORK_LOCATION_MISMATCH',
      'ATTENDANCE_METHOD_INVALID',
      'QR_CODE_REQUIRED',
      'QR_CODE_INVALID',
      'QR_CODE_EXPIRED',
      'QR_CODE_DISABLED',
      'QR_LOCATION_MISMATCH',
      'QR_CODE_NOT_ALLOWED',
      'LOCATION_UNAVAILABLE',
      'LOCATION_COORDINATES_INVALID',
      'LOCATION_ACCURACY_INSUFFICIENT',
      'LOCATION_DATA_EXPIRED',
      'LOCATION_TIMESTAMP_INVALID',
      'OUTSIDE_ALLOWED_RADIUS',
      'DUPLICATE_ATTENDANCE',
      'INVALID_ATTENDANCE_ACTION',
      'IDEMPOTENCY_KEY_REUSED',
      'EMPLOYEE_NOT_AUTHORIZED',
      'EMPLOYEE_NOT_FOUND',
    ];

    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockValidReading();

    for (const code of codes) {
      mockAttendanceService.scanAttendance.mockReturnValue(
        throwError(() => ({ status: 400, error: { success: false, code, message: 'server text' } })),
      );

      component.ngOnInit();
      component.onWorkLocationSelect('wl-gps');
      component.onStartScan();
      component.onConfirmAttendance();

      expect(component.viewState()).toBe('error');
      expect(component.errorMessage()).toBeTruthy();
      expect(component.errorMessage()).not.toBe('server text');
    }
  });

  it('should show the server message for an unknown code and not a success', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { success: false, code: 'SOMETHING_NEW', message: 'پیام تازه سرور' },
      })),
    );
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('پیام تازه سرور');
    expect(component.lastResult()).toBeNull();
  });

  it('should treat an unsuccessful scan envelope as an error', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockAttendanceService.scanAttendance.mockReturnValue(
      of({
        success: false,
        code: 'QR_CODE_EXPIRED',
        message: 'expired',
        data: null,
      } as AttendanceScanResponseDto),
    );
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    component.onConfirmAttendance();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('کد QR تغییر کرده است. کد جدید را اسکن کنید.');
  });

  it('should set the error state when geolocation is denied', () => {
    mockGeolocation((_success, error) => {
      error({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
    });

    component.ngOnInit();
    component.onWorkLocationSelect('wl-qr');
    component.onStartScan();

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toContain('دسترسی به موقعیت مکانی فعال نیست');
  });

  it('should handle scanner errors and cancellation', () => {
    component.onScannerError('دسترسی به دوربین فعال نیست.');

    expect(component.viewState()).toBe('error');
    expect(component.errorMessage()).toBe('دسترسی به دوربین فعال نیست.');

    component.onScannerCancel();
    expect(component.viewState()).toBe('ready');
  });

  it('should cancel confirmation and clear the GPS validation', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('GPS_ONLY')]));
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    expect(component.gpsVerified()).toBe(true);

    component.onCancelConfirmation();

    expect(component.viewState()).toBe('ready');
    expect(component.pendingPosition).toBeNull();
    expect(component.gpsVerified()).toBe(false);
    expect(component.selectedWorkLocation()?.workLocationId).toBe('wl-gps');
  });

  it('should prevent duplicate submission while confirming', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(of([workLocation('QR_CODE_AND_GPS')]));
    mockAttendanceService.scanAttendance.mockReturnValue(of(successResponse));
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-qr');
    component.onStartScan();
    component.onQrScanned('qr-token');
    component.onConfirmAttendance();
    component.onConfirmAttendance();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);
  });

  it('should clear the attempt when another location is selected', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(
      of([workLocation('QR_CODE_AND_GPS'), workLocation('GPS_ONLY')]),
    );
    mockValidReading();

    component.ngOnInit();
    component.onWorkLocationSelect('wl-qr');
    component.onStartScan();
    expect(component.viewState()).toBe('scanner');

    component.onWorkLocationSelect('wl-gps');

    expect(component.selectedWorkLocation()?.workLocationId).toBe('wl-gps');
    expect(component.requiresQrCode()).toBe(false);
    expect(component.qrScanned()).toBe(false);
    expect(component.viewState()).toBe('ready');
  });

  it('should keep the selected location when a reload still contains it', () => {
    component.ngOnInit();
    component.onWorkLocationSelect('wl-qr');
    component.loadWorkLocations(true);

    expect(component.selectedWorkLocation()?.workLocationId).toBe('wl-qr');
  });

  it('should flag a failed location list load', () => {
    mockAttendanceService.getWorkLocations.mockReturnValue(
      throwError(() => ({ status: 500, error: null })),
    );

    component.ngOnInit();

    expect(component.workLocationState()).toBe('failed');
    expect(component.workLocations()).toEqual([]);
  });
});
