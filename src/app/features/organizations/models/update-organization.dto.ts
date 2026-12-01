import { OrganizationType } from './organization-type.enum';

/** Body of `PUT /api/organizations/{organizationId}`. */
export interface UpdateOrganizationDto {
  name: string;
  code: string;
  type: OrganizationType;
  nationalIdentifier?: string | null;
  phone?: string | null;
  address?: string | null;
}
