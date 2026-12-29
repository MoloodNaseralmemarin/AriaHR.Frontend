import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { OrganizationService } from '../../../organizations/services/organization.service';
import { inlineFormErrors } from '../../../../core/http/api-error.interceptor';
import { NotificationService } from '../../../../core/services/notification.service';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { resolveCreateCenterFieldErrors } from '../../../organizations/utils/organization-form-errors';
import {
  applyServerFieldErrors,
  clearServerError,
  clearServerFieldErrors,
} from '../../../../shared/utils/server-form-errors';
import { CreateOrganizationDto } from '../../../organizations/models/create-organization.dto';
import {
  ORGANIZATION_TYPE_OPTIONS,
  OrganizationType,
} from '../../../organizations/models/organization-type.enum';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { CustomSelectComponent } from '../../../../shared/components/custom-select/custom-select.component';
import {
  IRAN_LANDLINE_PATTERN,
  IRAN_MOBILE_PATTERN,
  MAX_PHONE_DIGITS,
  sanitizePhoneDigits,
} from '../../../../shared/utils/mobile-number.util';

/** Longest value accepted by the two phone controls. */
const PHONE_MAX_DIGITS = MAX_PHONE_DIGITS;

/**
 * Email is optional: empty, null or whitespace-only values are valid.
 * Any other value must be a valid email address.
 */
function optionalEmailValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  return Validators.email(control);
}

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
  selector: 'app-system-admin-create-center',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PersianDigitsPipe,
    PageHeaderComponent,
    CustomSelectComponent,
  ],
  templateUrl: './system-admin-create-center.component.html',
  styleUrl: './system-admin-create-center.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemAdminCreateCenterComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly organizationService = inject(OrganizationService);
  private readonly router = inject(Router);
  private readonly toast = inject(NotificationService);

  readonly step = signal<1 | 2>(1);
  readonly saving = signal(false);
  /** Longest value accepted by the two phone controls. */
  readonly phoneMaxDigits = PHONE_MAX_DIGITS;

  readonly organizationTypeOptions = ORGANIZATION_TYPE_OPTIONS;

  readonly form = this.fb.group({
    centerName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    centerCode: ['', [Validators.required, Validators.maxLength(50)]],
    centerType: ['', [Validators.required]],
    address: ['', [Validators.maxLength(500)]],
    phone: ['', [Validators.pattern(IRAN_LANDLINE_PATTERN), Validators.maxLength(PHONE_MAX_DIGITS)]],
    managerFirstName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    managerLastName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    managerMobile: [
      '',
      [
        Validators.required,
        Validators.pattern(IRAN_MOBILE_PATTERN),
        Validators.maxLength(PHONE_MAX_DIGITS),
      ],
    ],
    managerEmail: ['', [optionalEmailValidator]],
  });

  private step1ControlNames = [
    'centerName',
    'centerCode',
    'centerType',
    'address',
    'phone',
  ];
  private step2ControlNames = ['managerFirstName', 'managerLastName', 'managerMobile', 'managerEmail'];

  ngOnInit(): void {
    // A server error belongs to the previous submission; it disappears as soon
    // as the user edits that field.
    for (const control of Object.values(this.form.controls)) {
      control.valueChanges.subscribe(() => clearServerError(control));
    }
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

    // Show the backend sentence under the field too, so the reason stays
    // visible even if the toast is missed or hidden.
    if (control.errors['serverError']) {
      return String(control.errors['serverError']);
    }

    if (control.errors['required']) {
      switch (name) {
        case 'centerName':
          return 'نام مرکز الزامی است.';
        case 'centerCode':
          return 'کد مرکز الزامی است.';
        case 'centerType':
          return 'انتخاب نوع مرکز الزامی است.';
        case 'managerFirstName':
          return 'نام مدیر الزامی است.';
        case 'managerLastName':
          return 'نام خانوادگی مدیر الزامی است.';
        case 'managerMobile':
          return 'شماره موبایل مدیر الزامی است.';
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

    if (control.errors['pattern']) {
      if (name === 'phone') {
        return 'شماره تماس مرکز باید ۱۱ رقم و با ۰ شروع شود.';
      }
      if (name === 'managerMobile') {
        return 'شماره موبایل باید ۱۱ رقم بوده و با ۰۹ شروع شود.';
      }
    }

    if (control.errors['email']) {
      return 'فرمت ایمیل وارد شده معتبر نیست.';
    }

    return null;
  }

  /**
   * Keeps a phone control to digits only.
   *
   * Persian and Arabic-Indic digits become ASCII digits, symbols and letters are
   * dropped, and typing or pasting stops at 11 digits.
   */
  onPhoneInput(controlName: 'phone' | 'managerMobile', event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (!input) {
      return;
    }

    const sanitized = sanitizePhoneDigits(input.value, PHONE_MAX_DIGITS);
    if (input.value !== sanitized) {
      input.value = sanitized;
    }

    const control = this.form.get(controlName);
    if (!control) {
      return;
    }

    if (control.value !== sanitized) {
      control.setValue(sanitized, { emitEvent: false });
    }

    // The value was set without emitting, so drop a previous server error here.
    clearServerError(control);
    control.updateValueAndValidity({ emitEvent: false });
  }

  nextStep(): void {
    let step1Valid = true;
    for (const controlName of this.step1ControlNames) {
      const control = this.form.get(controlName);
      if (control) {
        control.markAsTouched();
        if (control.invalid) {
          step1Valid = false;
        }
      }
    }

    if (step1Valid) {
      this.step.set(2);
    }
  }

  prevStep(): void {
    if (this.saving()) {
      return;
    }
    this.step.set(1);
  }

  onSubmit(): void {
    if (this.step() === 1) {
      this.nextStep();
      return;
    }

    // Mark step 2 controls as touched
    for (const controlName of this.step2ControlNames) {
      this.form.get(controlName)?.markAsTouched();
    }

    if (this.form.invalid) {
      return;
    }

    if (this.saving()) {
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

    const requestDto: CreateOrganizationDto = {
      name: formValues.centerName.trim(),
      code: formValues.centerCode.trim(),
      type: typeValue,
      nationalIdentifier: null,
      phone: normalizeString(formValues.phone),
      address: normalizeString(formValues.address),
      managerFirstName: formValues.managerFirstName.trim(),
      managerLastName: formValues.managerLastName.trim(),
      managerMobile: formValues.managerMobile.trim(),
      managerEmail: normalizeString(formValues.managerEmail),
      isActive: true,
    };

    this.organizationService
      .createOrganization(
        requestDto,
        // This form renders validation errors under the affected fields.
        inlineFormErrors().context
      )
      .pipe(
        finalize(() => {
          this.saving.set(false);
        })
      )
      .subscribe({
        next: () => {
          this.toast.showSuccess('مرکز جدید با موفقیت ثبت شد.');
          this.router.navigate(['/system-admin/centers']);
        },
        error: (err) => {
          const { errors, general } = resolveCreateCenterFieldErrors(err);
          const unmatched = applyServerFieldErrors(this.form, errors);

          // The API validates the complete DTO, including fields from Step 1.
          // If the server rejects one of those fields after Step 2 was submitted,
          // return to Step 1 so its field-level message is actually visible.
          const hasStep1FieldError = this.step1ControlNames.some((name) => !!errors[name as keyof typeof errors]);
          if (hasStep1FieldError) {
            this.step.set(1);
            for (const controlName of this.step1ControlNames) {
              if (errors[controlName as keyof typeof errors]) {
                this.form.get(controlName)?.markAsTouched();
              }
            }
          }

          for (const controlName of this.step2ControlNames) {
            if (errors[controlName as keyof typeof errors]) {
              this.form.get(controlName)?.markAsTouched();
            }
          }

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
