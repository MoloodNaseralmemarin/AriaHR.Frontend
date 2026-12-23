import { BadgeTone } from '../../../shared/components/status-badge/status-badge.component';
import { ShiftDto } from '../models/shift.dto';
import { normalizeTimeString } from './shift-form.util';

/**
 * Status of a shift definition for the current day.
 *
 * `next` is a presentation-only refinement of `notStarted`: it marks the
 * earliest shift that has not begun yet so the dashboard can make the upcoming
 * shift visually distinct.
 */
export type TodayShiftStatus = 'inProgress' | 'next' | 'notStarted' | 'completed';

export interface TodayShift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  status: TodayShiftStatus;
  startsAt: Date;
  endsAt: Date;
}

export const TODAY_SHIFT_STATUS_META: Record<TodayShiftStatus, { label: string; tone: BadgeTone }> = {
  inProgress: { label: 'در حال اجرا', tone: 'success' },
  next: { label: 'شیفت بعدی', tone: 'info' },
  notStarted: { label: 'شروع نشده', tone: 'neutral' },
  completed: { label: 'پایان‌یافته', tone: 'neutral' },
};

/** Parses `HH:mm` / `HH:mm:ss` into minutes from midnight. */
export function parseShiftMinutes(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours > 23 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
}

function withMinutes(base: Date, minutes: number): Date {
  const date = new Date(base);
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date;
}

/**
 * Builds the chronological list of today's active shifts with a status derived
 * from the current local time.
 *
 * Shift definitions carry a daily start/end time and no assignment data, so this
 * function deliberately returns no employee counts: fabricating staffing numbers
 * would mislead the manager. A shift whose end time is before its start time is
 * treated as an overnight shift (it ends on the following day).
 */
export function buildTodayShifts(
  shifts: readonly ShiftDto[] | null | undefined,
  now: Date = new Date()
): TodayShift[] {
  const active = (shifts ?? []).filter((shift) => shift.isActive !== false);

  const withBounds = active
    .map((shift) => {
      const startMinutes = parseShiftMinutes(shift.startTime);
      const endMinutes = parseShiftMinutes(shift.endTime);
      if (startMinutes === null || endMinutes === null) {
        return null;
      }

      const startsAt = withMinutes(now, startMinutes);
      let endsAt = withMinutes(now, endMinutes);
      if (endsAt.getTime() <= startsAt.getTime()) {
        endsAt = new Date(endsAt.getTime() + 24 * 60 * 60 * 1000);
      }

      return { shift, startMinutes, startsAt, endsAt };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.startMinutes - b.startMinutes);

  const result: TodayShift[] = withBounds.map(({ shift, startsAt, endsAt }) => {
    let status: TodayShiftStatus;
    if (now.getTime() < startsAt.getTime()) {
      status = 'notStarted';
    } else if (now.getTime() >= endsAt.getTime()) {
      status = 'completed';
    } else {
      status = 'inProgress';
    }

    return {
      id: shift.id,
      name: shift.name,
      startTime: normalizeTimeString(shift.startTime),
      endTime: normalizeTimeString(shift.endTime),
      status,
      startsAt,
      endsAt,
    };
  });

  const nextShift = result.find((shift) => shift.status === 'notStarted');
  if (nextShift) {
    nextShift.status = 'next';
  }

  return result;
}
