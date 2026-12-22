import { OrganizationType } from './organization-type.enum';

/**
 * `CreateOrganizationRequest` — body of `POST /api/organizations`.
 *
 * `name`, `code`, both manager names and `managerMobile` are required by the
 * backend; `managerEmail` is optional and is sent as `null` when not provided.
 * `type` is the numeric `OrganizationType`.
 *
 * The attendance method is not part of a center: the center manager configures
 * it per work location, so the System Admin never selects it here.
 */
export interface CreateOrganizationDto {
  name: string;
  code: string;
  type: OrganizationType;
  nationalIdentifier: string | null;
  phone: string | null;
  address: string | null;
  managerFirstName: string;
  managerLastName: string;
  managerMobile: string;
  managerEmail: string | null;
  isActive: boolean;
}
