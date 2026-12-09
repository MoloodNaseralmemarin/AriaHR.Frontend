import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { parseApiError } from '../../../../core/http/api-error.util';
import { NotificationService } from '../../../../core/services/notification.service';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { QrCodeModalComponent } from '../../../../shared/components/qr-code-modal/qr-code-modal.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import {
  WorkLocationMapComponent,
  WorkLocationPoint,
} from '../../components/work-location-map/work-location-map.component';
import { CreateWorkLocationDto } from '../../models/create-work-location.dto';
import { QrCodeMode } from '../../models/qr-code-settings.dto';
import {
  WORK_LOCATION_ATTENDANCE_METHOD_OPTIONS,
  WorkLocationAttendanceVerificationMethod,
  getWorkLocationAttendanceMethodLabel,
  workLocationRequiresQrCode,
} from '../../models/work-location-attendance-method.dto';
import { WorkLocationQrView } from '../../models/work-location-qr-view.model';
import { WorkLocationService } from '../../services/work-location.service';
import {
  QR_ROTATION_DEFAULT_INTERVAL_MINUTES,
  QR_ROTATION_MAX_INTERVAL_MINUTES,
  QR_ROTATION_MIN_INTERVAL_MINUTES,
  WORK_LOCATION_DEFAULT_RADIUS_METERS,
  WORK_LOCATION_MAX_RADIUS_METERS,
  WORK_LOCATION_MIN_RADIUS_METERS,
  WORK_LOCATION_NAME_MAX_LENGTH,
} from '../../utils/work-location.constants';
import {
  resolveWorkLocationFieldErrors,
  resolveWorkLocationSubmitError,
  WorkLocationField,
  WorkLocationFieldErrors,
} from '../../utils/work-location-error.util';
import {
  coordinateMessage,
  nonWhitespaceValidator,
  workLocationNameMessage,
  workLocationRadiusMessage,
} from '../../utils/work-location-form.util';
import { normalizeQrMode, qrModeDescription } from '../../utils/work-location-qr.util';

type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

@Component({
  selector: 'app-create-work-location',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    QrCodeModalComponent,
    StatusBadgeComponent,
    PageHeaderComponent,
    PersianDigitsPipe,
    WorkLocationMapComponent,
  ],
  templateUrl: './create-work-location.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWorkLocationComponent implements OnInit {
  @ViewChild(WorkLocationMapComponent) private mapComponent?: WorkLocationMapComponent;

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly workLocationService = inject(WorkLocationService);
  private readonly notificationService = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly submitState = signal<SubmitState>('idle');
  readonly errorMessage = signal<string | null>(null);
  /** Field-level messages from the backend `ProblemDetails.errors` payload. */
  readonly fieldErrors = signal<WorkLocationFieldErrors>({});
  readonly selectedLocation = signal<WorkLocationPoint | null>(null);

  readonly isSubmitting = computed(() => this.submitState() === 'submitting');
  readonly isSubmitted = computed(() => this.submitState() === 'success');

  readonly createdWorkLocationId = signal<string | null>(null);
  readonly isGeneratingQr = signal(false);
  readonly qrData = signal<WorkLocationQrView | null>(null);
  readonly showQrModal = signal(false);

  readonly minRadius = WORK_LOCATION_MIN_RADIUS_METERS;
  readonly maxRadius = WORK_LOCATION_MAX_RADIUS_METERS;
  readonly nameMaxLength = WORK_LOCATION_NAME_MAX_LENGTH;
  readonly attendanceMethodOptions = WORK_LOCATION_ATTENDANCE_METHOD_OPTIONS;
  readonly qrMinInterval = QR_ROTATION_MIN_INTERVAL_MINUTES;
  readonly qrMaxInterval = QR_ROTATION_MAX_INTERVAL_MINUTES;

  readonly form = this.fb.group({
    name: [
      '',
      [Validators.required, Validators.maxLength(this.nameMaxLength), nonWhitespaceValidator],
    ],
    radiusInMeters: [
      WORK_LOCATION_DEFAULT_RADIUS_METERS,
      [
        Validators.required,
        Validators.min(WORK_LOCATION_MIN_RADIUS_METERS),
        Validators.max(WORK_LOCATION_MAX_RADIUS_METERS),
      ],
    ],
    // Required: the manager must choose the method; there is no implicit default.
    attendanceVerificationMode: this.fb.control<WorkLocationAttendanceVerificationMethod | null>(
      null,
      Validators.required
    ),
    isActive: [true],
  });

  /**
   * QR configuration of the new location. It is only submitted in
   * `QR_CODE_AND_GPS`; in `GPS_ONLY` the group is hidden and its values are
   * never sent, so a GPS-only location can never enable QR by accident.
   */
  readonly qrForm = this.fb.group({
    qrCodeMode: this.fb.control<QrCodeMode>('Static', Validators.required),
    qrRotationIntervalMinutes: this.fb.control(QR_ROTATION_DEFAULT_INTERVAL_MINUTES, [
      Validators.required,
      Validators.min(QR_ROTATION_MIN_INTERVAL_MINUTES),
      Validators.max(QR_ROTATION_MAX_INTERVAL_MINUTES),
    ]),
  });

  ngOnInit(): void {
    this.updateQrIntervalState();

    this.form.controls.attendanceVerificationMode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.updateQrIntervalState());

    this.qrForm.controls.qrCodeMode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.updateQrIntervalState());

    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.errorMessage()) {
        this.errorMessage.set(null);
      }
      if (Object.keys(this.fieldErrors()).length > 0) {
        this.fieldErrors.set({});
      }
      if (this.submitState() === 'error') {
        this.submitState.set('idle');
      }
    });
  }

  onLocationSelected(location: WorkLocationPoint): void {
    this.selectedLocation.set(location);
    this.errorMessage.set(null);
    this.fieldErrors.set({});
  }

  isControlInvalid(
    name: 'name' | 'radiusInMeters' | 'attendanceVerificationMode'
  ): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  attendanceMethodMessage(): string | null {
    const control = this.form.controls.attendanceVerificationMode;
    return control.invalid ? 'انتخاب روش اعتبارسنجی حضور و غیاب الزامی است.' : null;
  }

  /** Persian label of the currently selected method (used by the saved summary). */
  selectedAttendanceMethodLabel(): string {
    return getWorkLocationAttendanceMethodLabel(
      this.form.controls.attendanceVerificationMode.value
    );
  }

  /** Whether the selected method needs a QR code (drives QR settings and generation). */
  requiresQrCode(): boolean {
    return workLocationRequiresQrCode(
      this.form.controls.attendanceVerificationMode.value
    );
  }

  qrModeHelp(): string {
    return qrModeDescription(this.qrForm.controls.qrCodeMode.value);
  }

  isQrModeDynamic(): boolean {
    return this.qrForm.controls.qrCodeMode.value === 'Dynamic';
  }

  isQrIntervalInvalid(): boolean {
    const control = this.qrForm.controls.qrRotationIntervalMinutes;
    return control.enabled && control.invalid && (control.touched || control.dirty);
  }

  qrIntervalMessage(): string | null {
    const control = this.qrForm.controls.qrRotationIntervalMinutes;
    if (control.hasError('required')) {
      return 'وارد کردن بازهٔ چرخش کد الزامی است.';
    }
    if (control.hasError('min')) {
      return `بازهٔ چرخش کد نمی‌تواند کمتر از ${QR_ROTATION_MIN_INTERVAL_MINUTES.toLocaleString(
        'fa-IR'
      )} دقیقه باشد.`;
    }
    if (control.hasError('max')) {
      return `بازهٔ چرخش کد نمی‌تواند بیشتر از ${QR_ROTATION_MAX_INTERVAL_MINUTES.toLocaleString(
        'fa-IR'
      )} دقیقه باشد.`;
    }
    return null;
  }

  /** The rotation interval only applies to dynamic codes. */
  private updateQrIntervalState(): void {
    const interval = this.qrForm.controls.qrRotationIntervalMinutes;
    const needsInterval = this.requiresQrCode() && this.isQrModeDynamic();

    if (needsInterval) {
      interval.enable({ emitEvent: false });
    } else {
      interval.disable({ emitEvent: false });
    }
  }

  nameMessage(): string | null {
    return workLocationNameMessage(this.form.controls.name);
  }

  radiusMessage(): string | null {
    return workLocationRadiusMessage(this.form.controls.radiusInMeters);
  }

  /** Backend validation message for a field, if the last submission reported one. */
  fieldError(field: WorkLocationField): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  onSubmit(): void {
    // Guard against double clicks and duplicate records: a submission that is in
    // flight or already succeeded must not post again.
    if (this.isSubmitting() || this.isSubmitted()) {
      return;
    }

    this.errorMessage.set(null);
    this.fieldErrors.set({});

    const location = this.selectedLocation();
    if (!location) {
      this.errorMessage.set('لطفاً ابتدا محل مرکز را روی نقشه انتخاب کنید.');
      this.form.markAllAsTouched();
      return;
    }

    const coordinatesError = coordinateMessage(location.lat, location.lng);
    if (coordinatesError) {
      this.errorMessage.set(coordinatesError);
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();

    // The organization is derived from the authenticated manager's JWT on the
    // backend, so it is deliberately absent from the payload.
    const method = value.attendanceVerificationMode;
    if (!method) {
      this.errorMessage.set('انتخاب روش اعتبارسنجی حضور و غیاب الزامی است.');
      this.form.markAllAsTouched();
      return;
    }

    if (method === 'QR_CODE_AND_GPS' && this.qrForm.invalid) {
      this.qrForm.markAllAsTouched();
      return;
    }

    const request: CreateWorkLocationDto = {
      name: value.name.trim(),
      latitude: location.lat,
      longitude: location.lng,
      allowedRadiusInMeters: Number(value.radiusInMeters),
      isActive: value.isActive,
      attendanceVerificationMode: method,
    };

    // QR settings belong to GPS + QR only. A GPS-only location is created without
    // them, so nothing can turn QR on for it.
    if (method === 'QR_CODE_AND_GPS') {
      const qr = this.qrForm.getRawValue();
      request.qrCodeMode = normalizeQrMode(qr.qrCodeMode);
      request.qrRotationIntervalMinutes =
        request.qrCodeMode === 'Dynamic' ? Number(qr.qrRotationIntervalMinutes) : null;
    }

    this.submitState.set('submitting');

    this.workLocationService
      .createWorkLocation(request)
      .pipe(
        finalize(() => {
          if (this.submitState() === 'submitting') {
            this.submitState.set('idle');
          }
        })
      )
      .subscribe({
        next: (response) => {
          this.submitState.set('success');
          const createdId = response?.id ?? null;
          if (createdId) {
            this.createdWorkLocationId.set(createdId);
          }
          this.notificationService.showSuccess('محل کار با موفقیت ثبت شد.');
          // The saved location is now the source of truth: return to the list.
          // Without an id the summary stays on screen instead of navigating.
          if (createdId) {
            void this.router.navigate(['/center-manager/work-locations']);
          }
        },
        error: (error) => {
          this.submitState.set('error');
          this.fieldErrors.set(resolveWorkLocationFieldErrors(error));
          this.errorMessage.set(resolveWorkLocationSubmitError(error, 'create'));
        },
      });
  }

  /** Clears the saved registration so another work location can be added. */
  startNewRegistration(): void {
    this.submitState.set('idle');
    this.errorMessage.set(null);
    this.fieldErrors.set({});
    this.createdWorkLocationId.set(null);
    this.qrData.set(null);
    this.showQrModal.set(false);
    this.selectedLocation.set(null);

    this.mapComponent?.reset();

    this.form.reset({
      name: '',
      radiusInMeters: WORK_LOCATION_DEFAULT_RADIUS_METERS,
      attendanceVerificationMode: null,
      isActive: true,
    });
    this.form.markAsPristine();
    this.form.markAsUntouched();

    this.qrForm.reset({
      qrCodeMode: 'Static',
      qrRotationIntervalMinutes: QR_ROTATION_DEFAULT_INTERVAL_MINUTES,
    });
    this.qrForm.markAsPristine();
    this.qrForm.markAsUntouched();
    this.updateQrIntervalState();
  }

  onGenerateQrCode(): void {
    const workLocationId = this.createdWorkLocationId();
    if (!workLocationId || this.isGeneratingQr()) {
      return;
    }

    this.isGeneratingQr.set(true);
    this.errorMessage.set(null);

    this.workLocationService
      .generateQrCode(workLocationId)
      .pipe(finalize(() => this.isGeneratingQr.set(false)))
      .subscribe({
        next: (response) => {
          this.qrData.set({
            code: response.token,
            expiresAtUtc: response.expiresAtUtc ?? null,
            qrCodeMode: normalizeQrMode(response.qrCodeMode),
          });
          this.showQrModal.set(true);
        },
        error: (error) => this.errorMessage.set(parseApiError(error).message),
      });
  }
}
