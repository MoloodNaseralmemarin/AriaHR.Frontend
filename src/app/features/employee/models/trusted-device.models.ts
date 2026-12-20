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

/** Optional signing fields accepted by check-in, check-out and scan. */
export interface AttendanceDeviceFields {
  deviceId: string;
  challengeId?: string;
  signature?: string;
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
