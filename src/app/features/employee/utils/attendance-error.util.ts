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
  LOCATION_ACCURACY_INSUFFICIENT: 'دقت موقعیت مکانی برای تأیید حضور در محدوده کافی نیست. لطفاً در فضای باز قرار بگیرید، چند لحظه صبر کنید و دوباره تلاش کنید.',
  LOCATION_DATA_EXPIRED: 'موقعیت GPS قدیمی است. لطفاً موقعیت مکانی را دوباره دریافت کنید.',
  LOCATION_TIMESTAMP_INVALID: 'زمان دستگاه را بفرستید، نه زمان آینده.',
  OUTSIDE_ALLOWED_RADIUS: 'شما بیرون از شعاع محل کار انتخاب‌شده هستید.',

  // Attendance record
  DUPLICATE_ATTENDANCE: 'برای شما یک ورود باز ثبت شده است.',
  INVALID_ATTENDANCE_ACTION: 'ورود بازی برای ثبت خروج وجود ندارد.',
  IDEMPOTENCY_KEY_REUSED: 'برای این عملیات یک کلید یکتای جدید استفاده کنید.',
  EMPLOYEE_NOT_AUTHORIZED: 'حساب شما به این مرکز دسترسی ندارد.',
  EMPLOYEE_NOT_FOUND: 'برای حساب شما اطلاعات کارمندی ثبت نشده است.',

  // Trusted device
  DEVICE_REQUIRED: 'اطلاعات دستگاه ناقص است. صفحه را به‌روزرسانی کنید و دوباره تلاش کنید.',
  DEVICE_SIGNATURE_INVALID: 'امضای دستگاه تأیید نشد. لطفاً دوباره تلاش کنید.',
  TRUSTED_DEVICE_REQUIRED: 'ثبت تردد فقط از دستگاه مورد اعتماد ثبت‌شده شما امکان‌پذیر است.',
  DEVICE_CHANGE_PENDING: 'درخواست تغییر دستگاه شما در انتظار تأیید مدیر مرکز است. تا زمان تأیید، فقط دستگاه قبلی مجاز است.',
  DEVICE_NOT_TRUSTED: 'این دستگاه تأیید نشده است. دستگاه باید توسط مدیر مرکز فعال شود.',
  DEVICE_REVOKED: 'دستگاه قبلی شما دیگر مجاز نیست و تغییر دستگاه نیازمند تأیید مدیر مرکز است.',
  CHALLENGE_INVALID: 'چالش امنیتی منقضی یا استفاده شده است. لطفاً دوباره تلاش کنید.',
  SIGNATURE_INVALID: 'امضای دستگاه تأیید نشد. لطفاً یک بار دیگر تلاش کنید.',

  // Device binding on attendance (no manager approval)
  DEVICE_MISMATCH: 'ثبت ورود و خروج فقط با دستگاه ثبت‌شده قبلی امکان‌پذیر است. در صورت تغییر یا تعویض دستگاه، ابتدا درخواست تعویض دستگاه ثبت کنید.',
  DIFFERENT_DEVICE: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  ANOTHER_DEVICE_BOUND: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  DEVICE_ALREADY_BOUND: 'ثبت ورود و خروج فقط با دستگاه ثبت‌شده قبلی امکان‌پذیر است. در صورت تغییر یا تعویض دستگاه، ابتدا درخواست تعویض دستگاه ثبت کنید.',
  ACCOUNT_BOUND_TO_DIFFERENT_DEVICE: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  DEVICE_NOT_MATCHING: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  BOUND_DEVICE_MISMATCH: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  DEVICE_BINDING_MISMATCH: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  CHECKOUT_DEVICE_MISMATCH: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  CHECK_OUT_DEVICE_MISMATCH: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  DEVICE_MISMATCH_ON_CHECKOUT: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  DIFFERENT_DEVICE_FOR_CHECKOUT: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  CHECKOUT_FROM_DIFFERENT_DEVICE: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  CHECK_OUT_FROM_DIFFERENT_DEVICE: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',
  NOT_SAME_DEVICE_CHECKOUT: 'این دستگاه به حساب کاربری شما متصل نیست. لطفاً برای ثبت تردد از همان دستگاه ثبت‌شده خود استفاده کنید.',

  // Other server answers kept from the previous contract
  ATTENDANCE_BLOCKED_BY_APPROVED_LEAVE: 'امکان ثبت تردد در بازه مرخصی تأییدشده وجود ندارد.',
  ATTENDANCE_REGISTERED: 'تردد شما با موفقیت ثبت شد.',
  SHIFT_VALIDATION_FAILED: 'زمان ثبت تردد با شیفت کاری شما هم‌خوانی ندارد.',
  INVALID_REQUEST: 'اطلاعات ارسالی نامعتبر است. لطفاً دوباره تلاش کنید.',
};

/** Device codes: the server message wins when it exists. */
const DEVICE_ERROR_CODES: ReadonlySet<string> = new Set([
  'DEVICE_REQUIRED',
  'DEVICE_SIGNATURE_INVALID',
  'TRUSTED_DEVICE_REQUIRED',
  'DEVICE_CHANGE_PENDING',
  'DEVICE_NOT_TRUSTED',
  'DEVICE_REVOKED',
  'TRUSTED_DEVICE_REQUIRED',
  'CHALLENGE_INVALID',
  'SIGNATURE_INVALID',
  'DEVICE_MISMATCH',
  'DIFFERENT_DEVICE',
  'ANOTHER_DEVICE_BOUND',
  'DEVICE_ALREADY_BOUND',
  'ACCOUNT_BOUND_TO_DIFFERENT_DEVICE',
  'DEVICE_NOT_MATCHING',
  'BOUND_DEVICE_MISMATCH',
  'DEVICE_BINDING_MISMATCH',
  'CHECKOUT_DEVICE_MISMATCH',
  'CHECK_OUT_DEVICE_MISMATCH',
  'DEVICE_MISMATCH_ON_CHECKOUT',
  'DIFFERENT_DEVICE_FOR_CHECKOUT',
  'CHECKOUT_FROM_DIFFERENT_DEVICE',
  'CHECK_OUT_FROM_DIFFERENT_DEVICE',
  'NOT_SAME_DEVICE_CHECKOUT',
]);

/** True when the code belongs to the trusted-device attendance flow. */
export function isDeviceAttendanceError(code: string | null | undefined): boolean {
  return !!code && DEVICE_ERROR_CODES.has(code);
}

/**
 * Message for an attendance failure: server message first for device codes,
 * then the known Persian message per code, then any server text.
 */
export function resolveAttendanceFailureMessage(
  code: string | null,
  serverMessage: string | null,
): string {
  const trimmedServer = serverMessage?.trim() || null;
  if (isDeviceAttendanceError(code) && trimmedServer) {
    return trimmedServer;
  }
  return (
    getAttendanceErrorMessage(code) ??
    trimmedServer ??
    'ثبت تردد انجام نشد. لطفاً دوباره تلاش کنید.'
  );
}

/** Codes whose only sensible next step is a fresh GPS reading and a retry. */
const RETRYABLE_CODES: ReadonlySet<string> = new Set([
  'OUTSIDE_ALLOWED_RADIUS',
  'LOCATION_ACCURACY_INSUFFICIENT',
  'LOCATION_DATA_EXPIRED',
  'LOCATION_UNAVAILABLE',
  'LOCATION_COORDINATES_INVALID',
  'LOCATION_TIMESTAMP_INVALID',
  'CHALLENGE_INVALID',
  'SIGNATURE_INVALID',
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
  const code = getAttendanceErrorCode(error);
  const parsed = parseApiError(error);
  if (isDeviceAttendanceError(code)) {
    return resolveAttendanceFailureMessage(code, extractServerMessage(error));
  }
  const known = getAttendanceErrorMessage(code);
  if (known) {
    return known;
  }

  return parsed.message;
}

/** Raw server message field when it is a non-empty string. */
function extractServerMessage(error: unknown): string | null {
  const body = (error as { error?: unknown } | null)?.error;
  if (!body || typeof body !== 'object') {
    return null;
  }
  const record = body as { message?: unknown; detail?: unknown; title?: unknown };
  for (const candidate of [record.message, record.detail, record.title]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}
