import { Routes } from '@angular/router';

import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

import { LoginPageComponent } from './features/auth/pages/login/login-page.component';
import { VerifyOtpPageComponent } from './features/auth/pages/verify-otp/verify-otp-page.component';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: LoginPageComponent },
  { path: 'verify-otp', component: VerifyOtpPageComponent },

  // SystemAdmin Routes
  {
    path: 'system-admin',
    loadComponent: () =>
      import('./features/system-admin/layout/system-admin-layout.component').then(
        (m) => m.SystemAdminLayoutComponent
      ),
    canActivate: [authGuard, roleGuard],
    data: { role: 'SystemAdmin' },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import(
            './features/system-admin/pages/dashboard/system-admin-dashboard.component'
          ).then((m) => m.SystemAdminDashboardComponent),
      },
      {
        path: 'centers',
        loadComponent: () =>
          import('./features/system-admin/pages/centers/system-admin-centers.component').then(
            (m) => m.SystemAdminCentersComponent
          ),
      },
      {
        path: 'centers/create',
        loadComponent: () =>
          import(
            './features/system-admin/pages/create-center/system-admin-create-center.component'
          ).then((m) => m.SystemAdminCreateCenterComponent),
      },
      {
        path: 'centers/:id/edit',
        loadComponent: () =>
          import(
            './features/system-admin/pages/edit-center/system-admin-edit-center.component'
          ).then((m) => m.SystemAdminEditCenterComponent),
      },
      {
        path: 'centers/:id',
        loadComponent: () =>
          import(
            './features/system-admin/pages/center-details/system-admin-center-details.component'
          ).then((m) => m.SystemAdminCenterDetailsComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import(
            './features/system-admin/pages/notifications/system-admin-notifications.component'
          ).then((m) => m.SystemAdminNotificationsComponent),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/system-admin/pages/settings/system-admin-settings.component').then(
            (m) => m.SystemAdminSettingsComponent
          ),
      },
    ],
  },

  // CenterManager Routes
  {
    path: 'center-manager',
    loadComponent: () =>
      import('./features/center-manager/layout/center-layout.component').then(
        (m) => m.CenterLayoutComponent
      ),
    canActivate: [authGuard, roleGuard],
    data: { roles: ['CenterManager', 'SystemAdmin'] },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/center-manager/pages/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent
          ),
      },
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
      {
        path: 'attendance',
        loadComponent: () =>
          import('./features/center-manager/pages/attendance/attendance.component').then(
            (m) => m.AttendanceComponent
          ),
      },
      {
        path: 'shifts',
        loadComponent: () =>
          import('./features/center-manager/pages/shifts/shifts.component').then(
            (m) => m.ShiftsComponent
          ),
      },
      {
        path: 'shifts/create',
        loadComponent: () =>
          import('./features/center-manager/pages/create-shift/create-shift.component').then(
            (m) => m.CreateShiftComponent
          ),
      },
      {
        path: 'shifts/:id/edit',
        loadComponent: () =>
          import('./features/center-manager/pages/edit-shift/edit-shift.component').then(
            (m) => m.EditShiftComponent
          ),
      },
      {
        path: 'shifts/:id',
        loadComponent: () =>
          import('./features/center-manager/pages/shift-details/shift-details.component').then(
            (m) => m.ShiftDetailsComponent
          ),
      },
      {
        path: 'work-locations',
        loadChildren: () =>
          import('./features/center-manager/work-locations.routes').then(
            (m) => m.WORK_LOCATION_ROUTES
          ),
      },
      {
        path: 'leave-requests',
        loadComponent: () =>
          import(
            './features/center-manager/pages/leave-requests-list/center-manager-leave-requests-list.component'
          ).then((m) => m.CenterManagerLeaveRequestsListComponent),
      },
      {
        path: 'leave-requests/:id',
        loadComponent: () =>
          import(
            './features/center-manager/pages/leave-request-details/leave-request-details.component'
          ).then((m) => m.LeaveRequestDetailsComponent),
      },
      {
        path: 'incentive-leave',
        loadComponent: () =>
          import(
            './features/incentive-leave/pages/center-manager-incentive-leave/center-manager-incentive-leave.component'
          ).then((m) => m.CenterManagerIncentiveLeaveComponent),
      },
      {
        path: 'correction-requests',
        loadComponent: () =>
          import(
            './features/center-manager/pages/correction-requests/correction-requests-review.component'
          ).then((m) => m.CorrectionRequestsReviewComponent),
      },
      {
        path: 'device-replacement-requests',
        loadComponent: () =>
          import(
            './features/center-manager/pages/device-replacement-requests/device-replacement-requests-page.component'
          ).then((m) => m.DeviceReplacementRequestsPageComponent),
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./features/center-manager/pages/reports/reports.component').then(
            (m) => m.ReportsComponent
          ),
      },
      {
        path: 'reports/employee-headcount',
        loadComponent: () =>
          import(
            './features/center-manager/pages/employee-headcount/employee-headcount.component'
          ).then((m) => m.EmployeeHeadcountComponent),
      },
      {
        path: 'reports/employee-directory',
        loadComponent: () =>
          import(
            './features/center-manager/pages/employee-directory/employee-directory.component'
          ).then((m) => m.EmployeeDirectoryComponent),
      },
      {
        path: 'reports/incomplete-attendance',
        loadComponent: () =>
          import(
            './features/center-manager/pages/incomplete-attendance/incomplete-attendance.component'
          ).then((m) => m.IncompleteAttendanceComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/center-manager/pages/notifications/notifications.component').then(
            (m) => m.NotificationsComponent
          ),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/center-manager/pages/settings/settings.component').then(
            (m) => m.SettingsComponent
          ),
      },
    ],
  },

  // Employee Routes
  {
    path: 'employee',
    loadComponent: () =>
      import('./features/employee/layout/employee-layout.component').then(
        (m) => m.EmployeeLayoutComponent
      ),
    canActivate: [authGuard, roleGuard],
    data: { role: 'Employee' },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/employee/pages/dashboard/employee-dashboard.component').then(
            (m) => m.EmployeeDashboardComponent
          ),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/employee/pages/profile/employee-profile.component').then(
            (m) => m.EmployeeProfileComponent
          ),
      },
      {
        path: 'attendance',
        loadComponent: () =>
          import('./features/employee/pages/attendance/employee-attendance.component').then(
            (m) => m.EmployeeAttendanceComponent
          ),
      },
      { path: 'leaves', redirectTo: 'leave-requests', pathMatch: 'full' },
      {
        path: 'leave-requests',
        loadComponent: () =>
          import('./features/employee/pages/leave-requests-list/leave-requests-list.component').then(
            (m) => m.LeaveRequestsListComponent
          ),
      },
      {
        path: 'leave-requests/new',
        loadComponent: () =>
          import(
            './features/employee/pages/leave-request-form/leave-request-form.component'
          ).then((m) => m.LeaveRequestFormComponent),
      },
      {
        path: 'incentive-leave',
        loadComponent: () =>
          import(
            './features/incentive-leave/pages/employee-incentive-leave/employee-incentive-leave.component'
          ).then((m) => m.EmployeeIncentiveLeaveComponent),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/employee/pages/notifications/employee-notifications.component').then(
            (m) => m.EmployeeNotificationsComponent
          ),
      },
      {
        path: 'correction-requests',
        loadComponent: () =>
          import(
            './features/employee/pages/correction-requests/employee-correction-requests.component'
          ).then((m) => m.EmployeeCorrectionRequestsComponent),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/employee/pages/settings/employee-settings.component').then(
            (m) => m.EmployeeSettingsComponent
          ),
      },
      {
        path: 'devices',
        loadComponent: () =>
          import('./features/employee/pages/devices/employee-devices.component').then(
            (m) => m.EmployeeDevicesComponent
          ),
      },
    ],
  },

  { path: '**', redirectTo: 'login' },
];
