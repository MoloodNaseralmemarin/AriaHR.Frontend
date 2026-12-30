import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HttpContext } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { ReleaseNotificationService } from '../../../../core/services/release-notification.service';
import { SummaryCardComponent } from '../../../../shared/components/summary-card/summary-card.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { toApiDate } from '../../../../shared/utils/attendance-status.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';

import { CenterManagerDashboardService } from '../../services/center-manager-dashboard.service';
import { ShiftService } from '../../services/shift.service';
import { CenterManagerDashboardDto } from '../../models/center-manager-dashboard.dto';
import { ShiftDto } from '../../models/shift.dto';
import { buildTodayShifts, TODAY_SHIFT_STATUS_META } from '../../utils/today-shift.util';
import { buildEmployeeTodayRows } from '../../utils/employee-today-status.util';

import { EmployeeService } from '../../../employees/services/employee.service';
import { EmployeeResponseDto } from '../../../employees/models/employee-response.dto';
import { AttendanceService } from '../../../employee/services/attendance.service';
import { AttendanceRecordDto } from '../../../employee/models/employee-attendance.models';
import { LeaveRequestService } from '../../../employee/services/leave-request.service';
import { LeaveRequestDto } from '../../../employee/models/leave-request.model';
import { DeviceReplacementRequestsComponent } from '../../components/device-replacement-requests/device-replacement-requests.component';
import { NotificationService as NotificationsApiService } from '../../../notifications/services/notification.service';
import { NotificationMessage } from '../../../notifications/models/notification.models';

const EMPLOYEE_PREVIEW_SIZE = 5;
const NOTIFICATION_PREVIEW_SIZE = 3;

/**
 * /center-manager/dashboard
 *
 * Management landing screen. Every value on this page comes from the backend:
 * KPI counts from the dashboard endpoint, today's shifts from the scheduling
 * service, employee states from employees + today's attendance + approved
 * leave requests, and the notification preview from the inbox endpoint.
 *
 * Failure of one data source only degrades its own card; it never replaces
 * data with samples.
 */
@Component({
  selector: 'app-center-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    SummaryCardComponent,
    StatusBadgeComponent,
    PersianDigitsPipe,
    DeviceReplacementRequestsComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
})
export class DashboardComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly dashboardService = inject(CenterManagerDashboardService);
  private readonly shiftService = inject(ShiftService);
  private readonly employeeService = inject(EmployeeService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly leaveRequestService = inject(LeaveRequestService);
  private readonly notificationsService = inject(NotificationsApiService);
  private readonly releaseNotification = inject(ReleaseNotificationService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  readonly managerNameSignal = computed(() => {
    const details = this.authService.userDetails();
    if (details) {
      const first = details.firstName ? details.firstName.trim() : '';
      const last = details.lastName ? details.lastName.trim() : '';
      const full = `${first} ${last}`.trim();
      if (full) {
        return full;
      }
    }

    const user = this.authService.currentUser();
    if (user?.fullName?.trim()) {
      return user.fullName.trim();
    }

    return 'مدیر مرکز';
  });

  get managerName(): string {
    return this.managerNameSignal();
  }

  readonly centerNameSignal = computed(() => {
    const details = this.authService.userDetails();
    if (details?.organizationName?.trim()) {
      return details.organizationName.trim();
    }
    return 'تعیین نشده';
  });

  get centerName(): string {
    return this.centerNameSignal();
  }

  readonly persianDate = this.persianDateService.getTodayFormatted();

  readonly shiftStatusMeta = TODAY_SHIFT_STATUS_META;

  // ---- Today's overview (dashboard API) ----
  readonly metrics = signal<CenterManagerDashboardDto | null>(null);
  readonly metricsLoading = signal(true);
  readonly metricsError = signal<string | null>(null);

  // ---- Today's shifts (scheduling API) ----
  private readonly shiftDefinitions = signal<ShiftDto[]>([]);
  readonly shiftsLoading = signal(true);
  readonly shiftsError = signal<string | null>(null);
  readonly todayShifts = computed(() => buildTodayShifts(this.shiftDefinitions()));

  // ---- Employee preview (employees + attendance + leave APIs) ----
  private readonly employeeSource = signal<EmployeeResponseDto[]>([]);
  readonly dashboardImageUrls = signal<Map<string, string>>(new Map());
  private dashboardImageSubscriptions = new Subscription();
  private dashboardImageRequestVersion = 0;
  private readonly attendanceSource = signal<AttendanceRecordDto[]>([]);
  private readonly leaveSource = signal<LeaveRequestDto[]>([]);
  readonly employeesLoading = signal(true);
  readonly employeesError = signal<string | null>(null);
  readonly employeeRows = computed(() =>
    buildEmployeeTodayRows(
      this.employeeSource(),
      this.attendanceSource(),
      this.leaveSource(),
      this.todayShifts()
    )
  );
  readonly previewEmployeeRows = computed(() =>
    this.employeeRows().slice(0, EMPLOYEE_PREVIEW_SIZE)
  );
  readonly activeEmployeeCount = computed(() => this.employeeRows().length);
  readonly hasMoreEmployees = computed(() => this.employeeRows().length > EMPLOYEE_PREVIEW_SIZE);

  // ---- Notification preview (inbox API) ----
  readonly notifications = signal<NotificationMessage[]>([]);
  readonly unreadNotificationsCount = signal(0);
  readonly pendingCorrectionRequestsCount = signal(0);
  readonly notificationsLoading = signal(true);
  readonly notificationsError = signal<string | null>(null);

  // ---- Action required ----
  readonly pendingLeaveRequestsCount = computed(
    () => this.metrics()?.pendingLeaveRequestsCount ?? 0
  );
  readonly hasActionItems = computed(
    () =>
      this.pendingLeaveRequestsCount() > 0 ||
      this.unreadNotificationsCount() > 0 ||
      this.pendingCorrectionRequestsCount() > 0
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.dashboardImageSubscriptions.unsubscribe();
      this.dashboardImageUrls().forEach((url) => {
        if (typeof URL !== 'undefined') URL.revokeObjectURL(url);
      });
    });
  }

  ngOnInit(): void {
    this.loadDashboardMetrics();
    this.loadTodayShifts();
    this.loadNotifications();
    this.loadPendingCorrectionRequests();
    this.loadEmployeeContext();

    // Show the What's New modal shortly after the dashboard starts loading.
    // Persistence in ReleaseNotificationService ensures it is not repeated.
    this.releaseNotification?.tryShow(['CenterManager']);
  }

  loadDashboardMetrics(): void {
    this.metricsLoading.set(true);
    this.metricsError.set(null);

    this.dashboardService
      .getDashboardMetrics()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.metrics.set(data);
          this.metricsLoading.set(false);
        },
        error: () => {
          this.metrics.set(null);
          this.metricsError.set('دریافت آمار امروز انجام نشد. لطفاً دوباره تلاش کنید.');
          this.metricsLoading.set(false);
        },
      });
  }

  loadTodayShifts(): void {
    this.shiftsLoading.set(true);
    this.shiftsError.set(null);

    // This card renders its own error and retry, so suppress the global toast.
    const silentContext = new HttpContext().set(SILENT_API_ERROR, true);
    this.shiftService
      .getShifts(silentContext)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.shiftDefinitions.set(data ?? []);
          this.shiftsLoading.set(false);
        },
        error: () => {
          this.shiftDefinitions.set([]);
          this.shiftsError.set('دریافت برنامه شیفت‌های امروز انجام نشد.');
          this.shiftsLoading.set(false);
        },
      });
  }

  loadNotifications(): void {
    this.notificationsLoading.set(true);
    this.notificationsError.set(null);

    this.notificationsService
      .getInbox()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (messages) => {
          const sorted = [...(messages ?? [])].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          this.notifications.set(sorted.slice(0, NOTIFICATION_PREVIEW_SIZE));
          this.unreadNotificationsCount.set(
            (messages ?? []).filter((message) => !message.isRead).length
          );
          this.notificationsLoading.set(false);
        },
        error: () => {
          this.notifications.set([]);
          this.unreadNotificationsCount.set(0);
          this.notificationsError.set('دریافت اعلان‌ها انجام نشد.');
          this.notificationsLoading.set(false);
        },
      });
  }

  loadPendingCorrectionRequests(): void {
    this.attendanceService
      .getPendingCorrectionRequests()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (requests) => {
          this.pendingCorrectionRequestsCount.set((requests ?? []).length);
        },
        error: () => {
          this.pendingCorrectionRequestsCount.set(0);
        },
      });
  }

  /** Employee preview needs the manager's organization, which the auth profile carries. */
  private loadEmployeeContext(): void {
    if (this.authService.userDetails()) {
      this.loadEmployeePreview();
      return;
    }

    this.authService
      .getCurrentUser()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadEmployeePreview(),
        error: () => this.loadEmployeePreview(),
      });
  }

  loadEmployeePreview(): void {
    this.employeesLoading.set(true);
    this.employeesError.set(null);

    const today = toApiDate(new Date());
    const organizationId = this.authService.userDetails()?.organizationId ?? undefined;

    // Attendance needs a valid organization id; never send an invalid one.
    if (!organizationId || organizationId === '0') {
      this.employeeSource.set([]);
      this.attendanceSource.set([]);
      this.leaveSource.set([]);
      this.employeesError.set('شناسه سازمان معتبر نیست. لطفاً دوباره وارد حساب خود شوید.');
      this.employeesLoading.set(false);
      return;
    }

    forkJoin({
      employees: this.employeeService.getEmployees(),
      attendance: this.attendanceService.getOrganizationAttendance({
        organizationId,
        startDate: today,
        endDate: today,
      }),
      leaves: this.leaveRequestService.getAllLeaveRequests(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ employees, attendance, leaves }) => {
          const employeeList = Array.isArray(employees) ? employees : [];
          const attendanceList = Array.isArray(attendance) ? attendance : [];
          const leaveList = Array.isArray(leaves) ? leaves : [];
          this.employeeSource.set(employeeList);
          this.attendanceSource.set(attendanceList);
          this.leaveSource.set(leaveList);
          this.employeesLoading.set(false);
          this.loadDashboardImages(employeeList);
        },
        error: () => {
          this.employeeSource.set([]);
          this.attendanceSource.set([]);
          this.leaveSource.set([]);
          this.employeesError.set('دریافت وضعیت کارکنان انجام نشد. لطفاً دوباره تلاش کنید.');
          this.employeesLoading.set(false);
        },
      });
  }

  loadDashboardImages(employees: EmployeeResponseDto[]): void {
    this.dashboardImageSubscriptions.unsubscribe();
    this.dashboardImageSubscriptions = new Subscription();
    this.dashboardImageUrls().forEach((url) => {
      if (typeof URL !== 'undefined') URL.revokeObjectURL(url);
    });
    this.dashboardImageUrls.set(new Map());
    this.dashboardImageRequestVersion += 1;
    const version = this.dashboardImageRequestVersion;

    employees.slice(0, EMPLOYEE_PREVIEW_SIZE).forEach((emp) => {
      if (!emp.profileImageUrl) return;
      const sub = this.employeeService.getProfileImage(emp.id).subscribe({
        next: (blob) => {
          if (version !== this.dashboardImageRequestVersion) return;
          if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
          const url = URL.createObjectURL(blob);
          this.dashboardImageUrls.update((current) => {
            const next = new Map(current);
            const previous = next.get(emp.id);
            if (previous) URL.revokeObjectURL(previous);
            next.set(emp.id, url);
            return next;
          });
        },
        error: () => {
          // Keep initials fallback on failure.
        },
      });
      this.dashboardImageSubscriptions.add(sub);
    });
  }

  getDashboardImageUrl(employeeId: string): string | null {
    return this.dashboardImageUrls().get(employeeId) ?? null;
  }

  notificationTime(createdAt: string): string {
    return this.persianDateService.getRelativeTime(createdAt);
  }
}
