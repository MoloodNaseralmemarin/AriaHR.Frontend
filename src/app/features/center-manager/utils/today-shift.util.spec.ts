import { describe, expect, it } from 'vitest';

import { buildTodayShifts, parseShiftMinutes } from './today-shift.util';
import { ShiftDto } from '../models/shift.dto';

const shifts: ShiftDto[] = [
  { id: 'evening', name: 'شیفت عصر', startTime: '16:00', endTime: '22:00', isActive: true },
  { id: 'night', name: 'شیفت شب', startTime: '22:00', endTime: '06:00', isActive: true },
  { id: 'morning', name: 'شیفت صبح', startTime: '08:00', endTime: '16:00', isActive: true },
];

describe('buildTodayShifts', () => {
  it('sorts morning/afternoon shifts chronologically', () => {
    const result = buildTodayShifts(shifts, new Date(2026, 4, 5, 7, 0));

    expect(result.map((shift) => shift.id)).toEqual(['morning', 'evening', 'night']);
  });

  it('marks the running shift, the next shift and later shifts distinctly', () => {
    const result = buildTodayShifts(shifts, new Date(2026, 4, 5, 10, 0));

    expect(result.find((shift) => shift.id === 'morning')?.status).toBe('inProgress');
    expect(result.find((shift) => shift.id === 'evening')?.status).toBe('next');
    expect(result.find((shift) => shift.id === 'night')?.status).toBe('notStarted');
  });

  it('treats a shift that has not started as not started, never completed or absent', () => {
    const result = buildTodayShifts(shifts, new Date(2026, 4, 5, 6, 30));

    expect(result.find((shift) => shift.id === 'morning')?.status).toBe('next');
    expect(result.every((shift) => shift.status !== 'completed')).toBe(true);
  });

  it('handles an overnight shift that is currently running', () => {
    const result = buildTodayShifts(shifts, new Date(2026, 4, 5, 23, 30));
    const night = result.find((shift) => shift.id === 'night');

    expect(night?.status).toBe('inProgress');
    expect(night?.endsAt.getDate()).toBe(6);
  });

  it('marks every shift completed once the day is over', () => {
    const dayShifts: ShiftDto[] = [
      { id: 'a', name: 'صبح', startTime: '08:00', endTime: '12:00', isActive: true },
      { id: 'b', name: 'عصر', startTime: '13:00', endTime: '17:00', isActive: true },
    ];

    const result = buildTodayShifts(dayShifts, new Date(2026, 4, 5, 20, 0));

    expect(result.map((shift) => shift.status)).toEqual(['completed', 'completed']);
  });

  it('excludes inactive shifts and malformed times', () => {
    const result = buildTodayShifts(
      [
        { id: 'inactive', name: 'غیرفعال', startTime: '08:00', endTime: '16:00', isActive: false },
        { id: 'broken', name: 'نامعتبر', startTime: '---', endTime: '16:00', isActive: true },
      ],
      new Date(2026, 4, 5, 9, 0)
    );

    expect(result).toEqual([]);
  });

  it('returns an empty list when no shift is defined', () => {
    expect(buildTodayShifts([], new Date())).toEqual([]);
  });

  it('parses shift times safely', () => {
    expect(parseShiftMinutes('08:30')).toBe(510);
    expect(parseShiftMinutes('8:05')).toBe(485);
    expect(parseShiftMinutes('24:00')).toBeNull();
    expect(parseShiftMinutes('')).toBeNull();
  });
});
