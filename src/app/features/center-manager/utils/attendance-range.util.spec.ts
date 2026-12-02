import { describe, expect, it } from 'vitest';

import { validateAttendanceRange } from './attendance-range.util';

describe('validateAttendanceRange', () => {
  it('accepts equal start and end dates for a single-day report', () => {
    expect(validateAttendanceRange('2026-05-05', '2026-05-05')).toBeNull();
  });

  it('accepts a historical range', () => {
    expect(validateAttendanceRange('2026-01-01', '2026-03-20')).toBeNull();
  });

  it('rejects a start date after the end date', () => {
    expect(validateAttendanceRange('2026-05-06', '2026-05-05')).toBe(
      'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.'
    );
  });

  it('rejects an incomplete range', () => {
    expect(validateAttendanceRange('', '2026-05-05')).toBe(
      'انتخاب تاریخ شروع و پایان الزامی است.'
    );
    expect(validateAttendanceRange('2026-05-05', null)).toBe(
      'انتخاب تاریخ شروع و پایان الزامی است.'
    );
  });
});
