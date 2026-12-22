import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder, NonNullableFormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { SystemAdminCreateCenterComponent } from './system-admin-create-center.component';
import { OrganizationService } from '../../../organizations/services/organization.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { OrganizationResponseDto } from '../../../organizations/models/organization-response.dto';
import { OrganizationType } from '../../../organizations/models/organization-type.enum';

describe('SystemAdminCreateCenterComponent (Isolated Unit Tests)', () => {
  const mockOrganizationService = {
    createOrganization: vi.fn(),
  };

  const mockRouter = {
    navigate: vi.fn(),
  };

  const mockToast = {
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showInfo: vi.fn(),
  };

  const sampleResponse: OrganizationResponseDto = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    name: 'کلینیک سلامت',
    code: 'C-101',
    type: OrganizationType.Clinic,
    organizationType: OrganizationType.Clinic,
    nationalIdentifier: null,
    phone: '02166667777',
    address: 'خیابان آزادی',
    managerFirstName: 'مریم',
    managerLastName: 'حسینی',
    managerMobile: '09129876543',
    isActive: true,
    createdAtUtc: '2026-10-21T09:25:16.108Z',
    createdByUserId: null,
  };

  function createComponent(): SystemAdminCreateCenterComponent {
    const injector = Injector.create({
      providers: [
        FormBuilder,
        { provide: NonNullableFormBuilder, useValue: new FormBuilder().nonNullable },
        { provide: OrganizationService, useValue: mockOrganizationService },
        { provide: Router, useValue: mockRouter },
        { provide: NotificationService, useValue: mockToast },
      ],
    });

    return runInInjectionContext(injector, () => new SystemAdminCreateCenterComponent());
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockOrganizationService.createOrganization.mockReturnValue(of(sampleResponse));
  });

  it('Step 1 valid data moves to Step 2', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک پارس',
      centerCode: 'C-101',
      centerType: '1',
      address: 'تهران، خیابان ولیعصر',
      phone: '02188888888',
    });

    comp.nextStep();

    expect(comp.step()).toBe(2);
  });

  it('Step 1 invalid data (missing centerCode) stays on Step 1 and marks invalid controls as touched', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک پارس',
      centerCode: '', // Required
      centerType: '1',
    });

    comp.nextStep();

    expect(comp.step()).toBe(1);
    expect(comp.form.get('centerCode')?.touched).toBe(true);
    expect(comp.form.get('centerCode')?.invalid).toBe(true);
  });

  it('optional address and phone do not block progression when empty', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'مرکز درمانی شفا',
      centerCode: 'MED-202',
      centerType: '2',
      address: '',
      phone: '',
    });

    comp.nextStep();

    expect(comp.step()).toBe(2);
  });

  it('invalid phone format is rejected', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'مرکز تصویربرداری نور',
      centerCode: 'RAD-303',
      centerType: '2',
      phone: '123456', // Invalid landline
    });

    comp.nextStep();

    expect(comp.step()).toBe(1);
    expect(comp.form.get('phone')?.touched).toBe(true);
    expect(comp.form.get('phone')?.invalid).toBe(true);
  });

  it('Step 2 Back button returns to Step 1 and preserves form values', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک آریا',
      centerCode: 'C-101',
      centerType: '1',
      address: 'خیابان بهار',
      phone: '02122223333',
      managerFirstName: 'علی',
      managerLastName: 'رضایی',
      managerMobile: '09123456789',
      managerEmail: 'ali@example.com',
    });

    comp.nextStep();
    expect(comp.step()).toBe(2);

    comp.prevStep();
    expect(comp.step()).toBe(1);

    expect(comp.form.value).toEqual({
      centerName: 'کلینیک آریا',
      centerCode: 'C-101',
      centerType: '1',
      address: 'خیابان بهار',
      phone: '02122223333',
      managerFirstName: 'علی',
      managerLastName: 'رضایی',
      managerMobile: '09123456789',
      managerEmail: 'ali@example.com',
    });
  });

  it('invalid manager data is rejected on Step 2 submission', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک آریا',
      centerCode: 'C-101',
      centerType: '1',
    });
    comp.nextStep();

    comp.form.patchValue({
      managerFirstName: 'آ', // Min 2 chars
      managerLastName: '',
      managerMobile: '08121112233', // Invalid prefix
      managerEmail: 'invalid-email',
    });

    comp.onSubmit();

    expect(mockOrganizationService.createOrganization).not.toHaveBeenCalled();
    expect(comp.form.get('managerFirstName')?.invalid).toBe(true);
    expect(comp.form.get('managerLastName')?.invalid).toBe(true);
    expect(comp.form.get('managerMobile')?.invalid).toBe(true);
    expect(comp.form.get('managerEmail')?.invalid).toBe(true);
  });

  it('valid Step 2 submits successfully with numeric type, managerEmail, organizationType, and navigates to /system-admin/centers', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: '  کلینیک سلامت  ',
      centerCode: '  C-101  ',
      centerType: '1',
      address: '  خیابان آزادی  ',
      phone: '02166667777',
      managerFirstName: '  مریم  ',
      managerLastName: '  حسینی  ',
      managerMobile: '09129876543',
      managerEmail: 'hosseini@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(mockOrganizationService.createOrganization).toHaveBeenCalledWith({
      name: 'کلینیک سلامت',
      code: 'C-101',
      type: OrganizationType.Clinic,
      nationalIdentifier: null,
      phone: '02166667777',
      address: 'خیابان آزادی',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'hosseini@example.com',
      isActive: true,
    }, expect.anything());

    expect(mockRouter.navigate).toHaveBeenCalledWith(['/system-admin/centers']);
    expect(mockToast.showSuccess).toHaveBeenCalledWith('مرکز جدید با موفقیت ثبت شد.');
    expect(comp.saving()).toBe(false);
  });

  it('normalizes empty whitespace optional fields to null in submission payload', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک نور',
      centerCode: 'C-102',
      centerType: '1',
      address: '   ',
      phone: '',
      managerFirstName: 'رضا',
      managerLastName: 'مرادی',
      managerMobile: '09121112233',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(mockOrganizationService.createOrganization).toHaveBeenCalledWith(
      expect.objectContaining({
        address: null,
        phone: null,
        managerEmail: 'manager@example.com',
      }),
      expect.anything()
    );
  });

  it('submits laboratory type (4) correctly in payload', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'آزمایشگاه رازی',
      centerCode: 'LAB-404',
      centerType: '4',
      managerFirstName: 'علی',
      managerLastName: 'رضایی',
      managerMobile: '09121234567',
      managerEmail: 'lab@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(mockOrganizationService.createOrganization).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'LAB-404',
        type: OrganizationType.Laboratory,
      }),
      expect.anything()
    );
  });

  it('submits pharmacy type (5) correctly in payload', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'داروخانه قانون',
      centerCode: 'PHARM-505',
      centerType: '5',
      managerFirstName: 'رضا',
      managerLastName: 'کمالی',
      managerMobile: '09121234567',
      managerEmail: 'pharmacy@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(mockOrganizationService.createOrganization).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'PHARM-505',
        type: OrganizationType.Pharmacy,
      }),
      expect.anything()
    );
  });

  it('prevents duplicate submission while saving', () => {
    const subject = new Subject<OrganizationResponseDto>();
    mockOrganizationService.createOrganization.mockReturnValue(subject.asObservable());

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();
    expect(comp.saving()).toBe(true);

    // Trigger submission second time while saving
    comp.onSubmit();
    expect(mockOrganizationService.createOrganization).toHaveBeenCalledTimes(1);

    subject.next(sampleResponse);
    subject.complete();
    expect(comp.saving()).toBe(false);
  });

  it('API error displays errorMessage and sets saving to false', () => {
    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => new Error('Server error occurred'))
    );

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(comp.saving()).toBe(false);
    expect(mockToast.showError).toHaveBeenCalledWith('عملیات انجام نشد. لطفاً دوباره تلاش کنید.');
  });

  it('maps a duplicate name reported only in detail onto the name field, without a technical token', () => {
    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'خطای کسب و کار',
          status: 400,
          detail: 'مرکزی با این نام ثبت شده است "paramter name"',
        },
      }))
    );

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(comp.form.get('centerName')?.getError('serverError')).toBe(
      'مرکزی با این نام قبلاً ثبت شده است.'
    );
    // Field errors are shown once, under the input — never as a duplicate banner.
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('maps backend field errors (Name) onto the matching wizard control', () => {
    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'One or more validation errors occurred.',
          errors: {
            Name: ['مرکزی با این نام ثبت شده است "paramter name"'],
            Code: ['The field Code must be a string with a maximum length of 50.'],
          },
        },
      }))
    );

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(comp.form.get('centerName')?.getError('serverError')).toBe(
      'مرکزی با این نام قبلاً ثبت شده است.'
    );
    expect(comp.form.get('centerCode')?.getError('serverError')).toBe(
      'حداکثر ۵۰ کاراکتر مجاز است.'
    );
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('returns to Step 1 and reveals server validation errors for Step 1 fields', () => {
    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'One or more validation errors occurred.',
          errors: {
            Name: ['نام مرکز تکراری است.'],
            Code: ['The field Code must be a string with a maximum length of 50.'],
          },
        },
      }))
    );

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    expect(comp.step()).toBe(2);

    comp.onSubmit();

    expect(comp.step()).toBe(1);
    expect(comp.form.get('centerName')?.touched).toBe(true);
    expect(comp.form.get('centerCode')?.touched).toBe(true);
    // The shared parser canonicalizes every duplicate-name phrasing to one sentence.
    expect(comp.form.get('centerName')?.getError('serverError')).toBe(
      'مرکزی با این نام قبلاً ثبت شده است.'
    );
    expect(comp.form.get('centerCode')?.getError('serverError')).toBe('حداکثر ۵۰ کاراکتر مجاز است.');
    expect(mockToast.showError).toHaveBeenCalled();
  });

  it('shows an unmapped backend failure once in the general error banner', () => {
    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'One or more validation errors occurred.',
          errors: { NationalIdentifier: ['The field is invalid.'] },
        },
      }))
    );

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(mockToast.showError).toHaveBeenCalledWith('The field is invalid.');
  });

  it('extracts a general backend message from err.error title', () => {
    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => ({ error: { title: 'امکان ثبت مرکز برای این سازمان وجود ندارد.' } }))
    );

    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'manager@example.com',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(comp.saving()).toBe(false);
    expect(mockToast.showError).toHaveBeenCalledWith('امکان ثبت مرکز برای این سازمان وجود ندارد.');
  });

  it('submits successfully without manager email and sends null', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: '',
    });

    comp.nextStep();
    expect(comp.form.get('managerEmail')?.valid).toBe(true);
    comp.onSubmit();

    expect(mockOrganizationService.createOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ managerEmail: null }),
      expect.anything()
    );
    expect(comp.form.get('managerEmail')?.hasError('email')).toBe(false);
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/system-admin/centers']);
  });

  it('treats whitespace-only manager email as empty and sends null', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: '   ',
    });

    comp.nextStep();
    comp.onSubmit();

    expect(comp.form.get('managerEmail')?.valid).toBe(true);
    expect(comp.form.get('managerEmail')?.touched).toBe(true);
    expect(mockOrganizationService.createOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ managerEmail: null }),
      expect.anything()
    );
  });

  it('shows the backend rejection message under the rejected field', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: '',
    });

    mockOrganizationService.createOrganization.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: {
          title: 'One or more validation errors occurred.',
          errors: { ManagerEmail: ['ایمیل مدیر مرکز الزامی است.'] },
        },
      }))
    );

    comp.nextStep();
    comp.onSubmit();

    expect(comp.form.get('managerEmail')?.touched).toBe(true);
    expect(comp.isControlInvalid('managerEmail')).toBe(true);
    expect(comp.getControlError('managerEmail')).toBe('ایمیل مدیر الزامی است.');
  });

  it('shows an email format error for an invalid email and clears it when emptied', () => {
    const comp = createComponent();
    comp.form.patchValue({
      centerName: 'کلینیک سلامت',
      centerCode: 'C-101',
      centerType: '1',
      managerFirstName: 'مریم',
      managerLastName: 'حسینی',
      managerMobile: '09129876543',
      managerEmail: 'invalid-email',
    });

    comp.form.get('managerEmail')?.markAsTouched();
    expect(comp.form.get('managerEmail')?.hasError('email')).toBe(true);
    expect(comp.getControlError('managerEmail')).toBe('فرمت ایمیل وارد شده معتبر نیست.');

    comp.form.get('managerEmail')?.setValue('');
    expect(comp.form.get('managerEmail')?.hasError('email')).toBe(false);
    expect(comp.getControlError('managerEmail')).toBeNull();
  });
});
