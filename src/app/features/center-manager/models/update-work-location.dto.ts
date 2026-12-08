import { WorkLocationAttendanceVerificationMethod } from './work-location-attendance-method.dto';

/**
 * `UpdateWorkLocationRequest` — body of `PUT /api/WorkLocations/work-locations/{id}`.
 *
 * The organization cannot be changed after creation. The attendance
 * verification method is sent on every update so the persisted value always
 * matches what the manager sees in the edit form.
 */
export interface UpdateWorkLocationDto {
  name: string;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  isActive: boolean;
  attendanceVerificationMethod: WorkLocationAttendanceVerificationMethod;
}
