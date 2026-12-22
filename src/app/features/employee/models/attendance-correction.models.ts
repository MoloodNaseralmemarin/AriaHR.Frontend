/** Attendance correction request API contracts (mirror backend DTOs). */

export type AttendanceCorrectionType =
  | 'MissingCheckIn'
  | 'MissingCheckOut'
  | 'MissingBoth'
  | 'IncorrectTimestamp';

export type AttendanceCorrectionStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'ReturnedForCorrection'
  | 'Cancelled';

export interface AttendanceCorrectionRequestDto {
  id: string;
  organizationId: string;
  centerId: string;
  employeeId: string;
  attendanceRecordId?: string | null;
  attendanceDate: string;
  shiftId?: string | null;
  correctionType: string;
  requestedCheckInTimeUtc?: string | null;
  requestedCheckOutTimeUtc?: string | null;
  reason: string;
  submittedAtUtc: string;
  status: string;
  reviewerUserId?: string | null;
  reviewedAtUtc?: string | null;
  rejectionReason?: string | null;
  requiresEscalation: boolean;
}

export interface SubmitAttendanceCorrectionRequestDto {
  employeeId: string;
  attendanceRecordId?: string | null;
  attendanceDate: string;
  shiftId?: string | null;
  correctionType: string;
  requestedCheckInTimeUtc?: string | null;
  requestedCheckOutTimeUtc?: string | null;
  reason: string;
}

export interface ReviewAttendanceCorrectionRequestDto {
  decision: string;
  rejectionReason?: string | null;
  reviewerNotes?: string | null;
  approvedCheckInTimeUtc?: string | null;
  approvedCheckOutTimeUtc?: string | null;
}