import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../../core/auth/auth.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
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
import { WorkLocationResponseDto } from '../../../center-manager/models/work-location-response.dto';
import { WorkLocationService } from '../../../center-manager/services/work-location.service';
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
import { toUtcIsoTimestamp, validateGeolocationReading } from '../../utils/geo.util';

export type AttendanceViewState =
  | 'loading'
  | 'ready'
  | 'gettingLocation'
  | 'scanner'
  | 'confirming'
  | 'submitting'
  | 'success'
  | 'error';

/** History window shown under today's card. */
const HISTORY_DAYS = 14;

/**
 * Employee attendance page.
 *
 * The authentication flow follows the attendance method configured on the
 * employee's center, which is always read from the server (never trusted from
 * the client):
 *
 * - `GPS_ONLY`: GPS only. The camera is never initialised and no camera
 *   permission is requested.
 * - `GPS_AND_QR`: GPS first, then (only after a successful GPS validation)
 *   the QR scanner is activated; the backend validates both.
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
    QrScannerComponent,
  ],
  templateUrl: './employee-attendance.component.html',
  styleUrls: ['./employee-attendance.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeAttendanceComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly organizationService = inject(OrganizationService);
  private readonly workLocationService = inject(WorkLocationService);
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

  /**
   * Work location assigned to this employee, read from the backend. The UI is
   * rendered from its persisted `attendanceVerificationMethod`; the client never
   * derives the method from local configuration.
   */
  readonly assignedWorkLocation = signal<WorkLocationResponseDto | null>(null);

  /**
   * Attendance verification method. Until the server answers it stays at the
   * fail-closed default (`QR_CODE_AND_GPS`), so a slow/failed read can never let
   * an employee skip the QR step.
   */
  readonly authMethod = signal<WorkLocationAttendanceVerificationMethod>(
    DEFAULT_WORK_LOCATION_ATTENDANCE_METHOD
  );
  readonly authMethodReady = signal(false);

  readonly requiresQrCode = computed(() => workLocationRequiresQrCode(this.authMethod()));
  readonly authMethodLabel = computed(() =>
    getWorkLocationAttendanceMethodLabel(this.authMethod())
  );

  /** Local GPS validation state (the backend re-validates everything). */
  readonly gpsVerified = signal(false);
  readonly gpsAccuracyInMeters = signal<number | null>(null);
  /** Set only when the backend rejected the reading for being outside the geofence. */
  readonly gpsOutsideRadius = signal(false);
  /** Whether the QR token was decoded in this attempt. */
  readonly qrScanned = signal(false);

  /** Clear status chips shown to the employee. */
  readonly gpsStatus = computed<{ label: string; tone: 'pending' | 'success' | 'error' }>(() => {
    if (this.gpsOutsideRadius()) {
      return { label: 'خارج از محدوده مجاز', tone: 'error' };
    }
    if (this.gpsVerified()) {
      return { label: 'موقعیت مکانی تأیید شد', tone: 'success' };
    }
    if (this.viewState() === 'gettingLocation') {
      return { label: 'در حال دریافت موقعیت مکانی...', tone: 'pending' };
    }
    return { label: 'در انتظار دریافت موقعیت مکانی', tone: 'pending' };
  });

  readonly qrStatus = computed<{ label: string; tone: 'pending' | 'success' | 'error' }>(() => {
    if (this.qrScanned()) {
      return { label: 'کد QR با موفقیت تأیید شد', tone: 'success' };
    }
    return { label: 'در انتظار اسکن کد QR', tone: 'pending' };
  });

  /** Today's record (open or completed) used for the status card. */
  readonly todayRecord = computed<AttendanceRecordDto | null>(() => {
    const today = toApiDate(new Date());
    const fromHistory = this.history().find(
      (record) => toApiDate(new Date(record.checkInTime)) === today
    );
    return fromHistory ?? this.currentRecord();
  });

  readonly isCheckedIn = computed(() => this.currentRecord() !== null);
  readonly pendingActionLabel = computed(() =>
    this.pendingAction === 'CheckOut' ? 'ثبت خروج' : 'ثبت ورود'
  );
  readonly attendanceLoadFailed = signal(false);
  readonly isCheckedOut = computed(() => !!this.todayRecord()?.checkOutTime);
  readonly todayStatus = computed(() => getAttendanceStatusMeta(this.todayRecord()?.status));

  readonly checkInTime = computed(() => formatAttendanceTime(this.todayRecord()?.checkInTime));
  readonly checkOutTime = computed(() => formatAttendanceTime(this.todayRecord()?.checkOutTime));
  readonly workDuration = computed(() =>
    formatWorkDuration(this.todayRecord()?.checkInTime, this.todayRecord()?.checkOutTime)
  );

  /** Check-out is only possible while a check-in is open. */
  readonly nextActionLabel = computed(() => (this.isCheckedIn() ? 'ثبت خروج' : 'ثبت ورود'));

  /** Current authentication step, explained to the employee. */
  readonly stepLabel = computed(() => {
    if (!this.requiresQrCode()) {
      return 'گام ۱ از ۱ · اعتبارسنجی موقعیت مکانی (GPS)';
    }
    return this.gpsVerified()
      ? 'گام ۲ از ۲ · اسکن کد QR محل کار'
      : 'گام ۱ از ۲ · اعتبارسنجی موقعیت مکانی (GPS)';
  });

  readonly startButtonLabel = computed(() => {
    if (!this.requiresQrCode()) {
      return this.nextActionLabel();
    }
    return this.gpsVerified() ? 'اسکن کد QR محل کار' : 'ثبت موقعیت و ادامه';
  });

  readonly lastResultTitle = computed(() => {
    const action = this.lastResult()?.data?.attendanceAction;
    return action === 'CheckOut'
      ? 'خروج شما با موفقیت ثبت شد'
      : 'ورود شما با موفقیت ثبت شد';
  });

  readonly historyItems = computed(() =>
    this.history().map((record) => ({
      record,
      status: getAttendanceStatusMeta(record.status),
      checkIn: formatAttendanceTime(record.checkInTime),
      checkOut: formatAttendanceTime(record.checkOutTime),
    }))
  );

  private scannedQrToken: string | null = null;
  pendingPosition: GeolocationPosition | null = null;
  private currentIdempotencyKey: string | null = null;
  private pendingAction: 'CheckIn' | 'CheckOut' | null = null;

  ngOnInit(): void {
    this.loadAttendance(true);
    this.loadAssignedWorkLocation();
  }

  /**
   * Reads the employee's assigned work location from the backend and applies its
   * persisted attendance verification method. If the work location cannot be
   * resolved, the center-level setting is used as a server-provided fallback;
   * when neither answers, the fail-closed default (QR + GPS) is kept.
   */
  loadAssignedWorkLocation(): void {
    this.workLocationService
      .getMyWorkLocation()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workLocation) => {
          this.assignedWorkLocation.set(workLocation ?? null);
          const method = toWorkLocationAttendanceVerificationMethod(
            workLocation?.attendanceVerificationMethod
          );
          this.applyAuthMethod(method);
        },
        error: () => {
          this.assignedWorkLocation.set(null);
          this.loadOrganizationAttendanceMethod();
        },
      });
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
            centerMethod === 'GPS_ONLY' ? 'GPS_ONLY' : centerMethod ? 'QR_CODE_AND_GPS' : null
          );
        },
        error: () => this.applyAuthMethod(null),
      });
  }

  private applyAuthMethod(method: WorkLocationAttendanceVerificationMethod | null): void {
    this.authMethod.set(method ?? DEFAULT_WORK_LOCATION_ATTENDANCE_METHOD);
    this.authMethodReady.set(true);
    this.maybeAutoAcquireLocation();
  }

  /**
   * `GPS_ONLY` requires the reading up front, so the page requests it once the
   * method is known (never in QR mode, where the GPS step is triggered by the
   * employee's start action). A geolocation watcher is not used, so there is
   * nothing to clean up beyond the single one-shot request.
   */
  private maybeAutoAcquireLocation(): void {
    if (!this.authMethodReady() || this.requiresQrCode()) return;
    if (this.viewState() !== 'ready' || this.gpsVerified() || this.pendingPosition) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    this.acquireLocation();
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
          if (showLoading) {
            this.viewState.set('ready');
            this.maybeAutoAcquireLocation();
          }
        },
        error: () => {
          this.history.set([]);
          if (showLoading) {
            this.viewState.set('ready');
            this.maybeAutoAcquireLocation();
          }
        },
      });
  }

  /**
   * Starts the next authentication step:
   * GPS first for every center; the QR scanner only exists for `GPS_AND_QR`
   * centers and only after the GPS validation succeeded.
   */
  onStartScan(): void {
    if (!this.authMethodReady()) {
      return;
    }

    this.errorMessage.set(null);
    this.lastResult.set(null);

    if (this.requiresQrCode() && this.gpsVerified() && this.pendingPosition) {
      // GPS already validated in this session: go straight to the QR step.
      this.scannedQrToken = null;
      this.qrScanned.set(false);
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
    this.acquireLocation();
  }

  /**
   * Receives a decoded QR token. A token is accepted only for `GPS_AND_QR`
   * centers and only after a successful GPS validation.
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
    this.viewState.set('confirming');
  }

  /** Backwards-compatible alias. */
  acquireLocationAndSubmit(): void {
    this.acquireLocation();
  }

  onScannerError(msg: string): void {
    this.errorMessage.set(msg);
    this.viewState.set('error');
  }

  onScannerCancel(): void {
    this.qrScanned.set(false);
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
    this.scannedQrToken = null;
    this.pendingPosition = null;
    this.pendingAction = null;
    this.currentIdempotencyKey = null;
    this.gpsVerified.set(false);
    this.gpsAccuracyInMeters.set(null);
    this.gpsOutsideRadius.set(false);
    this.qrScanned.set(false);
    this.viewState.set('ready');
  }

  /** Backwards-compatible aliases. */
  cancelConfirmation(): void {
    this.onCancelConfirmation();
  }
  onCancelConfirm(): void {
    this.onCancelConfirmation();
  }

  /** Acquires and validates the employee's GPS reading (step 1 for every center). */
  private acquireLocation(): void {
    this.viewState.set('gettingLocation');
    this.gpsVerified.set(false);
    this.gpsAccuracyInMeters.set(null);
    this.gpsOutsideRadius.set(false);

    if (!navigator.geolocation) {
      this.errorMessage.set('قابلیت موقعیت مکانی در مرورگر شما پشتیبانی نمی‌شود.');
      this.viewState.set('error');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const validation = validateGeolocationReading(position);
        if (!validation.valid) {
          this.errorMessage.set(validation.reason ?? 'موقعیت مکانی معتبر نیست.');
          this.viewState.set('error');
          return;
        }

        this.pendingPosition = position;
        this.pendingAction = this.isCheckedIn() ? 'CheckOut' : 'CheckIn';
        this.gpsVerified.set(true);
        this.gpsAccuracyInMeters.set(Math.round(position.coords.accuracy * 10) / 10);

        if (this.requiresQrCode()) {
          // GPS validated: only now is the camera allowed to start.
          this.currentIdempotencyKey = createIdempotencyKey();
          this.viewState.set('scanner');
          return;
        }

        this.currentIdempotencyKey = createIdempotencyKey();
        this.viewState.set('confirming');
      },
      (error) => {
        let msg = 'دسترسی به موقعیت مکانی فعال نیست. برای ثبت حضور، دسترسی موقعیت مکانی را فعال کنید.';
        if (error.code === error.TIMEOUT) {
          msg = 'زمان دریافت موقعیت مکانی به پایان رسید. لطفاً دوباره تلاش کنید.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'موقعیت مکانی شما یافت نشد. لطفاً GPS گوشی خود را روشن کنید.';
        }
        this.errorMessage.set(msg);
        this.viewState.set('error');
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  }

  private submitAttendance(position: GeolocationPosition): void {
    if (this.viewState() === 'submitting') {
      return;
    }

    // Every center requires a valid GPS reading; a `GPS_AND_QR` center also
    // requires a scanned QR token. Failing closed here avoids a request the
    // backend can only reject.
    if (this.requiresQrCode() && !this.scannedQrToken) {
      this.errorMessage.set('برای این مرکز، اسکن کد QR محل کار الزامی است.');
      this.viewState.set('error');
      return;
    }

    // Validate the reading locally before hitting the backend (backend is final authority).
    const validation = validateGeolocationReading(position);
    if (!validation.valid) {
      this.pendingPosition = null;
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
        | 'CheckIn'
        | 'CheckOut',
      idempotencyKey: this.currentIdempotencyKey ?? createIdempotencyKey(),
    };

    // The QR token is part of the request only when the center requires it.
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
          this.viewState.set('success');
          this.loadAttendance();
        },
        error: (error) => {
          // Keep the idempotency key and scanned token so a retry reuses them.
          // Refresh the status card without clearing the error message shown to the user.
          if (getAttendanceErrorCode(error) === 'OUTSIDE_ALLOWED_RADIUS') {
            // The backend rejected the geofence; the reading is no longer valid.
            this.gpsVerified.set(false);
            this.gpsOutsideRadius.set(true);
          }
          this.loadAttendance();
          this.errorMessage.set(resolveAttendanceErrorMessage(error));
          this.viewState.set('error');
        },
      });
  }

  onViewTodayStatus(): void {
    this.viewState.set('ready');
    this.loadAttendance();
  }

  onRetry(): void {
    if (this.scannedQrToken && this.pendingPosition) {
      this.submitAttendance(this.pendingPosition);
      return;
    }
    if (this.pendingPosition && this.requiresQrCode()) {
      this.viewState.set('scanner');
      return;
    }
    if (this.pendingPosition) {
      this.submitAttendance(this.pendingPosition);
      return;
    }
    this.viewState.set('ready');
    this.loadAttendance();
    this.loadAssignedWorkLocation();
  }

  onRefreshHistory(): void {
    this.loadAttendance();
  }

  /**
   * Stable 6-decimal rendering for the employee's own GPS reading.
   * `toFixed` keeps ASCII digits regardless of locale and matches the
   * precision used by the work-location map selection.
   */
  protected formatCoordinate(value: number): string {
    return Number.isFinite(value) ? value.toFixed(6) : '—';
  }
}

/** Replay-protection key; falls back for browsers without `crypto.randomUUID`. */
function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
