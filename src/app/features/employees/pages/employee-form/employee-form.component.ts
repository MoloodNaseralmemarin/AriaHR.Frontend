import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { EmployeeService } from '../../services/employee.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';
import { CreateEmployeeDto } from '../../models/create-employee.dto';
import { UpdateEmployeeDto } from '../../models/update-employee.dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { inlineFormErrors } from '../../../../core/http/api-error.interceptor';
import { parseApiError } from '../../../../core/http/api-error.util';
import {
  isValidIranianMobile,
  normalizeMobileNumber,
  normalizePersianDigits,
  toPersianDigits,
} from '../../../../shared/utils/mobile-number.util';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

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

/**
 * Identity fields are owned by the user account. The update endpoint does not
 * accept them, so they are read-only when editing and only sent on create.
 */
const IDENTITY_CONTROLS: ReadonlyArray<StringEmployeeFormControlName> = [
  'firstName',
  'lastName',
  'phoneNumber',
  'email',
];

@Component({
  selector: 'app-employee-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    PageHeaderComponent,
    SkeletonLoaderComponent,
    EmptyStateComponent,
    JalaliDatePickerComponent,
    PersianDigitsPipe,
  ],
  templateUrl: './employee-form.component.html',
  styleUrl: './employee-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeFormComponent implements OnInit, OnDestroy {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly employeeService = inject(EmployeeService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(NotificationService);

  readonly basePath = signal<string>('/center-manager/employees');

  readonly isEditMode = signal(false);
  readonly isSubmitting = signal(false);
  readonly isLoading = signal(false);
  /** Load failure of the employee being edited (the form is not shown). */
  readonly loadError = signal<string | null>(null);
  /** General submit failure shown above the form. */
  readonly errorMessage = signal<string | null>(null);
  /** Values returned by the details endpoint, shown read-only in edit mode. */
  readonly loadedEmployee = signal<EmployeeResponseDto | null>(null);

  // Image upload signals and state
  readonly selectedProfileImage = signal<File | null>(null);
  readonly imagePreviewUrl = signal<string | null>(null);
  readonly removeProfileImage = signal<boolean>(false);
  readonly imageError = signal<string | null>(null);

  private existingImageUrl: string | null = null;
  private employeeId: string | null = null;
  /** `isActive` as loaded, so an untouched form omits the field on PUT. */
  private initialIsActive = true;
  /** Gender as loaded, so clearing a previously set value is sent explicitly. */
  private initialGender = '';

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
    const controls: AbstractControl[] = Object.values(this.form.controls);
    for (const control of controls) {
      control.valueChanges.subscribe(() => this.clearServerError(control));
    }
  }

  private clearServerError(control: AbstractControl): void {
    if (!control.errors?.['server']) {
      return;
    }
    const { server: _server, ...remainingErrors } = control.errors;
    control.setErrors(Object.keys(remainingErrors).length > 0 ? remainingErrors : null);
  }

  /** Checks whether a control is visible and editable in the current mode. */
  private isControlVisible(name: EmployeeFormControlName): boolean {
    if (!this.isEditMode()) {
      return true;
    }
    return !(IDENTITY_CONTROLS as ReadonlyArray<string>).includes(name);
  }

  /**
   * Attaches a backend validation failure to its control and keeps only the
   * cleaned, user-facing message. Technical parameter names never reach the UI.
   */
  private handleServerErrors(err: unknown): void {
    const info = parseApiError(err);

    const fieldKeyAliases: Record<string, EmployeeFormControlName> = {
      firstname: 'firstName',
      lastname: 'lastName',
      email: 'email',
      phonenumber: 'phoneNumber',
      mobile: 'phoneNumber',
      personnelcode: 'personnelCode',
      nationalcode: 'nationalCode',
      birthdate: 'birthDate',
      gender: 'gender',
      hiredate: 'hireDate',
      isactive: 'isActive',
    };

    const genericMessages: string[] = [];
    let errorMapped = false;

    const applyFieldError = (controlName: EmployeeFormControlName, message: string) => {
      if (!message || !this.isControlVisible(controlName)) {
        return false;
      }
      const control = this.form.controls[controlName];
      if (!control) {
        return false;
      }
      control.setErrors({ ...control.errors, server: message });
      control.markAsTouched();
      errorMapped = true;
      return true;
    };

    // Backend validation errors are already keyed by their field.
    for (const [rawField, message] of Object.entries(info.fieldErrors)) {
      const key = rawField.split('.').pop()?.replace(/[^a-zA-Z]/g, '').toLowerCase() ?? '';
      const controlName = fieldKeyAliases[key];
      if (controlName) {
        if (!applyFieldError(controlName, message) && !this.isControlVisible(controlName)) {
          genericMessages.push(message);
        }
      } else if (message) {
        genericMessages.push(message);
      }
    }

    // Business errors (such as duplicates) only arrive as one sentence.
    if (!errorMapped && info.message) {
      const keywordMappings: Array<{ keyword: string; controlName: StringEmployeeFormControlName }> = [
        { keyword: 'شماره موبایل', controlName: 'phoneNumber' },
        { keyword: 'ایمیل', controlName: 'email' },
        { keyword: 'کد ملی', controlName: 'nationalCode' },
        { keyword: 'کد پرسنلی', controlName: 'personnelCode' },
      ];
      for (const { keyword, controlName } of keywordMappings) {
        if (info.message.includes(keyword)) {
          applyFieldError(controlName, info.message);
        }
      }
    }

    if (!errorMapped) {
      this.errorMessage.set(
        genericMessages[0] || info.message || 'خطا در ثبت کارمند. لطفاً ورودی‌ها را بررسی کنید.'
      );
    } else if (genericMessages.length > 0) {
      this.errorMessage.set(genericMessages[0]);
    }
  }

  private loadEmployee(id: string): void {
    this.isLoading.set(true);
    this.loadError.set(null);

    this.employeeService.getEmployeeById(id).subscribe({
      next: (employee) => {
        this.loadedEmployee.set(employee);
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

        // Identity fields are not part of the update request: keep them out of
        // validation so a missing value can never block saving the edit form.
        for (const controlName of IDENTITY_CONTROLS) {
          this.form.controls[controlName].disable({ emitEvent: false });
        }

        this.initialIsActive = employee.isActive ?? true;
        this.initialGender = employee.gender ?? '';

        if (employee.profileImageUrl) {
          this.existingImageUrl = employee.profileImageUrl;
          this.loadExistingImage(employee.id);
        } else {
          this.existingImageUrl = null;
          this.removeProfileImage.set(false);
        }

        this.isLoading.set(false);
      },
      error: (err) => {
        const info = parseApiError(err);
        this.isLoading.set(false);

        // A deleted/missing employee cannot be edited: close the screen.
        if (info.status === 404) {
          this.toast.showError('کارمند مورد نظر یافت نشد.');
          this.router.navigate([this.basePath()]);
          return;
        }

        this.loadError.set(info.message);
      },
    });
  }

  retryLoad(): void {
    if (this.employeeId) {
      this.loadEmployee(this.employeeId);
    }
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

  /** Persian validation message for a control, including backend server errors. */
  getControlError(name: StringEmployeeFormControlName): string | null {
    const control = this.form.controls[name];
    if (!control.errors || !(control.touched || control.dirty)) {
      return null;
    }

    if (control.errors['server']) {
      return String(control.errors['server']);
    }

    if (control.errors['required']) {
      switch (name) {
        case 'firstName':
          return 'نام الزامی است.';
        case 'lastName':
          return 'نام خانوادگی الزامی است.';
        case 'phoneNumber':
          return 'شماره موبایل الزامی است.';
        case 'personnelCode':
          return 'کد پرسنلی الزامی است.';
        case 'nationalCode':
          return 'کد ملی الزامی است.';
        case 'birthDate':
          return 'تاریخ تولد معتبر الزامی است (مثال: ۱۵-۰۲-۱۴۰۵).';
        case 'hireDate':
          return 'تاریخ استخدام معتبر الزامی است (مثال: ۱۵-۰۲-۱۴۰۵).';
        default:
          return 'این فیلد الزامی است.';
      }
    }

    if (control.errors['email']) {
      return 'ایمیل وارد شده معتبر نیست.';
    }

    if (control.errors['iranianMobile'] || control.errors['nationalCode']) {
      return name === 'nationalCode'
        ? 'کد ملی معتبر ۱۰ رقمی وارد کنید.'
        : 'شماره موبایل معتبر ۱۱ رقمی (شروع با ۰۹) وارد کنید.';
    }

    if (control.errors['invalidJalaliDate']) {
      return name === 'hireDate'
        ? 'تاریخ استخدام معتبر الزامی است (مثال: ۱۵-۰۲-۱۴۰۵).'
        : 'تاریخ تولد معتبر الزامی است (مثال: ۱۵-۰۲-۱۴۰۵).';
    }

    return null;
  }

  onDigitInput(controlName: 'phoneNumber' | 'personnelCode' | 'nationalCode', event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const rawVal = inputEl.value;
    const formatted = toPersianDigits(rawVal);
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }
    if (rawVal !== formatted) {
      this.form.controls[controlName].setValue(formatted, { emitEvent: false });
      this.clearServerError(this.form.controls[controlName]);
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
        this.revokeImagePreview();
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
    if (this.isSubmitting()) {
      return;
    }

    this.form.markAllAsTouched();

    if (this.form.invalid) {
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

    if (this.isEditMode() && this.employeeId) {
      const genderValue = raw.gender ? raw.gender : this.initialGender ? '' : undefined;
      const request: UpdateEmployeeDto = {
        organizationId,
        personnelCode: normalizedPersonnelCode,
        nationalCode: normalizedNationalCode,
        birthDate: raw.birthDate,
        gender: genderValue,
        hireDate: raw.hireDate,
        // Omit unless the user actually toggled it, so a suspended employee
        // is not reactivated by an unrelated edit.
        isActive: raw.isActive === this.initialIsActive ? undefined : raw.isActive,
        profileImage: this.selectedProfileImage(),
        removeProfileImage: this.removeProfileImage(),
      };

      this.employeeService
        .updateEmployee(this.employeeId, request, inlineFormErrors().context)
        .pipe(finalize(() => this.isSubmitting.set(false)))
        .subscribe({
          next: () => {
            this.toast.showSuccess('اطلاعات کارمند با موفقیت به‌روزرسانی شد.');
            this.router.navigate([this.basePath(), this.employeeId]);
          },
          error: (err) => {
            this.handleServerErrors(err);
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
        gender: raw.gender ? raw.gender : null,
        email: raw.email.trim() || null,
        profileImage: this.selectedProfileImage(),
        organizationId,
      };

      this.employeeService
        .createEmployee(request, inlineFormErrors().context)
        .pipe(finalize(() => this.isSubmitting.set(false)))
        .subscribe({
          next: () => {
            this.toast.showSuccess('کارمند جدید با موفقیت ثبت شد.');
            this.router.navigate([this.basePath()]);
          },
          error: (err) => {
            this.handleServerErrors(err);
          },
        });
    }
  }

  getEmployeeName(emp: EmployeeResponseDto): string {
    const name = `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim();
    return name || 'ثبت نشده';
  }

  get backLink(): string[] {
    return this.isEditMode() && this.employeeId
      ? [this.basePath(), this.employeeId]
      : [this.basePath()];
  }

  cancel(): void {
    this.router.navigate(this.backLink);
  }

  ngOnDestroy(): void {
    this.revokeImagePreview();
  }
}
