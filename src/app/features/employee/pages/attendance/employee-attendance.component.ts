import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { PersianDateService } from '../../../../core/services/persian-date.service';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';
import {
  formatAttendanceTime,
  formatWorkDuration,
  getAttendanceStatusMeta,
  resolveDurationMinutes,
  toApiDate,
} from '../../../../shared/utils/attendance-status.util';
import { AttendanceService } from '../../services/attendance.service';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  AttendanceWorkLocationDto,
  ScanAttendanceRequestDto,
} from '../../models/employee-attendance.models';
import {
  getAttendanceErrorCode,
  getAttendanceErrorMessage,
  isRetryableAttendanceError,
  reloadsWorkLocationsOnError,
  resolveAttendanceErrorMessage,
  resolveAttendanceFailureMessage,
} from '../../utils/attendance-error.util';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import {
  acquireBestCurrentPosition,
  resolveMaxGpsAccuracy,
  toUtcIsoTimestamp,
  validateGeolocationReading,
} from '../../utils/geo.util';

export type AttendanceViewState =
  | 'loading'
  | 'ready'
  | 'gettingLocation'
  | 'scanner'
  | 'confirming'
  | 'submitting'
  | 'success'
  | 'error';

/**
 * Fine-grained GPS state shown to the employee. It never decides validity:
 * `verified` means a reading was acquired and locally sanity-checked, and the
 * backend re-validates it on submission.
 */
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

/** QR sub-state; only meaningful when the selected work location requires a QR code. */
export type QrPhase = 'idle' | 'scanning' | 'scanned' | 'error';

/** Availability of the employee's work location list. */
export type WorkLocationState = 'loading' | 'loaded' | 'empty' | 'failed';

interface VerificationStatus {
  label: string;
  tone: 'pending' | 'success' | 'error';
}

/** History window shown under today's card. */
const HISTORY_DAYS = 14;

/** Minimum delay between focus/visibility configuration refreshes. */
const CONTEXT_REFRESH_THROTTLE_MS = 20_000;

/**
 * Employee attendance page.
 *
 * Verification is decided only by the work location the employee selects:
 * `GET /api/attendance/work-locations` returns the active locations of the
 * employee's own center and the employee picks one. The page never selects a
 * location itself and never falls back to a center-level method.
 *
 * - `GPS_ONLY`: GPS only. The camera is never initialised.
 * - `QR_CODE_AND_GPS`: GPS plus a QR scan of the same location.
 *
 * The backend remains the final authority: the component only prevents
 * pointless steps, it never relaxes a server rule.
 */
@Component({
  selector: 'app-employee-attendance',
  standalone: true,
  imports: [
    CommonModule,
    PersianDigitsPipe,
    JalaliPipe,
    StatusBadgeComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
  ],
  templateUrl: './employee-attendance.component.html',
  styleUrls: ['./employee-attendance.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeAttendanceComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly trustedDeviceFlow = inject(TrustedDeviceFlowService, { optional: true });

  readonly viewState = signal<AttendanceViewState>('loading');
  readonly errorMessage = signal<string | null>(null);
  readonly lastResult = signal<AttendanceScanResponseDto | null>(null);
  /** Whether the current failure offers a retry button. */
  readonly canRetry = signal(false);

  /** Open attendance record of the current employee (GET /api/attendance/current). */
  readonly currentRecord = signal<AttendanceRecordDto | null>(null);
  readonly history = signal<AttendanceRecordDto[]>([]);

  readonly todayJalaliDate = signal<string>(this.persianDateService.getTodayFormatted());
  readonly now = signal(new Date());

  /** Rendered HH:mm clock, kept out of the template's change detection noise. */
  readonly currentTime = computed(() => {
    const date = this.now();
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  });

  /** Active work locations of the employee's own center, from the server. */
  readonly workLocations = signal<AttendanceWorkLocationDto[]>([]);
  readonly workLocationState = signal<WorkLocationState>('loading');
  readonly refreshingWorkLocations = signal(false);

  /** Location picked by the employee. Never pre-selected, never auto-picked. */
  readonly selectedWorkLocation = signal<AttendanceWorkLocationDto | null>(null);

  readonly hasWorkLocations = computed(() => this.workLocations().length > 0);

  readonly selectedModeLabel = computed(() =>
    getVerificationModeLabel(this.selectedWorkLocation()?.attendanceVerificationMode),
  );

  /** `address` may be null; show the coordinates instead. */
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

  /** QR scanner exists only for a location that requires it. */
  readonly requiresQrCode = computed(() => this.selectedWorkLocation()?.qrCodeRequired === true);

  /** Location selection stays locked while a request is in flight. */
  readonly canSelectLocation = computed(
    () => this.viewState() !== 'submitting' && this.viewState() !== 'gettingLocation',
  );

  /** Local GPS validation state (the backend re-validates everything). */
  readonly gpsVerified = signal(false);
  readonly gpsAccuracyInMeters = signal<number | null>(null);

  /** Rounded GPS accuracy for diagnostic display. */
  readonly gpsAccuracyLabel = computed(() => {
    const accuracy = this.gpsAccuracyInMeters();
    return typeof accuracy === 'number' && Number.isFinite(accuracy)
      ? String(Math.round(accuracy * 10) / 10)
      : null;
  });

  /** Set only when the backend rejected the reading for being outside the geofence. */
  readonly gpsOutsideRadius = signal(false);
  /** Whether the QR token was decoded in this attempt. */
  readonly qrScanned = signal(false);

  readonly gpsPhase = signal<GpsPhase>('idle');
  readonly qrPhase = signal<QrPhase>('idle');

  /** Clear status label shown to the employee. */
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

  /** Actionable explanation for the current GPS problem, if any. */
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

  /** Today's record (open or completed) used for the status card. */
  readonly todayRecord = computed<AttendanceRecordDto | null>(() => {
    const today = toApiDate(new Date());
    const fromHistory = this.history().find(
      (record) => toApiDate(new Date(record.checkInTime)) === today,
    );
    return fromHistory ?? this.currentRecord();
  });

  /**
   * Every attendance session of the current day, newest first.
   * The page only reads attendance now; check-in and check-out happen on the
   * employee dashboard, so a day can hold several independent sessions.
   */
  readonly todaySessions = computed<AttendanceRecordDto[]>(() => {
    const today = toApiDate(new Date());
    const list = this.history().filter(
      (record) => !!record.checkInTime && toApiDate(new Date(record.checkInTime)) === today,
    );

    const open = this.currentRecord();
    if (open && !list.some((record) => record.id === open.id)) {
      list.push(open);
    }

    return list.sort(
      (a, b) => new Date(b.checkInTime).getTime() - new Date(a.checkInTime).getTime(),
    );
  });

  /** One row per session of the current day, ready for the template. */
  readonly todaySessionRows = computed(() =>
    this.todaySessions().map((record) => {
      const isOpen = !record.checkOutTime;
      return {
        id: record.id,
        checkIn: formatAttendanceTime(record.checkInTime),
        checkOut: formatAttendanceTime(record.checkOutTime),
        isOpen,
        duration: isOpen
          ? 'در جریان'
          : formatWorkDuration(record.checkInTime, record.checkOutTime, record.durationInMinutes, record.durationSeconds),
        status: getAttendanceStatusMeta(record.status),
      };
    }),
  );

  /** Total time of the finished sessions of the current day. */
  readonly todayTotalDuration = computed(() => {
    const minutes = this.todaySessions().reduce(
      (total, record) =>
        total +
        (resolveDurationMinutes(record.checkInTime, record.checkOutTime, record.durationInMinutes, record.durationSeconds) ?? 0),
      0,
    );
    return this.todaySessions().length === 0 ? '—' : formatWorkDuration(null, null, minutes);
  });

  /** First check-in of the current day. */
  readonly todayFirstCheckIn = computed(() => {
    const sessions = this.todaySessions();
    if (sessions.length === 0) {
      return formatAttendanceTime(null);
    }
    return formatAttendanceTime(sessions[sessions.length - 1].checkInTime);
  });

  /** Last check-out of a finished session of the current day. */
  readonly todayLastCheckOut = computed(() => {
    const closed = this.todaySessions().filter((record) => !!record.checkOutTime);
    if (closed.length === 0) {
      return formatAttendanceTime(null);
    }
    return formatAttendanceTime(closed[0].checkOutTime);
  });

  readonly isCheckedIn = computed(() => this.currentRecord() !== null);
  readonly pendingActionLabel = computed(() =>
    this.pendingAction === 'CheckOut' ? 'ثبت خروج' : 'ثبت ورود',
  );
  readonly attendanceLoadFailed = signal(false);
  readonly isCheckedOut = computed(() => !!this.todayRecord()?.checkOutTime);
  readonly todayStatus = computed(() => getAttendanceStatusMeta(this.todayRecord()?.status));

  readonly todayStateLabel = computed(() => {
    if (this.isCheckedIn()) return 'در محل کار (حاضر)';
    if (this.todaySessions().length > 0) {
      return 'خارج از محل کار';
    }
    return 'ورود ثبت نشده';
  });

  readonly todayStateTone = computed<'success' | 'info' | 'neutral'>(() => {
    if (this.isCheckedIn()) return 'success';
    if (this.isCheckedOut()) return 'info';
    return 'neutral';
  });

  readonly checkInTime = computed(() => formatAttendanceTime(this.todayRecord()?.checkInTime));
  readonly todayCheckInDate = computed(() => {
    const value = this.todayRecord()?.checkInTime;
    return value ? new Date(value) : null;
  });
  readonly checkOutTime = computed(() => formatAttendanceTime(this.todayRecord()?.checkOutTime));
  readonly workDuration = computed(() =>
    formatWorkDuration(this.todayRecord()?.checkInTime, this.todayRecord()?.checkOutTime),
  );

  /** Check-out is only possible while a check-in is open. */
  readonly nextActionLabel = computed(() => (this.isCheckedIn() ? 'ثبت خروج' : 'ثبت ورود'));

  readonly startButtonLabel = computed(() => {
    if (!this.selectedWorkLocation()) {
      return this.nextActionLabel();
    }
    if (!this.requiresQrCode()) {
      return this.nextActionLabel();
    }
    return this.gpsVerified() ? 'اسکن کد QR محل کار' : 'ثبت موقعیت و ادامه';
  });

  /** Check-in and scan need a selected location; an empty list keeps it disabled. */
  readonly primaryDisabled = computed(
    () =>
      !this.selectedWorkLocation() ||
      this.viewState() !== 'ready' ||
      this.workLocationState() === 'loading',
  );

  readonly lastResultTitle = computed(() => {
    const action = this.lastResult()?.data?.attendanceAction;
    return action === 'CheckOut' ? 'خروج شما با موفقیت ثبت شد' : 'ورود شما با موفقیت ثبت شد';
  });

  readonly historyItems = computed(() =>
    this.history().map((record) => ({
      record,
      status: getAttendanceStatusMeta(record.status),
      checkIn: formatAttendanceTime(record.checkInTime),
      checkOut: formatAttendanceTime(record.checkOutTime),
      duration: formatWorkDuration(record.checkInTime, record.checkOutTime),
    })),
  );

  private scannedQrToken: string | null = null;
  private cancelLocationAcquire: (() => void) | null = null;
  pendingPosition: GeolocationPosition | null = null;
  private currentIdempotencyKey: string | null = null;
  private pendingAction: 'CheckIn' | 'CheckOut' | null = null;
  private lastContextRefreshAt = 0;

  private readonly onWindowFocus = (): void => this.handleContextRefresh();

  private readonly onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.handleContextRefresh();
    }
  };

  ngOnInit(): void {
    this.loadAttendance(true);
    this.loadWorkLocations();
    this.startClock();
    this.listenForContextChanges();
  }

  /** One-minute clock; no watcher or subscription is left behind. */
  private startClock(): void {
    if (typeof window === 'undefined') {
      return;
    }

    const timer = window.setInterval(() => this.now.set(new Date()), 30_000);
    (timer as unknown as { unref?: () => void }).unref?.();
    this.destroyRef.onDestroy(() => window.clearInterval(timer));
  }

  /**
   * Reloads the location list and today's record when the employee returns to
   * the tab. Throttled so a blur/focus cycle cannot create request storms.
   */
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

  private handleContextRefresh(): void {
    if (this.viewState() === 'submitting') {
      return;
    }
    const now = Date.now();
    if (now - this.lastContextRefreshAt < CONTEXT_REFRESH_THROTTLE_MS) {
      return;
    }
    this.lastContextRefreshAt = now;
    this.loadWorkLocations();
    this.loadAttendance();
  }

  /**
   * Reads the active work locations of the employee's own center.
   * `manual` only controls the inline spinner; the request is identical.
   * The selection is never made or changed here, except to drop a location that
   * no longer exists in the fresh list.
   */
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

  /** Employee picks a location. A different location starts a new attempt. */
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
  }

  /** Address for a list item: `address`, else the coordinates. */
  locationAddress(location: AttendanceWorkLocationDto): string {
    const address = location.address?.trim();
    if (address) {
      return address;
    }
    return `${location.latitude}, ${location.longitude}`;
  }

  /** Display label of a location's verification mode. */
  locationModeLabel(location: AttendanceWorkLocationDto): string {
    return getVerificationModeLabel(location.attendanceVerificationMode);
  }

  /** Reloads the open record and the recent history from the API. */
  loadAttendance(showLoading = false): void {
    if (showLoading) {
      this.viewState.set('loading');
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
          this.attendanceLoadFailed.set(false);
        },
        error: () => {
          this.currentRecord.set(null);
          this.attendanceLoadFailed.set(true);
        },
      });

    this.attendanceService
      .getMyAttendanceHistory({ startDate: toApiDate(startDate), endDate: toApiDate(endDate) })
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
    this.viewState.set('ready');
  }

  /**
   * Starts the next verification step: a location must be selected, then GPS
   * first; the QR scanner only exists for a location that requires it.
   */
  onStartScan(): void {
    if (
      this.viewState() === 'submitting' ||
      this.viewState() === 'loading' ||
      this.viewState() === 'gettingLocation'
    ) {
      return;
    }
    if (!this.selectedWorkLocation()) {
      this.errorMessage.set(
        getAttendanceErrorMessage('WORK_LOCATION_REQUIRED') ??
          'یک محل کار انتخاب کنید و دوباره تلاش کنید.',
      );
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }

    this.errorMessage.set(null);
    this.lastResult.set(null);

    if (this.requiresQrCode() && this.gpsVerified() && this.pendingPosition) {
      // GPS already validated in this session: go straight to the QR step.
      this.scannedQrToken = null;
      this.qrScanned.set(false);
      this.qrPhase.set('scanning');
      this.viewState.set('scanner');
      return;
    }

    if (!this.requiresQrCode() && this.gpsVerified() && this.pendingPosition) {
      // GPS_ONLY with a reading already acquired: no second GPS request.
      this.viewState.set('confirming');
      return;
    }

    this.scannedQrToken = null;
    this.qrScanned.set(false);
    this.qrPhase.set('idle');
    this.acquireLocation();
  }

  /**
   * Receives a decoded QR token. A token is accepted only for a location that
   * requires it and only after a successful GPS validation.
   */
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
    this.viewState.set('confirming');
  }

  /** Backwards-compatible alias. */
  acquireLocationAndSubmit(): void {
    this.acquireLocation();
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
    this.errorMessage.set(null);
    this.viewState.set('ready');
  }

  onConfirmAttendance(): void {
    if (this.viewState() !== 'confirming' || !this.pendingPosition) {
      return;
    }
    this.submitAttendance(this.pendingPosition);
  }

  /** Backwards-compatible aliases. */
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

  /** Backwards-compatible aliases. */
  cancelConfirmation(): void {
    this.onCancelConfirmation();
  }
  onCancelConfirm(): void {
    this.onCancelConfirmation();
  }

  /** Clears every per-attempt artifact (GPS reading, QR token, replay key). */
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

  /**
   * Acquires and validates the employee's GPS reading (step 1 for every mode).
   * A fresh reading is always requested here; a stale one is never reused.
   */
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
      this.errorMessage.set(
        getAttendanceErrorMessage('LOCATION_UNAVAILABLE') ??
          'قابلیت موقعیت مکانی در مرورگر شما پشتیبانی نمی‌شود.',
      );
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
          // GPS validated: only now is the camera allowed to start.
          this.currentIdempotencyKey = createIdempotencyKey();
          this.qrPhase.set('scanning');
          this.viewState.set('scanner');
          return;
        }

        this.currentIdempotencyKey = createIdempotencyKey();
        this.viewState.set('confirming');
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
        let msg =
          'دسترسی به موقعیت مکانی فعال نیست. برای ثبت حضور، دسترسی موقعیت مکانی را فعال کنید.';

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

  /** Work location of the request: the open check-in's location for a check-out. */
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

    // The backend requires the selected location; sending a request without it
    // can only fail, so it is stopped here.
    if (!workLocationId) {
      this.errorMessage.set(
        getAttendanceErrorMessage('WORK_LOCATION_REQUIRED') ??
          'یک محل کار انتخاب کنید و دوباره تلاش کنید.',
      );
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }

    // Every work location requires a valid GPS reading; a location that requires
    // a QR code also requires a scanned token. Failing closed here avoids a
    // request the backend can only reject.
    if (this.requiresQrCode() && !this.scannedQrToken) {
      this.errorMessage.set(
        getAttendanceErrorMessage('QR_CODE_REQUIRED') ?? 'برای این محل کار، اسکن کد QR الزامی است.',
      );
      this.canRetry.set(false);
      this.viewState.set('error');
      return;
    }

    // Validate the reading locally before hitting the backend (backend is final authority).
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

    // The QR token is part of the request only when the location requires it.
    if (this.requiresQrCode() && this.scannedQrToken) {
      request.qrCodeToken = this.scannedQrToken;
    }

    if (!this.currentIdempotencyKey) {
      this.currentIdempotencyKey = request.idempotencyKey ?? null;
    }

    this.sendAttendance(request, position, false);
  }

  /**
   * Adds trusted-device signing fields when an Active device exists.
   * Any client-side signing failure falls back to sending no device fields.
   */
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
          this.handleFailure('DEVICE_REQUIRED', flow?.lastError?.() ?? null);
          return;
        }
        const request = { ...baseRequest, ...proof };
        this.executeAttendanceRequest(request, position, challengeRetried);
      })
      .catch(() => this.handleFailure('DEVICE_REQUIRED', flow?.lastError?.() ?? null));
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
            // Never treat an unsuccessful envelope as a success state.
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
          this.loadAttendance();
        },
        error: (error) => {
          const code = getAttendanceErrorCode(error);
          if (this.maybeRetryChallenge(code, request, position, challengeRetried)) {
            return;
          }
          // Keep the idempotency key and scanned token so a retry reuses them.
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
    delete baseRequest.challengeId;
    delete baseRequest.signature;
    delete baseRequest.deviceId;
    this.sendAttendance(baseRequest, position, true);
    return true;
  }

  /**
   * Applies a backend failure: sets the message, the matching verification
   * status and the follow-up the employee must take.
   */
  private handleFailure(code: string | null, fallbackMessage: string | null): void {
    this.errorMessage.set(resolveAttendanceFailureMessage(code, fallbackMessage));
    if (code === 'DEVICE_REVOKED') {
      this.trustedDeviceFlow?.markRevoked();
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
        // The server already holds this key; the next action needs a new one.
        this.currentIdempotencyKey = null;
        break;
      case 'DEVICE_REQUIRED':
      case 'DEVICE_REVOKED':
      case 'TRUSTED_DEVICE_REQUIRED':
      case 'DEVICE_SIGNATURE_INVALID':
      case 'DEVICE_CHANGE_PENDING':
        this.currentIdempotencyKey = null;
        break;
      default:
        break;
    }

    if (reloadsWorkLocationsOnError(code)) {
      // The selected location is no longer usable: reload and ask for a new one.
      this.clearSelection();
      this.loadWorkLocations();
    }

    this.canRetry.set(isRetryableAttendanceError(code) || this.isQrFailure(code));
    this.viewState.set('error');
  }

  private isQrFailure(code: string | null): boolean {
    return (
      code === 'QR_CODE_REQUIRED' ||
      code === 'QR_CODE_INVALID' ||
      code === 'QR_CODE_EXPIRED' ||
      code === 'QR_LOCATION_MISMATCH'
    );
  }

  /** Dismisses the success/error panel and returns to today's status. */
  onViewTodayStatus(): void {
    this.errorMessage.set(null);
    this.lastResult.set(null);
    this.canRetry.set(false);
    this.viewState.set('ready');
    this.loadAttendance();
  }

  /**
   * Retries with a fresh GPS reading. The idempotency key of the same user
   * action is reused, unless the server already reported it as used.
   */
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

  onRefreshHistory(): void {
    this.loadAttendance();
  }

  /** Header refresh: today's record, history and the location list. */
  onRefreshAll(): void {
    this.now.set(new Date());
    this.loadAttendance();
    this.loadWorkLocations(true);
  }
}

/** Persian label of a verification mode; an unknown value is shown as unknown. */
function getVerificationModeLabel(mode: unknown): string {
  if (mode === 'GPS_ONLY') {
    return 'فقط موقعیت مکانی (GPS)';
  }
  if (mode === 'QR_CODE_AND_GPS') {
    return 'موقعیت مکانی و اسکن کد QR';
  }
  return 'نامشخص';
}

/** Replay-protection key; falls back for browsers without `crypto.randomUUID`. */
function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
