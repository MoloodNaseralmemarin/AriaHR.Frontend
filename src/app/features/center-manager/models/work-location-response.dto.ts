import { QrCodeMode } from './qr-code-settings.dto';
import { WorkLocationAttendanceVerificationMethod } from './work-location-attendance-method.dto';

/**
 * `WorkLocationDto` — response of the `/api/WorkLocations/work-locations` endpoints.
 *
 * Coordinates are stored as `decimal(9,6)` and the radius as `decimal(8,1)`;
 * `qrCodeMode` is serialized as a string (`Static` | `Dynamic`).
 *
 * `attendanceVerificationMethod` is the persisted `GPS_ONLY` |
 * `QR_CODE_AND_GPS` enum. It is typed permissively on purpose: an older API may
 * still serialize it as a number or a legacy name, and callers must normalize it
 * with `toWorkLocationAttendanceVerificationMethod` instead of inventing a value.
 */
export interface WorkLocationResponseDto {
  id: string;
  organizationId: string;
  name: string;
  latitude: number;
  longitude: number;
  allowedRadiusInMeters: number;
  isActive: boolean;
  attendanceVerificationMethod?:
    | WorkLocationAttendanceVerificationMethod
    | string
    | number
    | null;
  qrCodeMode: QrCodeMode;
  qrCodeEnabled: boolean;
  qrRotationIntervalMinutes: number;
  qrCodeLastGeneratedAtUtc?: string | null;
  createdAtUtc: string;
  createdByUserId?: string | null;
  updatedAtUtc?: string | null;
  updatedByUserId?: string | null;
}

/** Response of Neshan Reverse Geocoding v5 (https://api.neshan.org/v5/reverse). */
export interface NeshanReverseGeocodeResponse {
  status?: string;
  formatted_address?: string;
  address?: string;
  neighbourhood?: string;
  city?: string;
  state?: string;
  district?: string;
  county?: string;
  region?: string;
  municipality_zone?: string;
  route_name?: string;
  route_type?: string;
  place?: string;
}
