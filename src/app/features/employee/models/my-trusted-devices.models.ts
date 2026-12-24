/** Employee-facing trusted device contracts returned by GET /api/trusted-devices/my-devices. */

export interface MyTrustedDeviceDto {
  // Primary identifiers (backend also emits aliases).
  deviceId?: string;
  id?: string;

  // Device classification.
  deviceType?: string;
  type?: string;

  // Display name.
  deviceName?: string | null;
  displayName?: string | null;
  name?: string | null;

  // Operating system.
  operatingSystem?: string | null;
  os?: string | null;
  platform?: string | null;
  operatingSystemVersion?: string | null;
  osVersion?: string | null;

  // Browser.
  browser?: string | null;
  browserName?: string | null;
  browserVersion?: string | null;

  // Dates.
  registrationDate?: string | null;
  registeredAt?: string | null;
  createdAt?: string | null;
  lastActivityDate?: string | null;
  lastSeenAt?: string | null;
  lastActivityAt?: string | null;
  revocationDate?: string | null;
  revokedAt?: string | null;

  // Status.
  approvalStatus?: string;
  activationStatus?: string;
  status?: string;
  isActive?: boolean;
  isCurrentDevice?: boolean;
  isCurrent?: boolean;

  // Optional app version.
  appVersion?: string | null;
}

export interface MyTrustedDevicesResponseDto {
  devices?: MyTrustedDeviceDto[] | null;
  myDevices?: MyTrustedDeviceDto[] | null;
  trustedDevices?: MyTrustedDeviceDto[] | null;
  items?: MyTrustedDeviceDto[] | null;

  currentDevice?: MyTrustedDeviceDto | null;
  currentActiveDevice?: MyTrustedDeviceDto | null;
  current?: MyTrustedDeviceDto | null;

  otherActiveDevices?: MyTrustedDeviceDto[] | null;
  otherActiveTrustedDevices?: MyTrustedDeviceDto[] | null;
  otherDevices?: MyTrustedDeviceDto[] | null;
  activeDevices?: MyTrustedDeviceDto[] | null;

  pendingDevices?: MyTrustedDeviceDto[] | null;
  pendingApprovalDevices?: MyTrustedDeviceDto[] | null;
  pending?: MyTrustedDeviceDto[] | null;

  revokedDevices?: MyTrustedDeviceDto[] | null;
  revokedTrustedDevices?: MyTrustedDeviceDto[] | null;
  revoked?: MyTrustedDeviceDto[] | null;
}
