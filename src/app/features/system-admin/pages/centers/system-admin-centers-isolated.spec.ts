import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { SystemAdminCentersComponent } from './system-admin-centers.component';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { OrganizationListItemDto } from '../../../organizations/models/organization-list-item.dto';
import { OrganizationType } from '../../../organizations/models/organization-type.enum';
import { NotificationService } from '../../../../core/services/notification.service';

describe('SystemAdminCentersComponent (Isolated Tests)', () => {
  let component: SystemAdminCentersComponent;
  let mockOrgService: { getOrganizations: any; updateOrganizationStatus: any };
  let mockNotificationService: { showSuccess: any; showError: any; showInfo: any };

  const mockOrgs: OrganizationListItemDto[] = [
    {
      id: '123e4567-e89b-12d3-a456-426614174000',
      name: 'کلینیک پارس',
      code: 'ORG-001',
      organizationType: OrganizationType.Clinic,
      managerFullName: 'علی رضایی',
      managerMobile: '09121112233',
      centerPhone: '02188888888',
      isActive: true,
      createdAtUtc: '2026-10-21T09:25:16.108Z',
    },
    {
      id: '123e4567-e89b-12d3-a456-426614174001',
      name: 'مرکز تصویربرداری شیراز',
      code: 'ORG-002',
      organizationType: OrganizationType.ImagingCenter,
      managerFullName: 'مریم احمدی',
      managerMobile: '09173334455',
      centerPhone: '07133333333',
      isActive: false,
      createdAtUtc: '2026-05-10T10:00:00Z',
    },
  ];

  beforeEach(() => {
    mockOrgService = {
      getOrganizations: vi.fn().mockReturnValue(of(mockOrgs)),
      updateOrganizationStatus: vi.fn().mockImplementation((id: string, request: any) =>
        of({ ...mockOrgs.find((org) => org.id === id), isActive: request.isActive })
      ),
    };

    mockNotificationService = { showSuccess: vi.fn(), showError: vi.fn(), showInfo: vi.fn() };

    const injector = Injector.create({
      providers: [
        { provide: OrganizationService, useValue: mockOrgService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    });

    runInInjectionContext(injector, () => {
      component = new SystemAdminCentersComponent();
    });
  });

  it('should call getOrganizations on init and populate organizations list', () => {
    component.ngOnInit();

    expect(mockOrgService.getOrganizations).toHaveBeenCalledTimes(1);
    expect(component.loading()).toBe(false);
    expect(component.error()).toBeNull();
    expect(component.organizations().length).toBe(2);
    expect(component.filteredOrganizations().length).toBe(2);
  });

  it('should filter organizations by query matching name, code, manager, or phone', () => {
    component.ngOnInit();

    // Match by name
    component.query.set('پارس');
    expect(component.filteredOrganizations().length).toBe(1);
    expect(component.filteredOrganizations()[0].name).toBe('کلینیک پارس');

    // Match by code
    component.query.set('ORG-002');
    expect(component.filteredOrganizations().length).toBe(1);
    expect(component.filteredOrganizations()[0].code).toBe('ORG-002');

    // Match by manager name
    component.query.set('رضایی');
    expect(component.filteredOrganizations().length).toBe(1);

    // Match by phone/mobile
    component.query.set('09173334455');
    expect(component.filteredOrganizations().length).toBe(1);
    expect(component.filteredOrganizations()[0].id).toBe('123e4567-e89b-12d3-a456-426614174001');
  });

  it('should filter organizations by isActive status', () => {
    component.ngOnInit();

    component.filter.set('active');
    expect(component.filteredOrganizations().length).toBe(1);
    expect(component.filteredOrganizations()[0].isActive).toBe(true);

    component.filter.set('inactive');
    expect(component.filteredOrganizations().length).toBe(1);
    expect(component.filteredOrganizations()[0].isActive).toBe(false);

    component.filter.set('all');
    expect(component.filteredOrganizations().length).toBe(2);
  });

  it('should handle API errors and support retry', () => {
    mockOrgService.getOrganizations.mockReturnValue(throwError(() => new Error('Server Error')));

    component.loadOrganizations();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('عملیات انجام نشد. لطفاً دوباره تلاش کنید.');
    expect(component.organizations().length).toBe(0);

    // Retry
    mockOrgService.getOrganizations.mockReturnValue(of(mockOrgs));
    component.loadOrganizations();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBeNull();
    expect(component.organizations().length).toBe(2);
  });

  it('should activate an inactive center from the list only after confirmation', () => {
    component.ngOnInit();
    const inactiveCenter = component.organizations()[1];

    component.requestStatusChange(inactiveCenter);
    expect(component.pendingStatus()?.id).toBe(inactiveCenter.id);
    expect(mockOrgService.updateOrganizationStatus).not.toHaveBeenCalled();

    component.confirmStatusChange();

    expect(mockOrgService.updateOrganizationStatus).toHaveBeenCalledWith(inactiveCenter.id, {
      isActive: true,
      reason: null,
    });
    expect(component.pendingStatus()).toBeNull();
    expect(mockNotificationService.showSuccess).toHaveBeenCalledWith(
      'مرکز با موفقیت فعال شد.'
    );

    component.filter.set('active');
    expect(component.filteredOrganizations().some((org) => org.id === inactiveCenter.id)).toBe(true);
  });

  it('should not deactivate an active center from the list', () => {
    component.ngOnInit();
    const activeCenter = component.organizations()[0];

    component.requestStatusChange(activeCenter);

    expect(component.pendingStatus()).toBeNull();
    component.confirmStatusChange();
    expect(mockOrgService.updateOrganizationStatus).not.toHaveBeenCalled();
    expect(component.organizations()[0].isActive).toBe(true);
  });

  it('should keep the previous center status when the status API fails', () => {
    component.ngOnInit();
    const inactiveCenter = component.organizations()[1];
    mockOrgService.updateOrganizationStatus.mockReturnValue(
      throwError(() => ({ status: 403, error: { detail: 'شما دسترسی لازم را ندارید.' } }))
    );

    component.requestStatusChange(inactiveCenter);
    component.confirmStatusChange();

    expect(component.organizations()[1].isActive).toBe(false);
    expect(component.pendingStatus()).toBeNull();
    expect(mockNotificationService.showError).toHaveBeenCalledWith(
      'شما دسترسی لازم را ندارید.'
    );
  });

  it('should format type labels, manager names, and phones correctly via helper methods', () => {
    expect(component.getTypeLabel(mockOrgs[0])).toBe('کلینیک');
    expect(component.getTypeLabel(mockOrgs[1])).toBe('مرکز تصویربرداری');

    expect(component.getManagerFullName(mockOrgs[0])).toBe('علی رضایی');
    expect(component.getManagerFullName(mockOrgs[1])).toBe('مریم احمدی');

    expect(component.getCenterPhone(mockOrgs[0])).toBe('02188888888');
    expect(component.getCenterPhone(mockOrgs[1])).toBe('07133333333');

    const emptyOrg: OrganizationListItemDto = {
      id: '99',
      name: 'مرکز بدون مشخصات',
      code: 'C-99',
      organizationType: OrganizationType.Clinic,
      isActive: true,
      createdAtUtc: '2026-01-01T00:00:00Z',
    };
    expect(component.getManagerFullName(emptyOrg)).toBe('—');
    expect(component.getCenterPhone(emptyOrg)).toBe('—');
  });
});
