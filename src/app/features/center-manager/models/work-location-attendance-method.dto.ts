/**
 * `AttendanceVerificationMethod` of a work location.
 *
 * The backend is the single source of truth: the manager picks the method when
 * creating/editing the work location, the API persists it and every attendance
 * request is re-validated server-side. The frontend only uses the value to show
 * the right registration UI and to avoid pointless steps (for example, it never
 * opens the camera for a `GPS_ONLY` work location).
 */
export type WorkLocationAttendanceVerificationMethod = 'GPS_ONLY' | 'QR_CODE_AND_GPS';

export interface WorkLocationAttendanceMethodOption {
  value: WorkLocationAttendanceVerificationMethod;
  label: string;
  description: string;
}

/** Options rendered by the work-location create/edit forms. */
export const WORK_LOCATION_ATTENDANCE_METHOD_OPTIONS: readonly WorkLocationAttendanceMethodOption[] =
  [
    {
      value: 'GPS_ONLY',
      label: 'فقط موقعیت مکانی (GPS)',
      description:
        'ثبت ورود و خروج تنها با اعتبارسنجی موقعیت مکانی انجام می‌شود؛ اسکن کد QR و دسترسی دوربین غیرفعال است.',
    },
    {
      value: 'QR_CODE_AND_GPS',
      label: 'کد QR به همراه موقعیت مکانی',
      description:
        'کارمند باید کد QR معتبر محل کار را اسکن کند و موقعیت مکانی او نیز تأیید شود. هر دو شرط الزامی است.',
    },
  ];

/**
 * Parses any representation the API may return (enum name, legacy casing,
 * legacy `GPS_AND_QR`/`Both` value or the legacy numeric 1 | 2).
 *
 * Unknown values return `null` so callers can fail closed instead of guessing
 * an attendance method. `QR_CODE_AND_GPS` is the fail-closed interpretation of
 * every legacy "QR involved" value because a QR code alone is never sufficient.
 */
export function toWorkLocationAttendanceVerificationMethod(
  value: unknown
): WorkLocationAttendanceVerificationMethod | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null;
    }
    // Legacy serialization: 0 = QrCodeOnly, 1 = GpsOnly, 2 = Both.
    return value === 1 ? 'GPS_ONLY' : value === 0 || value === 2 ? 'QR_CODE_AND_GPS' : null;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const key = value.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!key) {
    return null;
  }

  if (key === 'GPSONLY' || key === 'GPS') {
    return 'GPS_ONLY';
  }
  if (
    key === 'QRCODEANDGPS' ||
    key === 'GPSANDQR' ||
    key === 'BOTH' ||
    key === 'QRCODEONLY' ||
    key === 'QRCODE'
  ) {
    return 'QR_CODE_AND_GPS';
  }

  return null;
}

/** Persian label of the method, used by the manager and employee screens. */
export function getWorkLocationAttendanceMethodLabel(
  method: WorkLocationAttendanceVerificationMethod | null | undefined
): string {
  if (method === 'GPS_ONLY') return 'فقط موقعیت مکانی (GPS)';
  if (method === 'QR_CODE_AND_GPS') return 'کد QR به همراه موقعیت مکانی';
  return 'نامشخص';
}

/**
 * Whether a QR code scan is required. An unresolved method fails closed, so a
 * missing/failed read never lets an employee skip the QR step on the client.
 */
export function workLocationRequiresQrCode(
  method: WorkLocationAttendanceVerificationMethod | null | undefined
): boolean {
  return method !== 'GPS_ONLY';
}

/** Fail-closed fallback when the API value cannot be resolved. */
export const DEFAULT_WORK_LOCATION_ATTENDANCE_METHOD: WorkLocationAttendanceVerificationMethod =
  'QR_CODE_AND_GPS';
