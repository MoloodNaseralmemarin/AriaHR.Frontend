import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SystemAdminCenterDetailsComponent } from './system-admin-center-details.component';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationResponseDto } from '../../../organizations/models/organization-response.dto';
import { OrganizationType } from '../../../organizations/models/organization-type.enum';
import { NotificationService } from '../../../../core/services/notification.service';
import { WorkLocationService } from '../../../center-manager/services/work-location.service';

describe('SystemAdminCenterDetailsComponent (Isolated Tests)', () => {
  let component: SystemAdminCenterDetailsComponent;
  let mockOrgService: {
    getOrganization: any;
    updateOrganizationStatus: any;
    getAttendanceMethod: any;
    updateAttendanceMethod: any;
  };
  let mockWorkLocationService: { getWorkLocations: any };
  let mockToast: { showSuccess: any; showError: any; showInfo: any };
  let mockRoute: {
    snapshot: { paramMap: any };
    paramMap: any;
  };

  const center: OrganizationResponseDto = {
    id: 'org-202',
    name: 'مرکز تخصصی قلبی',
    code: 'C-101',
    nationalIdentifier: null,
    phone: '02188887766',
    address: 'تهران، خیابان ولیعصر',
    managerFirstName: 'مریم',
    managerLastName: 'احمدی',
    managerMobile: '09121112233',
    isActive: true,
    deactivationReason: null,
    organizationType: OrganizationType.Clinic,
    type: OrganizationType.Clinic,
    createdAtUtc: '2026-08-01T00:00:00Z',
  };

  beforeEach(() => {
    mockOrgService = {
      getOrganization: vi.fn().mockReturnValue(of(center)),
      updateOrganizationStatus: vi.fn().mockReturnValue(of({ ...center, isActive: false })),
      getAttendanceMethod: vi
        .fn()
        .mockReturnValue(of({ organizationId: 'org-202', attendanceMethod: 'GpsOnly' })),
      updateAttendanceMethod: vi
        .fn()
        .mockReturnValue(of({ organizationId: 'org-202', attendanceMethod: 'Both' })),
    };

    mockWorkLocationService = {
      getWorkLocations: vi.fn().mockReturnValue(
        of([{ id: 'wl-1', isActive: true, qrCodeEnabled: true }])
      ),
    };

    mockToast = { showSuccess: vi.fn(), showError: vi.fn(), showInfo: vi.fn() };

    mockRoute = {
      snapshot: { paramMap: convertToParamMap({ id: 'org-202' }) },
      paramMap: of(convertToParamMap({ id: 'org-202' })),
    };

    const injector = Injector.create({
      providers: [
        { provide: OrganizationService, useValue: mockOrgService },
        { provide: WorkLocationService, useValue: mockWorkLocationService },
        { provide: ActivatedRoute, useValue: mockRoute },
        { provide: NotificationService, useValue: mockToast },
      ],
    });

    runInInjectionContext(injector, () => {
      component = new SystemAdminCenterDetailsComponent();
    });
  });

  it('loads the center from GET /api/organizations/{id}', () => {
    component.loadCenterDetails();

    expect(mockOrgService.getOrganization).toHaveBeenCalledWith('org-202');
    expect(component.loading()).toBe(false);
    expect(component.error()).toBeNull();
    expect(component.center()?.name).toBe('مرکز تخصصی قلبی');
  });

  it('sets an error when the route has no center id', () => {
    mockRoute.snapshot.paramMap = convertToParamMap({});

    component.loadCenterDetails();

    expect(mockOrgService.getOrganization).not.toHaveBeenCalled();
    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('شناسه مرکز معتبر نیست.');
  });

  it('surfaces a sanitized API failure and allows retry', () => {
    mockOrgService.getOrganization.mockReturnValue(
      throwError(() => new Error('Server error occurred'))
    );

    component.loadCenterDetails();

    expect(component.loading()).toBe(false);
    expect(component.center()).toBeNull();
    expect(component.error()).toBe('عملیات انجام نشد. لطفاً دوباره تلاش کنید.');

    mockOrgService.getOrganization.mockReturnValue(of(center));
    component.loadCenterDetails();

    expect(component.error()).toBeNull();
    expect(component.center()?.id).toBe('org-202');
  });

  it('requires a deactivation reason before opening the confirmation dialog', () => {
    component.loadCenterDetails();

    component.requestStatusChange();

    expect(component.isStatusDialogOpen()).toBe(false);
    expect(mockOrgService.updateOrganizationStatus).not.toHaveBeenCalled();
    expect(component.statusError()).toBe(
      'برای غیرفعال کردن مرکز، دلیل غیرفعال‌سازی را وارد کنید.'
    );
  });

  it('deactivates the center with its reason after confirmation', () => {
    component.loadCenterDetails();
    component.onDeactivationReasonInput({
      target: { value: 'ادغام با مرکز اصلی' },
    } as unknown as Event);

    component.requestStatusChange();
    expect(component.isStatusDialogOpen()).toBe(true);

    component.confirmStatusChange();

    expect(mockOrgService.updateOrganizationStatus).toHaveBeenCalledWith('org-202', {
      isActive: false,
      reason: 'ادغام با مرکز اصلی',
    });
    expect(component.isStatusDialogOpen()).toBe(false);
    expect(component.center()?.isActive).toBe(false);
    expect(mockToast.showSuccess).toHaveBeenCalledWith('مرکز با موفقیت غیرفعال شد.');
  });

  it('reactivates an inactive center without a reason', () => {
    component.loadCenterDetails();
    component.center.set({ ...center, isActive: false });
    mockOrgService.updateOrganizationStatus.mockReturnValue(of({ ...center, isActive: true }));

    component.requestStatusChange();
    component.confirmStatusChange();

    expect(mockOrgService.updateOrganizationStatus).toHaveBeenCalledWith('org-202', {
      isActive: true,
      reason: null,
    });
    expect(component.center()?.isActive).toBe(true);
    expect(mockToast.showSuccess).toHaveBeenCalledWith('مرکز با موفقیت فعال شد.');
  });

  it('keeps the dialog closing and shows the failure inline when the update fails', () => {
    component.loadCenterDetails();
    component.onDeactivationReasonInput({ target: { value: 'دلیل' } } as unknown as Event);
    component.requestStatusChange();
    mockOrgService.updateOrganizationStatus.mockReturnValue(
      throwError(() => ({ status: 403, error: { detail: 'شما دسترسی لازم را ندارید.' } }))
    );

    component.confirmStatusChange();

    expect(component.isStatusDialogOpen()).toBe(false);
    expect(component.statusError()).toBe('شما دسترسی لازم را ندارید.');
    expect(component.center()?.isActive).toBe(true);
  });

  it('formats values, status, manager name and organization type', () => {
    expect(component.getDisplayValue('تهران')).toBe('تهران');
    expect(component.getDisplayValue('   ')).toBe('ثبت نشده');
    expect(component.getStatusLabel(true)).toBe('فعال');
    expect(component.getStatusLabel(false)).toBe('غیرفعال');
    expect(component.getManagerFullName(center)).toBe('مریم احمدی');
    expect(component.getManagerFullName({ id: 'x', isActive: true })).toBe('ثبت نشده');
    expect(component.getTypeLabel(center)).toBe('کلینیک');
    expect(component.getTypeLabel({ id: 'x', isActive: true, type: OrganizationType.Pharmacy })).toBe(
      'داروخانه'
    );
  });

  it('loads the persisted attendance method and saves the new one', () => {
    component.loadCenterDetails();

    expect(mockOrgService.getAttendanceMethod).toHaveBeenCalledWith('org-202');
    expect(component.attendanceMethod()).toBe('GPS_ONLY');
    expect(component.savedAttendanceMethod()).toBe('GPS_ONLY');
    expect(component.canSaveMethod()).toBe(false);

    component.onAttendanceMethodChange('GPS_AND_QR');
    expect(component.methodIsDirty()).toBe(true);
    expect(component.canSaveMethod()).toBe(true);

    component.saveAttendanceMethod();

    expect(mockOrgService.updateAttendanceMethod).toHaveBeenCalledWith('org-202', 2);
    expect(component.savedAttendanceMethod()).toBe('GPS_AND_QR');
    expect(component.canSaveMethod()).toBe(false);
  });

  it('blocks GPS_AND_QR when no active work location has QR enabled', () => {
    mockWorkLocationService.getWorkLocations.mockReturnValue(
      of([{ id: 'wl-1', isActive: true, qrCodeEnabled: false }])
    );

    component.loadCenterDetails();
    component.onAttendanceMethodChange('GPS_AND_QR');

    expect(component.qrConfigurationIncomplete()).toBe(true);
    expect(component.methodRequiresQrConfiguration()).toBe(true);
    expect(component.canSaveMethod()).toBe(false);

    component.saveAttendanceMethod();

    expect(mockOrgService.updateAttendanceMethod).not.toHaveBeenCalled();
  });

  it('keeps the saved method unchanged when the update fails', () => {
    mockOrgService.updateAttendanceMethod.mockReturnValue(
      throwError(() => ({ status: 403, error: { detail: 'شما دسترسی لازم را ندارید.' } }))
    );

    component.loadCenterDetails();
    component.onAttendanceMethodChange('GPS_AND_QR');
    component.saveAttendanceMethod();

    expect(component.savedAttendanceMethod()).toBe('GPS_ONLY');
    expect(component.methodError()).toBe('شما دسترسی لازم را ندارید.');
    expect(component.methodIsDirty()).toBe(true);
  });
});
