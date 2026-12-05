import { OrganizationType } from './organization-type.enum';

/**
 * `CreateOrganizationRequest` — body of `POST /api/organizations`.
 *
 * `name`, `code`, both manager names, `managerMobile` and `managerEmail` are
 * required by the backend; `type` is the numeric `OrganizationType`.
 *
 * `attendanceMethod` is optional so callers that do not configure the center
 * attendance authentication method keep the previous body shape; the backend
 * then applies its own default (`GpsOnly` for existing centres).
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
  managerEmail: string;
  isActive: boolean;
  /** Legacy numeric value: 1 = `GPS_ONLY`, 2 = `GPS_AND_QR`. */
  attendanceMethod?: number;
}
