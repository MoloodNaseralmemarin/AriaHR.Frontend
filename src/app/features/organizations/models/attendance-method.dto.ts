export type AttendanceMethod = 'QrCodeOnly' | 'GpsOnly' | 'Both';

export const ATTENDANCE_METHOD_OPTIONS: { value: AttendanceMethod; label: string }[] = [
  { value: 'QrCodeOnly', label: 'فقط کد QR' },
  { value: 'GpsOnly', label: 'فقط GPS' },
  { value: 'Both', label: 'کد QR و GPS' },
];

export interface AttendanceMethodResponseDto {
  organizationId: string;
  attendanceMethod: AttendanceMethod | number;
}
