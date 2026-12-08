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

import { AuthService } from '../../../../core/auth/auth.service';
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
  toApiDate,
} from '../../../../shared/utils/attendance-status.util';
import { toCenterAttendanceMethod } from '../../../organizations/models/attendance-method.dto';
import { OrganizationService } from '../../../organizations/services/organization.service';
import {
  DEFAULT_WORK_LOCATION_ATTENDANCE_METHOD,
  WorkLocationAttendanceVerificationMethod,
  getWorkLocationAttendanceMethodLabel,
  toWorkLocationAttendanceVerificationMethod,
  workLocationRequiresQrCode,
} from '../../../center-manager/models/work-location-attendance-method.dto';
import { AttendanceAuthenticationConfigDto } from '../../models/attendance-authentication-config.dto';
import { AttendanceService } from '../../services/attendance.service';
import {
  AttendanceRecordDto,
  AttendanceScanResponseDto,
  ScanAttendanceRequestDto,
} from '../../models/employee-attendance.models';
import { QrScannerComponent } from '../../components/qr-scanner/qr-scanner.component';
import {
  getAttendanceErrorCode,
  resolveAttendanceErrorMessage,
} from '../../utils/attendance-error.util';
import { haversineDistanceMeters, toUtcIsoTimestamp, validateGeolocationReading } from '../../utils/geo.util';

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
  | 'lowAccuracy';

/** QR sub-state; only meaningful when the work location requires a QR code. */
export type QrPhase = 'idle' | 'scanning' | 'scanned' | 'error';

/** Availability of the employee's assigned work location. */
export type WorkLocationState = 'loading' | 'loaded' | 'missing' | 'failed';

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
 * The verification flow follows the attendance verification method persisted on
 * the employee's assigned work location, which is always read from the server
 * (never trusted from the client):
 *
 * - `GPS_ONLY`: GPS only. The camera is never initialised and no camera
 *   permission is requested.
 * - `QR_CODE_AND_GPS`: GPS first, then the QR scanner; the backend validates both.
 *
 * The backend remains the final authority: this component only prevents
 * pointless steps and explains them, it never relaxes a server rule.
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
    QrScannerComponent,
  ],
  templateUrl: './employee-attendance.component.html',
  styleUrls: ['./employee-attendance.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeAttendanceComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly organizationService = inject(OrganizationService);
  private readonly authService = inject(AuthService);
  private readonly persianDateService = inject(PersianDateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly viewState = signal<AttendanceViewState>('loading');
  readonly errorMessage = signal<string | null>(null);
  readonly lastResult = signal<AttendanceScanResponseDto | null>(null);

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

  /**
   * Attendance authentication configuration of the employee's own center, read
   * from the backend (the only source of the verification method).
   */
  readonly authConfig = signal<AttendanceAuthenticationConfigDto | null>(null);
  readonly workLocationState = signal<WorkLocationState>('loading');
  /** Resolved QR requirement after a GPS reading is acquired; null until then. */
  readonly gpsResolvedQrRequired = signal<boolean | null>(null);
  readonly refreshingWorkLocation = signal(false);

  /**
   * Attendance verification method. Until the server answers it stays at the
   * fail-closed default (`QR_CODE_AND_GPS`), so a slow/failed read can never let
   * an employee skip the QR step.
   */
  readonly authMethod = signal<WorkLocationAttendanceVerificationMethod>(
    DEFAULT_WORK_LOCATION_ATTENDANCE_METHOD,
  );
  readonly authMethodReady = signal(false);

  readonly requiresQrCode = computed(() => {
    const resolved = this.gpsResolvedQrRequired();
    if (resolved !== null) return resolved;
    return workLocationRequiresQrCode(this.authMethod());
  });
  readonly authMethodLabel = computed(() =>
    getWorkLocationAttendanceMethodLabel(this.authMethod()),
  );

  /** Method persisted on the work location, or `null` when it cannot be resolved. */
  readonly workLocationMethod = computed(() =>
    toWorkLocationAttendanceVerificationMethod(this.authConfig()?.attendanceVerificationMode),
  );
  readonly workLocationMethodLabel = computed(() => {
    const method = this.workLocationMethod();
    return method ? getWorkLocationAttendanceMethodLabel(method) : 'نامشخص';
  });
  readonly workLocationMethodResolved = computed(() => this.workLocationMethod() !== null);

  readonly allowedRadiusLabel = computed(() => {
    const radius = this.authConfig()?.allowedRadiusInMeters;
    if (typeof radius !== 'number' || !Number.isFinite(radius)) {
      return null;
    }
    return String(Math.round(radius));
  });

  readonly workLocationName = computed(() => this.authConfig()?.workLocationName ?? null);

  /** Local GPS validation state (the backend re-validates everything). */
  readonly gpsVerified = signal(false);
  readonly gpsAccuracyInMeters = signal<number | null>(null);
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
        return 'دقت موقعیت مکانی پایین است. در فضای باز قرار بگیرید و دوباره تلاش کنید.';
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

  readonly isCheckedIn = computed(() => this.currentRecord() !== null);
  readonly pendingActionLabel = computed(() =>
    this.pendingAction === 'CheckOut' ? 'ثبت خروج' : 'ثبت ورود',
  );
  readonly attendanceLoadFailed = signal(false);
  readonly isCheckedOut = computed(() => !!this.todayRecord()?.checkOutTime);
  readonly todayStatus = computed(() => getAttendanceStatusMeta(this.todayRecord()?.status));

  readonly todayStateLabel = computed(() => {
    if (this.isCheckedIn()) return 'در محل کار (حاضر)';
    if (this.isCheckedOut()) {
      return 'خروج ثبت شده';
    }
    return 'ورود ثبت نشده';
  });

  readonly todayStateTone = computed<'success' | 'info' | 'neutral'>(() => {
    if (this.isCheckedIn()) return 'success';
    if (this.isCheckedOut()) return 'info';
    return 'neutral';
  });

  readonly checkInTime = computed(() => formatAttendanceTime(this.todayRecord()?.checkInTime));
  readonly checkOutTime = computed(() => formatAttendanceTime(this.todayRecord()?.checkOutTime));
  readonly workDuration = computed(() =>
    formatWorkDuration(this.todayRecord()?.checkInTime, this.todayRecord()?.checkOutTime),
  );

  /** Check-out is only possible while a check-in is open. */
  readonly nextActionLabel = computed(() => (this.isCheckedIn() ? 'ثبت خروج' : 'ثبت ورود'));

  readonly startButtonLabel = computed(() => {
    if (!this.requiresQrCode()) {
      return this.nextActionLabel();
    }
    return this.gpsVerified() ? 'اسکن کد QR محل کار' : 'ثبت موقعیت و ادامه';
  });

  readonly primaryDisabled = computed(
    () => !this.authMethodReady() || this.viewState() !== 'ready',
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
    this.loadAssignedWorkLocation();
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
   * Picks up a work-location configuration change (for example the manager
   * switching GPS-only to QR) when the employee returns to the tab. Throttled so
   * a blur/focus cycle cannot create request storms.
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
    this.refreshWorkLocation();
    this.loadAttendance();
  }

  /** Reloads the attendance authentication configuration and re-applies its method. */
  loadAssignedWorkLocation(): void {
    this.refreshWorkLocation();
  }

  /**
   * Re-reads the employee's attendance authentication configuration. `manual`
   * only controls the inline spinner; the request itself is identical.
   */
  refreshWorkLocation(manual = false): void {
    if (manual) {
      this.refreshingWorkLocation.set(true);
    }
    if (!this.authConfig()) {
      this.workLocationState.set('loading');
    }

    this.attendanceService
      .getAttendanceAuthenticationConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config) => {
          this.refreshingWorkLocation.set(false);
          if (!config) {
            this.markWorkLocationMissing();
            return;
          }
          this.authConfig.set(config);
          this.gpsResolvedQrRequired.set(null);
          this.workLocationState.set(config.workLocationId ? 'loaded' : 'missing');
          this.applyAuthMethod(
            toWorkLocationAttendanceVerificationMethod(config.attendanceVerificationMode),
          );
        },
        error: (error: unknown) => {
          this.refreshingWorkLocation.set(false);
          this.authConfig.set(null);
          const status = (error as { status?: number } | null)?.status;
          if (status === 404 || status === 204) {
            this.markWorkLocationMissing();
            return;
          }
          this.workLocationState.set('failed');
          this.loadOrganizationAttendanceMethod();
        },
      });
  }

  private markWorkLocationMissing(): void {
    this.authConfig.set(null);
    this.workLocationState.set('missing');
    // The center-level method is still backend data and keeps the page usable.
    this.loadOrganizationAttendanceMethod();
  }

  /**
   * Fallback used only when the assigned work location is unavailable: the
   * center-level method is still backend data, never a frontend default.
   */
  private loadOrganizationAttendanceMethod(): void {
    const organizationId = this.authService.userDetails()?.organizationId;

    if (!organizationId) {
      // No center resolved: keep the strict default rather than allowing a
      // GPS-only submission.
      this.applyAuthMethod(null);
      return;
    }

    this.organizationService
      .getAttendanceMethod(organizationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const centerMethod = toCenterAttendanceMethod(response?.attendanceMethod);
          this.applyAuthMethod(
            centerMethod === 'GPS_ONLY' ? 'GPS_ONLY' : centerMethod ? 'QR_CODE_AND_GPS' : null,
          );
        },
        error: () => this.applyAuthMethod(null),
      });
  }

  private applyAuthMethod(method: WorkLocationAttendanceVerificationMethod | null): void {
    const next = method ?? DEFAULT_WORK_LOCATION_ATTENDANCE_METHOD;
    const changed = next !== this.authMethod();

    this.authMethod.set(next);
    this.authMethodReady.set(true);

    if (changed) {
      // A manager may change the method at any time; an attempt started under
      // the previous method must not be completed under the new one.
      this.resetVerification();
    }

    this.maybeAutoAcquireLocation();
  }

  /**
   * `GPS_ONLY` requires the reading up front, so the page requests it once the
   * method is known (never in QR mode, where the GPS step is triggered by the
   * employee's start action). No geolocation watcher is used, so there is
   * nothing to clean up beyond the single one-shot request.
   */
  private maybeAutoAcquireLocation(): void {
    if (!this.authMethodReady() || this.requiresQrCode()) return;
    if (this.viewState() !== 'ready' || this.gpsVerified() || this.pendingPosition) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    this.acquireLocation(true);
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
    this.maybeAutoAcquireLocation();
  }

  /**
   * Starts the next verification step: GPS first for every work location; the
   * QR scanner only exists for `QR_CODE_AND_GPS` and only after GPS succeeded.
   */
  onStartScan(): void {
    if (!this.authMethodReady()) {
      return;
    }
    if (this.viewState() === 'submitting') {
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
   * Receives a decoded QR token. A token is accepted only for
   * `QR_CODE_AND_GPS` and only after a successful GPS validation.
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
    this.gpsResolvedQrRequired.set(null);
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
   * Determines whether a QR scan is required based on the work location the
   * employee is actually standing in. The backend remains the final authority;
   * this only drives which UI step is shown.
   */
  private resolveQrRequirementFromGps(position: GeolocationPosition): boolean {
    const config = this.authConfig();
    const locations = config?.workLocations ?? [];
    if (locations.length === 0) {
      return workLocationRequiresQrCode(this.authMethod());
    }

    const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    const gpsOnlyInside = locations.some((location) => {
      if (location.attendanceVerificationMode !== 'GPS_ONLY') return false;
      const distance = haversineDistanceMeters(point, {
        latitude: location.latitude,
        longitude: location.longitude,
      });
      return distance !== null && distance <= location.allowedRadiusInMeters;
    });

    if (gpsOnlyInside) return false;

    const qrInside = locations.some((location) => {
      if (location.attendanceVerificationMode !== 'QR_CODE_AND_GPS') return false;
      const distance = haversineDistanceMeters(point, {
        latitude: location.latitude,
        longitude: location.longitude,
      });
      return distance !== null && distance <= location.allowedRadiusInMeters;
    });

    if (qrInside) return true;

    return workLocationRequiresQrCode(this.authMethod());
  }

  /**
   * Acquires and validates the employee's GPS reading (step 1 for every method).
   * `auto` keeps the employee on the ready screen instead of jumping into the
   * confirmation step for a `GPS_ONLY` work location.
   */
  private acquireLocation(auto = false): void {
    this.viewState.set('gettingLocation');
    this.gpsVerified.set(false);
    this.gpsAccuracyInMeters.set(null);
    this.gpsOutsideRadius.set(false);
    this.gpsPhase.set('requesting');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.gpsPhase.set('unavailable');
      this.errorMessage.set('قابلیت موقعیت مکانی در مرورگر شما پشتیبانی نمی‌شود.');
      this.viewState.set('error');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const validation = validateGeolocationReading(position);
        if (!validation.valid) {
          this.gpsPhase.set('invalid');
          this.errorMessage.set(validation.reason ?? 'موقعیت مکانی معتبر نیست.');
          this.viewState.set('error');
          return;
        }

        this.pendingPosition = position;
        this.pendingAction = this.isCheckedIn() ? 'CheckOut' : 'CheckIn';
        this.gpsVerified.set(true);
        this.gpsPhase.set('verified');
        this.gpsAccuracyInMeters.set(Math.round(position.coords.accuracy * 10) / 10);

        // Resolve the QR requirement from the actual work location the employee
        // is standing in (backend is the final authority; this only drives the UI).
        this.gpsResolvedQrRequired.set(this.resolveQrRequirementFromGps(position));

        if (this.requiresQrCode()) {
          // GPS validated: only now is the camera allowed to start.
          this.currentIdempotencyKey = createIdempotencyKey();
          this.qrPhase.set('scanning');
          this.viewState.set('scanner');
          return;
        }

        this.currentIdempotencyKey = createIdempotencyKey();
        this.viewState.set(auto ? 'ready' : 'confirming');
      },
      (error) => {
        let msg =
          'دسترسی به موقعیت مکانی فعال نیست. برای ثبت حضور، دسترسی موقعیت مکانی را فعال کنید.';

        if (error.code === error.TIMEOUT) {
          this.gpsPhase.set('timeout');
          msg = 'زمان دریافت موقعیت مکانی به پایان رسید. لطفاً دوباره تلاش کنید.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          this.gpsPhase.set('unavailable');
          msg = 'موقعیت مکانی شما یافت نشد. لطفاً GPS گوشی خود را روشن کنید.';
        } else {
          this.gpsPhase.set('denied');
        }

        this.errorMessage.set(msg);
        this.viewState.set('error');
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      },
    );
  }

  private submitAttendance(position: GeolocationPosition): void {
    if (this.viewState() === 'submitting') {
      return;
    }

    // Every work location requires a valid GPS reading; a `QR_CODE_AND_GPS`
    // work location also requires a scanned QR token. Failing closed here
    // avoids a request the backend can only reject.
    if (this.requiresQrCode() && !this.scannedQrToken) {
      this.errorMessage.set('برای این محل کار، اسکن کد QR الزامی است.');
      this.viewState.set('error');
      return;
    }

    // Validate the reading locally before hitting the backend (backend is final authority).
    const validation = validateGeolocationReading(position);
    if (!validation.valid) {
      this.pendingPosition = null;
      this.gpsPhase.set('invalid');
      this.errorMessage.set(validation.reason ?? 'موقعیت مکانی معتبر نیست.');
      this.viewState.set('error');
      return;
    }

    this.pendingPosition = position;
    this.gpsOutsideRadius.set(false);
    this.viewState.set('submitting');

    // The backend requires both a GPS accuracy value and the reading timestamp,
    // and rejects stale or imprecise readings. Never fall back to 0 (the most
    // permissive value) when the reading is malformed: fail closed instead.
    const accuracy = Number(position.coords.accuracy);
    if (!Number.isFinite(accuracy) || accuracy < 0) {
      this.pendingPosition = null;
      this.gpsPhase.set('invalid');
      this.errorMessage.set('دقت موقعیت مکانی معتبر نیست. لطفاً دوباره تلاش کنید.');
      this.viewState.set('error');
      return;
    }

    const request: ScanAttendanceRequestDto = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      gpsAccuracyInMeters: Math.round(accuracy * 10) / 10,
      locationTimestampUtc: toUtcIsoTimestamp(position.timestamp),
      attendanceAction: (this.pendingAction ?? (this.isCheckedIn() ? 'CheckOut' : 'CheckIn')) as
        'CheckIn' | 'CheckOut',
      idempotencyKey: this.currentIdempotencyKey ?? createIdempotencyKey(),
    };

    // The QR token is part of the request only when the work location requires it.
    if (this.requiresQrCode() && this.scannedQrToken) {
      request.qrCodeToken = this.scannedQrToken;
    }

    if (!this.currentIdempotencyKey) {
      this.currentIdempotencyKey = request.idempotencyKey ?? null;
    }

    this.attendanceService
      .scanAttendance(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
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
          this.viewState.set('success');
          this.loadAttendance();
        },
        error: (error) => {
          // Keep the idempotency key and scanned token so a retry reuses them.
          // Refresh the status card without clearing the message shown to the user.
          this.applySubmissionError(error);
          this.loadAttendance();
          this.errorMessage.set(resolveAttendanceErrorMessage(error));
          this.viewState.set('error');
        },
      });
  }

  /** Maps a backend rejection to the matching verification status. */
  private applySubmissionError(error: unknown): void {
    switch (getAttendanceErrorCode(error)) {
      case 'OUTSIDE_ALLOWED_RADIUS':
        // The backend rejected the geofence; the reading is no longer valid.
        this.gpsVerified.set(false);
        this.gpsOutsideRadius.set(true);
        this.gpsPhase.set('outside');
        break;
      case 'LOCATION_ACCURACY_INSUFFICIENT':
        this.gpsVerified.set(false);
        this.gpsPhase.set('lowAccuracy');
        break;
      case 'LOCATION_UNAVAILABLE':
      case 'LOCATION_DATA_EXPIRED':
        this.gpsVerified.set(false);
        this.gpsPhase.set('unavailable');
        break;
      case 'LOCATION_COORDINATES_INVALID':
      case 'LOCATION_TIMESTAMP_INVALID':
        this.gpsVerified.set(false);
        this.gpsPhase.set('invalid');
        break;
      case 'QR_CODE_INVALID':
      case 'QR_CODE_EXPIRED':
      case 'QR_CODE_DISABLED':
        this.qrScanned.set(false);
        this.qrPhase.set('error');
        break;
      default:
        break;
    }
  }

  /** Dismisses the success/error panel and returns to today's status. */
  onViewTodayStatus(): void {
    this.errorMessage.set(null);
    this.lastResult.set(null);
    this.viewState.set('ready');
    this.loadAttendance();
  }

  onRetry(): void {
    this.errorMessage.set(null);

    if (this.scannedQrToken && this.pendingPosition) {
      this.submitAttendance(this.pendingPosition);
      return;
    }
    if (this.pendingPosition && this.requiresQrCode()) {
      this.qrPhase.set('scanning');
      this.viewState.set('scanner');
      return;
    }
    if (this.pendingPosition) {
      this.submitAttendance(this.pendingPosition);
      return;
    }
    this.resetVerification();
    this.viewState.set('ready');
    this.loadAttendance();
    this.refreshWorkLocation();
  }

  onRefreshHistory(): void {
    this.loadAttendance();
  }

  /** Header refresh: today's record, history and the work-location settings. */
  onRefreshAll(): void {
    this.now.set(new Date());
    this.loadAttendance();
    this.refreshWorkLocation(true);
  }
}

/** Replay-protection key; falls back for browsers without `crypto.randomUUID`. */
function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
