/** Trusted-device contracts for attendance signing. */

export type TrustedDevicePlatform = 'android' | 'ios' | 'web' | 'windows';
export type TrustedDeviceKeyAlgorithm = 'RS256' | 'ES256';
export type TrustedDeviceStatus = 'Pending' | 'Active' | 'Deactivated' | 'Revoked';

export interface RegisterTrustedDeviceRequestDto {
  platform: TrustedDevicePlatform;
  publicKey: string;
  keyAlgorithm: TrustedDeviceKeyAlgorithm;
  publicKeyThumbprint: string;
  deviceName?: string;
}

export interface TrustedDeviceDto {
  id: string;
  status?: TrustedDeviceStatus | string;
  platform?: string;
  deviceName?: string | null;
  keyAlgorithm?: string;
  publicKeyThumbprint?: string;
}

export interface DeviceActionRequestDto {
  reason?: string;
}

export interface DeviceChallengeRequestDto {
  purpose?: string;
  ttlSeconds?: number;
}

export interface DeviceChallengeResponseDto {
  challengeId: string;
  nonce?: string;
}

/** Body of POST /api/trusted-devices/challenge (identifier-based). */
export interface IssueDeviceChallengeByIdentifierRequestDto {
  deviceIdentifier: string;
  publicKey?: string;
  keyAlgorithm?: string;
  platform?: string;
  deviceName?: string;
  ttlSeconds?: number;
}

/** Signing fields accepted by check-in, check-out and scan. All three are required. */
export interface AttendanceDeviceFields {
  deviceIdentifier: string;
  challengeId: string;
  signature: string;
}

/** Locally stored registration metadata of this browser/device. */
export interface StoredTrustedDevice {
  deviceId: string;
  status: TrustedDeviceStatus;
  platform: TrustedDevicePlatform;
  publicKeyPem: string;
  publicKeyThumbprint: string;
  keyAlgorithm: TrustedDeviceKeyAlgorithm;
  keyId: string;
  deviceName?: string;
  createdAtUtc: string;
}
