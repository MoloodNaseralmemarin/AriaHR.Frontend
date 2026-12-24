import { EmployeeDeviceDto } from './employee-device.dto';

/**
 * Read model returned by `api/organizations/employees`.
 *
 * `birthDate` / `hireDate` are ISO date-only strings (`yyyy-MM-dd`);
 * `createdAtUtc` is a UTC ISO 8601 timestamp; `leaveStartTime` /
 * `leaveEndTime` are time-only (`HH:mm:ss`) when an approved leave is active
 * today. `profileImageUrl` is relative to the API base URL.
 */
export interface EmployeeResponseDto {
  id: string;
  userId: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  email?: string | null;
  personnelCode: string;
  nationalCode: string;
  birthDate: string;
  hireDate: string;
  gender?: string | null;
  isActive: boolean;
  profileImageUrl?: string | null;
  createdAtUtc?: string | null;
  createdByUserId?: string | null;
  devices?: EmployeeDeviceDto[];
  isOnApprovedLeave?: boolean;
  currentLeaveType?: string | null;
  leaveStartTime?: string | null;
  leaveEndTime?: string | null;
}
