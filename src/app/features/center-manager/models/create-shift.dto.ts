/**
 * Body for `POST /api/scheduling/shifts`.
 *
 * The backend trims the name, requires 1–200 characters and rejects equal
 * start and end times. `organizationId` is optional for CenterManager requests
 * (the token claim wins) and required for SystemAdmin.
 */
export interface CreateShiftDto {
  name: string;
  startTime: string; // 'HH:mm'
  endTime: string; // 'HH:mm'
  isActive: boolean;
  organizationId?: string | null;
}
