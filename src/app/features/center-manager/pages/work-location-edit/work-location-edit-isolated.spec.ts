import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder, NonNullableFormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

import { CenterManagerWorkLocationEditComponent } from './work-location-edit.component';
import { WorkLocationService } from '../../services/work-location.service';
import { NotificationService } from '../../../../core/services/notification.service';

describe('CenterManagerWorkLocationEditComponent (Isolated Unit Tests)', () => {
  const workLocationService = {
    getWorkLocationById: vi.fn(),
    getQrCodeSettings: vi.fn(),
    updateWorkLocation: vi.fn(),
  };
  const notificationService = { showSuccess: vi.fn() };
  const route = {
    paramMap: of(convertToParamMap({ id: 'wl-1' })),
  };

  function workLocation(method: unknown, overrides: Record<string, unknown> = {}) {
    return {
      id: 'wl-1',
      organizationId: 'org-1',
      name: 'دفتر مرکزی',
      latitude: 35.7,
      longitude: 51.3,
      allowedRadiusInMeters: 200,
      isActive: true,
      attendanceVerificationMethod: method,
      qrCodeMode: 'Static',
      qrCodeEnabled: true,
      qrRotationIntervalMinutes: 5,
      createdAtUtc: '2026-10-03T12:00:00Z',
      ...overrides,
    };
  }

  const qrSettings = {
    workLocationId: 'wl-1',
    qrCodeMode: 'Static',
    qrCodeEnabled: true,
    rotationIntervalMinutes: 5,
    minRotationIntervalMinutes: 1,
    maxRotationIntervalMinutes: 1440,
    defaultRotationIntervalMinutes: 5,
    lastGeneratedAtUtc: null,
    isDynamic: false,
  };

  function createComponent(): CenterManagerWorkLocationEditComponent {
    const injector = Injector.create({
      providers: [
        { provide: NonNullableFormBuilder, useValue: new FormBuilder().nonNullable },
        { provide: WorkLocationService, useValue: workLocationService },
        { provide: NotificationService, useValue: notificationService },
        { provide: ActivatedRoute, useValue: route },
        {
          provide: DestroyRef,
          useValue: { onDestroy: () => () => undefined } as unknown as DestroyRef,
        },
      ],
    });

    let comp!: CenterManagerWorkLocationEditComponent;
    runInInjectionContext(injector, () => {
      comp = new CenterManagerWorkLocationEditComponent();
      comp.ngOnInit();
    });
    return comp;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    workLocationService.getQrCodeSettings.mockReturnValue(of(qrSettings));
    workLocationService.updateWorkLocation.mockReturnValue(of(workLocation('GPS_ONLY')));
  });

  it('should load the persisted GPS_ONLY method into the edit form', () => {
    workLocationService.getWorkLocationById.mockReturnValue(of(workLocation('GPS_ONLY')));

    const comp = createComponent();

    expect(workLocationService.getWorkLocationById).toHaveBeenCalledWith('wl-1');
    expect(comp.form.controls.attendanceVerificationMethod.value).toBe('GPS_ONLY');
    expect(comp.unsupportedAttendanceMethod()).toBeNull();
  });

  it('should normalize a legacy GPS_AND_QR value to QR_CODE_AND_GPS', () => {
    workLocationService.getWorkLocationById.mockReturnValue(of(workLocation('GPS_AND_QR')));

    const comp = createComponent();

    expect(comp.form.controls.attendanceVerificationMethod.value).toBe('QR_CODE_AND_GPS');
  });

  it('should send the switched method in the update request', () => {
    workLocationService.getWorkLocationById.mockReturnValue(of(workLocation('GPS_ONLY')));

    const comp = createComponent();
    comp.form.controls.attendanceVerificationMethod.setValue('QR_CODE_AND_GPS');
    comp.onSubmit();

    expect(workLocationService.updateWorkLocation).toHaveBeenCalledWith('wl-1', {
      name: 'دفتر مرکزی',
      latitude: 35.7,
      longitude: 51.3,
      allowedRadiusInMeters: 200,
      isActive: true,
      attendanceVerificationMethod: 'QR_CODE_AND_GPS',
    });
  });

  it('should not guess a method when the API value is unknown', () => {
    workLocationService.getWorkLocationById.mockReturnValue(of(workLocation('SOMETHING_NEW')));

    const comp = createComponent();

    expect(comp.form.controls.attendanceVerificationMethod.value).toBeNull();
    expect(comp.form.controls.attendanceVerificationMethod.invalid).toBe(true);
    expect(comp.unsupportedAttendanceMethod()).toBe('SOMETHING_NEW');

    comp.onSubmit();
    expect(workLocationService.updateWorkLocation).not.toHaveBeenCalled();
  });
});
