import { QrCodeMode } from './qr-code-settings.dto';
import { WorkLocationAttendanceVerificationMethod } from './work-location-attendance-method.dto';

/**
 * `UpdateWorkLocationRequest` — body of `PUT /api/WorkLocations/work-locations/{id}`.
 *
 * The organization cannot be changed after creation. The attendance
 * verification mode is sent on every update so the persisted value always
 * matches what the manager sees in the edit form.
 *
 * `qrCodeMode` and `qrRotationIntervalMinutes` are only sent for
 * `QR_CODE_AND_GPS`; the backend ignores them for `GPS_ONLY`.
 */
export interface UpdateWorkLocationDto {
  name: string;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  isActive: boolean;
  attendanceVerificationMode: WorkLocationAttendanceVerificationMethod;
  qrCodeMode?: QrCodeMode;
  qrRotationIntervalMinutes?: number | null;
}
