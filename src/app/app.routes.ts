import { Routes } from '@angular/router';

import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

import { LoginPageComponent } from './features/auth/pages/login/login-page.component';
import { VerifyOtpPageComponent } from './features/auth/pages/verify-otp/verify-otp-page.component';

// System Admin Components
import { SystemAdminLayoutComponent } from './features/system-admin/layout/system-admin-layout.component';
import { SystemAdminDashboardComponent } from './features/system-admin/pages/dashboard/system-admin-dashboard.component';
import { SystemAdminCentersComponent } from './features/system-admin/pages/centers/system-admin-centers.component';
import { SystemAdminCenterDetailsComponent } from './features/system-admin/pages/center-details/system-admin-center-details.component';
import { SystemAdminCreateCenterComponent } from './features/system-admin/pages/create-center/system-admin-create-center.component';
import { SystemAdminEditCenterComponent } from './features/system-admin/pages/edit-center/system-admin-edit-center.component';
import { SystemAdminNotificationsComponent } from './features/system-admin/pages/notifications/system-admin-notifications.component';
import { SystemAdminSettingsComponent } from './features/system-admin/pages/settings/system-admin-settings.component';

// Center Manager Components
import { CenterLayoutComponent } from './features/center-manager/layout/center-layout.component';
import { DashboardComponent as CenterManagerDashboardComponent } from './features/center-manager/pages/dashboard/dashboard.component';
import { AttendanceComponent as CenterManagerAttendanceComponent } from './features/center-manager/pages/attendance/attendance.component';
import { ShiftsComponent as CenterManagerShiftsComponent } from './features/center-manager/pages/shifts/shifts.component';
import { ShiftDetailsComponent as CenterManagerShiftDetailsComponent } from './features/center-manager/pages/shift-details/shift-details.component';
import { CreateShiftComponent as CenterManagerCreateShiftComponent } from './features/center-manager/pages/create-shift/create-shift.component';
import { EditShiftComponent as CenterManagerEditShiftComponent } from './features/center-manager/pages/edit-shift/edit-shift.component';
import { ReportsComponent as CenterManagerReportsComponent } from './features/center-manager/pages/reports/reports.component';
import { IncompleteAttendanceComponent as CenterManagerIncompleteAttendanceComponent } from './features/center-manager/pages/incomplete-attendance/incomplete-attendance.component';
import { EmployeeHeadcountComponent as CenterManagerEmployeeHeadcountComponent } from './features/center-manager/pages/employee-headcount/employee-headcount.component';
import { EmployeeDirectoryComponent as CenterManagerEmployeeDirectoryComponent } from './features/center-manager/pages/employee-directory/employee-directory.component';
import { NotificationsComponent as CenterManagerNotificationsComponent } from './features/center-manager/pages/notifications/notifications.component';
import { SettingsComponent as CenterManagerSettingsComponent } from './features/center-manager/pages/settings/settings.component';
import { LeaveRequestDetailsComponent as CenterManagerLeaveRequestDetailsComponent } from './features/center-manager/pages/leave-request-details/leave-request-details.component';
import { CenterManagerLeaveRequestsListComponent } from './features/center-manager/pages/leave-requests-list/center-manager-leave-requests-list.component';
import { CorrectionRequestsReviewComponent } from './features/center-manager/pages/correction-requests/correction-requests-review.component';
import { DeviceReplacementRequestsPageComponent } from './features/center-manager/pages/device-replacement-requests/device-replacement-requests-page.component';

// Employee Components
import { EmployeeLayoutComponent } from './features/employee/layout/employee-layout.component';
import { EmployeeDashboardComponent } from './features/employee/pages/dashboard/employee-dashboard.component';
import { EmployeeAttendanceComponent } from './features/employee/pages/attendance/employee-attendance.component';
import { LeaveRequestsListComponent } from './features/employee/pages/leave-requests-list/leave-requests-list.component';
import { LeaveRequestFormComponent } from './features/employee/pages/leave-request-form/leave-request-form.component';
import { EmployeeIncentiveLeaveComponent } from './features/incentive-leave/pages/employee-incentive-leave/employee-incentive-leave.component';
import { CenterManagerIncentiveLeaveComponent } from './features/incentive-leave/pages/center-manager-incentive-leave/center-manager-incentive-leave.component';
import { EmployeeProfileComponent } from './features/employee/pages/profile/employee-profile.component';
import { EmployeeNotificationsComponent } from './features/employee/pages/notifications/employee-notifications.component';
import { EmployeeCorrectionRequestsComponent } from './features/employee/pages/correction-requests/employee-correction-requests.component';
import { EmployeeSettingsComponent } from './features/employee/pages/settings/employee-settings.component';
import { EmployeeDevicesComponent } from './features/employee/pages/devices/employee-devices.component';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: LoginPageComponent },
  { path: 'verify-otp', component: VerifyOtpPageComponent },

  // SystemAdmin Routes
  {
    path: 'system-admin',
    component: SystemAdminLayoutComponent,
    canActivate: [authGuard, roleGuard],
    data: { role: 'SystemAdmin' },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: SystemAdminDashboardComponent },
      { path: 'centers', component: SystemAdminCentersComponent },
      { path: 'centers/create', component: SystemAdminCreateCenterComponent },
      { path: 'centers/:id/edit', component: SystemAdminEditCenterComponent },
      { path: 'centers/:id', component: SystemAdminCenterDetailsComponent },
      { path: 'notifications', component: SystemAdminNotificationsComponent },
      { path: 'settings', component: SystemAdminSettingsComponent },
    ],
  },

  // CenterManager Routes
  {
    path: 'center-manager',
    component: CenterLayoutComponent,
    canActivate: [authGuard, roleGuard],
    data: { roles: ['CenterManager', 'SystemAdmin'] },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: CenterManagerDashboardComponent },
      {
        path: 'employees',
        loadChildren: () =>
          import('./features/employees/employees.routes').then((m) => m.EMPLOYEE_ROUTES),
      },
      {
        path: 'leave-categories',
        loadChildren: () =>
          import('./features/leave-categories/leave-categories.routes').then(
            (m) => m.LEAVE_CATEGORY_ROUTES
          ),
      },
      { path: 'attendance', component: CenterManagerAttendanceComponent },
      { path: 'shifts', component: CenterManagerShiftsComponent },
      { path: 'shifts/create', component: CenterManagerCreateShiftComponent },
      { path: 'shifts/:id/edit', component: CenterManagerEditShiftComponent },
      { path: 'shifts/:id', component: CenterManagerShiftDetailsComponent },
      {
        path: 'work-locations',
        loadChildren: () =>
          import('./features/center-manager/work-locations.routes').then(
            (m) => m.WORK_LOCATION_ROUTES
          ),
      },
      { path: 'leave-requests', component: CenterManagerLeaveRequestsListComponent },
      { path: 'leave-requests/:id', component: CenterManagerLeaveRequestDetailsComponent },
      { path: 'incentive-leave', component: CenterManagerIncentiveLeaveComponent },
      { path: 'correction-requests', component: CorrectionRequestsReviewComponent },
      { path: 'device-replacement-requests', component: DeviceReplacementRequestsPageComponent },
      { path: 'reports', component: CenterManagerReportsComponent },
      { path: 'reports/employee-headcount', component: CenterManagerEmployeeHeadcountComponent },
      { path: 'reports/employee-directory', component: CenterManagerEmployeeDirectoryComponent },
      { path: 'reports/incomplete-attendance', component: CenterManagerIncompleteAttendanceComponent },
      { path: 'notifications', component: CenterManagerNotificationsComponent },
      { path: 'settings', component: CenterManagerSettingsComponent },
    ],
  },

  // Employee Routes
  {
    path: 'employee',
    component: EmployeeLayoutComponent,
    canActivate: [authGuard, roleGuard],
    data: { role: 'Employee' },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: EmployeeDashboardComponent },
      { path: 'profile', component: EmployeeProfileComponent },
      { path: 'attendance', component: EmployeeAttendanceComponent },
      { path: 'leaves', redirectTo: 'leave-requests', pathMatch: 'full' },
      { path: 'leave-requests', component: LeaveRequestsListComponent },
      { path: 'leave-requests/new', component: LeaveRequestFormComponent },
      { path: 'incentive-leave', component: EmployeeIncentiveLeaveComponent },
      { path: 'notifications', component: EmployeeNotificationsComponent },
      { path: 'correction-requests', component: EmployeeCorrectionRequestsComponent },
      { path: 'settings', component: EmployeeSettingsComponent },
      { path: 'devices', component: EmployeeDevicesComponent },
    ],
  },

  { path: '**', redirectTo: 'login' },
];
