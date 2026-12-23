/**
 * `ShiftDto` — response of `GET/POST/PUT/PATCH /api/scheduling/shifts`.
 *
 * Mirrors the backend record: `startTime`/`endTime` arrive as time-only strings
 * (for example `08:00:00`), `durationMinutes` is calculated by the backend
 * (overnight shifts are supported), and the deactivation fields describe the
 * last deactivation that was recorded for the shift.
 */
export interface ShiftDto {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  organizationId?: string | null;
  deactivationReason?: string | null;
  deactivatedAtUtc?: string | null;
  deactivatedByUserId?: string | null;
  durationMinutes?: number;
}
