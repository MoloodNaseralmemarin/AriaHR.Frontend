import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { AttendanceService } from '../../services/attendance.service';
import { LeaveRequestService } from '../../services/leave-request.service';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  AttendanceWorkLocationDto,
  DeviceStatusDto,
  ScanAttendanceRequestDto,
} from '../../models/employee-attendance.models';
import { LeaveRequestDto, LeaveSummaryDto } from '../../models/leave-request.model';
import {
  formatAttendanceTime,
  formatWorkDuration,
  resolveDurationMinutes,
} from '../../../../shared/utils/attendance-status.util';
import {
  getAttendanceErrorCode,
  getAttendanceErrorMessage,
  isDeviceAttendanceError,
  isRetryableAttendanceError,
  reloadsWorkLocationsOnError,
  resolveAttendanceErrorMessage,
  resolveAttendanceFailureMessage,
} from '../../utils/attendance-error.util';
import { parseApiError } from '../../../../core/http/api-error.util';
import { SILENT_API_ERROR } from '../../../../core/http/api-error.interceptor';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { TrustedDeviceService } from '../../services/trusted-device.service';
import { MyTrustedDeviceDto } from '../../models/my-trusted-devices.models';
import {
  acquireBestCurrentPosition,
  resolveMaxGpsAccuracy,
  toUtcIsoTimestamp,
  validateGeolocationReading,
} from '../../utils/geo.util';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import { SummaryCardComponent } from '../../../../shared/components/summary-card/summary-card.component';
import { StatusBadgeComponent, BadgeTone } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { QrScannerComponent } from '../../components/qr-scanner/qr-scanner.component';

export type AttendanceViewState =
  | 'loading'
  | 'ready'
  | 'gettingLocation'
  | 'scanner'
  | 'confirming'
  | 'submitting'
  | 'success'
  | 'error';

export type GpsPhase =
  | 'idle'
  | 'requesting'
  | 'verified'
  | 'outside'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'invalid'
  | 'lowAccuracy'
  | 'stale';

export type QrPhase = 'idle' | 'scanning' | 'scanned' | 'error';

export type WorkLocationState = 'loading' | 'loaded' | 'empty' | 'failed';

export type DeviceStatusKey =
  | 'unknown'
  | 'unregistered'
  | 'approved'
  | 'pending'
  | 'pending-replacement'
  | 'rejected'
  | 'revoked';

interface VerificationStatus {
  label: string;
  tone: 'pending' | 'success' | 'error';
}

const HISTORY_DAYS = 14;
const CONTEXT_REFRESH_THROTTLE_MS = 20_000;

@Component({
  selector: 'app-employee-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    PersianDigitsPipe,
    JalaliPipe,
    SummaryCardComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    QrScannerComponent,
  ],
  templateUrl: './employee-dashboard.component.html',
  styleUrl: './employee-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDashboardComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly leaveRequestService = inject(LeaveRequestService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly trustedDeviceFlow = inject(TrustedDeviceFlowService, { optional: true });
  private readonly trustedDeviceService = inject(TrustedDeviceService, { optional: true });

  readonly todayFormattedDate = this.persianDateService.getTodayFormatted();

  // Live clock.
  readonly now = signal(new Date());
  private clockInterval: number | null = null;

  // Live work-duration timer (authoritative source: currentRecord check-in time).
  readonly liveWorkDuration = signal<string>('00:00:00');
  private workTimerInterval: number | null = null;
  readonly checkInSuccessVisible = signal(false);
  private checkInSuccessTimeout: number | null = null;

  readonly isLoadingUser = signal<boolean>(!this.authService.userDetails() && !this.authService.currentUser());

  // Attendance state, shared with the attendance page workflow.
  readonly viewState = signal<AttendanceViewState>('loading');
  readonly errorMessage = signal<string | null>(null);
  readonly lastResult = signal<AttendanceScanResponseDto | null>(null);
  readonly canRetry = signal(false);

  readonly currentRecord = signal<AttendanceRecordDto | null>(null);
  readonly history = signal<AttendanceRecordDto[]>([]);

  /**
   * Today's record used by the whole card.
   *
   * The open record from `GET /api/attendance/current` wins. When there is no
   * open record (for example after a check-out) the record of today is taken
   * from the history, so a page refresh never loses a finalized attendance.
   */
  readonly todayAttendance = computed<AttendanceRecordDto | null>(() => {
    const active = this.activeSession();
    if (active) {
      return active;
    }

    const sessions = this.todaySessions();
    if (sessions.length > 0) {
      return sessions[0];
    }

    return this.currentRecord();
  });

  /**
   * Every attendance session of the current day, newest first.
   *
   * The history of the API is the source, so a page refresh keeps every
   * session. The open record from `GET /api/attendance/current` is added when
   * the history does not contain it yet.
   */
  readonly todaySessions = computed<AttendanceRecordDto[]>(() => {
    const todayKey = this.localDateKey(new Date());
    const list = this.history().filter(
      (record) => !!record.checkInTime && this.localDateKey(new Date(record.checkInTime)) === todayKey,
    );

    const open = this.currentRecord();
    if (open && !list.some((record) => record.id === open.id)) {
      list.push(open);
    }

    return list.sort(
      (a, b) => new Date(b.checkInTime).getTime() - new Date(a.checkInTime).getTime(),
    );
  });

  /** The session that is still open, if any. */
  readonly activeSession = computed<AttendanceRecordDto | null>(
    () => this.todaySessions().find((record) => !record.checkOutTime) ?? null,
  );

  /** Sessions of the current day that already have a check-out. */
  readonly completedTodaySessions = computed<AttendanceRecordDto[]>(
    () => this.todaySessions().filter((record) => !!record.checkOutTime),
  );

  /** Sum of the completed sessions of the current day, in minutes. */
  readonly todayCompletedMinutes = computed(() =>
    this.completedTodaySessions().reduce(
      (total, record) =>
        total +
        (resolveDurationMinutes(record.checkInTime, record.checkOutTime, record.durationInMinutes, record.durationSeconds) ?? 0),
      0,
    ),
  );

  /** One row per session of the current day, ready for the template. */
  readonly sessionRows = computed(() =>
    this.todaySessions().map((record) => {
      const isOpen = !record.checkOutTime;
      return {
        id: record.id,
        checkIn: formatAttendanceTime(record.checkInTime),
        checkOut: formatAttendanceTime(record.checkOutTime),
        isOpen,
        duration: isOpen
          ? this.liveWorkDuration()
          : formatWorkDuration(record.checkInTime, record.checkOutTime, record.durationInMinutes, record.durationSeconds),
      };
    }),
  );

  readonly todayJalaliDate = signal<string>(this.persianDateService.getTodayFormatted());

  readonly isLoadingAttendance = signal<boolean>(true);
  readonly attendanceError = signal<boolean>(false);

  // Trusted-device approval status for the current attendance device.
  readonly deviceStatus = signal<DeviceStatusDto | null>(null);
  readonly currentTrustedDevice = signal<MyTrustedDeviceDto | null>(null);

  readonly dashboardDeviceIcon = computed(() => {
    const td = this.currentTrustedDevice();
    if (td) {
      const type = (td.deviceType || td.type || '').toLowerCase();
      if (type === 'tablet') return 'tablet';
      if (type === 'mobile') return 'smartphone';
      if (type === 'desktop') return 'desktop';
    }
    const raw = (this.deviceStatus()?.deviceType || '').toLowerCase();
    if (raw === 'android' || raw === 'ios') return 'smartphone';
    if (raw === 'web') return 'laptop';
    return 'desktop';
  });
  readonly isLoadingDeviceStatus = signal<boolean>(true);
  readonly deviceStatusErrorMessage = signal<string | null>(null);
  readonly deviceStatusError = computed(() => this.deviceStatusErrorMessage() !== null);
  private deviceStatusRequestInFlight = false;

  /** Normalized server device state used by the label, tone and template. */
  readonly deviceStatusKey = computed<DeviceStatusKey>(() => {
    const status = this.deviceStatus();
    if (!status) {
      return 'unknown';
    }
    const approval = (status.approvalStatus || '').trim().toLowerCase();
    const pendingReplacement =
      (status.pendingRequestStatus || '').trim().toLowerCase() === 'pending';

    switch (approval) {
      case 'approved':
        return pendingReplacement ? 'pending-replacement' : 'approved';
      case 'pending':
        return 'pending';
      case 'rejected':
        return 'rejected';
      case 'revoked':
      case 'deactivated':
        return 'revoked';
      default:
        // `Unknown` is the server answer for an employee without a registered device.
        return pendingReplacement ? 'pending' : 'unregistered';
    }
  });

  readonly deviceStatusLabel = computed(() => {
    switch (this.deviceStatusKey()) {
      case 'approved':
        return 'دستگاه تأیید شده';
      case 'pending':
        return 'در انتظار تأیید مدیر مرکز';
      case 'pending-replacement':
        return 'درخواست تغییر دستگاه در انتظار تأیید';
      case 'rejected':
        return 'درخواست دستگاه رد شده';
      case 'revoked':
        return 'دستگاه لغو شده';
      case 'unregistered':
        return 'دستگاه ثبت نشده';
      default:
        return 'وضعیت دستگاه نامشخص';
    }
  });

  readonly deviceStatusTone = computed<BadgeTone>(() => {
    switch (this.deviceStatusKey()) {
      case 'approved':
        return 'success';
      case 'pending':
      case 'pending-replacement':
        return 'warning';
      case 'rejected':
      case 'revoked':
        return 'danger';
      default:
        return 'neutral';
    }
  });

  /** True when the server explicitly says this device is not allowed to register attendance. */
  readonly isDeviceAttendanceBlocked = computed(() => {
    const status = this.deviceStatus();
    if (!status) {
      // A temporary device-status failure never turns the device into a blocked
      // state; the backend still validates every attendance request.
      return false;
    }
    const key = this.deviceStatusKey();
    if (key === 'unregistered' || key === 'unknown') {
      return false;
    }
    return status.isAttendanceAllowed !== true;
  });

  readonly deviceTypeLabel = computed(() => {
    const raw = this.deviceStatus()?.deviceType?.trim();
    if (!raw) {
      return null;
    }
    switch (raw.toLowerCase()) {
      case 'web':
        return 'وب';
      case 'android':
        return 'اندروید';
      case 'ios':
        return 'آی‌اواس';
      case 'windows':
        return 'ویندوز';
      default:
        return raw;
    }
  });

  /** Device identity creation/signing is running as part of attendance submission. */
  readonly isRegisteringDevice = computed(() => this.trustedDeviceFlow?.registering() === true);

  readonly workLocations = signal<AttendanceWorkLocationDto[]>([]);
  readonly workLocationState = signal<WorkLocationState>('loading');
  readonly refreshingWorkLocations = signal(false);
  readonly selectedWorkLocation = signal<AttendanceWorkLocationDto | null>(null);

  readonly hasWorkLocations = computed(() => this.workLocations().length > 0);

  readonly selectedModeLabel = computed(() =>
    getVerificationModeLabel(this.selectedWorkLocation()?.attendanceVerificationMode),
  );

  readonly selectedAddressLabel = computed(() => {
    const location = this.selectedWorkLocation();
    if (!location) {
      return null;
    }
    const address = location.address?.trim();
    if (address) {
      return address;
    }
    return `${location.latitude}, ${location.longitude}`;
  });

  readonly allowedRadiusLabel = computed(() => {
    const radius = this.selectedWorkLocation()?.allowedRadiusInMeters;
    if (typeof radius !== 'number' || !Number.isFinite(radius)) {
      return null;
    }
    return String(Math.round(radius));
  });

  readonly requiresQrCode = computed(() => this.selectedWorkLocation()?.qrCodeRequired === true);

  /** A GPS read or a submission is in flight; the button shows its loading state. */
  readonly isProcessing = computed(
    () => this.viewState() === 'gettingLocation' || this.viewState() === 'submitting',
  );

  readonly canSelectLocation = computed(
    () => this.viewState() !== 'submitting' && this.viewState() !== 'gettingLocation',
  );

  readonly gpsVerified = signal(false);
  readonly gpsAccuracyInMeters = signal<number | null>(null);

  /** Rounded GPS accuracy for diagnostic display. */
  readonly gpsAccuracyLabel = computed(() => {
    const accuracy = this.gpsAccuracyInMeters();
    return typeof accuracy === 'number' && Number.isFinite(accuracy)
      ? String(Math.round(accuracy * 10) / 10)
      : null;
  });

  readonly gpsOutsideRadius = signal(false);
  readonly qrScanned = signal(false);

  readonly gpsPhase = signal<GpsPhase>('idle');
  readonly qrPhase = signal<QrPhase>('idle');

  readonly gpsStatus = computed<VerificationStatus>(() => {
    if (this.gpsOutsideRadius() || this.gpsPhase() === 'outside') {
      return { label: 'خارج از محدوده مجاز', tone: 'error' };
    }
    switch (this.gpsPhase()) {
      case 'verified':
        return { label: 'موقعیت مکانی تأیید شد', tone: 'success' };
      case 'requesting':
        return { label: 'در حال دریافت موقعیت مکانی...', tone: 'pending' };
      case 'denied':
        return { label: 'دسترسی به موقعیت مکانی رد شده', tone: 'error' };
      case 'unavailable':
        return { label: 'موقعیت مکانی در دسترس نیست', tone: 'error' };
      case 'timeout':
        return { label: 'دریافت موقعیت مکانی ناموفق بود', tone: 'error' };
      case 'invalid':
        return { label: 'موقعیت دریافتی معتبر نیست', tone: 'error' };
      case 'lowAccuracy':
        return { label: 'دقت موقعیت مکانی کافی نیست', tone: 'error' };
      case 'stale':
        return { label: 'موقعیت مکانی قدیمی است', tone: 'error' };
      default:
        return { label: 'در انتظار دریافت موقعیت مکانی', tone: 'pending' };
    }
  });

  readonly qrStatus = computed<VerificationStatus>(() => {
    if (this.qrScanned()) {
      return { label: 'کد QR با موفقیت اسکن شد', tone: 'success' };
    }
    if (this.qrPhase() === 'scanning') {
      return { label: 'در حال اسکن کد QR...', tone: 'pending' };
    }
    if (this.qrPhase() === 'error') {
      return { label: 'اسکن کد QR ناموفق بود', tone: 'error' };
    }
    return { label: 'در انتظار اسکن کد QR', tone: 'pending' };
  });

  readonly gpsHint = computed<string | null>(() => {
    switch (this.gpsPhase()) {
      case 'denied':
        return 'برای ثبت تردد، دسترسی موقعیت مکانی را در تنظیمات مرورگر برای این سایت فعال کنید.';
      case 'unavailable':
        return 'سیگنال GPS در دسترس نیست. موقعیت مکانی (GPS) دستگاه خود را روشن کنید.';
      case 'timeout':
        return 'دریافت موقعیت مکانی بیش از حد طول کشید. لطفاً دوباره تلاش کنید.';
      case 'invalid':
        return 'موقعیت دریافتی معتبر نبود. لطفاً دوباره تلاش کنید.';
      case 'lowAccuracy':
        return 'دقت موقعیت مکانی پایین است. در فضای باز قرار بگیرید، چند لحظه صبر کنید و دوباره تلاش کنید.';
      case 'stale':
        return 'موقعیت GPS قدیمی است. لطفاً موقعیت مکانی را دوباره دریافت کنید.';
      case 'outside':
        return this.allowedRadiusLabel()
          ? `فاصله مجاز تا محل کار ${this.allowedRadiusLabel()} متر است. لطفاً در محدوده محل کار قرار بگیرید.`
          : 'شما بیرون از محدوده مجاز محل کار هستید. لطفاً در محدوده محل کار قرار بگیرید.';
      default:
        return null;
    }
  });

  // Leave state.
  readonly leaveSummary = signal<LeaveSummaryDto | null>(null);
  readonly recentLeaveRequests = signal<LeaveRequestDto[]>([]);
  readonly isLoadingLeaves = signal<boolean>(true);

  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  readonly remainingCountdown = signal<string | null>(null);

  // Hourly leave countdown and active leave derivation.
  readonly activeLeaveInfo = computed(() => {
    const requests = this.recentLeaveRequests();
    const approved = requests.filter((r) => r.status === 'approved');
    if (approved.length === 0) return null;

    const todayStr = new Date().toISOString().split('T')[0];
    const todayLeave = approved.find((r) => {
      if (r.leaveType === 'hourly') {
        const reqDate = r.date || r.startDate;
        if (!reqDate) return false;
        const normDate = reqDate.trim().split('T')[0];
        return normDate === todayStr;
      }

      if (!r.startDate) return false;
      const normStart = r.startDate.trim().split('T')[0];
      const normEnd = (r.endDate || r.startDate).trim().split('T')[0];
      if (!normStart || !normEnd) return false;

      return normStart <= todayStr && normEnd >= todayStr;
    });
    if (!todayLeave) return null;

    return {
      isHourly: todayLeave.leaveType === 'hourly',
      startDate: todayLeave.startDate,
      endDate: todayLeave.endDate,
      startTime: todayLeave.startTime || null,
      endTime: todayLeave.endTime || null,
      leaveCategoryName: todayLeave.categoryName || null,
    };
  });

  readonly isAttendanceBlocked = computed(() => !!this.activeLeaveInfo());

  readonly leaveRestrictionBannerMessage = computed(() => {
    const leave = this.activeLeaveInfo();
    if (!leave) return null;

    if (leave.isHourly) {
      const timeText = leave.startTime && leave.endTime ? ` (${leave.startTime} تا ${leave.endTime})` : '';
      return `شما در مرخصی ساعتی ${timeText} هستید و امکان ثبت تردد در این بازه وجود ندارد.`;
    }

    return 'شما امروز در مرخصی هستید و امکان ثبت تردد ندارید.';
  });

  readonly userGreetingName = computed(() => {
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
    if (user && user.fullName && user.fullName.trim()) {
      return user.fullName.trim();
    }

    return 'کارمند';
  });

  readonly employeeName = computed(() => this.userGreetingName());

  readonly avatarInitial = computed(() => {
    const name = this.userGreetingName();
    return name ? name.charAt(0) : 'ک';
  });

  readonly hasActiveCheckIn = computed(() => !!this.activeSession());

  /** True when the day has finished sessions and none of them is still open. */
  readonly isCheckedOut = computed(
    () => !this.activeSession() && this.completedTodaySessions().length > 0,
  );

  readonly currentTime = computed(() => {
    const date = this.now();
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  });

  /** Total time of the finished sessions of the current day. */
  readonly todayWorkDuration = computed(() =>
    this.completedTodaySessions().length === 0
      ? '—'
      : formatWorkDuration(null, null, this.todayCompletedMinutes()),
  );

  /**
   * Attendance duration as shown to the employee.
   *
   * A finished record uses the duration persisted by the backend. When the
   * backend does not send it, the value is derived from the stored UTC
   * timestamps. An open record shows the live elapsed time.
   */
  readonly durationLabel = computed(() => {
    if (this.activeSession()) {
      return this.liveWorkDuration();
    }
    return this.todayWorkDuration();
  });

  readonly showCheckInSuccess = computed(
    () =>
      this.checkInSuccessVisible() &&
      (this.hasActiveCheckIn() ||
        (this.viewState() === 'success' && this.lastResult()?.data?.attendanceAction === 'CheckIn')),
  );

  readonly isAttendanceActionAllowed = computed(() => {
    return (
      !this.isLoadingAttendance() &&
      !this.attendanceError() &&
      !this.isAttendanceBlocked() &&
      !this.isDeviceAttendanceBlocked() &&
      !this.checkInSuccessVisible() &&
      this.viewState() !== 'submitting' &&
      this.viewState() !== 'gettingLocation' &&
      this.viewState() !== 'scanner' &&
      this.viewState() !== 'loading'
    );
  });

  readonly attendanceButtonLabel = computed(() => {
    if (this.showCheckInSuccess()) return 'حاضر هستید';
    if (this.hasActiveCheckIn()) return 'ثبت خروج';
    return 'ثبت ورود';
  });

  readonly attendanceCircleLabel = computed(() => {
    if (this.viewState() === 'gettingLocation') return 'در حال بررسی موقعیت مکانی...';
    if (this.viewState() === 'submitting') {
      return this.isRegisteringDevice() ? 'در حال ثبت دستگاه...' : 'در حال ثبت تردد...';
    }
    if (this.viewState() === 'scanner') return 'در انتظار اسکن QR محل کار';
    if (this.showCheckInSuccess()) return 'حاضر هستید';
    if (this.hasActiveCheckIn() || (this.viewState() === 'success' && this.lastResult()?.data?.attendanceAction === 'CheckIn')) {
      return 'ثبت خروج';
    }
    return 'ثبت ورود';
  });

  readonly circleStateClass = computed(() => {
    const confirmedCheckIn =
      this.hasActiveCheckIn() ||
      (this.viewState() === 'success' && this.lastResult()?.data?.attendanceAction === 'CheckIn');
    if (this.viewState() === 'gettingLocation' || this.viewState() === 'submitting') {
      return confirmedCheckIn ? 'state-gps state-checkout' : 'state-gps state-checkin';
    }
    if (this.viewState() === 'scanner') return 'state-qr';
    if (confirmedCheckIn) return 'state-checkout';
    if (!this.isAttendanceActionAllowed()) return 'state-disabled';
    return 'state-checkin';
  });

  readonly attendanceButtonState = computed<'checkin' | 'checkout'>(() => {
    if (this.hasActiveCheckIn()) return 'checkout';
    return 'checkin';
  });

  /** First check-in of the current day. */
  readonly todayCheckInTime = computed(() => {
    const sessions = this.todaySessions();
    if (sessions.length === 0) {
      return formatAttendanceTime(null);
    }
    return formatAttendanceTime(sessions[sessions.length - 1].checkInTime);
  });

  /** Last check-out of a finished session of the current day. */
  readonly todayCheckOutTime = computed(() => {
    const closed = this.completedTodaySessions();
    if (closed.length === 0) {
      return formatAttendanceTime(null);
    }
    return formatAttendanceTime(closed[0].checkOutTime);
  });

  readonly attendanceStatusLabel = computed(() => {
    if (this.hasActiveCheckIn()) return 'حاضر (ورود ثبت شده)';
    if (this.completedTodaySessions().length > 0) return 'خروج ثبت شده';
    return 'در انتظار ثبت ورود';
  });

  readonly attendanceStatusTone = computed<BadgeTone>(() => {
    if (this.hasActiveCheckIn()) return 'success';
    if (this.completedTodaySessions().length > 0) return 'info';
    return 'warning';
  });

  readonly latestLeaveRequest = computed(() => {
    const list = this.recentLeaveRequests();
    return list.length > 0 ? list[0] : null;
  });

  readonly isCheckedIn = computed(() => this.hasActiveCheckIn());

  readonly lastResultTitle = computed(() => {
    const action = this.lastResult()?.data?.attendanceAction;
    return action === 'CheckOut' ? 'خروج شما با موفقیت ثبت شد' : 'ورود شما با موفقیت ثبت شد';
  });

  private scannedQrToken: string | null = null;
  private cancelLocationAcquire: (() => void) | null = null;
  pendingPosition: GeolocationPosition | null = null;
  private currentIdempotencyKey: string | null = null;
  private pendingAction: 'CheckIn' | 'CheckOut' | null = null;
  private lastContextRefreshAt = 0;

  private syncWorkTimer(): void {
    const record = this.currentRecord();
    if (record?.checkInTime && !record.checkOutTime) {
      this.startWorkTimer();
    } else {
      this.stopWorkTimer();
      if (record?.checkInTime && record.checkOutTime) {
        this.updateWorkTimer();
      } else {
        this.liveWorkDuration.set('00:00:00');
      }
    }
  }

  private showCheckInConfirmation(): void {
    this.clearCheckInConfirmation();
    this.checkInSuccessVisible.set(true);
    if (typeof window === 'undefined') {
      return;
    }
    this.checkInSuccessTimeout = window.setTimeout(() => {
      this.checkInSuccessVisible.set(false);
      this.checkInSuccessTimeout = null;
    }, 4200);
  }

  private clearCheckInConfirmation(): void {
    if (this.checkInSuccessTimeout !== null) {
      clearTimeout(this.checkInSuccessTimeout);
      this.checkInSuccessTimeout = null;
    }
    this.checkInSuccessVisible.set(false);
  }

  private readonly onWindowFocus = (): void => this.handleContextRefresh();
  private readonly onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.handleContextRefresh();
    }
  };

  ngOnInit(): void {
    if (!this.authService.userDetails()) {
      this.isLoadingUser.set(true);
    }
    this.authService.getCurrentUser().subscribe({
      next: () => this.isLoadingUser.set(false),
      error: () => this.isLoadingUser.set(false),
    });

    this.startClock();
    this.loadTodayAttendance();
    this.loadLeaveData();
    this.loadWorkLocations();
    this.loadDeviceStatus();
    this.loadCurrentTrustedDevice();
    this.listenForContextChanges();
  }

  ngOnDestroy(): void {
    this.cancelLocationAcquire?.();
    this.cancelLocationAcquire = null;
    this.clearCheckInConfirmation();
    this.stopCountdown();
    this.stopWorkTimer();
    this.stopClock();
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.onWindowFocus);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  loadTodayAttendance(): void {
    this.loadAttendance(true);
  }

  loadAttendance(showLoading = false): void {
    if (showLoading) {
      this.viewState.set('loading');
      this.isLoadingAttendance.set(true);
      this.attendanceError.set(false);
      this.errorMessage.set(null);
    }

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - HISTORY_DAYS);

    this.attendanceService
      .getCurrentAttendance()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (record) => {
          this.currentRecord.set(record);
          this.attendanceError.set(false);
          if (showLoading) {
            this.isLoadingAttendance.set(false);
          }
          this.setupHourlyLeaveTimer();
          this.syncWorkTimer();
        },
        error: () => {
          this.currentRecord.set(null);
          this.attendanceError.set(true);
          this.isLoadingAttendance.set(false);
          if (showLoading) {
            this.viewState.set('error');
          }
          this.syncWorkTimer();
        },
      });

    this.attendanceService
      .getMyAttendanceHistory({ startDate: this.toApiDate(startDate), endDate: this.toApiDate(endDate) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (records) => {
          this.history.set(records ?? []);
          this.finishInitialLoad(showLoading);
        },
        error: () => {
          this.history.set([]);
          this.finishInitialLoad(showLoading);
        },
      });
  }

  private finishInitialLoad(showLoading: boolean): void {
    if (!showLoading) {
      return;
    }
    this.isLoadingAttendance.set(false);
    if (this.attendanceError()) {
      this.viewState.set('error');
    } else {
      this.viewState.set('ready');
    }
  }

  private toApiDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  /** Local calendar day of a date, used to match records to "today". */
  private localDateKey(date: Date): string {
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    return this.toApiDate(date);
  }

  loadCurrentTrustedDevice(): void {
    if (!this.trustedDeviceService) {
      return;
    }
    const context = new HttpContext().set(SILENT_API_ERROR, true);
    this.trustedDeviceService.getMyDevices(context).subscribe({
      next: (response) => {
        const current =
          response?.currentDevice ||
          response?.currentActiveDevice ||
          response?.current ||
          (response?.devices || []).find((d) => d.isCurrentDevice || d.isCurrent) ||
          null;
        this.currentTrustedDevice.set(current);
      },
      error: () => {
        // Keep dashboard functional even if the device list is unavailable.
      },
    });
  }

  loadDeviceStatus(): void {
    if (this.deviceStatusRequestInFlight) {
      return;
    }
    this.deviceStatusRequestInFlight = true;
    this.isLoadingDeviceStatus.set(true);
    this.deviceStatusErrorMessage.set(null);
    this.attendanceService
      .getDeviceStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.deviceStatusRequestInFlight = false;
          this.deviceStatus.set(status ?? null);
          this.isLoadingDeviceStatus.set(false);
          this.deviceStatusErrorMessage.set(null);
        },
        error: (error) => {
          this.deviceStatusRequestInFlight = false;
          // Keep the last known server status: a temporary failure must not
          // make a trusted device look unregistered.
          this.isLoadingDeviceStatus.set(false);
          this.deviceStatusErrorMessage.set(parseApiError(error).message);
        },
      });
  }

  loadWorkLocations(manual = false): void {
    if (manual) {
      this.refreshingWorkLocations.set(true);
    }
    if (!this.hasWorkLocations()) {
      this.workLocationState.set('loading');
    }

    this.attendanceService
      .getWorkLocations()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (locations) => {
          this.refreshingWorkLocations.set(false);
          const list = Array.isArray(locations) ? locations : [];
          this.workLocations.set(list);
          this.workLocationState.set(list.length > 0 ? 'loaded' : 'empty');

          const selected = this.selectedWorkLocation();
          if (selected && !list.some((item) => item.workLocationId === selected.workLocationId)) {
            this.clearSelection();
          }

          if (!this.selectedWorkLocation()) {
            const rememberedId = this.readRememberedWorkLocationId();
            const remembered = rememberedId ? list.find((item) => item.workLocationId === rememberedId) : null;
            if (remembered) {
              this.selectedWorkLocation.set(remembered);
            } else if (list.length === 1) {
              this.selectedWorkLocation.set(list[0]);
              this.persistWorkLocationId(list[0].workLocationId);
            }
          }
        },
        error: () => {
          this.refreshingWorkLocations.set(false);
          if (!this.hasWorkLocations()) {
            this.workLocations.set([]);
            this.workLocationState.set('failed');
          }
        },
      });
  }

  onWorkLocationSelect(workLocationId: string): void {
    if (!this.canSelectLocation()) {
      return;
    }

    const location = this.workLocations().find((item) => item.workLocationId === workLocationId);
    if (!location) {
      return;
    }

    const changed = this.selectedWorkLocation()?.workLocationId !== location.workLocationId;
    this.selectedWorkLocation.set(location);
    this.persistWorkLocationId(location.workLocationId);

    if (changed) {
      this.resetVerification();
      this.errorMessage.set(null);
      this.lastResult.set(null);
      if (this.viewState() !== 'ready') {
        this.viewState.set('ready');
      }
    }
  }

  isSelected(workLocationId: string): boolean {
    return this.selectedWorkLocation()?.workLocationId === workLocationId;
  }

  private clearSelection(): void {
    if (!this.selectedWorkLocation()) {
      return;
    }
    this.selectedWorkLocation.set(null);
    this.resetVerification();
    this.persistWorkLocationId(null);
  }

  locationAddress(location: AttendanceWorkLocationDto): string {
    const address = location.address?.trim();
    if (address) {
      return address;
    }
    return `${location.latitude}, ${location.longitude}`;
  }

  locationModeLabel(location: AttendanceWorkLocationDto): string {
    return getVerificationModeLabel(location.attendanceVerificationMode);
  }

  onAttendanceButtonClick(): void {
    if (this.checkInSuccessVisible() || !this.isAttendanceActionAllowed()) {
      return;
    }
    this.onStartScan();
  }

  onStartScan(): void {
    if (this.viewState() === 'submitting' || this.viewState() === 'loading' || this.viewState() === 'gettingLocation') {
      return;
    }
    if (this.isDeviceAttendanceBlocked()) {
      // The server already said this device is not allowed to register attendance.
      this.errorMessage.set('وضعیت دستگاه فعلی اجازه ثبت تردد نمی‌دهد. وضعیت دستگاه را بررسی کنید.');
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }
    if (!this.selectedWorkLocation()) {
      // If exactly one location becomes available now, select it automatically.
      if (this.workLocations().length === 1) {
        this.onWorkLocationSelect(this.workLocations()[0].workLocationId);
      } else {
        this.errorMessage.set('یک محل کار انتخاب کنید و دوباره تلاش کنید.');
        this.canRetry.set(false);
        this.viewState.set('error');
        return;
      }
    }

    if (!this.selectedWorkLocation()) {
      this.errorMessage.set('یک محل کار انتخاب کنید و دوباره تلاش کنید.');
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }

    this.errorMessage.set(null);
    this.lastResult.set(null);

    this.scannedQrToken = null;
    this.qrScanned.set(false);
    this.qrPhase.set('idle');
    this.acquireLocation();
  }

  onQrScanned(qrToken: string): void {
    if (!this.requiresQrCode()) {
      return;
    }
    if (!this.gpsVerified() || !this.pendingPosition) {
      return;
    }
    if (this.viewState() !== 'scanner') {
      return;
    }

    const token = qrToken?.trim();
    if (!token) {
      return;
    }

    this.scannedQrToken = token;
    this.qrScanned.set(true);
    this.qrPhase.set('scanned');
    // Submit immediately after a successful scan for a direct flow.
    this.submitAttendance(this.pendingPosition);
  }

  onScannerError(msg: string): void {
    this.qrPhase.set('error');
    this.errorMessage.set(msg);
    this.canRetry.set(true);
    this.viewState.set('error');
  }

  onScannerCancel(): void {
    this.qrScanned.set(false);
    this.qrPhase.set('idle');
    this.scannedQrToken = null;
    this.errorMessage.set(null);
    this.viewState.set('ready');
  }

  onConfirmAttendance(): void {
    if (
      this.viewState() === "submitting" ||
      this.viewState() === "gettingLocation" ||
      !this.pendingPosition
    ) {
      return;
    }
    this.submitAttendance(this.pendingPosition);
  }

  onConfirm(): void {
    this.onConfirmAttendance();
  }
  confirmAttendance(): void {
    this.onConfirmAttendance();
  }
  onConfirmScan(): void {
    this.onConfirmAttendance();
  }

  onCancelConfirmation(): void {
    this.resetVerification();
    this.errorMessage.set(null);
    this.lastResult.set(null);
    this.viewState.set('ready');
  }

  cancelConfirmation(): void {
    this.onCancelConfirmation();
  }
  onCancelConfirm(): void {
    this.onCancelConfirmation();
  }

  private resetVerification(): void {
    this.cancelLocationAcquire?.();
    this.cancelLocationAcquire = null;
    this.scannedQrToken = null;
    this.pendingPosition = null;
    this.pendingAction = null;
    this.currentIdempotencyKey = null;
    this.gpsVerified.set(false);
    this.gpsAccuracyInMeters.set(null);
    this.gpsOutsideRadius.set(false);
    this.qrScanned.set(false);
    this.gpsPhase.set('idle');
    this.qrPhase.set('idle');

    const state = this.viewState();
    if (state === 'scanner' || state === 'confirming' || state === 'gettingLocation') {
      this.viewState.set('ready');
    }
  }

  private acquireLocation(): void {
    if (this.viewState() === 'gettingLocation' || this.viewState() === 'submitting') {
      return;
    }

    this.cancelLocationAcquire?.();
    this.cancelLocationAcquire = null;
    this.viewState.set('gettingLocation');
    this.gpsVerified.set(false);
    this.gpsAccuracyInMeters.set(null);
    this.gpsOutsideRadius.set(false);
    this.gpsPhase.set('requesting');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.gpsPhase.set('unavailable');
      this.errorMessage.set('قابلیت موقعیت مکانی در مرورگر شما پشتیبانی نمی‌شود.');
      this.canRetry.set(true);
      this.viewState.set('error');
      return;
    }

    const handleSuccess = (position: GeolocationPosition): void => {
      try {
        const accuracy = Number(position?.coords?.accuracy);
        if (!Number.isFinite(accuracy) || accuracy < 0) {
          this.pendingPosition = null;
          this.gpsVerified.set(false);
          this.gpsPhase.set('invalid');
          this.errorMessage.set('دقت موقعیت مکانی معتبر نیست. لطفاً دوباره تلاش کنید.');
          this.canRetry.set(true);
          this.viewState.set('error');
          return;
        }

        // The accuracy limit is server configuration; the allowed radius is never used as it.
        const maxAccuracy = resolveMaxGpsAccuracy(
          this.selectedWorkLocation()?.maxGpsAccuracyInMeters,
        );
        if (accuracy > maxAccuracy) {
          this.pendingPosition = null;
          this.gpsVerified.set(false);
          this.gpsPhase.set('lowAccuracy');
          this.errorMessage.set(getAttendanceErrorMessage('LOCATION_ACCURACY_INSUFFICIENT') ?? 'موقعیت مکانی دقیق دریافت نشد. لطفاً دوباره تلاش کنید.');
          this.canRetry.set(true);
          this.viewState.set('error');
          return;
        }

        const validation = validateGeolocationReading(position);
        if (!validation.valid) {
          this.pendingPosition = null;
          this.gpsVerified.set(false);
          this.gpsPhase.set('invalid');
          this.errorMessage.set(validation.reason ?? 'موقعیت مکانی معتبر نیست.');
          this.canRetry.set(true);
          this.viewState.set('error');
          return;
        }

        this.pendingPosition = position;
        this.pendingAction = this.isCheckedIn() ? 'CheckOut' : 'CheckIn';
        this.gpsVerified.set(true);
        this.gpsPhase.set('verified');
        this.gpsAccuracyInMeters.set(Math.round(accuracy * 10) / 10);

        if (this.requiresQrCode()) {
          this.currentIdempotencyKey = createIdempotencyKey();
          this.qrPhase.set('scanning');
          this.viewState.set('scanner');
          return;
        }

        // GPS-only locations submit automatically after a valid reading.
        this.currentIdempotencyKey = createIdempotencyKey();
        // Leave the GPS-acquisition state before submitting, otherwise
        // submitAttendance guard treats this as a duplicate and the UI stays
        // stuck on "در حال بررسی موقعیت مکانی".
        this.viewState.set("confirming");
        this.submitAttendance(position);
      } catch {
        this.pendingPosition = null;
        this.gpsVerified.set(false);
        this.gpsPhase.set('invalid');
        this.errorMessage.set('موقعیت مکانی معتبر نیست. لطفاً دوباره تلاش کنید.');
        this.canRetry.set(true);
        this.viewState.set('error');
      }
    };

    const handleError = (error: GeolocationPositionError): void => {
      try {
        let msg = 'دسترسی به موقعیت مکانی فعال نیست. برای ثبت ورود، دسترسی موقعیت مکانی را فعال کنید.';

        if (error?.code === 3) {
          this.gpsPhase.set('timeout');
          msg = 'زمان دریافت موقعیت مکانی به پایان رسید. لطفاً دوباره تلاش کنید.';
        } else if (error?.code === 2) {
          this.gpsPhase.set('unavailable');
          msg = 'موقعیت مکانی شما یافت نشد. لطفاً GPS گوشی خود را روشن کنید.';
        } else {
          this.gpsPhase.set('denied');
        }

        this.errorMessage.set(msg);
        this.canRetry.set(true);
        this.viewState.set('error');
      } catch {
        this.gpsPhase.set('unavailable');
        this.errorMessage.set('موقعیت مکانی در دسترس نیست. لطفاً دوباره تلاش کنید.');
        this.canRetry.set(true);
        this.viewState.set('error');
      }
    };

    this.cancelLocationAcquire = acquireBestCurrentPosition(handleSuccess, handleError);
  }

  private workLocationIdForAction(action: 'CheckIn' | 'CheckOut'): string | null {
    if (action === 'CheckOut') {
      const openLocationId = this.currentRecord()?.workLocationId;
      if (openLocationId) {
        return openLocationId;
      }
    }
    return this.selectedWorkLocation()?.workLocationId ?? null;
  }

  private submitAttendance(position: GeolocationPosition): void {
    if (this.viewState() === 'submitting' || this.viewState() === 'gettingLocation') {
      return;
    }

    const action: 'CheckIn' | 'CheckOut' =
      this.pendingAction ?? (this.isCheckedIn() ? 'CheckOut' : 'CheckIn');
    const workLocationId = this.workLocationIdForAction(action);

    if (!workLocationId) {
      this.errorMessage.set('یک محل کار انتخاب کنید و دوباره تلاش کنید.');
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }

    if (this.requiresQrCode() && !this.scannedQrToken) {
      this.errorMessage.set('برای این محل کار، اسکن کد QR الزامی است.');
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }

    const accuracy = Number(position.coords.accuracy);
    if (!Number.isFinite(accuracy) || accuracy < 0) {
      this.pendingPosition = null;
      this.gpsPhase.set('invalid');
      this.errorMessage.set('دقت موقعیت مکانی معتبر نیست. لطفاً دوباره تلاش کنید.');
      this.canRetry.set(true);
      this.viewState.set('error');
      return;
    }

    const maxAccuracy = resolveMaxGpsAccuracy(
      this.selectedWorkLocation()?.maxGpsAccuracyInMeters,
    );
    if (accuracy > maxAccuracy) {
      this.pendingPosition = null;
      this.gpsVerified.set(false);
      this.gpsPhase.set('lowAccuracy');
      this.errorMessage.set(getAttendanceErrorMessage('LOCATION_ACCURACY_INSUFFICIENT') ?? 'موقعیت مکانی دقیق دریافت نشد. لطفاً دوباره تلاش کنید.');
      this.canRetry.set(true);
      this.viewState.set('error');
      return;
    }

    const validation = validateGeolocationReading(position);
    if (!validation.valid) {
      this.pendingPosition = null;
      this.gpsPhase.set('invalid');
      this.errorMessage.set(validation.reason ?? 'موقعیت مکانی معتبر نیست.');
      this.canRetry.set(true);
      this.viewState.set('error');
      return;
    }

    this.pendingPosition = position;
    this.gpsOutsideRadius.set(false);
    this.viewState.set('submitting');

    const request: ScanAttendanceRequestDto = {
      workLocationId,
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      gpsAccuracyInMeters: Math.round(accuracy * 10) / 10,
      locationTimestampUtc: toUtcIsoTimestamp(position.timestamp),
      attendanceAction: action,
      idempotencyKey: this.currentIdempotencyKey ?? createIdempotencyKey(),
    };

    if (this.requiresQrCode() && this.scannedQrToken) {
      request.qrCodeToken = this.scannedQrToken;
    }

    if (!this.currentIdempotencyKey) {
      this.currentIdempotencyKey = request.idempotencyKey ?? null;
    }

    this.sendAttendance(request, position, false);
  }

  /** Adds trusted-device fields; a client-side signing failure blocks the request. */
  private sendAttendance(
    baseRequest: ScanAttendanceRequestDto,
    position: GeolocationPosition,
    challengeRetried: boolean,
  ): void {
    const flow = this.trustedDeviceFlow;
    if (!flow) {
      this.executeAttendanceRequest(baseRequest, position, challengeRetried);
      return;
    }

    void flow
      .createAttendanceProof()
      .then((proof) => {
        if (!proof) {
          this.handleFailure('DEVICE_REQUIRED', flow.lastError?.() ?? null);
          return;
        }
        this.executeAttendanceRequest({ ...baseRequest, ...proof }, position, challengeRetried);
      })
      .catch(() => this.handleFailure('DEVICE_REQUIRED', flow.lastError?.() ?? null));
  }

  private executeAttendanceRequest(
    request: ScanAttendanceRequestDto,
    position: GeolocationPosition,
    challengeRetried: boolean,
  ): void {
    this.attendanceService
      .scanAttendance(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (!response?.success) {
            const code = response?.code ?? null;
            if (this.maybeRetryChallenge(code, request, position, challengeRetried)) {
              return;
            }
            this.handleFailure(code, response?.message ?? null);
            this.loadAttendance();
            return;
          }

          this.lastResult.set(response);

          this.scannedQrToken = null;
          this.pendingPosition = null;
          this.pendingAction = null;
          this.currentIdempotencyKey = null;
          this.gpsVerified.set(false);
          this.gpsAccuracyInMeters.set(null);
          this.gpsOutsideRadius.set(false);
          this.qrScanned.set(false);
          this.gpsPhase.set('idle');
          this.qrPhase.set('idle');
          this.canRetry.set(false);
          this.viewState.set('success');
          if (response?.data?.attendanceAction === 'CheckIn') {
            // Apply the confirmed check-in right away so the timer and the
            // green state start without waiting for the follow-up refresh.
            const checkInTime = response.data?.registeredAtUtc ?? new Date().toISOString();
            this.currentRecord.set({
              id: response.data?.attendanceId ?? `checkin-${Date.now()}`,
              organizationId: '',
              employeeId: '',
              checkInTime,
              checkOutTime: null,
              workLocationId: response.data?.workLocationId ?? request.workLocationId,
              method: '',
              status: response.data?.attendanceStatus ?? 'Present',
              isWithinGeofence: true,
              createdAtUtc: checkInTime,
            });
            this.syncWorkTimer();
            this.showCheckInConfirmation();
          } else {
            // Close the open record immediately so the inactive state returns
            // as soon as the backend confirms the check-out.
            const existing = this.currentRecord();
            if (existing) {
              this.currentRecord.set({
                ...existing,
                checkOutTime: response.data?.registeredAtUtc ?? new Date().toISOString(),
                status: response.data?.attendanceStatus ?? 'Completed',
              });
            }
            this.syncWorkTimer();
            this.clearCheckInConfirmation();
          }
          this.loadAttendance();
          // The first successful check-in registers the device and a manager can
          // change its approval at any time, so reload the authoritative status.
          this.loadDeviceStatus();
          // Persist the selected location after a successful operation.
          const selected = this.selectedWorkLocation();
          if (selected) {
            this.persistWorkLocationId(selected.workLocationId);
          }
        },
        error: (error) => {
          const code = getAttendanceErrorCode(error);
          if (this.maybeRetryChallenge(code, request, position, challengeRetried)) {
            return;
          }
          this.handleFailure(code, resolveAttendanceErrorMessage(error));
          this.loadAttendance();
        },
      });
  }

  /** CHALLENGE_INVALID: request a new challenge and retry exactly once. */
  private maybeRetryChallenge(
    code: string | null,
    request: ScanAttendanceRequestDto,
    position: GeolocationPosition,
    challengeRetried: boolean,
  ): boolean {
    if (code !== 'CHALLENGE_INVALID' || !request.deviceIdentifier || challengeRetried) {
      return false;
    }
    const baseRequest: ScanAttendanceRequestDto = { ...request };
    delete baseRequest.deviceIdentifier;
    delete baseRequest.deviceId;
    delete baseRequest.challengeId;
    delete baseRequest.signature;
    this.sendAttendance(baseRequest, position, true);
    return true;
  }

  private handleFailure(code: string | null, fallbackMessage: string | null): void {
    this.errorMessage.set(resolveAttendanceFailureMessage(code, fallbackMessage));
    if (code === 'DEVICE_REVOKED') {
      this.trustedDeviceFlow?.markRevoked();
    }
    if (code && isDeviceAttendanceError(code)) {
      this.loadDeviceStatus();
    }

    switch (code) {
      case 'OUTSIDE_ALLOWED_RADIUS':
        this.gpsVerified.set(false);
        this.gpsOutsideRadius.set(true);
        this.gpsPhase.set('outside');
        break;
      case 'LOCATION_ACCURACY_INSUFFICIENT':
        this.gpsVerified.set(false);
        this.gpsPhase.set('lowAccuracy');
        break;
      case 'LOCATION_UNAVAILABLE':
        this.gpsVerified.set(false);
        this.gpsPhase.set('unavailable');
        break;
      case 'LOCATION_DATA_EXPIRED':
        this.gpsVerified.set(false);
        this.gpsPhase.set('stale');
        break;
      case 'LOCATION_COORDINATES_INVALID':
      case 'LOCATION_TIMESTAMP_INVALID':
        this.gpsVerified.set(false);
        this.gpsPhase.set('invalid');
        break;
      case 'QR_CODE_REQUIRED':
      case 'QR_CODE_INVALID':
      case 'QR_CODE_EXPIRED':
      case 'QR_CODE_DISABLED':
      case 'QR_LOCATION_MISMATCH':
      case 'QR_CODE_NOT_ALLOWED':
        this.scannedQrToken = null;
        this.qrScanned.set(false);
        this.qrPhase.set('error');
        break;
      case 'IDEMPOTENCY_KEY_REUSED':
        this.currentIdempotencyKey = null;
        break;
      case 'DEVICE_REQUIRED':
      case 'DEVICE_REVOKED':
      case 'TRUSTED_DEVICE_REQUIRED':
        this.currentIdempotencyKey = null;
        break;
      default:
        break;
    }

    if (reloadsWorkLocationsOnError(code)) {
      this.clearSelection();
      this.loadWorkLocations();
    }

    this.canRetry.set(isRetryableAttendanceError(code));
    this.viewState.set('error');
  }

  onRetry(): void {
    this.errorMessage.set(null);
    const reusableKey = this.currentIdempotencyKey;

    if (
      this.pendingPosition &&
      this.requiresQrCode() &&
      !this.scannedQrToken &&
      this.gpsVerified()
    ) {
      this.qrPhase.set('scanning');
      this.viewState.set('scanner');
      return;
    }

    this.resetVerification();
    this.currentIdempotencyKey = reusableKey;
    this.viewState.set('ready');
    this.loadAttendance();
    this.onStartScan();
  }

  onViewTodayStatus(): void {
    this.errorMessage.set(null);
    this.lastResult.set(null);
    this.canRetry.set(false);
    this.clearCheckInConfirmation();
    this.viewState.set('ready');
    this.loadAttendance();
  }

  onRefreshHistory(): void {
    this.loadAttendance();
  }

  onRefreshAll(): void {
    this.now.set(new Date());
    this.loadAttendance();
    this.loadWorkLocations(true);
    this.loadDeviceStatus();
  }

  private handleContextRefresh(): void {
    if (this.viewState() === 'submitting' || this.viewState() === 'gettingLocation') {
      return;
    }
    const now = Date.now();
    if (now - this.lastContextRefreshAt < CONTEXT_REFRESH_THROTTLE_MS) {
      return;
    }
    this.lastContextRefreshAt = now;
    this.loadWorkLocations();
    this.loadAttendance();
    this.loadDeviceStatus();
  }

  private listenForContextChanges(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    window.addEventListener('focus', this.onWindowFocus);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('focus', this.onWindowFocus);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    });
  }

  private startClock(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const timer = window.setInterval(() => this.now.set(new Date()), 30000);
    (timer as unknown as { unref?: () => void }).unref?.();
    this.clockInterval = timer;
    this.destroyRef.onDestroy(() => {
      if (this.clockInterval) {
        clearInterval(this.clockInterval);
        this.clockInterval = null;
      }
    });
  }

  private stopClock(): void {
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
  }

  loadLeaveData(): void {
    this.isLoadingLeaves.set(true);

    this.leaveRequestService.getLeaveRequests().subscribe({
      next: (requests) => {
        const list = requests || [];
        this.recentLeaveRequests.set(list);
        this.setupHourlyLeaveTimer();

        const pending = list.filter((r) => r.status === 'pending').length;
        const approved = list.filter((r) => r.status === 'approved').length;
        const rejected = list.filter((r) => r.status === 'rejected').length;
        this.leaveSummary.set({
          pendingCount: pending,
          approvedCount: approved,
          rejectedCount: rejected,
        });

        this.isLoadingLeaves.set(false);
      },
      error: () => {
        this.isLoadingLeaves.set(false);
      },
    });
  }

  private setupHourlyLeaveTimer(): void {
    this.stopCountdown();

    const leave = this.activeLeaveInfo();
    if (!leave || !leave.isHourly || !leave.endTime) {
      this.remainingCountdown.set(null);
      return;
    }

    const updateTimer = () => {
      const now = new Date();
      const [endH, endM, endS] = leave.endTime!.split(':').map((v) => parseInt(v, 10) || 0);

      const target = new Date(now);
      target.setHours(endH, endM, endS || 0, 0);

      const diffMs = target.getTime() - now.getTime();
      if (diffMs <= 0) {
        this.remainingCountdown.set('00:00:00');
        this.stopCountdown();
        this.loadTodayAttendance();
        return;
      }

      const totalSec = Math.floor(diffMs / 1000);
      const hrs = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;

      const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
      this.remainingCountdown.set(`${pad(hrs)}:${pad(mins)}:${pad(secs)}`);
    };

    updateTimer();
    this.countdownInterval = setInterval(updateTimer, 1000);
  }

  private stopCountdown(): void {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private startWorkTimer(): void {
    this.updateWorkTimer();
    if (this.workTimerInterval !== null) {
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }
    const timer = window.setInterval(() => this.updateWorkTimer(), 1000);
    (timer as unknown as { unref?: () => void }).unref?.();
    this.workTimerInterval = timer;
    this.destroyRef.onDestroy(() => {
      if (this.workTimerInterval) {
        clearInterval(this.workTimerInterval);
        this.workTimerInterval = null;
      }
    });
  }

  private stopWorkTimer(): void {
    if (this.workTimerInterval !== null) {
      clearInterval(this.workTimerInterval);
      this.workTimerInterval = null;
    }
  }

  private updateWorkTimer(): void {
    const record = this.currentRecord();
    if (!record?.checkInTime) {
      this.liveWorkDuration.set('00:00:00');
      return;
    }
    const start = new Date(record.checkInTime).getTime();
    if (Number.isNaN(start)) {
      this.liveWorkDuration.set('00:00:00');
      return;
    }
    let end = Date.now();
    if (record.checkOutTime) {
      const parsedEnd = new Date(record.checkOutTime).getTime();
      if (!Number.isNaN(parsedEnd)) {
        end = parsedEnd;
      }
    }
    const diff = Math.max(0, end - start);
    const totalSec = Math.floor(diff / 1000);
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    this.liveWorkDuration.set(`${pad(hours)}:${pad(minutes)}:${pad(seconds)}`);
  }

  getLeaveStatusLabel(status: string): string {
    switch (status) {
      case 'pending':
        return 'در انتظار بررسی';
      case 'approved':
        return 'تایید شده';
      case 'rejected':
        return 'رد شده';
      case 'cancelled':
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  getLeaveStatusTone(status: string): BadgeTone {
    switch (status) {
      case 'pending':
        return 'warning';
      case 'approved':
        return 'success';
      case 'rejected':
        return 'danger';
      case 'cancelled':
      default:
        return 'neutral';
    }
  }

  getLeaveStatusClass(status: string): string {
    switch (status) {
      case 'pending':
        return 'bg-amber-100 text-amber-800';
      case 'approved':
        return 'bg-emerald-100 text-emerald-800';
      case 'rejected':
        return 'bg-rose-100 text-rose-800';
      case 'cancelled':
        return 'bg-slate-100 text-slate-800';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  }

  private workLocationStorageKey(): string | null {
    const details = this.authService.userDetails();
    const user = this.authService.currentUser();
    const employeeId = details?.id ?? user?.id;
    if (!employeeId) {
      return null;
    }
    const centerId = details?.organizationId ?? 'default';
    return `aria_hr_selected_work_location_${employeeId}_${centerId}`;
  }

  private readRememberedWorkLocationId(): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const key = this.workLocationStorageKey();
    if (!key) {
      return null;
    }
    return localStorage.getItem(key);
  }

  private persistWorkLocationId(id: string | null): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    const key = this.workLocationStorageKey();
    if (!key) {
      return;
    }
    if (id) {
      localStorage.setItem(key, id);
    } else {
      localStorage.removeItem(key);
    }
  }
}

function getVerificationModeLabel(mode: unknown): string {
  if (mode === 'GPS_ONLY') {
    return 'فقط موقعیت مکانی (GPS)';
  }
  if (mode === 'QR_CODE_AND_GPS') {
    return 'موقعیت مکانی و اسکن کد QR';
  }
  return 'نامشخص';
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
