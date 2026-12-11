import { parseApiError } from '../../../core/http/api-error.util';

/**
 * Stable attendance error codes returned by `POST /api/attendance/scan`
 * (in the response `code` field) and by check-in / check-out in the
 * ProblemDetails `errorCode` extension.
 *
 * The code is the contract; the server text can change, so it is never used to
 * decide a state. Unknown codes are shown with the server `message` and never
 * count as success.
 */
const CODE_MESSAGES: Readonly<Record<string, string>> = {
  // Work location selection
  WORK_LOCATION_REQUIRED: 'یک محل کار انتخاب کنید و دوباره تلاش کنید.',
  WORK_LOCATION_NOT_FOUND: 'فهرست محل‌های کار را به‌روزرسانی کنید و دوباره محل کار را انتخاب کنید.',
  WORK_LOCATION_INACTIVE: 'این محل کار بسته است. محل کار دیگری انتخاب کنید.',
  WORK_LOCATION_ACCESS_DENIED: 'این محل کار برای مرکز شما نیست. محل کار دیگری انتخاب کنید.',
  WORK_LOCATION_MISMATCH: 'خروج را در همان محل کاری که ورود را ثبت کرده‌اید انجام دهید.',
  ATTENDANCE_METHOD_INVALID: 'این محل کار برای ثبت تردد قابل استفاده نیست. محل کار دیگری انتخاب کنید.',

  // QR code
  QR_CODE_REQUIRED: 'کد QR نصب‌شده در محل کار را اسکن کنید.',
  QR_CODE_INVALID: 'کد QR را دوباره اسکن کنید.',
  QR_CODE_EXPIRED: 'کد QR تغییر کرده است. کد جدید را اسکن کنید.',
  QR_CODE_DISABLED: 'اسکن کد QR در این محل کار خاموش است. به مدیر مرکز اطلاع دهید.',
  QR_LOCATION_MISMATCH: 'این کد QR مربوط به محل کار دیگری است. کد محل کار انتخاب‌شده را اسکن کنید.',
  QR_CODE_NOT_ALLOWED: 'این محل کار فقط از موقعیت مکانی استفاده می‌کند. درخواست را بدون کد QR بفرستید.',

  // Device location
  LOCATION_UNAVAILABLE: 'موقعیت مکانی دستگاه را روشن کنید و دسترسی آن را برای برنامه بدهید.',
  LOCATION_COORDINATES_INVALID: 'موقعیت GPS را دوباره بخوانید.',
  LOCATION_ACCURACY_INSUFFICIENT: 'برای سیگنال GPS بهتر صبر کنید و دوباره تلاش کنید.',
  LOCATION_DATA_EXPIRED: 'موقعیت GPS را دوباره بخوانید.',
  LOCATION_TIMESTAMP_INVALID: 'زمان دستگاه را بفرستید، نه زمان آینده.',
  OUTSIDE_ALLOWED_RADIUS: 'شما بیرون از شعاع محل کار انتخاب‌شده هستید.',

  // Attendance record
  DUPLICATE_ATTENDANCE: 'برای شما یک ورود باز ثبت شده است.',
  INVALID_ATTENDANCE_ACTION: 'ورود بازی برای ثبت خروج وجود ندارد.',
  IDEMPOTENCY_KEY_REUSED: 'برای این عملیات یک کلید یکتای جدید استفاده کنید.',
  EMPLOYEE_NOT_AUTHORIZED: 'حساب شما به این مرکز دسترسی ندارد.',
  EMPLOYEE_NOT_FOUND: 'برای حساب شما اطلاعات کارمندی ثبت نشده است.',

  // Other server answers kept from the previous contract
  ATTENDANCE_BLOCKED_BY_APPROVED_LEAVE: 'امکان ثبت تردد در بازه مرخصی تأییدشده وجود ندارد.',
  ATTENDANCE_REGISTERED: 'تردد شما با موفقیت ثبت شد.',
  SHIFT_VALIDATION_FAILED: 'زمان ثبت تردد با شیفت کاری شما هم‌خوانی ندارد.',
  INVALID_REQUEST: 'اطلاعات ارسالی نامعتبر است. لطفاً دوباره تلاش کنید.',
};

/** Codes whose only sensible next step is a fresh GPS reading and a retry. */
const RETRYABLE_CODES: ReadonlySet<string> = new Set([
  'OUTSIDE_ALLOWED_RADIUS',
  'LOCATION_ACCURACY_INSUFFICIENT',
  'LOCATION_DATA_EXPIRED',
  'LOCATION_UNAVAILABLE',
  'LOCATION_COORDINATES_INVALID',
  'LOCATION_TIMESTAMP_INVALID',
]);

/** Codes that mean the selected work location is no longer usable. */
const WORK_LOCATION_RELOAD_CODES: ReadonlySet<string> = new Set([
  'WORK_LOCATION_NOT_FOUND',
  'WORK_LOCATION_INACTIVE',
  'WORK_LOCATION_ACCESS_DENIED',
  'ATTENDANCE_METHOD_INVALID',
]);

interface AttendanceErrorBody {
  code?: unknown;
  errorCode?: unknown;
  message?: unknown;
  detail?: unknown;
}

/**
 * Extracts the backend attendance error code from either the scan envelope
 * (`code`) or a ProblemDetails response (`errorCode` extension).
 */
export function getAttendanceErrorCode(error: unknown): string | null {
  const body = (error as { error?: unknown } | null)?.error;
  if (!body || typeof body !== 'object') {
    return null;
  }

  const record = body as AttendanceErrorBody;
  const code = record.code ?? record.errorCode;
  return typeof code === 'string' && code.trim() ? code.trim() : null;
}

/** Persian message for a known code, or `null` for an unknown code. */
export function getAttendanceErrorMessage(code: string | null | undefined): string | null {
  if (!code) {
    return null;
  }
  return CODE_MESSAGES[code] ?? null;
}

/** True when the employee should read the GPS position again and retry. */
export function isRetryableAttendanceError(code: string | null | undefined): boolean {
  if (!code) {
    // No code means a network or transport failure: a retry is the next step.
    return true;
  }
  return RETRYABLE_CODES.has(code);
}

/** True when the location list must be reloaded and the employee must select again. */
export function reloadsWorkLocationsOnError(code: string | null | undefined): boolean {
  return !!code && WORK_LOCATION_RELOAD_CODES.has(code);
}

/**
 * Persian, user-facing message for an attendance failure.
 *
 * Known backend codes win, then the backend `message`/`detail`/`title`
 * (via the centralized parser), then the status fallback. Raw JSON is never
 * returned.
 */
export function resolveAttendanceErrorMessage(error: unknown): string {
  const known = getAttendanceErrorMessage(getAttendanceErrorCode(error));
  if (known) {
    return known;
  }

  return parseApiError(error).message;
}
