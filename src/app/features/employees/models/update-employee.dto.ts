/**
 * Multipart form fields for `PUT api/organizations/employees/{id}`.
 *
 * `isActive` must stay `undefined` unless the user explicitly toggled it, so a
 * suspended employee is not reactivated by an unrelated edit.
 */
export interface UpdateEmployeeDto {
  personnelCode: string;
  nationalCode: string;
  birthDate: string;
  hireDate: string;
  gender?: string | null;
  isActive?: boolean;
  removeProfileImage?: boolean;
  profileImage?: File | null;
  organizationId?: string | null;
}
