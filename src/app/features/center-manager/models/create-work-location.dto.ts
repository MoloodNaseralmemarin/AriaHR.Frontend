import { QrCodeMode } from './qr-code-settings.dto';
import { WorkLocationAttendanceVerificationMethod } from './work-location-attendance-method.dto';

/**
 * `CreateWorkLocationRequest` — body of `POST /api/WorkLocations/work-locations`.
 *
 * The organization is resolved from the caller's JWT on the server, so it must
 * never be sent from the client (a SystemAdmin supplies it separately through
 * the API, not through this screen).
 *
 * `name`, `allowedRadiusInMeters` (1..1000 by default) and
 * `attendanceVerificationMode` are required; `latitude` and `longitude` are
 * WGS-84 decimal degrees sent as numbers.
 *
 * `qrCodeMode` and `qrRotationIntervalMinutes` are only sent for
 * `QR_CODE_AND_GPS`; the backend ignores them for `GPS_ONLY`.
 */
export interface CreateWorkLocationDto {
  name: string;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  isActive: boolean;
  attendanceVerificationMode: WorkLocationAttendanceVerificationMethod;
  qrCodeMode?: QrCodeMode;
  qrRotationIntervalMinutes?: number | null;
}
