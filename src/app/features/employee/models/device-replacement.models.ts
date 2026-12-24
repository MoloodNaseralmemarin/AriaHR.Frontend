/** Device replacement request contracts mirroring the backend DTOs. */

export type DeviceReplacementRequestStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Cancelled';

export interface DeviceReplacementRequestDto {
  id: string;
  employeeId: string;
  oldTrustedDeviceId: string;
  newDeviceId: string;
  replacementReason: string;
  status: DeviceReplacementRequestStatus | string;
  rejectionReason?: string | null;
  approvedByUserId?: string | null;
  approvedAtUtc?: string | null;
  rejectedByUserId?: string | null;
  rejectedAtUtc?: string | null;
  cancelledAtUtc?: string | null;
  createdAtUtc: string;
  organizationId: string;
  newDeviceName?: string | null;
  newDevicePlatform?: string | null;
}

export interface SubmitDeviceReplacementRequestDto {
  employeeId?: string;
  organizationId?: string;
  newDeviceId: string;
  newDevicePublicKey?: string;
  newDeviceKeyAlgorithm?: string;
  newDevicePublicKeyThumbprint?: string;
  newDeviceIdentifierHash?: string;
  newDevicePlatform?: string;
  newDeviceName?: string;
  replacementReason: string;
}

export interface ApproveDeviceReplacementRequestDto {
  requestId: string;
  newDeviceId: string;
}

export interface RejectDeviceReplacementRequestDto {
  requestId: string;
  rejectionReason: string;
}