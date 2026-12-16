import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { EmployeeAttendanceComponent } from './employee-attendance.component';
import { AttendanceService } from '../../services/attendance.service';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  AttendanceWorkLocationDto,
} from '../../models/employee-attendance.models';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('EmployeeAttendanceComponent trusted-device signing', () => {
  let mockAttendanceService: {
    getCurrentAttendance: ReturnType<typeof vi.fn>;
    getMyAttendanceHistory: ReturnType<typeof vi.fn>;
    getWorkLocations: ReturnType<typeof vi.fn>;
    scanAttendance: ReturnType<typeof vi.fn>;
  };
  let mockFlow: {
    hasActiveDevice: ReturnType<typeof vi.fn>;
    createAttendanceProof: ReturnType<typeof vi.fn>;
    markRevoked: ReturnType<typeof vi.fn>;
  };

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

  const openRecord: AttendanceRecordDto = {
    id: 'att-1',
    organizationId: 'org-1',
    employeeId: 'emp-1',
    checkInTime: new Date().toISOString(),
    workLocationId: 'wl-gps',
    method: 'GpsOnly',
    status: 'Present',
    isWithinGeofence: true,
    createdAtUtc: new Date().toISOString(),
  };

  const successResponse: AttendanceScanResponseDto = {
    success: true,
    code: 'ATTENDANCE_REGISTERED',
    message: 'حضور شما با موفقیت ثبت شد',
    data: { attendanceAction: 'CheckIn', isReplay: false },
  };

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

  function createComponent(): EmployeeAttendanceComponent {
    const injector = Injector.create({
      providers: [
        { provide: AttendanceService, useValue: mockAttendanceService },
        { provide: PersianDateService, useValue: { getTodayFormatted: () => 'امروز' } },
        {
          provide: DestroyRef,
          useValue: { onDestroy: () => () => undefined } as unknown as DestroyRef,
        },
        { provide: TrustedDeviceFlowService, useValue: mockFlow },
      ],
    });

    let comp!: EmployeeAttendanceComponent;
    runInInjectionContext(injector, () => {
      comp = new EmployeeAttendanceComponent();
    });
    return comp;
  }

  function prepare(): EmployeeAttendanceComponent {
    const component = createComponent();
    component.ngOnInit();
    component.onWorkLocationSelect('wl-gps');
    component.onStartScan();
    return component;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockAttendanceService = {
      getCurrentAttendance: vi.fn().mockReturnValue(of(null)),
      getMyAttendanceHistory: vi.fn().mockReturnValue(of([])),
      getWorkLocations: vi.fn().mockReturnValue(of([workLocation])),
      scanAttendance: vi.fn().mockReturnValue(of(successResponse)),
    };
    mockFlow = {
      hasActiveDevice: vi.fn().mockReturnValue(true),
      createAttendanceProof: vi.fn().mockResolvedValue({
        deviceId: 'dev-1',
        challengeId: 'challenge-1',
        signature: 'sig-1',
      }),
      markRevoked: vi.fn(),
    };
    mockValidReading();
  });

  it('sends deviceId, challengeId and signature when the device is Active', async () => {
    const component = prepare();

    component.onConfirmAttendance();
    await flush();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);
    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.deviceId).toBe('dev-1');
    expect(payload.challengeId).toBe('challenge-1');
    expect(payload.signature).toBe('sig-1');
    expect(payload.workLocationId).toBe('wl-gps');
    expect(component.viewState()).toBe('success');
  });

  it('falls back to no device fields when the proof is null', async () => {
    mockFlow.createAttendanceProof.mockResolvedValue(null);
    const component = prepare();

    component.onConfirmAttendance();
    await flush();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.deviceId).toBeUndefined();
    expect(payload.challengeId).toBeUndefined();
    expect(payload.signature).toBeUndefined();
    expect(component.viewState()).toBe('success');
  });

  it('falls back to no device fields when signing throws on the client', async () => {
    mockFlow.createAttendanceProof.mockRejectedValue(new Error('Web Crypto failed'));
    const component = prepare();

    component.onConfirmAttendance();
    await flush();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);
    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.deviceId).toBeUndefined();
    expect(payload.challengeId).toBeUndefined();
    expect(payload.signature).toBeUndefined();
    expect(component.viewState()).toBe('success');
  });

  it('does not request a proof when the device is not Active', async () => {
    mockFlow.hasActiveDevice.mockReturnValue(false);
    const component = prepare();

    component.onConfirmAttendance();
    await flush();

    expect(mockFlow.createAttendanceProof).not.toHaveBeenCalled();
    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.deviceId).toBeUndefined();
    expect(component.viewState()).toBe('success');
  });

  it('retries exactly once with a fresh challenge on CHALLENGE_INVALID', async () => {
    mockFlow.createAttendanceProof
      .mockResolvedValueOnce({
        deviceId: 'dev-1',
        challengeId: 'challenge-1',
        signature: 'sig-1',
      })
      .mockResolvedValueOnce({
        deviceId: 'dev-1',
        challengeId: 'challenge-2',
        signature: 'sig-2',
      });
    mockAttendanceService.scanAttendance
      .mockReturnValueOnce(
        throwError(() => ({
          status: 403,
          error: { success: false, code: 'CHALLENGE_INVALID', message: 'چالش نامعتبر است' },
        })),
      )
      .mockReturnValueOnce(of(successResponse));

    const component = prepare();
    component.onConfirmAttendance();
    await flush();
    await flush();

    expect(mockFlow.createAttendanceProof).toHaveBeenCalledTimes(2);
    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(2);
    expect(mockAttendanceService.scanAttendance.mock.calls[0][0].challengeId).toBe('challenge-1');
    expect(mockAttendanceService.scanAttendance.mock.calls[1][0].challengeId).toBe('challenge-2');
    expect(mockAttendanceService.scanAttendance.mock.calls[1][0].signature).toBe('sig-2');
    expect(component.viewState()).toBe('success');
  });

  it('stops after one retry when CHALLENGE_INVALID repeats', async () => {
    mockFlow.createAttendanceProof
      .mockResolvedValueOnce({ deviceId: 'dev-1', challengeId: 'challenge-1', signature: 'sig-1' })
      .mockResolvedValueOnce({ deviceId: 'dev-1', challengeId: 'challenge-2', signature: 'sig-2' })
      .mockResolvedValue({ deviceId: 'dev-1', challengeId: 'challenge-3', signature: 'sig-3' });
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: { success: false, code: 'CHALLENGE_INVALID', message: null },
      })),
    );

    const component = prepare();
    component.onConfirmAttendance();
    await flush();
    await flush();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(2);
    expect(mockFlow.createAttendanceProof).toHaveBeenCalledTimes(2);
    expect(component.viewState()).toBe('error');
    expect(component.canRetry()).toBe(true);
    expect(component.errorMessage()).toBe('چالش امنیتی منقضی یا استفاده شده است. لطفاً دوباره تلاش کنید.');
  });

  it('shows the server message on SIGNATURE_INVALID and offers one retry without a loop', async () => {
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: { success: false, code: 'SIGNATURE_INVALID', message: 'امضای دستگاه تأیید نشد.' },
      })),
    );

    const component = prepare();
    component.onConfirmAttendance();
    await flush();
    await flush();

    expect(mockAttendanceService.scanAttendance).toHaveBeenCalledTimes(1);
    expect(mockFlow.createAttendanceProof).toHaveBeenCalledTimes(1);
    expect(component.viewState()).toBe('error');
    expect(component.canRetry()).toBe(true);
    expect(component.errorMessage()).toBe('امضای دستگاه تأیید نشد.');
  });

  it('shows the DEVICE_REVOKED message and marks the local device revoked', async () => {
    mockAttendanceService.scanAttendance.mockReturnValue(
      throwError(() => ({
        status: 403,
        error: { success: false, code: 'DEVICE_REVOKED', message: null },
      })),
    );

    const component = prepare();
    component.onConfirmAttendance();
    await flush();

    expect(mockFlow.markRevoked).toHaveBeenCalledTimes(1);
    expect(component.errorMessage()).toBe(
      'دسترسی این دستگاه لغو شده است. لطفاً دستگاه را دوباره ثبت کنید.',
    );
    expect(component.canRetry()).toBe(false);
  });

  it('shows its own message for DEVICE_REQUIRED and DEVICE_NOT_TRUSTED when no server text exists', async () => {
    for (const [code, expected] of [
      ['DEVICE_REQUIRED', 'اطلاعات دستگاه ناقص است. صفحه را به‌روزرسانی کنید و دوباره تلاش کنید.'],
      ['DEVICE_NOT_TRUSTED', 'این دستگاه تأیید نشده است. دستگاه باید توسط مدیر مرکز فعال شود.'],
    ] as const) {
      mockAttendanceService.scanAttendance.mockReturnValue(
        throwError(() => ({ status: 403, error: { success: false, code, message: null } })),
      );
      const component = prepare();
      component.onConfirmAttendance();
      await flush();

      expect(component.errorMessage()).toBe(expected);
    }
  });

  it('uses the open check-in location for check-out with signed fields', async () => {
    mockAttendanceService.getCurrentAttendance.mockReturnValue(of(openRecord));
    const component = prepare();

    component.onConfirmAttendance();
    await flush();

    const payload = mockAttendanceService.scanAttendance.mock.calls[0][0];
    expect(payload.attendanceAction).toBe('CheckOut');
    expect(payload.workLocationId).toBe('wl-gps');
    expect(payload.deviceId).toBe('dev-1');
  });
});
