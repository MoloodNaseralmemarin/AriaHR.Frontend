import { WorkLocationAttendanceVerificationMethod } from './work-location-attendance-method.dto';

/**
 * `CreateWorkLocationRequest` — body of `POST /api/WorkLocations/work-locations`.
 *
 * The organization is resolved from the caller's JWT on the server, so it must
 * never be sent from the client (a SystemAdmin supplies it separately through
 * the API, not through this screen).
 *
 * `name`, `allowedRadiusInMeters` (1..1000 by default) and
 * `attendanceVerificationMethod` are required; `latitude` and `longitude` are
 * WGS-84 decimal degrees sent as numbers.
 *
 * QR configuration (mode/rotation/enabled) is not part of this contract: it is
 * configured afterwards through the `/qrcode/settings` endpoints. Adding
 * unknown members to this body is rejected by the API.
 */
export interface CreateWorkLocationDto {
  name: string;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  isActive: boolean;
  attendanceVerificationMethod: WorkLocationAttendanceVerificationMethod;
}
