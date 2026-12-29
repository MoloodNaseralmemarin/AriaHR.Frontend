import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { OrganizationService } from '../../../organizations/services/organization.service';
import { inlineFormErrors } from '../../../../core/http/api-error.interceptor';
import { NotificationService } from '../../../../core/services/notification.service';
import { resolveCreateCenterFieldErrors } from '../../../organizations/utils/organization-form-errors';
import {
  applyServerFieldErrors,
  clearServerError,
  clearServerFieldErrors,
} from '../../../../shared/utils/server-form-errors';
import { UpdateOrganizationDto } from '../../../organizations/models/update-organization.dto';
import {
  ORGANIZATION_TYPE_OPTIONS,
  OrganizationType,
  normalizeOrganizationTypeValue,
} from '../../../organizations/models/organization-type.enum';
import { parseApiError, resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { CustomSelectComponent } from '../../../../shared/components/custom-select/custom-select.component';
import {
  IRAN_LANDLINE_PATTERN,
  MAX_PHONE_DIGITS,
  sanitizePhoneDigits,
} from '../../../../shared/utils/mobile-number.util';

/** First non-empty message of a list, used to pick the toast text. */
function firstMessage(messages: ReadonlyArray<string | undefined>): string | null {
  for (const message of messages) {
    if (message && message.trim().length > 0) {
      return message;
    }
  }

  return null;
}

@Component({
  selector: 'app-system-admin-edit-center',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PersianDigitsPipe,
    PageHeaderComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
    CustomSelectComponent,
  ],
  templateUrl: './system-admin-edit-center.component.html',
  styleUrl: './system-admin-edit-center.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminEditCenterComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly organizationService = inject(OrganizationService);
  private readonly toast = inject(NotificationService);

  readonly centerId = signal<string | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  /** Longest value accepted by the phone control. */
  readonly phoneMaxDigits = MAX_PHONE_DIGITS;

  /** Manager data is read-only on this screen; it is not part of the update request. */
  readonly managerFullName = signal('');
  readonly managerMobile = signal<string | null>(null);

  /** Not shown on this form, but sent back unchanged so the update does not erase it. */
  private nationalIdentifier: string | null = null;

  readonly organizationTypeOptions = ORGANIZATION_TYPE_OPTIONS;

  readonly form = this.fb.group({
    centerName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    centerCode: ['', [Validators.required, Validators.maxLength(50)]],
    centerType: ['', [Validators.required]],
    address: ['', [Validators.maxLength(500)]],
    phone: [
      '',
      [Validators.pattern(IRAN_LANDLINE_PATTERN), Validators.maxLength(MAX_PHONE_DIGITS)],
    ],
  });

  ngOnInit(): void {
    // A server error belongs to the previous submission; it disappears as soon
    // as the user edits that field.
    for (const control of Object.values(this.form.controls)) {
      control.valueChanges.subscribe(() => clearServerError(control));
    }

    const centerId = this.route.snapshot.paramMap.get('id');
    if (!centerId) {
      this.loading.set(false);
      this.loadError.set('شناسه مرکز معتبر نیست.');
      return;
    }

    this.centerId.set(centerId);
    this.loadCenter(centerId);
  }

  loadCenter(centerId: string): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.organizationService
      .getOrganization(centerId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (organization) => {
          this.nationalIdentifier = organization.nationalIdentifier ?? null;
          this.managerFullName.set(
            [organization.managerFirstName, organization.managerLastName]
              .map((part) => part?.trim())
              .filter(Boolean)
              .join(' ')
          );
          this.managerMobile.set(organization.managerMobile ?? null);

          // The API may return the type as a numeric enum, a numeric string or
          // an enum name (for example "Clinic"). Normalize it to the option
          // value so the current center type is always shown when editing.
          const type = organization.organizationType ?? organization.type;

          this.form.patchValue({
            centerName: organization.name ?? '',
            centerCode: organization.code ?? '',
            centerType: normalizeOrganizationTypeValue(type),
            address: organization.address ?? '',
            phone: organization.phone ?? '',
          });

          this.form.markAsPristine();
        },
        error: (error) => {
          this.loadError.set(parseApiError(error).message);
        },
      });
  }

  isControlInvalid(name: string): boolean {
    const control = this.form.get(name);
    if (!control) return false;
    return control.invalid && (control.touched || control.dirty);
  }

  getControlError(name: string): string | null {
    const control = this.form.get(name);
    if (!control || !control.errors || !(control.touched || control.dirty)) {
      return null;
    }

    // A rejected value arrives as a toast; the control only stays highlighted.
    if (control.errors['serverError']) {
      return null;
    }

    if (control.errors['required']) {
      switch (name) {
        case 'centerName':
          return 'نام مرکز الزامی است.';
        case 'centerCode':
          return 'کد مرکز الزامی است.';
        case 'centerType':
          return 'انتخاب نوع مرکز الزامی است.';
        default:
          return 'این فیلد الزامی است.';
      }
    }

    if (control.errors['minlength']) {
      const minLength = control.errors['minlength'].requiredLength;
      return `حداقل ${minLength} کاراکتر وارد کنید.`;
    }

    if (control.errors['maxlength']) {
      const maxLength = control.errors['maxlength'].requiredLength;
      return `حداکثر ${maxLength} کاراکتر مجاز است.`;
    }

    if (control.errors['pattern'] && name === 'phone') {
      return 'شماره تماس مرکز باید ۱۱ رقم و با ۰ شروع شود.';
    }

    return null;
  }

  /**
   * Keeps the phone control to digits only.
   *
   * Persian and Arabic-Indic digits become ASCII digits, symbols and letters are
   * dropped, and typing or pasting stops at 11 digits.
   */
  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (!input) {
      return;
    }

    const sanitized = sanitizePhoneDigits(input.value, MAX_PHONE_DIGITS);
    if (input.value !== sanitized) {
      input.value = sanitized;
    }

    const control = this.form.controls.phone;
    if (control.value !== sanitized) {
      control.setValue(sanitized, { emitEvent: false });
    }

    // The value was set without emitting, so drop a previous server error here.
    clearServerError(control);
    control.updateValueAndValidity({ emitEvent: false });
  }

  onSubmit(): void {
    if (this.saving() || this.loading()) {
      return;
    }

    const centerId = this.centerId();
    if (!centerId) {
      return;
    }

    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    this.saving.set(true);
    clearServerFieldErrors(this.form);

    const formValues = this.form.getRawValue();
    const numericType = Number(formValues.centerType);
    const typeValue: OrganizationType =
      numericType in OrganizationType ? (numericType as OrganizationType) : OrganizationType.Clinic;

    const normalizeString = (val: string | null | undefined): string | null => {
      if (!val) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const requestDto: UpdateOrganizationDto = {
      name: formValues.centerName.trim(),
      code: formValues.centerCode.trim(),
      type: typeValue,
      nationalIdentifier: this.nationalIdentifier,
      phone: normalizeString(formValues.phone),
      address: normalizeString(formValues.address),
    };

    this.organizationService
      .updateOrganization(centerId, requestDto, inlineFormErrors().context)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.showSuccess('اطلاعات مرکز با موفقیت به‌روزرسانی شد.');
          this.router.navigate(['/system-admin/centers', centerId]);
        },
        error: (err) => {
          const { errors, general } = resolveCreateCenterFieldErrors(err);
          const unmatched = applyServerFieldErrors(this.form, errors);

          // One toast carries the real backend sentence. The affected controls
          // stay highlighted, so the message is not repeated under each field.
          this.toast.showError(
            firstMessage(Object.values(errors)) ??
              general ??
              unmatched[0] ??
              resolveApiErrorMessage(err)
          );
        },
      });
  }
}
