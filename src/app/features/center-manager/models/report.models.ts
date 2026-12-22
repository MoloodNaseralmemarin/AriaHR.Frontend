/** Standard envelope returned by reporting endpoints. */
export interface ReportResponseDto<T> {
  data: T;
  generatedAtUtc: string;
  timeZone: string;
}

/** Paginated payload inside a ReportResponseDto. */
export interface ReportPageDto<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface EmployeeHeadcountReportDto {
  organizationId: string | null;
  activeCount: number;
  inactiveCount: number;
  totalCount: number;
}

export interface EmployeeDirectoryReportItemDto {
  employeeId: string;
  firstName: string;
  lastName: string;
  personnelCode: string;
  organizationId: string;
  isActive: boolean;
  profileImageUrl: string | null;
}

export interface IncompleteAttendanceReportItemDto {
  attendanceId: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  personnelCode: string;
  organizationId: string;
  checkInTime: string;
  workLocationId: string | null;
  status: string;
  method: string;
  profileImageUrl?: string | null;
}

export interface EmployeeDirectoryQuery {
  organizationId?: string;
  page?: number;
  pageSize?: number;
}

export interface IncompleteAttendanceReportQuery {
  organizationId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
  employeeId?: string;
}
