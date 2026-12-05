/**
 * Attendance authentication contracts.
 *
 * Two layers exist in AriaHR:
 *
 * 1. `AttendanceMethod` — the legacy organization-level value returned by
 *    `GET /api/organizations/{organizationId}/attendance-method`
 *    (`QrCodeOnly` | `GpsOnly` | `Both`, serialized as 0 | 1 | 2).
 * 2. `CenterAttendanceMethod` — the supported center-level authentication
 *    method: `GPS_ONLY` (GPS only) and `GPS_AND_QR` (GPS + QR Code).
 *
 * QR-only authentication is no longer a supported center configuration: a QR
 * code alone can never be sufficient to register attendance, so the legacy
 * `QrCodeOnly` value is normalized to `GPS_AND_QR` (fail closed: require both).
 */

/** Legacy organization-level attendance method values returned by the API. */
export type AttendanceMethod = 'QrCodeOnly' | 'GpsOnly' | 'Both';

/** Supported center-level attendance authentication methods. */
export type CenterAttendanceMethod = 'GPS_ONLY' | 'GPS_AND_QR';

/**
 * Legacy organization settings selector (center-manager settings screen).
 * Kept unchanged for backward compatibility with the existing backend contract.
 */
export const ATTENDANCE_METHOD_OPTIONS: { value: AttendanceMethod; label: string }[] = [
  { value: 'QrCodeOnly', label: 'فقط کد QR' },
  { value: 'GpsOnly', label: 'فقط GPS' },
  { value: 'Both', label: 'کد QR و GPS' },
];

export interface CenterAttendanceMethodOption {
  value: CenterAttendanceMethod;
  label: string;
  description: string;
}

/** Options rendered by the System Admin center create/edit forms. */
export const CENTER_ATTENDANCE_METHOD_OPTIONS: readonly CenterAttendanceMethodOption[] = [
  {
    value: 'GPS_ONLY',
    label: 'فقط GPS',
    description:
      'ثبت ورود و خروج تنها با اعتبارسنجی موقعیت مکانی (GPS) انجام می‌شود؛ نیازی به کد QR و دسترسی دوربین نیست.',
  },
  {
    value: 'GPS_AND_QR',
    label: 'GPS + کد QR',
    description:
      'پس از تأیید موقعیت مکانی، اسکن کد QR محل کار نیز الزامی است. هر دو مرحله باید موفق شوند.',
  },
];

/** Response of `GET|PATCH /api/organizations/{organizationId}/attendance-method`. */
export interface AttendanceMethodResponseDto {
  organizationId: string;
  attendanceMethod: AttendanceMethod | CenterAttendanceMethod | number;
}

/** Numeric values accepted by the legacy attendance-method endpoint. */
const LEGACY_NUMERIC_METHODS: Readonly<Record<number, CenterAttendanceMethod>> = {
  0: 'GPS_AND_QR', // legacy QrCodeOnly — QR alone is never sufficient
  1: 'GPS_ONLY',
  2: 'GPS_AND_QR',
};

const LEGACY_STRING_METHODS: Readonly<Record<string, CenterAttendanceMethod>> = {
  QrCodeOnly: 'GPS_AND_QR',
  GpsOnly: 'GPS_ONLY',
  Both: 'GPS_AND_QR',
  gps_only: 'GPS_ONLY',
  gps_and_qr: 'GPS_AND_QR',
  GPS_ONLY: 'GPS_ONLY',
  GPS_AND_QR: 'GPS_AND_QR',
};

/**
 * Normalizes any backend representation (legacy string, legacy number or the
 * new enum name) to the supported center-level method.
 *
 * Unknown values return `null` so callers can fail closed instead of guessing.
 */
export function toCenterAttendanceMethod(
  value: AttendanceMethod | CenterAttendanceMethod | number | null | undefined
): CenterAttendanceMethod | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return LEGACY_NUMERIC_METHODS[value] ?? null;
  if (typeof value === 'string') {
    const direct = LEGACY_STRING_METHODS[value] ?? LEGACY_STRING_METHODS[value.trim()];
    return direct ?? null;
  }
  return null;
}

/** Serializes a center-level method to the legacy numeric API value. */
export function toApiAttendanceMethodValue(method: CenterAttendanceMethod): number {
  return method === 'GPS_ONLY' ? 1 : 2;
}

/** Persian label of a center-level method. */
export function getCenterAttendanceMethodLabel(
  method: CenterAttendanceMethod | null | undefined
): string {
  if (method === 'GPS_ONLY') return 'فقط GPS';
  if (method === 'GPS_AND_QR') return 'GPS + کد QR';
  return 'نامشخص';
}

/** Whether the center requires a QR code scan in addition to GPS validation. */
export function requiresQrCode(method: CenterAttendanceMethod | null | undefined): boolean {
  return method === 'GPS_AND_QR';
}

/** Fail-closed fallback used when the method cannot be resolved. */
export const DEFAULT_CENTER_ATTENDANCE_METHOD: CenterAttendanceMethod = 'GPS_AND_QR';
