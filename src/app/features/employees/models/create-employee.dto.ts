/**
 * Multipart form fields for `POST api/organizations/employees`.
 *
 * `organizationId` is only meaningful for `SystemAdmin`; `CenterManager`
 * requests omit it and the server scopes by the `organization_id` claim.
 */
export interface CreateEmployeeDto {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  email?: string | null;
  personnelCode: string;
  nationalCode: string;
  birthDate: string;
  hireDate: string;
  gender?: string | null;
  profileImage?: File | null;
  organizationId?: string | null;
}
