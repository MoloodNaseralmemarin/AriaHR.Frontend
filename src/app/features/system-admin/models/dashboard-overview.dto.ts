export interface DashboardOverviewResponse {
  centers: {
    totalCount: number;
    activeCount: number;
    inactiveCount: number;
  };
  centerManagers: {
    totalCount: number;
  };
  employees: {
    totalCount: number;
    createdThisMonth: number;
  };
}
