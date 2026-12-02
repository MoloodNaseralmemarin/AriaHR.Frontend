import { describe, expect, it } from 'vitest';

import {
  buildEmployeeTodayRows,
  toCalendarDateKey,
} from './employee-today-status.util';
import { buildTodayShifts } from './today-shift.util';
import { EmployeeResponseDto } from '../../employees/models/employee-response.dto';
import { AttendanceRecordDto } from '../../employee/models/employee-attendance.models';
import { LeaveRequestDto } from '../../employee/models/leave-request.model';
import { ShiftDto } from '../models/shift.dto';

const NOW = new Date(2026, 4, 5, 10, 0);

function employee(overrides: Partial<EmployeeResponseDto> & { id: string }): EmployeeResponseDto {
  return {
    userId: `user-${overrides.id}`,
    organizationId: 'org-1',
    firstName: 'سارا',
    lastName: 'احمدی',
    phoneNumber: '09120000000',
    personnelCode: '1001',
    nationalCode: '0012345678',
    birthDate: '1990-01-01',
    hireDate: '2020-01-01',
    isActive: true,
    ...overrides,
  };
}

function attendance(employeeId: string, status: string, checkInTime = '2026-05-05T08:15:00'): AttendanceRecordDto {
  return {
    id: `att-${employeeId}`,
    organizationId: 'org-1',
    employeeId,
    checkInTime,
    method: 'Qr',
    status,
    isWithinGeofence: true,
    createdAtUtc: checkInTime,
  };
}

function leave(employeeId: string, overrides: Partial<LeaveRequestDto> = {}): LeaveRequestDto {
  return {
    id: `leave-${employeeId}`,
    employeeId,
    leaveType: 'daily',
    durationText: '۱ روز',
    status: 'approved',
    createdAt: '2026-05-01T08:00:00Z',
    startDate: '2026-05-05',
    endDate: '2026-05-05',
    ...overrides,
  };
}

const shifts: ShiftDto[] = [
  { id: 'morning', name: 'صبح', startTime: '08:00', endTime: '16:00', isActive: true },
];

describe('buildEmployeeTodayRows', () => {
  it('shows present employees with their real check-in time', () => {
    const rows = buildEmployeeTodayRows(
      [employee({ id: 'e1' })],
      [attendance('e1', 'Present')],
      [],
      buildTodayShifts(shifts, NOW),
      NOW
    );

    expect(rows[0].status).toBe('present');
    expect(rows[0].checkInTime).toBe('08:15');
  });

  it('maps a late attendance status to late', () => {
    const rows = buildEmployeeTodayRows(
      [employee({ id: 'e1' })],
      [attendance('e1', 'Late', '2026-05-05T08:40:00')],
      [],
      buildTodayShifts(shifts, NOW),
      NOW
    );

    expect(rows[0].status).toBe('late');
  });

  it('prefers approved leave over a missing attendance record', () => {
    const rows = buildEmployeeTodayRows(
      [employee({ id: 'e1' }), employee({ id: 'e2', firstName: 'رضا' })],
      [],
      [leave('e1')],
      buildTodayShifts(shifts, NOW),
      NOW
    );

    expect(rows.find((row) => row.id === 'e1')?.status).toBe('onLeave');
    expect(rows.find((row) => row.id === 'e2')?.status).toBe('awaitingShift');
  });

  it('ignores rejected or out-of-range leave requests', () => {
    const rows = buildEmployeeTodayRows(
      [employee({ id: 'e1' }), employee({ id: 'e2', firstName: 'رضا' })],
      [],
      [
        leave('e1', { status: 'rejected' }),
        leave('e2', { startDate: '2026-05-10', endDate: '2026-05-12' }),
      ],
      buildTodayShifts(shifts, NOW),
      NOW
    );

    expect(rows.every((row) => row.status !== 'onLeave')).toBe(true);
  });

  it('does not label an employee absent when no check-in exists', () => {
    const rows = buildEmployeeTodayRows(
      [employee({ id: 'e1' })],
      [],
      [],
      buildTodayShifts(shifts, new Date(2026, 4, 5, 20, 0)),
      new Date(2026, 4, 5, 20, 0)
    );

    expect(rows[0].status).toBe('noRecord');
    expect(rows[0].label).not.toContain('غایب');
  });

  it('reports employees without any active shift', () => {
    const rows = buildEmployeeTodayRows([employee({ id: 'e1' })], [], [], [], NOW);

    expect(rows[0].status).toBe('noShift');
  });

  it('excludes inactive employees and keeps names/initials from the API', () => {
    const rows = buildEmployeeTodayRows(
      [
        employee({ id: 'e1' }),
        employee({ id: 'e2', isActive: false, firstName: 'علی', lastName: 'محمدی' }),
      ],
      [],
      [],
      buildTodayShifts(shifts, NOW),
      NOW
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].fullName).toBe('سارا احمدی');
    expect(rows[0].initials).toBe('سا');
  });

  it('extracts calendar dates from date-only and UTC values without shifting', () => {
    expect(toCalendarDateKey('2026-05-05')).toBe('2026-05-05');
    expect(toCalendarDateKey('2026-05-05T22:30:00Z')).toBe('2026-05-05');
    expect(toCalendarDateKey(null)).toBeNull();
  });
});
