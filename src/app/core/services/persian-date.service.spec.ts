import '@angular/compiler';
import { describe, beforeEach, it, expect } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { PersianDateService } from './persian-date.service';

describe('PersianDateService', () => {
  let service: PersianDateService;

  beforeEach(() => {
    const injector = createEnvironmentInjector([
      { provide: PersianDateService, useClass: PersianDateService },
    ], {} as EnvironmentInjector);
    runInInjectionContext(injector, () => {
      service = injector.get(PersianDateService);
    });
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should format a specific Gregorian date to Persian format correctly (2024-08-25 -> 4 Shahrivar 1403)', () => {
    // 2024-08-25 is 1403/06/04 (یکشنبه)
    const testDate = new Date(2024, 7, 25);
    const formatted = service.formatDate(testDate);
    expect(formatted).toBe('یکشنبه، ۴ شهریور ۱۴۰۳');
  });

  it('should format another Gregorian date correctly (2024-08-26 -> 5 Shahrivar 1403)', () => {
    // 2024-08-26 is 1403/06/05 (دوشنبه)
    const testDate = new Date(2024, 7, 26);
    const formatted = service.formatDate(testDate);
    expect(formatted).toBe('دوشنبه، ۵ شهریور ۱۴۰۳');
  });

  it('should return detailed Jalali date components', () => {
    const testDate = new Date(2024, 7, 25);
    const details = service.getJalaliDetails(testDate);

    expect(details.dayName).toBe('یکشنبه');
    expect(details.day).toBe(4);
    expect(details.dayFormatted).toBe('۴');
    expect(details.monthName).toBe('شهریور');
    expect(details.year).toBe(1403);
    expect(details.yearFormatted).toBe('۱۴۰۳');
  });

  it('should return a non-empty string for getTodayFormatted()', () => {
    const todayFormatted = service.getTodayFormatted();
    expect(todayFormatted).toBeTruthy();
    expect(typeof todayFormatted).toBe('string');
    expect(todayFormatted).toMatch(/[۰-۹]+/); // Should contain Persian digits
  });

  it('should return valid details for getTodayJalali()', () => {
    const todayJalali = service.getTodayJalali();
    expect(todayJalali.dayName).toBeTruthy();
    expect(todayJalali.monthName).toBeTruthy();
    expect(todayJalali.year).toBeGreaterThan(1400);
  });

  describe('getRelativeTime', () => {
    const now = new Date('2025-01-15T12:00:00Z');

    it('should return "همین الان" for future timestamps', () => {
      const future = new Date('2025-01-15T12:05:00Z');
      expect(service.getRelativeTime(future, now)).toBe('همین الان');
    });

    it('should return "همین الان" for less than 1 minute', () => {
      const recent = new Date('2025-01-15T11:59:30Z'); // 30s ago
      expect(service.getRelativeTime(recent, now)).toBe('همین الان');
    });

    it('should return "۱ دقیقه پیش" for 1 minute', () => {
      const oneMinuteAgo = new Date('2025-01-15T11:59:00Z');
      expect(service.getRelativeTime(oneMinuteAgo, now)).toBe('۱ دقیقه پیش');
    });

    it('should return "۵۹ دقیقه پیش" for 59 minutes', () => {
      const fiftyNineMinsAgo = new Date('2025-01-15T11:01:00Z');
      expect(service.getRelativeTime(fiftyNineMinsAgo, now)).toBe('۵۹ دقیقه پیش');
    });

    it('should return "۱ ساعت پیش" for 1 hour', () => {
      const oneHourAgo = new Date('2025-01-15T11:00:00Z');
      expect(service.getRelativeTime(oneHourAgo, now)).toBe('۱ ساعت پیش');
    });

    it('should return "۲۳ ساعت پیش" for 23 hours', () => {
      const twentyThreeHoursAgo = new Date('2025-01-14T13:00:00Z');
      expect(service.getRelativeTime(twentyThreeHoursAgo, now)).toBe('۲۳ ساعت پیش');
    });

    it('should return "۱ روز پیش" for 24 hours (1 day)', () => {
      const oneDayAgo = new Date('2025-01-14T12:00:00Z');
      expect(service.getRelativeTime(oneDayAgo, now)).toBe('۱ روز پیش');
    });

    it('should return "۶ روز پیش" for 6 days', () => {
      const sixDaysAgo = new Date('2025-01-09T12:00:00Z');
      expect(service.getRelativeTime(sixDaysAgo, now)).toBe('۶ روز پیش');
    });

    it('should return "۱ هفته پیش" for 7 days', () => {
      const sevenDaysAgo = new Date('2025-01-08T12:00:00Z');
      expect(service.getRelativeTime(sevenDaysAgo, now)).toBe('۱ هفته پیش');
    });

    it('should return "۲ هفته پیش" for 14 days', () => {
      const fourteenDaysAgo = new Date('2025-01-01T12:00:00Z');
      expect(service.getRelativeTime(fourteenDaysAgo, now)).toBe('۲ هفته پیش');
    });

    it('should return "۱ ماه پیش" for 30 days', () => {
      const thirtyDaysAgo = new Date('2024-12-16T12:00:00Z');
      expect(service.getRelativeTime(thirtyDaysAgo, now)).toBe('۱ ماه پیش');
    });

    it('should return "۲ ماه پیش" for 60 days', () => {
      const sixtyDaysAgo = new Date('2024-11-16T12:00:00Z');
      expect(service.getRelativeTime(sixtyDaysAgo, now)).toBe('۲ ماه پیش');
    });

    it('should return "۱ سال پیش" for 365 days', () => {
      const oneYearAgo = new Date('2024-01-16T12:00:00Z');
      expect(service.getRelativeTime(oneYearAgo, now)).toBe('۱ سال پیش');
    });

    it('should return "۲ سال پیش" for 730 days', () => {
      const twoYearsAgo = new Date('2023-01-16T12:00:00Z');
      expect(service.getRelativeTime(twoYearsAgo, now)).toBe('۲ سال پیش');
    });

    it('should accept ISO timestamp strings as input', () => {
      const isoString = '2025-01-15T11:45:00Z'; // 15 mins ago
      expect(service.getRelativeTime(isoString, now)).toBe('۱۵ دقیقه پیش');
    });

    it('should parse ISO strings without timezone as UTC without returning "همین الان" for past dates', () => {
      const nowRef = new Date('2026-09-20T20:21:44.3713409Z');
      const testTimestamp = '2026-08-25T20:21:44.3713409'; // 26 days ago (3 weeks)

      const result = service.getRelativeTime(testTimestamp, nowRef);
      expect(result).not.toBe('همین الان');
      expect(result).toBe('۳ هفته پیش');
    });

    it('should treat ISO strings without Z, with Z, and with explicit offset +00:00 as equivalent UTC instants', () => {
      const nowRef = new Date('2026-09-20T20:21:44.3713409Z');
      const noZ = '2026-08-25T20:21:44.3713409';
      const withZ = '2026-08-25T20:21:44.3713409Z';
      const withOffset = '2026-08-25T20:21:44.3713409+00:00';

      const resNoZ = service.getRelativeTime(noZ, nowRef);
      const resWithZ = service.getRelativeTime(withZ, nowRef);
      const resWithOffset = service.getRelativeTime(withOffset, nowRef);

      expect(resNoZ).toBe('۳ هفته پیش');
      expect(resNoZ).toBe(resWithZ);
      expect(resWithZ).toBe(resWithOffset);
    });

    it('should preserve explicit non-UTC timezone offsets', () => {
      const nowRef = new Date('2026-08-25T20:21:44.3713409Z');
      // 2026-08-25T20:21:44.3713409+04:00 is 16:21:44 UTC, which is 4 hours before nowRef
      const withOffsetFourHoursAgo = '2026-08-25T20:21:44.3713409+04:00';

      expect(service.getRelativeTime(withOffsetFourHoursAgo, nowRef)).toBe('۴ ساعت پیش');
    });

    it('should handle invalid date string gracefully by returning "تاریخ نامعتبر"', () => {
      expect(service.getRelativeTime('invalid-date', now)).toBe('تاریخ نامعتبر');
    });
  });

  describe('formatJalaliDateTime', () => {
    it('formats a local wall-clock time as Jalali date plus 24-hour time', () => {
      const date = new Date(2026, 4, 5, 14, 30);

      expect(service.formatJalaliDateTime(date)).toBe('۱۴۰۵/۰۲/۱۵ - ۱۴:۳۰');
    });

    it('returns the same local Jalali date/time after a UTC round trip', () => {
      const date = new Date(2026, 4, 5, 9, 5);
      const iso = date.toISOString();

      expect(service.formatJalaliDateTime(iso)).toBe('۱۴۰۵/۰۲/۱۵ - ۰۹:۰۵');
    });

    it('supports ASCII digits and rejects empty or invalid values', () => {
      expect(service.formatJalaliDateTime(new Date(2026, 4, 5, 14, 30), 'ascii')).toBe(
        '1405/02/15 - 14:30'
      );
      expect(service.formatJalaliDateTime(null)).toBe('');
      expect(service.formatJalaliDateTime('invalid-date')).toBe('');
    });
  });

  describe('Jalali Conversion Methods', () => {
    it('should convert 2026-05-05 to 1405/02/15 in ASCII digits YYYY-MM-DD by default', () => {
      const result = service.toJalaliString('2026-05-05');
      expect(result).toBe('1405/02/15');
    });

    it('should convert 2026-03-21 to 1405/01/01', () => {
      const result = service.toJalaliString('2026-03-21');
      expect(result).toBe('1405/01/01');
    });

    it('should ensure single digit months and days are padded with zero', () => {
      const result = service.toJalaliString('2026-03-22');
      expect(result).toBe('1405/01/02');
    });

    it('should convert YYYY-MM-DD 1405/02/15 to 2026-05-05', () => {
      const result = service.toGregorianString('1405/02/15');
      expect(result).toBe('2026-05-05');
    });

    it('should convert Persian digits ۱۴۰۵-۰۲-۱۵ to 2026-05-05', () => {
      const result = service.toGregorianString('۱۴۰۵-۰۲-۱۵');
      expect(result).toBe('2026-05-05');
    });

    it('should convert 1405/01/01 to 2026-03-21', () => {
      const result = service.toGregorianString('1405/01/01');
      expect(result).toBe('2026-03-21');
    });

    it('should convert Persian digits ۱۴۰۵-۰۱-۰۱ to 2026-03-21', () => {
      const result = service.toGregorianString('۱۴۰۵-۰۱-۰۱');
      expect(result).toBe('2026-03-21');
    });

    it('should return null for invalid dates like 1403-07-31', () => {
      const result = service.toGregorianString('1403-07-31');
      expect(result).toBeNull();
    });

    it('should handle leap year Esfand 30th (1403-12-30) correctly', () => {
      const result = service.toGregorianString('1403-12-30');
      expect(result).toBe('2025-03-20');
    });

    it('should reject Esfand 30th on a non-leap year (1404-12-30)', () => {
      const result = service.toGregorianString('1404-12-30');
      expect(result).toBeNull();
    });

    it('should extract calendar date without shifting days regardless of timezone ISO format', () => {
      expect(service.toJalaliString('2026-05-05T00:00:00Z')).toBe('1405/02/15');
      expect(service.toJalaliString('2026-05-05T23:59:59Z')).toBe('1405/02/15');
      expect(service.toJalaliString('2026-05-05')).toBe('1405/02/15');
    });
  });
});
