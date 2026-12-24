// Numeric enums matching the backend contract (transmitted numerically).
export enum IncentiveLeavePeriod {
  Weekly = 1,
  Monthly = 2,
  Yearly = 3,
}

export enum IncentiveLeaveUnit {
  Hours = 1,
  Days = 2,
}

export enum IncentiveLeaveUsageType {
  LateArrival = 1,
  EarlyDeparture = 2,
  FullDayAbsence = 3,
}

export interface CreateIncentiveLeaveEntitlementRequest {
  employeeId: string;
  organizationId?: string;
  period: 1 | 2 | 3;
  unit: 1 | 2;
  allocatedAmount: number;
  effectiveStartDate: string;
  expirationDate?: string;
  description?: string;
  autoApproveLateArrival?: boolean;
  autoApproveEarlyDeparture?: boolean;
}

export interface UpdateIncentiveLeaveEntitlementRequest {
  employeeId?: string;
  organizationId?: string;
  period?: 1 | 2 | 3;
  unit?: 1 | 2;
  allocatedAmount?: number;
  effectiveStartDate?: string;
  expirationDate?: string;
  description?: string;
  autoApproveLateArrival?: boolean;
  autoApproveEarlyDeparture?: boolean;
  isActive?: boolean;
}

export interface CreateIncentiveLeaveUsageRequest {
  entitlementId: string;
  usageType: 1 | 2 | 3;
  amount: number;
  date: string;
  startTime?: string;
  endTime?: string;
  reason?: string;
  idempotencyKey?: string;
}

export interface IncentiveLeaveEntitlement {
  id: string;
  employeeId: string;
  organizationId?: string | null;
  period: number;
  unit: number;
  allocatedAmount: number;
  effectiveStartDate: string;
  expirationDate?: string | null;
  description?: string | null;
  autoApproveLateArrival?: boolean;
  autoApproveEarlyDeparture?: boolean;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface IncentiveLeaveUsage {
  id: string;
  entitlementId: string;
  employeeId?: string;
  organizationId?: string;
  usageType: number;
  amount: number;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string | null;
  status?: number | string;
  statusRaw?: number;
  createdAt?: string;
  submittedAt?: string;
  approvedAt?: string | null;
  rejectedReason?: string | null;
  employeeName?: string;
  employeeFullName?: string;
}

export interface IncentiveLeaveBalanceResponse {
  entitlementId: string;
  employeeId: string;
  period: number;
  unit: number;
  allocatedAmount: number;
  usedAmount: number;
  remainingAmount: number;
  effectiveStartDate: string;
  expirationDate?: string | null;
  isActive: boolean;
}
