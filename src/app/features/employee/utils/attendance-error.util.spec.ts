import { describe, it, expect } from 'vitest';

import {
  getAttendanceErrorMessage,
  isDeviceAttendanceError,
  resolveAttendanceErrorMessage,
  resolveAttendanceFailureMessage,
} from './attendance-error.util';

const DEVICE_CODES = [
  'DEVICE_REQUIRED',
  'DEVICE_NOT_TRUSTED',
  'DEVICE_REVOKED',
  'CHALLENGE_INVALID',
  'SIGNATURE_INVALID',
] as const;

describe('device attendance error messages', () => {
  it('maps each of the five device codes to its own Persian message', () => {
    const messages = DEVICE_CODES.map((code) => getAttendanceErrorMessage(code));

    messages.forEach((message) => {
      expect(typeof message).toBe('string');
      expect((message ?? '').trim().length).toBeGreaterThan(0);
    });
    expect(new Set(messages).size).toBe(DEVICE_CODES.length);
    DEVICE_CODES.forEach((code) => expect(isDeviceAttendanceError(code)).toBe(true));
    expect(isDeviceAttendanceError('QR_CODE_INVALID')).toBe(false);
  });

  it('prefers the server message when it exists for device codes', () => {
    const error = {
      status: 403,
      error: { success: false, code: 'SIGNATURE_INVALID', message: 'امضای دستگاه نامعتبر است.' },
    };

    expect(resolveAttendanceErrorMessage(error)).toBe('امضای دستگاه نامعتبر است.');
  });

  it('reads the ProblemDetails detail when the server sends one for a device code', () => {
    const error = {
      status: 403,
      error: { title: 'خطا', detail: 'این دستگاه لغو شده است.', code: 'DEVICE_REVOKED' },
    };

    expect(resolveAttendanceErrorMessage(error)).toBe('این دستگاه لغو شده است.');
  });

  it('falls back to the own message per code when the server message is missing', () => {
    for (const code of DEVICE_CODES) {
      const error = { status: 403, error: { code } };

      expect(resolveAttendanceErrorMessage(error)).toBe(getAttendanceErrorMessage(code));
    }
  });

  it('resolveAttendanceFailureMessage uses the known code message when no server text is given', () => {
    expect(resolveAttendanceFailureMessage('DEVICE_REQUIRED', null)).toBe(
      getAttendanceErrorMessage('DEVICE_REQUIRED'),
    );
    expect(resolveAttendanceFailureMessage('CHALLENGE_INVALID', '   ')).toBe(
      getAttendanceErrorMessage('CHALLENGE_INVALID'),
    );
    expect(resolveAttendanceFailureMessage('DEVICE_NOT_TRUSTED', 'پیام سرور')).toBe(
      'پیام سرور',
    );
  });
});
