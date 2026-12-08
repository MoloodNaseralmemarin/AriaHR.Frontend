/** Attendance authentication configuration returned by the backend. */
export interface WorkLocationVerificationConfigDto {
  workLocationId: string;
  name: string;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  attendanceVerificationMode: string;
  gpsRequired: boolean;
  qrCodeRequired: boolean;
}

export interface AttendanceAuthenticationConfigDto {
  organizationId: string;
  attendanceMethod: string;
  attendanceVerificationMode: string;
  gpsRequired: boolean;
  qrCodeRequired: boolean;
  workLocationId: string | null;
  workLocationName: string | null;
  latitude: number | null;
  longitude: number | null;
  allowedRadiusInMeters: number | null;
  maxGpsAccuracyInMeters: number;
  workLocations: WorkLocationVerificationConfigDto[];
}