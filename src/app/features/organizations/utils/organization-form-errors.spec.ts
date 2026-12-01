import { describe, it, expect } from 'vitest';

import {
  resolveCreateCenterFieldErrors,
  isDuplicateCenterNameError,
} from './organization-form-errors';

describe('organization form error mapping', () => {
  it('maps a duplicate name reported in detail onto the name control', () => {
    const result = resolveCreateCenterFieldErrors({
      status: 400,
      error: {
        title: 'خطای کسب و کار',
        detail: 'مرکزی با این نام ثبت شده است "paramter name"',
      },
    });

    expect(result.errors.centerName).toBe('مرکزی با این نام قبلاً ثبت شده است.');
    expect(result.general).toBeNull();
  });

  it('maps backend field keys (Name/Code) onto wizard controls with Persian messages', () => {
    const result = resolveCreateCenterFieldErrors({
      status: 400,
      error: {
        title: 'One or more validation errors occurred.',
        errors: {
          Name: ['A center with this name already exists.'],
          Code: ['The field Code must be a string with a maximum length of 50.'],
          ManagerMobile: ['The ManagerMobile field is required.'],
        },
      },
    });

    expect(result.errors.centerName).toBe('مرکزی با این نام قبلاً ثبت شده است.');
    expect(result.errors.centerCode).toBe('حداکثر ۵۰ کاراکتر مجاز است.');
    expect(result.errors.managerMobile).toBe('شماره موبایل مدیر الزامی است.');
    expect(result.general).toBeNull();
  });

  it('keeps unmatched backend errors as one general message instead of dropping them', () => {
    const result = resolveCreateCenterFieldErrors({
      status: 400,
      error: {
        errors: {
          NationalIdentifier: ['The field is invalid.'],
          SomethingElse: ['Another problem.'],
        },
      },
    });

    expect(result.errors).toEqual({});
    expect(result.general).toBe('The field is invalid.؛ Another problem.');
  });

  it('never exposes a technical parameter name in a general failure', () => {
    const result = resolveCreateCenterFieldErrors({
      status: 500,
      error: { detail: 'Unexpected error in "CreateOrganizationHandler"' },
    });

    expect(result.general).not.toContain('"');
    expect(result.general).not.toContain('CreateOrganizationHandler');
  });

  it('translates Persian field messages as-is and formats phone/mobile feedback', () => {
    const result = resolveCreateCenterFieldErrors({
      status: 400,
      error: {
        errors: {
          Phone: ['فرمت شماره تلفن وارد شده صحیح نیست.'],
          ManagerEmail: ['The ManagerEmail field is not a valid e-mail address.'],
        },
      },
    });

    expect(result.errors.phone).toBe('فرمت شماره تماس معتبر نیست (مثلاً ۰۲۱۱۲۳۴۵۶۷۸).');
    expect(result.errors.managerEmail).toBe('فرمت ایمیل وارد شده معتبر نیست.');
  });

  it('recognises duplicate-name failures in Persian and English', () => {
    expect(
      isDuplicateCenterNameError({ status: 409, error: { detail: 'A center with this name already exists.' } })
    ).toBe(true);
    expect(
      isDuplicateCenterNameError({ status: 400, error: { detail: 'نام مرکز تکراری است.' } })
    ).toBe(true);
    expect(
      isDuplicateCenterNameError({ status: 400, error: { detail: 'کد مرکز الزامی است.' } })
    ).toBe(false);
  });
});
