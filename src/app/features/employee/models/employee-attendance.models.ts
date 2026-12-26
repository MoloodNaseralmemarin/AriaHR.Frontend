/**
 * Attendance API contracts.
 *
 * These interfaces mirror the ASP.NET Core DTOs of the Attendance module
 * (`src/Modules/Attendance/Application/DTOs`) exactly. The status set is open:
 * check-in stores `Present`, check-out stores `Completed`, a manager can set a
 * custom status through `PATCH /api/attendance/{id}/status`, so the type is a
 * known-value union widened with `string`.
 */
export type AttendanceRecordStatus = 'Present' | 'Completed' | 'Approved' | (string & {});

/** Explicit scan action; when omitted the API decides from the active record. */
export type AttendanceAction = 'CheckIn' | 'CheckOut';

/** `AttendanceRecordDto` returned by check-in, check-out, history and status endpoints. */
export interface AttendanceRecordDto {
  id: string;
  organizationId: string;
  employeeId: string;
  employeeFullName?: string | null;
  /** UTC timestamp of the check-in. */
  checkInTime: string;
  checkOutTime?: string | null;
  /**
   * Finalized duration persisted by the backend, in whole seconds.
   * Optional: when it is absent the UI derives the value from the timestamps.
   */
  durationSeconds?: number | null;
  /** Legacy/optional minutes value; kept for compatibility. */
  durationInMinutes?: number | null;
  /** Effective check-in time after an approved manual correction (UTC). */
  effectiveCheckInTimeUtc?: string | null;
  /** Effective check-out time after an approved manual correction (UTC). */
  effectiveCheckOutTimeUtc?: string | null;
  /** Whether the device was validated against the employee's trusted device. */
  deviceValidated?: boolean | null;
  /** Trusted device id used for this record, if any. */
  trustedDeviceId?: string | null;
  checkInLatitude?: number | null;
  checkInLongitude?: number | null;
  checkOutLatitude?: number | null;
  checkOutLongitude?: number | null;
  checkInAccuracy?: number | null;
  checkOutAccuracy?: number | null;
  checkInDistanceInMeters?: number | null;
  checkOutDistanceInMeters?: number | null;
  checkInLocationTimestampUtc?: string | null;
  checkOutLocationTimestampUtc?: string | null;
  workLocationId?: string | null;
  qrCodeId?: string | null;
  method: string;
  status: AttendanceRecordStatus;
  isWithinGeofence: boolean;
  deviceInfo?: string | null;
  ipAddress?: string | null;
  notes?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAtUtc: string;
}

/**
 * Attendance verification mode of a work location.
 *
 * The employee selects the location; the server decides the verification from
 * that location only. There is no center-level method and no fallback.
 */
export type AttendanceVerificationMode = 'GPS_ONLY' | 'QR_CODE_AND_GPS';

/**
 * `AttendanceWorkLocationDto` — item of `GET /api/attendance/work-locations`.
 *
 * The endpoint returns the active work locations of the employee's own center;
 * no organization or center id is sent with the request.
 */
export interface AttendanceWorkLocationDto {
  workLocationId: string;
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  /** Absolute GPS accuracy limit from server configuration; never the allowed radius. */
  maxGpsAccuracyInMeters?: number;
  attendanceVerificationMode: AttendanceVerificationMode | string;
  gpsRequired: boolean;
  qrCodeRequired: boolean;
  qrCodeEnabled: boolean;
  qrRotationIntervalMinutes: number;
}

/**
 * Body of `POST /api/attendance/scan` (`ScanAttendanceRequest`).
 *
 * `workLocationId` selects the location the employee picked; the server
 * verifies the reading against that location's own attendance method.
 * `qrCodeToken` is sent only when that location requires a QR code.
 */
export interface ScanAttendanceRequestDto {
  /** Work location the employee selected; always required. */
  workLocationId: string;
  /** Work-location QR token — sent only when the location requires it. */
  qrCodeToken?: string;
  latitude: number;
  longitude: number;
  /** Required by the server; readings that are too imprecise are rejected. */
  gpsAccuracyInMeters: number;
  /** Required by the server; stale readings are rejected. */
  locationTimestampUtc: string;
  attendanceAction?: AttendanceAction;
  /** Replay protection: the same key never registers a second record. */
  idempotencyKey?: string;
  deviceInfo?: string;
  notes?: string;
  /** Trusted-device signing fields. */
  deviceIdentifier?: string;
  challengeId?: string;
  signature?: string;
  /** Optional backend device id (Guid) when known. */
  deviceId?: string;
}

/** `AttendanceScanData` embedded in the scan response. */
export interface AttendanceScanDataDto {
  attendanceId?: string | null;
  workLocationId?: string | null;
  workLocationName?: string | null;
  attendanceAction?: AttendanceAction | string | null;
  distanceInMeters?: number | null;
  allowedRadiusInMeters?: number | null;
  gpsAccuracyInMeters?: number | null;
  /** One of Inside, Uncertain or Outside. */
  geofenceOutcome?: string | null;
  registeredAtUtc?: string | null;
  attendanceStatus?: string | null;
  isLate?: boolean | null;
  isEarlyDeparture?: boolean | null;
  shiftName?: string | null;
  isReplay: boolean;
}

/**
 * Approval state of the employee's trusted device, as returned by
 * `GET /api/attendance/device-status` (`DeviceStatusDto`).
 *
 * The server returns `Unknown` when no device is registered for the employee.
 */
export type DeviceApprovalStatus =
  | 'Approved'
  | 'Pending'
  | 'Revoked'
  | 'Rejected'
  | 'Unknown'
  | (string & {});

/** `DeviceStatusDto` — response of `GET /api/attendance/device-status`. */
export interface DeviceStatusDto {
  deviceId?: string | null;
  deviceName?: string | null;
  deviceType?: string | null;
  isCurrentDeviceTrusted: boolean;
  approvalStatus: DeviceApprovalStatus;
  isAttendanceAllowed: boolean;
  registrationDate?: string | null;
  approvalDate?: string | null;
  pendingRequestStatus?: string | null;
  rejectionReason?: string | null;
  statusMessage?: string | null;
}

export interface AttendanceScanResponseDto {
  success: boolean;
  code: string;
  message: string;
  data?: AttendanceScanDataDto | null;
}

/**
 * Body of `POST /api/attendance/check-in` (`CheckInRequest`).
 *
 * `workLocationId` is always required. No organization or center attendance
 * method is sent: the server decides from the selected work location.
 */
export interface CheckInRequestDto {
  workLocationId: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  qrCodeToken?: string | null;
  deviceInfo?: string | null;
  ipAddress?: string | null;
  notes?: string | null;
  /** Trusted-device signing fields. */
  deviceIdentifier?: string;
  challengeId?: string;
  signature?: string;
  /** Optional backend device id (Guid) when known. */
  deviceId?: string;
}

/**
 * Body of `POST /api/attendance/check-out` (`CheckOutRequest`).
 *
 * `workLocationId` is optional; when sent it must be the location of the open
 * check-in.
 */
export interface CheckOutRequestDto {
  workLocationId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  deviceInfo?: string | null;
  ipAddress?: string | null;
  notes?: string | null;
  /** Trusted-device signing fields. */
  deviceIdentifier?: string;
  challengeId?: string;
  signature?: string;
  /** Optional backend device id (Guid) when known. */
  deviceId?: string;
}

/** Body of `PATCH /api/attendance/{id}/status` (`UpdateAttendanceStatusRequest`). */
export interface UpdateAttendanceStatusRequestDto {
  status: string;
  notes?: string | null;
}

/** Query of `GET /api/attendance/my` and `GET /api/attendance`. Dates are `yyyy-MM-dd`. */
export interface AttendanceDateRangeQuery {
  startDate?: string;
  endDate?: string;
}

/** Query of `GET /api/attendance` (CenterManager / SystemAdmin only). */
export interface OrganizationAttendanceQuery extends AttendanceDateRangeQuery {
  organizationId?: string;
  employeeId?: string;
}
