/**
 * Body for `PUT /api/scheduling/shifts/{id}`.
 *
 * The same name/time rules as create apply. A concurrency conflict returns
 * HTTP 409, and duplicate names within the organization return HTTP 400.
 */
export interface UpdateShiftDto {
  name: string;
  startTime: string; // 'HH:mm'
  endTime: string; // 'HH:mm'
  isActive: boolean;
  organizationId?: string | null;
}
