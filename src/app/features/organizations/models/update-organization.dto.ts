import { OrganizationType } from './organization-type.enum';

/**
 * `UpdateOrganizationRequest` — body of `PUT /api/organizations/{organizationId}`.
 *
 * Only the editable center fields are sent. Manager identity fields and the
 * status flag are managed by dedicated endpoints.
 */
export interface UpdateOrganizationDto {
  name: string;
  code: string;
  type: OrganizationType;
  nationalIdentifier?: string | null;
  phone?: string | null;
  address?: string | null;
}
