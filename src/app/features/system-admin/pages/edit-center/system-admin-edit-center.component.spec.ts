import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder, NonNullableFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { SystemAdminEditCenterComponent } from './system-admin-edit-center.component';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { OrganizationResponseDto } from '../../../organizations/models/organization-response.dto';
import { OrganizationType } from '../../../organizations/models/organization-type.enum';

describe('SystemAdminEditCenterComponent (Isolated Unit Tests)', () => {
  const CENTER_ID = '123e4567-e89b-12d3-a456-426614174000';

  const mockOrganizationService = {
    getOrganization: vi.fn(),
    updateOrganization: vi.fn(),
  };

  const mockRouter = {
    navigate: vi.fn(),
  };

  const mockToast = {
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showInfo: vi.fn(),
  };

  const sampleCenter: OrganizationResponseDto = {
    id: CENTER_ID,
    name: 'کلینیک سلامت',
    code: 'C-101',
    nationalIdentifier: '14001234567',
    phone: '02166667777',
    address: 'خیابان آزادی',
    managerFirstName: 'مریم',
    managerLastName: 'حسینی',
    managerMobile: '09129876543',
    isActive: true,
    organizationType: OrganizationType.Clinic,
    type: OrganizationType.Clinic,
    createdAtUtc: '2026-10-21T09:25:16.108Z',
    createdByUserId: null,
  };

  function createComponent(routeId: string | null = CENTER_ID): SystemAdminEditCenterComponent {
    const activatedRoute = {
      snapshot: { paramMap: { get: (key: string) => (key === 'id' ? routeId : null) } },
    };

    const injector = Injector.create({
      providers: [
        FormBuilder,
        { provide: NonNullableFormBuilder, useValue: new FormBuilder().nonNullable },
        { provide: OrganizationService, useValue: mockOrganizationService },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: NotificationService, useValue: mockToast },
      ],
    });

    return runInInjectionContext(injector, () => new SystemAdminEditCenterComponent());
  }

  function createLoadedComponent(): SystemAdminEditCenterComponent {
    const comp = createComponent();
    comp.ngOnInit();
    return comp;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockOrganizationService.getOrganization.mockReturnValue(of(sampleCenter));
    mockOrganizationService.updateOrganization.mockReturnValue(of(sampleCenter));
  });

  it('loads the center and fills every editable field with its current value', () => {
    const comp = createLoadedComponent();

    expect(mockOrganizationService.getOrganization).toHaveBeenCalledWith(CENTER_ID);
    expect(comp.loading()).toBe(false);
    expect(comp.loadError()).toBeNull();
    expect(comp.form.getRawValue()).toEqual({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      address: 'خیابان آزادی',
      phone: '02166667777',
    });
    // Manager identity is shown read-only.
    expect(comp.managerFullName()).toBe('مریم حسینی');
    expect(comp.managerMobile()).toBe('09129876543');
  });

  it('reports a missing route id without calling the API', () => {
    const comp = createComponent(null);
    comp.ngOnInit();

    expect(mockOrganizationService.getOrganization).not.toHaveBeenCalled();
    expect(comp.loadError()).toBe('شناسه مرکز معتبر نیست.');
    expect(comp.loading()).toBe(false);
  });

  it('shows a load error when the center does not exist', () => {
    mockOrganizationService.getOrganization.mockReturnValue(
      throwError(() => ({ status: 404, error: { title: 'یافت نشد', detail: 'مرکز مورد نظر یافت نشد.' } }))
    );

    const comp = createLoadedComponent();

    expect(comp.loading()).toBe(false);
    expect(comp.loadError()).toBe('مرکز مورد نظر یافت نشد.');
    expect(comp.form.get('centerName')?.value).toBe('');
  });

  it('submits trimmed values, keeps the unlisted national identifier and navigates to the details page', () => {
    const comp = createLoadedComponent();
    comp.form.patchValue({
      centerName: '  کلینیک سلامت نو  ',
      centerCode: '  C-202  ',
      centerType: '2',
      address: '  خیابان ولیعصر  ',
      phone: '02155556666',
    });

    comp.onSubmit();

    expect(mockOrganizationService.updateOrganization).toHaveBeenCalledWith(
      CENTER_ID,
      {
        name: 'کلینیک سلامت نو',
        code: 'C-202',
        type: OrganizationType.ImagingCenter,
        nationalIdentifier: '14001234567',
        phone: '02155556666',
        address: 'خیابان ولیعصر',
      },
      expect.anything()
    );
    expect(mockToast.showSuccess).toHaveBeenCalledWith('اطلاعات مرکز با موفقیت به‌روزرسانی شد.');
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/system-admin/centers', CENTER_ID]);
    expect(comp.saving()).toBe(false);
  });

  it('does not submit an invalid form', () => {
    const comp = createLoadedComponent();
    comp.form.patchValue({ centerName: '', centerCode: '' });

    comp.onSubmit();

    expect(mockOrganizationService.updateOrganization).not.toHaveBeenCalled();
    expect(comp.form.get('centerName')?.touched).toBe(true);
  });

  it('prevents a second submission while the first one is in flight', () => {
    const subject = new Subject<OrganizationResponseDto>();
    mockOrganizationService.updateOrganization.mockReturnValue(subject.asObservable());

    const comp = createLoadedComponent();
    comp.onSubmit();
    expect(comp.saving()).toBe(true);

    comp.onSubmit();
    expect(mockOrganizationService.updateOrganization).toHaveBeenCalledTimes(1);

    subject.next(sampleCenter);
    subject.complete();
    expect(comp.saving()).toBe(false);
  });

  it('shows a duplicate name reported only in detail under the name field, without a banner', () => {
    mockOrganizationService.updateOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { title: 'ورودی نامعتبر', status: 400, detail: 'مرکزی با این نام قبلاً ثبت شده است.' },
      }))
    );

    const comp = createLoadedComponent();
    comp.onSubmit();

    expect(comp.form.get('centerName')?.getError('serverError')).toBe(
      'مرکزی با این نام قبلاً ثبت شده است.'
    );
    expect(mockToast.showError).toHaveBeenCalledWith('مرکزی با این نام قبلاً ثبت شده است.');
  });

  it('shows a duplicate code reported only in detail under the code field', () => {
    mockOrganizationService.updateOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'ورودی نامعتبر',
          status: 400,
          detail: 'کدی با این مقدار قبلاً برای مرکز دیگری ثبت شده است.',
        },
      }))
    );

    const comp = createLoadedComponent();
    comp.onSubmit();

    expect(comp.form.get('centerCode')?.getError('serverError')).toBe('کد مرکز قبلاً ثبت شده است.');
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('shows a duplicate phone reported only in detail under the phone field', () => {
    mockOrganizationService.updateOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'ورودی نامعتبر',
          status: 400,
          detail: 'شماره تماس وارد شده قبلاً برای مرکز دیگری ثبت شده است.',
        },
      }))
    );

    const comp = createLoadedComponent();
    comp.onSubmit();

    expect(comp.form.get('phone')?.getError('serverError')).toBe(
      'شماره تماس مرکز قبلاً ثبت شده است.'
    );
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('maps backend field errors onto the matching controls', () => {
    mockOrganizationService.updateOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'One or more validation errors occurred.',
          errors: {
            Name: ['مرکزی با این نام ثبت شده است.'],
            Code: ['کد مرکز نمی‌تواند بیشتر از 50 کاراکتر باشد.'],
          },
        },
      }))
    );

    const comp = createLoadedComponent();
    comp.onSubmit();

    expect(comp.form.get('centerName')?.getError('serverError')).toBe(
      'مرکزی با این نام قبلاً ثبت شده است.'
    );
    expect(comp.form.get('centerCode')?.getError('serverError')).toBe(
      'حداکثر ۵۰ کاراکتر مجاز است.'
    );
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('shows a message it cannot attach to a control in the general banner only once', () => {
    mockOrganizationService.updateOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { title: 'ورودی نامعتبر', status: 400, detail: 'امکان ویرایش این مرکز وجود ندارد.' },
      }))
    );

    const comp = createLoadedComponent();
    comp.onSubmit();

    expect(mockToast.showError).toHaveBeenCalledWith('امکان ویرایش این مرکز وجود ندارد.');
  });

  it('clears the server error of a field as soon as the user edits it', () => {
    mockOrganizationService.updateOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { title: 'ورودی نامعتبر', status: 400, detail: 'مرکزی با این نام قبلاً ثبت شده است.' },
      }))
    );

    const comp = createLoadedComponent();
    comp.onSubmit();
    expect(comp.form.get('centerName')?.getError('serverError')).toBeTruthy();

    comp.form.patchValue({ centerName: 'کلینیک دیگری' });

    expect(comp.form.get('centerName')?.getError('serverError')).toBeFalsy();
  });
});
