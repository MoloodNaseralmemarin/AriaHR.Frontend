import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SystemAdminCenterDetailsComponent } from './system-admin-center-details.component';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationResponseDto } from '../../../organizations/models/organization-response.dto';
import { OrganizationType } from '../../../organizations/models/organization-type.enum';

describe('SystemAdminCenterDetailsComponent (Isolated Tests)', () => {
  let component: SystemAdminCenterDetailsComponent;
  let mockOrgService: {
    getOrganization: any;
    updateOrganization: any;
    updateOrganizationStatus: any;
  };
  let mockRoute: {
    snapshot: { paramMap: any; queryParamMap: any };
    paramMap: any;
  };

  const mockCenter: OrganizationResponseDto = {
    id: 'org-202',
    name: 'مرکز تخصصی قلبی',
    code: 'C-101',
    organizationType: OrganizationType.Clinic,
    type: OrganizationType.Clinic,
    nationalIdentifier: '1234567890',
    phone: '02188887766',
    address: 'تهران، خیابان ولیعصر',
    managerFirstName: 'علی',
    managerLastName: 'رضایی',
    managerMobile: '09121112233',
    isManagerLoginEnabled: true,
    isActive: true,
    createdAtUtc: '2026-05-10T10:00:00Z',
  };

  beforeEach(() => {
    mockOrgService = {
      getOrganization: vi.fn().mockReturnValue(of({ ...mockCenter })),
      updateOrganization: vi.fn().mockReturnValue(of({ ...mockCenter, name: 'نام جدید' })),
      updateOrganizationStatus: vi
        .fn()
        .mockReturnValue(of({ ...mockCenter, isActive: false, deactivationReason: 'پایان قرارداد' })),
    };

    mockRoute = {
      snapshot: {
        paramMap: convertToParamMap({ id: 'org-202' }),
        queryParamMap: convertToParamMap({}),
      },
      paramMap: of(convertToParamMap({ id: 'org-202' })),
    };

    const injector = Injector.create({
      providers: [
        { provide: OrganizationService, useValue: mockOrgService },
        { provide: ActivatedRoute, useValue: mockRoute },
        { provide: FormBuilder, useValue: new FormBuilder() },
      ],
    });

    runInInjectionContext(injector, () => {
      component = new SystemAdminCenterDetailsComponent();
    });
  });

  it('loads center details from the organization-by-id endpoint', () => {
    component.ngOnInit();

    expect(mockOrgService.getOrganization).toHaveBeenCalledWith('org-202');
    expect(component.loading()).toBe(false);
    expect(component.error()).toBeNull();
    expect(component.center()?.name).toBe('مرکز تخصصی قلبی');
  });

  it('reports an error when the route has no center id', () => {
    mockRoute.snapshot.paramMap = convertToParamMap({});

    component.loadCenterDetails();

    expect(component.loading()).toBe(false);
    expect(component.center()).toBeNull();
    expect(component.error()).toBe('شناسه مرکز معتبر نیست.');
  });

  it('surfaces API errors and allows retry', () => {
    mockOrgService.getOrganization.mockReturnValueOnce(throwError(() => new Error('offline')));

    component.loadCenterDetails();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('عملیات انجام نشد. لطفاً دوباره تلاش کنید.');

    mockOrgService.getOrganization.mockReturnValueOnce(of({ ...mockCenter }));
    component.loadCenterDetails();

    expect(component.error()).toBeNull();
    expect(component.center()).toEqual(mockCenter);
  });

  it('formats missing values and login eligibility from backend flags', () => {
    expect(component.getDisplayValue('تهران')).toBe('تهران');
    expect(component.getDisplayValue('   ')).toBe('ثبت نشده');
    expect(component.getStatusLabel(false)).toBe('غیرفعال');
    expect(component.getLoginEligibilityLabel(mockCenter)).toBe('حساب مدیر فعال و مجاز به ورود');
    expect(
      component.getLoginEligibilityLabel({ ...mockCenter, isManagerLoginEnabled: false })
    ).toBe('حساب مدیر برای ورود فعال نیست');
  });

  it('opens edit with the loaded values and saves through the update endpoint', () => {
    component.center.set({ ...mockCenter });
    component.openEdit();

    expect(component.isEditOpen()).toBe(true);
    expect(component.editForm.getRawValue().name).toBe('مرکز تخصصی قلبی');
    expect(component.editForm.getRawValue().code).toBe('C-101');
    expect(component.editForm.getRawValue().phone).toBe('02188887766');

    component.editForm.patchValue({ name: 'نام جدید' });
    component.saveEdit();

    expect(mockOrgService.updateOrganization).toHaveBeenCalledWith(
      'org-202',
      expect.objectContaining({ name: 'نام جدید', code: 'C-101' })
    );
    expect(component.center()?.name).toBe('نام جدید');
    expect(component.isEditOpen()).toBe(false);
  });

  it('requires a reason before deactivating and sends it to the API', () => {
    component.center.set({ ...mockCenter });

    component.requestStatusChange(false);
    expect(component.isStatusDialogOpen()).toBe(true);

    component.confirmStatusChange();
    expect(component.statusError()).toBe('دلیل غیرفعال‌سازی الزامی است.');
    expect(mockOrgService.updateOrganizationStatus).not.toHaveBeenCalled();

    component.deactivationReason.set('پایان قرارداد');
    component.confirmStatusChange();

    expect(mockOrgService.updateOrganizationStatus).toHaveBeenCalledWith('org-202', {
      isActive: false,
      reason: 'پایان قرارداد',
    });
    expect(component.center()?.isActive).toBe(false);
    expect(component.isStatusDialogOpen()).toBe(false);
  });

  it('activates a center without requiring a reason', () => {
    component.center.set({ ...mockCenter, isActive: false });
    mockOrgService.updateOrganizationStatus.mockReturnValueOnce(
      of({ ...mockCenter, isActive: true })
    );

    component.requestStatusChange(true);
    component.confirmStatusChange();

    expect(mockOrgService.updateOrganizationStatus).toHaveBeenCalledWith('org-202', {
      isActive: true,
      reason: null,
    });
    expect(component.center()?.isActive).toBe(true);
  });
});
