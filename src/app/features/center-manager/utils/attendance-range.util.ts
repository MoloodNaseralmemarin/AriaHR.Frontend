/**
 * Validates a Gregorian (`yyyy-MM-dd`) attendance report range.
 * The values originate from the Jalali picker, which converts to the local
 * calendar date without time-zone shifting.
 */
export function validateAttendanceRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined
): string | null {
  if (!startDate || !endDate) {
    return 'انتخاب تاریخ شروع و پایان الزامی است.';
  }

  if (startDate > endDate) {
    return 'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.';
  }

  return null;
}
