import { OrganizationType } from './organization-type.enum';

/**
 * `OrganizationListItemDto` — item of `GET /api/organizations` (SystemAdmin only).
 */
export interface OrganizationListItemDto {
  id: string;
  name: string;
  code: string;
  organizationType: OrganizationType;
  managerFullName?: string | null;
  managerMobile?: string | null;
  managerUserId?: string | null;
  /** True only when the manager account exists, is active and has the CenterManager role. */
  isManagerLoginEnabled?: boolean;
  centerPhone?: string | null;
  isActive: boolean;
  deactivationReason?: string | null;
  createdAtUtc: string;
}
