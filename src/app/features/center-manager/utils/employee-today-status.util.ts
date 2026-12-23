import { BadgeTone } from '../../../shared/components/status-badge/status-badge.component';
import { formatAttendanceTime, toApiDate } from '../../../shared/utils/attendance-status.util';
import { AttendanceRecordDto } from '../../employee/models/employee-attendance.models';
import { LeaveRequestDto } from '../../employee/models/leave-request.model';
import { EmployeeResponseDto } from '../../employees/models/employee-response.dto';
import { TodayShift } from './today-shift.util';

/**
 * Attendance state shown in the dashboard employee preview.
 *
 * `noRecord` is intentionally not labelled "absent": the backend produces the
 * official absence count, and a missing check-in alone must never be presented
 * as absence. `awaitingShift` covers employees whose scheduled shift has not
 * started yet, while `noShift` covers employees with no active shift.
 */
export type EmployeeTodayStatus = 'present' | 'late' | 'onLeave' | 'awaitingShift' | 'noRecord' | 'noShift';

export interface EmployeeTodayMeta {
  label: string;
  tone: BadgeTone;
}

export const EMPLOYEE_TODAY_STATUS_META: Record<EmployeeTodayStatus, EmployeeTodayMeta> = {
  present: { label: 'حاضر', tone: 'success' },
  late: { label: 'تأخیر', tone: 'warning' },
  onLeave: { label: 'مرخصی تأییدشده', tone: 'info' },
  awaitingShift: { label: 'هنوز شیفت شروع نشده', tone: 'neutral' },
  noRecord: { label: 'بدون تردد ثبت‌شده', tone: 'neutral' },
  noShift: { label: 'بدون برنامه شیفت', tone: 'neutral' },
};

export interface EmployeeTodayRow {
  id: string;
  fullName: string;
  initials: string;
  profileImageUrl?: string | null;
  status: EmployeeTodayStatus;
  label: string;
  tone: BadgeTone;
  checkInTime?: string;
}

const ATTENDANCE_DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})/;

/** Calendar date (`yyyy-MM-dd`) of an API date or UTC timestamp, without day shifting. */
export function toCalendarDateKey(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const match = ATTENDANCE_DATE_PREFIX.exec(String(value).trim());
  if (match) {
    return match[1];
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : toApiDate(date);
}

function coversToday(request: LeaveRequestDto, todayKey: string): boolean {
  if (request.status !== 'approved') {
    return false;
  }

  const startKey = toCalendarDateKey(request.startDate);
  if (!startKey) {
    return false;
  }

  const endKey = toCalendarDateKey(request.endDate) ?? startKey;
  return startKey <= todayKey && todayKey <= endKey;
}

function isLateStatus(status: string | null | undefined): boolean {
  if (!status) {
    return false;
  }
  return status.replace(/[\s_-]/g, '').toLowerCase().includes('late');
}

function toInitials(firstName: string | null | undefined, lastName: string | null | undefined): string {
  const first = (firstName ?? '').trim().charAt(0);
  const last = (lastName ?? '').trim().charAt(0);
  const initials = `${first}${last}`.trim();
  return initials || '؟';
}

const STATUS_ORDER: Record<EmployeeTodayStatus, number> = {
  onLeave: 0,
  late: 1,
  present: 2,
  awaitingShift: 3,
  noRecord: 4,
  noShift: 5,
};

/**
 * Maps real employees, today's attendance records, approved leave requests and
 * today's shifts into the manager preview rows. Only active employees are
 * included; no hardcoded people or statuses are produced.
 */
export function buildEmployeeTodayRows(
  employees: readonly EmployeeResponseDto[] | null | undefined,
  attendance: readonly AttendanceRecordDto[] | null | undefined,
  leaves: readonly LeaveRequestDto[] | null | undefined,
  shifts: readonly TodayShift[] | null | undefined,
  now: Date = new Date()
): EmployeeTodayRow[] {
  const todayKey = toApiDate(now);
  const source = Array.isArray(employees) ? employees : [];
  const activeEmployees = source.filter(
    (employee) => !!employee && typeof employee === 'object' && (employee as EmployeeResponseDto).isActive !== false
  );

  const attendanceList = Array.isArray(attendance) ? attendance : [];
  const attendanceByEmployee = new Map<string, AttendanceRecordDto>();
  for (const record of attendanceList) {
    if (!record.employeeId) {
      continue;
    }
    if (toCalendarDateKey(record.checkInTime) !== todayKey) {
      continue;
    }
    const existing = attendanceByEmployee.get(record.employeeId);
    if (!existing || String(record.checkInTime) > String(existing.checkInTime)) {
      attendanceByEmployee.set(record.employeeId, record);
    }
  }

  const leaveEmployeeIds = new Set<string>();
  const leaveList = Array.isArray(leaves) ? leaves : [];
  for (const leave of leaveList) {
    if (leave.employeeId && coversToday(leave, todayKey)) {
      leaveEmployeeIds.add(String(leave.employeeId));
    }
  }

  const todayShifts = Array.isArray(shifts) ? shifts : [];
  const hasUpcomingShift = todayShifts.some(
    (shift) => shift.status === 'inProgress' || shift.status === 'next' || shift.status === 'notStarted'
  );

  const rows = activeEmployees.map((employee) => {
    const id = employee?.id != null ? String(employee.id) : '';
    const fullName = `${employee?.firstName ?? ''} ${employee?.lastName ?? ''}`.trim() || 'کارمند بدون نام';
    const record = id ? attendanceByEmployee.get(id) : undefined;

    let status: EmployeeTodayStatus;
    let checkInTime: string | undefined;

    if (id && leaveEmployeeIds.has(id)) {
      status = 'onLeave';
    } else if (record) {
      status = isLateStatus(record.status) ? 'late' : 'present';
      const formatted = formatAttendanceTime(record.checkInTime);
      checkInTime = formatted === '—' ? undefined : formatted;
    } else if (todayShifts.length === 0) {
      status = 'noShift';
    } else if (hasUpcomingShift) {
      status = 'awaitingShift';
    } else {
      status = 'noRecord';
    }

    const meta = EMPLOYEE_TODAY_STATUS_META[status];

    return {
      id,
      fullName,
      initials: toInitials(employee.firstName, employee.lastName),
      profileImageUrl: employee.profileImageUrl,
      status,
      label: meta.label,
      tone: meta.tone,
      checkInTime,
    };
  });

  return rows.sort((a, b) => {
    const order = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    return order !== 0 ? order : a.fullName.localeCompare(b.fullName, 'fa');
  });
}
