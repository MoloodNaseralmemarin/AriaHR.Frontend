import { describe, expect, it } from 'vitest';

import { PersianDateService } from '../../../core/services/persian-date.service';

/**
 * The attendance report sends `yyyy-MM-dd` Gregorian dates produced by the
 * Jalali picker. These tests pin the conversion used for the from/to range so a
 * selected Jalali day never shifts by one day.
 */
describe('attendance Jalali date range conversion', () => {
  const service = new PersianDateService();

  it('converts a Jalali range to the Gregorian API format', () => {
    expect(service.toGregorianString('۱۴۰۵-۰۲-۱۵')).toBe('2026-05-05');
    expect(service.toGregorianString('۱۴۰۵-۰۲-۱۶')).toBe('2026-05-06');
  });

  it('keeps the Gregorian dates ordered for the report range', () => {
    const start = service.toGregorianString('۱۴۰۴-۱۲-۲۹');
    const end = service.toGregorianString('۱۴۰۵-۰۱-۰۲');

    expect(start).toBe('2026-03-20');
    expect(end).toBe('2026-03-22');
    expect(start! <= end!).toBe(true);
  });

  it('round-trips a Gregorian date back to the same Jalali day with Persian digits', () => {
    expect(service.toJalaliString('2026-05-05', true, 'YYYY-MM-DD')).toBe('۱۴۰۵/۰۲/۱۵');
    expect(service.toJalaliString('2026-05-06', true, 'YYYY-MM-DD')).toBe('۱۴۰۵/۰۲/۱۶');
  });
});
