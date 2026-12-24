/**
 * Safe, non-sensitive device information exposed for an employee by the backend.
 *
 * Mirrors `AriaHR.Modules.Organization.Application.DTOs.EmployeeDeviceDto`.
 * Never includes identifiers, hashes, public keys, algorithms, or thumbprints.
 */
export interface EmployeeDeviceDto {
  deviceName?: string | null;
  deviceType: string;
  status: string;
  registeredAtUtc: string;
  revokedAtUtc?: string | null;
}