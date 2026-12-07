import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { EmployeeService } from '../../services/employee.service';
import { CreateEmployeeDto } from '../../models/create-employee.dto';
import { UpdateEmployeeDto } from '../../models/update-employee.dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { inlineFormErrors } from '../../../../core/http/api-error.interceptor';
import { parseApiError } from '../../../../core/http/api-error.util';
import { isValidIranianMobile, normalizeMobileNumber, normalizePersianDigits, toPersianDigits } from '../../../../shared/utils/mobile-number.util';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';

export function iranianMobileValidator(control: AbstractControl): ValidationErrors | null {
  if (!control.value) return null;
  const normalized = normalizeMobileNumber(control.value);
  if (isValidIranianMobile(normalized)) {
    return null;
  }
  return { iranianMobile: true };
}

export function nationalCodeValidator(control: AbstractControl): ValidationErrors | null {
  if (!control.value) return null;
  const normalized = normalizeMobileNumber(control.value);
  if (/^\d{10}$/.test(normalized)) {
    return null;
  }
  return { nationalCode: true };
}

export type EmployeeFormControlName =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phoneNumber'
  | 'personnelCode'
  | 'nationalCode'
  | 'birthDate'
  | 'gender'
  | 'hireDate'
  | 'isActive';

export type StringEmployeeFormControlName = Exclude<EmployeeFormControlName, 'isActive'>;

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB, enforced by the API

@Component({
  selector: 'app-employee-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    PageHeaderComponent,
    ToastComponent,
    JalaliDatePickerComponent,
  ],
  templateUrl: './employee-form.component.html',
  styleUrls: ['./employee-form.component.css'],
})
export class EmployeeFormComponent implements OnInit, OnDestroy {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly employeeService = inject(EmployeeService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly basePath = signal<string>('/center-manager/employees');

  readonly isEditMode = signal(false);
  readonly isSubmitting = signal(false);
  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly toastMessage = signal<string | null>(null);
  readonly toastTone = signal<ToastTone>('success');

  // Image upload signals and state
  readonly selectedProfileImage = signal<File | null>(null);
  readonly imagePreviewUrl = signal<string | null>(null);
  readonly removeProfileImage = signal<boolean>(false);
  readonly imageError = signal<string | null>(null);

  private existingImageUrl: string | null = null;
  private employeeId: string | null = null;
  /** `isActive` as loaded, so an untouched form omits the field on PUT. */
  private initialIsActive = true;

  readonly genderOptions = [
    { value: 'Male', label: 'مرد' },
    { value: 'Female', label: 'زن' },
  ];

  readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: ['', [Validators.email]],
    phoneNumber: ['', [Validators.required, iranianMobileValidator]],
    personnelCode: ['', Validators.required],
    nationalCode: ['', [Validators.required, nationalCodeValidator]],
    birthDate: ['', Validators.required],
    gender: [''],
    hireDate: ['', Validators.required],
    isActive: [true],
  });

  ngOnInit(): void {
    if (!this.authService.userDetails()) {
      this.authService.getCurrentUser().subscribe();
    }

    this.employeeId = this.route.snapshot.paramMap.get('id');
    this.isEditMode.set(!!this.employeeId);

    this.setupServerErrorClearing();

    if (this.employeeId) {
      this.loadEmployee(this.employeeId);
    }
  }

  private setupServerErrorClearing(): void {
    const fields: StringEmployeeFormControlName[] = [
      'phoneNumber',
      'nationalCode',
      'personnelCode',
    ];

    fields.forEach((fieldName) => {
      const control = this.form.controls[fieldName];
      control.valueChanges.subscribe(() => {
        if (control.errors?.['server']) {
          const { server, ...remainingErrors } = control.errors;
          const hasRemaining = Object.keys(remainingErrors).length > 0;
          control.setErrors(hasRemaining ? remainingErrors : null);
        }
      });
    });
  }

  /**
   * Attaches a duplicate-field failure to its control and keeps only the
   * cleaned, user-facing message. Technical parameter names never reach the UI.
   */
  private handleDuplicateErrors(err: unknown): void {
    const info = parseApiError(err);

    const fieldMappings: Array<{ keyword: string; controlName: StringEmployeeFormControlName }> = [
      { keyword: 'شماره موبایل', controlName: 'phoneNumber' },
      { keyword: 'کد ملی', controlName: 'nationalCode' },
      { keyword: 'کد پرسنلی', controlName: 'personnelCode' },
    ];

    const fieldKeyAliases: Record<string, StringEmployeeFormControlName> = {
      phonenumber: 'phoneNumber',
      nationalcode: 'nationalCode',
      personnelcode: 'personnelCode',
    };

    let errorMapped = false;
    const applyFieldError = (controlName: StringEmployeeFormControlName, message: string) => {
      const control = this.form.controls[controlName];
      if (!control || !message) {
        return;
      }
      control.setErrors({ ...control.errors, server: message });
      control.markAsTouched();
      errorMapped = true;
    };

    // Backend validation errors are already keyed by their field.
    for (const [rawField, message] of Object.entries(info.fieldErrors)) {
      const controlName = fieldKeyAliases[rawField.replace(/[^a-zA-Z]/g, '').toLowerCase()];
      if (controlName) {
        applyFieldError(controlName, message);
      }
    }

    // Business errors (such as duplicates) only arrive as one sentence.
    if (!errorMapped && info.message) {
      for (const { keyword, controlName } of fieldMappings) {
        if (info.message.includes(keyword)) {
          applyFieldError(controlName, info.message);
        }
      }
    }

    if (!errorMapped) {
      this.errorMessage.set(info.message || 'خطا در ثبت کارمند. لطفاً ورودی‌ها را بررسی کنید.');
    }
  }

  private loadEmployee(id: string): void {
    this.isLoading.set(true);
    this.employeeService.getEmployeeById(id).subscribe({
      next: (employee) => {
        this.form.patchValue({
          firstName: employee.firstName ?? '',
          lastName: employee.lastName ?? '',
          email: employee.email ?? '',
          phoneNumber: employee.phoneNumber ? toPersianDigits(employee.phoneNumber) : '',
          personnelCode: employee.personnelCode ? toPersianDigits(employee.personnelCode) : '',
          nationalCode: employee.nationalCode ? toPersianDigits(employee.nationalCode) : '',
          birthDate: employee.birthDate ? employee.birthDate.substring(0, 10) : '',
          gender: employee.gender ?? '',
          hireDate: employee.hireDate ? employee.hireDate.substring(0, 10) : '',
          isActive: employee.isActive ?? true,
        });

        this.initialIsActive = employee.isActive ?? true;

        if (employee.profileImageUrl) {
          this.existingImageUrl = employee.profileImageUrl;
          this.loadExistingImage(employee.id);
        }

        this.isLoading.set(false);
      },
      error: (err) => {
        const info = parseApiError(err);
        this.isLoading.set(false);

        // A deleted/missing employee cannot be edited: close the screen.
        if (info.status === 404) {
          this.toastTone.set('error');
          this.toastMessage.set('کارمند مورد نظر یافت نشد.');
          setTimeout(() => this.router.navigate([this.basePath()]), 1200);
          return;
        }

        this.errorMessage.set(info.message);
      },
    });
  }

  /** The profile image endpoint requires the Bearer header, so preview via a blob URL. */
  private loadExistingImage(employeeId: string): void {
    this.employeeService.getProfileImage(employeeId).subscribe({
      next: (blob) => {
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          this.revokeImagePreview();
          this.imagePreviewUrl.set(URL.createObjectURL(blob));
        }
      },
      error: () => {
        // A missing image is not a form failure; the placeholder stays.
      },
    });
  }

  private revokeImagePreview(): void {
    const current = this.imagePreviewUrl();
    if (current && current.startsWith('blob:') && typeof URL !== 'undefined') {
      URL.revokeObjectURL(current);
    }
  }

  isControlInvalid(name: EmployeeFormControlName): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  onDigitInput(controlName: 'phoneNumber' | 'personnelCode' | 'nationalCode', event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const rawVal = inputEl.value;
    const formatted = toPersianDigits(rawVal);
    if (rawVal !== formatted) {
      this.form.controls[controlName].setValue(formatted, { emitEvent: false });
    }
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) {
      return;
    }

    const file = input.files[0];
    this.imageError.set(null);

    // Validate type
    const fileType = file.type.toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.includes(fileType)) {
      this.imageError.set('فرمت تصویر باید یکی از موارد JPG، JPEG، PNG یا WEBP باشد.');
      input.value = '';
      return;
    }

    // Validate size
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      this.imageError.set('حجم تصویر نباید بیشتر از ۲ مگابایت باشد.');
      input.value = '';
      return;
    }

    this.selectedProfileImage.set(file);
    this.removeProfileImage.set(false);

    // Create local object URL for preview safely
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        this.imagePreviewUrl.set(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  }

  removeImage(): void {
    this.revokeImagePreview();
    this.selectedProfileImage.set(null);
    this.imagePreviewUrl.set(null);
    this.imageError.set(null);

    if (this.isEditMode() && this.existingImageUrl) {
      this.removeProfileImage.set(true);
    } else {
      this.removeProfileImage.set(false);
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    if (this.imageError()) {
      return;
    }

    // CenterManager requests must not carry organizationId (the org claim wins);
    // a SystemAdmin may scope the write explicitly.
    const organizationId =
      this.authService.getUserRole() === 'SystemAdmin'
        ? this.authService.userDetails()?.organizationId ?? undefined
        : undefined;

    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    const raw = this.form.getRawValue();

    const normalizedPhone = normalizeMobileNumber(raw.phoneNumber);
    const normalizedNationalCode = normalizeMobileNumber(raw.nationalCode);
    const normalizedPersonnelCode = normalizePersianDigits(raw.personnelCode).trim();
    const genderVal = raw.gender ? raw.gender : null;

    if (this.isEditMode() && this.employeeId) {
      const request: UpdateEmployeeDto = {
        organizationId,
        personnelCode: normalizedPersonnelCode,
        nationalCode: normalizedNationalCode,
        birthDate: raw.birthDate,
        gender: genderVal || undefined,
        hireDate: raw.hireDate,
        // Omit unless the user actually toggled it, so a suspended employee
        // is not reactivated by an unrelated edit.
        isActive: raw.isActive === this.initialIsActive ? undefined : raw.isActive,
        profileImage: this.selectedProfileImage(),
        removeProfileImage: this.removeProfileImage(),
      };

      this.employeeService
        .updateEmployee(this.employeeId, request, inlineFormErrors().context)
        .subscribe({
        next: () => {
          this.toastTone.set('success');
          this.toastMessage.set('اطلاعات کارمند با موفقیت بروزرسانی شد.');
          setTimeout(() => {
            this.router.navigate([this.basePath()]);
          }, 1000);
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.handleDuplicateErrors(err);
        },
      });
    } else {
      const request: CreateEmployeeDto = {
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        phoneNumber: normalizedPhone,
        personnelCode: normalizedPersonnelCode,
        nationalCode: normalizedNationalCode,
        birthDate: raw.birthDate,
        hireDate: raw.hireDate,
        gender: genderVal,
        email: raw.email.trim() || null,
        profileImage: this.selectedProfileImage(),
        organizationId,
      };

      this.employeeService
        .createEmployee(request, inlineFormErrors().context)
        .subscribe({
        next: () => {
          this.toastTone.set('success');
          this.toastMessage.set('کارمند جدید با موفقیت ثبت شد.');
          setTimeout(() => {
            this.router.navigate([this.basePath()]);
          }, 1000);
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.handleDuplicateErrors(err);
        },
      });
    }
  }

  cancel(): void {
    this.router.navigate([this.basePath()]);
  }

  ngOnDestroy(): void {
    this.revokeImagePreview();
  }
}
