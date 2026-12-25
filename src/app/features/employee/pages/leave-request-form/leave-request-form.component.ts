import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';
import { TimeInputComponent } from '../../../../shared/components/time-input/time-input.component';
import { CustomSelectComponent, SelectOption } from '../../../../shared/components/custom-select/custom-select.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { LeaveRequestService } from '../../services/leave-request.service';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { LeaveCategoryService } from '../../../leave-categories/services/leave-category.service';
import { LeaveCategoryDto } from '../../../leave-categories/models/leave-category.dto';
import { CreateLeaveRequestApiDto, LeaveRequestDto, LeaveType } from '../../models/leave-request.model';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { findLeaveConflict } from '../../utils/leave-conflict.validator';
import { normalizeTimeValue } from '../../../../shared/utils/time-input.util';

@Component({
  selector: 'app-leave-request-form',
  standalone: true,
  imports: [
    PageHeaderComponent,
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    JalaliDatePickerComponent,
    TimeInputComponent,
    CustomSelectComponent,
    ToastComponent,
    PersianDigitsPipe,
  ],
  templateUrl: './leave-request-form.component.html',
  styleUrls: ['./leave-request-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaveRequestFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly leaveRequestService = inject(LeaveRequestService);
  private readonly leaveCategoryService = inject(LeaveCategoryService);
  private readonly persianDateService = inject(PersianDateService);

  readonly selectedLeaveType = signal<LeaveType>('daily');
  readonly isSubmitting = signal<boolean>(false);
  readonly formError = signal<string | null>(null);

  // Leave Categories state
  readonly categories = signal<LeaveCategoryDto[]>([]);
  readonly isLoadingCategories = signal<boolean>(false);
  readonly categoriesError = signal<string | null>(null);

  // Existing Leave Requests state for conflict validation
  readonly existingRequests = signal<LeaveRequestDto[]>([]);
  readonly isLoadingExistingRequests = signal<boolean>(false);
  readonly existingRequestsError = signal<string | null>(null);

  // Conflict validation state
  readonly conflictError = signal<string | null>(null);

  // Computed options for app-custom-select
  readonly categoryOptions = computed<SelectOption[]>(() => {
    return this.categories().map((c) => ({
      value: c.id,
      label: `${c.name} ${c.isPaid ? '(با حقوق)' : '(بدون حقوق)'}`,
    }));
  });

  // Toast state
  readonly showToast = signal<boolean>(false);
  readonly toastMessage = signal<string>('');
  readonly toastTone = signal<ToastTone>('success');

  readonly form: FormGroup = this.fb.group({
    leaveType: ['daily', [Validators.required]],
    leaveCategoryId: ['', [Validators.required]],
    startDate: ['', [Validators.required]],
    endDate: [''],
    date: [''],
    startTime: [''],
    endTime: [''],
    reason: ['', [Validators.maxLength(500)]],
  });

  readonly reasonLength = signal<number>(0);

  // Computed Duration calculation
  readonly computedDuration = computed(() => {
    const type = this.selectedLeaveType();
    if (type === 'daily') {
      const start = this.form.get('startDate')?.value;
      const end = this.form.get('endDate')?.value || start;
      if (!start) return '';

      const gregStart = this.toGregorian(start);
      const gregEnd = this.toGregorian(end);
      const dStart = new Date(gregStart);
      const dEnd = new Date(gregEnd);
      if (isNaN(dStart.getTime()) || isNaN(dEnd.getTime())) return '';

      const diffTime = dEnd.getTime() - dStart.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;

      if (diffDays <= 0) return '';
      return `${diffDays} روز`;
    } else {
      const startTime = this.form.get('startTime')?.value;
      const endTime = this.form.get('endTime')?.value;
      if (!startTime || !endTime) return '';

      const [sHours, sMins] = startTime.split(':').map(Number);
      const [eHours, eMins] = endTime.split(':').map(Number);

      if (isNaN(sHours) || isNaN(sMins) || isNaN(eHours) || isNaN(eMins)) return '';

      const startTotalMinutes = sHours * 60 + sMins;
      const endTotalMinutes = eHours * 60 + eMins;

      const diffMinutes = endTotalMinutes - startTotalMinutes;
      if (diffMinutes <= 0) return '';

      const hours = Math.floor(diffMinutes / 60);
      const minutes = diffMinutes % 60;

      if (hours > 0 && minutes > 0) {
        return `${hours} ساعت و ${minutes} دقیقه`;
      } else if (hours > 0) {
        return `${hours} ساعت`;
      } else {
        return `${minutes} دقیقه`;
      }
    }
  });

  // Summary display signals
  readonly formattedSummaryDate = computed(() => {
    const type = this.selectedLeaveType();
    if (type === 'hourly') {
      const dateVal = this.form.get('date')?.value;
      return dateVal ? this.persianDateService.toJalaliString(dateVal) : '---';
    } else {
      const startVal = this.form.get('startDate')?.value;
      return startVal ? this.persianDateService.toJalaliString(startVal) : '---';
    }
  });

  readonly formattedSummaryEndDate = computed(() => {
    const startVal = this.form.get('startDate')?.value;
    const endVal = this.form.get('endDate')?.value || startVal;
    return endVal ? this.persianDateService.toJalaliString(endVal) : '---';
  });

  constructor() {
    // Listen to form value changes for character count, clearing server errors, and live conflict revalidation
    this.form.valueChanges.subscribe((val) => {
      this.reasonLength.set((val.reason || '').length);
      this.revalidateConflicts();
    });

    Object.keys(this.form.controls).forEach((ctrlName) => {
      this.form.get(ctrlName)?.valueChanges.subscribe(() => {
        const control = this.form.get(ctrlName);
        if (control?.hasError('serverError')) {
          const errors = { ...control.errors };
          delete errors['serverError'];
          control.setErrors(Object.keys(errors).length ? errors : null);
        }
      });
    });
  }

  ngOnInit(): void {
    this.loadCategories();
    this.loadExistingRequests();
  }

  loadCategories(): void {
    this.isLoadingCategories.set(true);
    this.categoriesError.set(null);

    this.leaveCategoryService.getAll().subscribe({
      next: (list) => {
        const activeCategories = (list || []).filter((c) => c && c.isActive === true);
        this.categories.set(activeCategories);
        this.isLoadingCategories.set(false);
      },
      error: (err) => {
        this.isLoadingCategories.set(false);
        if (err?.status === 403) {
          this.categoriesError.set('شما دسترسی لازم برای دریافت دسته‌بندی‌های مرخصی را ندارید.');
        } else {
          this.categoriesError.set('خطا در دریافت لیست دسته‌بندی‌های مرخصی.');
        }
      },
    });
  }

  loadExistingRequests(): void {
    this.isLoadingExistingRequests.set(true);
    this.existingRequestsError.set(null);

    this.leaveRequestService.getLeaveRequests().subscribe({
      next: (requests) => {
        this.existingRequests.set(requests || []);
        this.isLoadingExistingRequests.set(false);
        this.revalidateConflicts();
      },
      error: () => {
        this.isLoadingExistingRequests.set(false);
        this.existingRequestsError.set('خطا در دریافت لیست درخواست‌های قبلی. برای اطمینان از عدم تداخل، دریافت اطلاعات الزامی است.');
      },
    });
  }

  /**
   * Performs client-side revalidation against existing leave requests.
   */
  revalidateConflicts(): void {
    // If requests are loading or failed to load, don't perform conflict check here
    if (this.isLoadingExistingRequests() || this.existingRequestsError()) {
      return;
    }

    const type = this.selectedLeaveType();
    const formVal = this.form.value;

    let candidateStart: string | null = null;
    let candidateEnd: string | null = null;
    let candidateDate: string | null = null;
    let candidateStartTime: string | null = null;
    let candidateEndTime: string | null = null;

    if (type === 'daily') {
      if (!formVal.startDate) {
        this.conflictError.set(null);
        return;
      }
      candidateStart = this.toGregorian(formVal.startDate);
      candidateEnd = this.toGregorian(formVal.endDate || formVal.startDate);
    } else {
      if (!formVal.date || !formVal.startTime || !formVal.endTime) {
        this.conflictError.set(null);
        return;
      }
      candidateDate = this.toGregorian(formVal.date);
      candidateStartTime = formVal.startTime;
      candidateEndTime = formVal.endTime;
    }

    const conflictResult = findLeaveConflict(
      {
        leaveType: type,
        startDate: candidateStart,
        endDate: candidateEnd,
        date: candidateDate,
        startTime: candidateStartTime,
        endTime: candidateEndTime,
      },
      this.existingRequests(),
      undefined,
      this.persianDateService
    );

    if (conflictResult.hasConflict) {
      this.conflictError.set(conflictResult.conflictMessage || 'برای تاریخ انتخاب‌شده، درخواست مرخصی دیگری ثبت شده است.');
    } else {
      this.conflictError.set(null);
    }
  }

  setLeaveType(type: LeaveType) {
    this.selectedLeaveType.set(type);
    this.formError.set(null);

    if (type === 'daily') {
      this.form.get('startDate')?.setValidators([Validators.required]);
      this.form.get('endDate')?.clearValidators();
      this.form.get('date')?.clearValidators();
      this.form.get('startTime')?.clearValidators();
      this.form.get('endTime')?.clearValidators();

      this.form.patchValue({
        leaveType: 'daily',
        date: '',
        startTime: '',
        endTime: '',
      });
    } else {
      this.form.get('startDate')?.clearValidators();
      this.form.get('endDate')?.clearValidators();
      this.form.get('date')?.setValidators([Validators.required]);
      this.form.get('startTime')?.setValidators([Validators.required]);
      this.form.get('endTime')?.setValidators([Validators.required]);

      this.form.patchValue({
        leaveType: 'hourly',
        startDate: '',
        endDate: '',
      });
    }

    ['startDate', 'endDate', 'date', 'startTime', 'endTime'].forEach((ctrlName) => {
      const ctrl = this.form.get(ctrlName);
      if (ctrl) {
        ctrl.setErrors(null);
        ctrl.updateValueAndValidity({ emitEvent: false });
      }
    });

    this.revalidateConflicts();
  }

  onSubmit() {
    if (this.isSubmitting()) {
      return;
    }

    // Block submission if existing requests failed to load
    if (this.existingRequestsError()) {
      this.formError.set('به علت عدم دریافت لیست درخواست‌های قبلی، ثبت درخواست امکان‌پذیر نیست. لطفاً مجدداً تلاش کنید.');
      return;
    }

    // Block submission if currently loading existing requests
    if (this.isLoadingExistingRequests()) {
      this.formError.set('لطفاً تا تکمیل بررسی درخواست‌های قبلی منتظر بمانید.');
      return;
    }

    // Force conflict revalidation before submit
    this.revalidateConflicts();

    if (this.conflictError()) {
      this.formError.set(this.conflictError());
      this.triggerToast(this.conflictError()!, 'error');
      return;
    }

    this.formError.set(null);
    const type = this.selectedLeaveType();

    if (!this.form.get('leaveCategoryId')?.value) {
      this.formError.set('لطفاً دسته مرخصی را انتخاب کنید.');
      return;
    }

    if (type === 'daily') {
      const startDate = this.form.get('startDate')?.value;
      const endDate = this.form.get('endDate')?.value || startDate;

      if (!startDate) {
        this.formError.set('لطفاً تاریخ شروع مرخصی را وارد کنید.');
        return;
      }

      const gregStart = this.toGregorian(startDate);
      const gregEnd = this.toGregorian(endDate);

      const startError = this.validateLeaveDate(gregStart, 'تاریخ شروع');
      if (startError) {
        this.formError.set(startError);
        return;
      }

      const endError = this.validateLeaveDate(gregEnd, 'تاریخ پایان');
      if (endError) {
        this.formError.set(endError);
        return;
      }

      if (gregEnd < gregStart) {
        this.formError.set('تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.');
        return;
      }
    } else {
      const date = this.form.get('date')?.value;
      const startTime = this.form.get('startTime')?.value;
      const endTime = this.form.get('endTime')?.value;

      if (!date || !startTime || !endTime) {
        this.formError.set('لطفاً تاریخ، ساعت شروع و ساعت پایان را وارد کنید.');
        return;
      }

      const gregDate = this.toGregorian(date);
      const dateError = this.validateLeaveDate(gregDate, 'تاریخ');
      if (dateError) {
        this.formError.set(dateError);
        return;
      }

      const normStart = normalizeTimeValue(startTime);
      const normEnd = normalizeTimeValue(endTime);
      if (!normStart || !normEnd) {
        this.formError.set('ساعت وارد شده معتبر نیست. ساعت باید بین ۰۰ تا ۲۳ و دقیقه بین ۰۰ تا ۵۹ باشد.');
        return;
      }

      const [sH, sM] = normStart.split(':').map(Number);
      const [eH, eM] = normEnd.split(':').map(Number);

      if (eH * 60 + eM <= sH * 60 + sM) {
        this.formError.set('ساعت پایان باید بعد از ساعت شروع باشد.');
        return;
      }
    }

    if (this.form.invalid) {
      this.formError.set('اطلاعات وارد شده معتبر نمی‌باشد.');
      return;
    }

    this.isSubmitting.set(true);

    const formVal = this.form.value;
    const gregStartDate = type === 'daily' ? this.toGregorian(formVal.startDate) : this.toGregorian(formVal.date);
    const effectiveEndDate = type === 'daily' ? (formVal.endDate || formVal.startDate) : formVal.date;
    const gregEndDate = this.toGregorian(effectiveEndDate);

    const normalizedStartTime = type === 'hourly' && formVal.startTime ? normalizeTimeValue(formVal.startTime) : null;
    const normalizedEndTime = type === 'hourly' && formVal.endTime ? normalizeTimeValue(formVal.endTime) : null;

    const apiDto: CreateLeaveRequestApiDto = {
      leaveType: type === 'daily' ? 2 : 1,
      leaveCategoryId: formVal.leaveCategoryId,
      startDate: gregStartDate,
      endDate: gregEndDate,
      startTime: normalizedStartTime,
      endTime: normalizedEndTime,
      reason: formVal.reason?.trim() ? formVal.reason.trim() : null,
    };

    this.leaveRequestService.createLeaveRequest(apiDto).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.triggerToast('درخواست مرخصی با موفقیت ثبت شد.', 'success');
        setTimeout(() => {
          this.router.navigate(['/employee/leave-requests']);
        }, 1200);
      },
      error: (err: any) => {
        this.isSubmitting.set(false);
        this.handleApiError(err);
      },
    });
  }

  private validateLeaveDate(gregDate: string | null | undefined, label: string): string | null {
    if (!gregDate) {
      return `لطفاً ${label} را وارد کنید.`;
    }

    const trimmed = String(gregDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return `فرمت ${label} معتبر نمی‌باشد.`;
    }

    const selected = new Date(trimmed + 'T00:00:00');
    if (isNaN(selected.getTime())) {
      return `فرمت ${label} معتبر نمی‌باشد.`;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (selected < today) {
      return 'امکان ثبت مرخصی برای تاریخ‌های گذشته وجود ندارد.';
    }

    let jalaliYear = NaN;
    try {
      const jalaliStr = this.persianDateService.toJalaliString(trimmed, 'ascii', 'YYYY-MM-DD');
      const firstPart = String(jalaliStr || '').split('/')[0] || String(jalaliStr || '').split('-')[0];
      jalaliYear = parseInt(firstPart, 10);
    } catch {
      jalaliYear = NaN;
    }

    const currentYear = this.getCurrentJalaliYear();
    if (!isNaN(jalaliYear) && !isNaN(currentYear) && jalaliYear !== currentYear) {
      return 'امکان ثبت مرخصی خارج از سال جاری وجود ندارد.';
    }

    return null;
  }

  private getCurrentJalaliYear(): number {
    const today = new Date();
    const g = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    try {
      const jalaliStr = this.persianDateService.toJalaliString(g, 'ascii', 'YYYY-MM-DD');
      const firstPart = String(jalaliStr || '').split('/')[0] || String(jalaliStr || '').split('-')[0];
      const year = parseInt(firstPart, 10);
      if (!isNaN(year)) {
        return year;
      }
    } catch {
      // fall through
    }
    return today.getFullYear();
  }

  private toGregorian(dateVal: string | null | undefined): string {
    if (!dateVal) return '';
    const trimmed = dateVal.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const year = parseInt(trimmed.substring(0, 4), 10);
      if (year >= 1900 && year <= 2100) {
        return trimmed;
      }
    }
    return this.persianDateService.toGregorianString(trimmed) || trimmed;
  }

  private triggerToast(message: string, tone: ToastTone) {
    this.toastMessage.set(message);
    this.toastTone.set(tone);
    this.showToast.set(true);
    setTimeout(() => this.showToast.set(false), 3000);
  }

  private handleApiError(err: any): void {
    let generalMessage = 'ثبت درخواست انجام نشد. لطفاً دوباره تلاش کنید.';

    if (err?.status === 0) {
      generalMessage = 'عدم برقراری ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی کنید.';
      this.formError.set(generalMessage);
      return;
    }

    if (err?.status === 401) {
      generalMessage = 'شما وارد سیستم نشده‌اید. لطفاً مجدداً وارد شوید.';
      this.formError.set(generalMessage);
      return;
    }

    if (err?.status === 403) {
      generalMessage = 'شما دسترسی لازم برای ثبت این درخواست را ندارید.';
      this.formError.set(generalMessage);
      return;
    }

    if (err?.status === 409) {
      generalMessage = 'برای تاریخ انتخاب‌شده، درخواست مرخصی دیگری ثبت شده است.';
      this.conflictError.set(generalMessage);
      this.formError.set(generalMessage);
      return;
    }

    if (err?.status === 500) {
      generalMessage = 'خطای داخلی سرور رخ داده است. لطفاً بعداً تلاش کنید.';
      this.formError.set(generalMessage);
      return;
    }

    let hasMappedFieldError = false;

    // Handle ASP.NET Core ProblemDetails errors object
    if (err?.error?.errors && typeof err.error.errors === 'object') {
      const errorsObj = err.error.errors;
      for (const fieldKey of Object.keys(errorsObj)) {
        const rawFieldName = fieldKey.charAt(0).toLowerCase() + fieldKey.slice(1);
        const controlName = this.mapFieldKeyToControlName(rawFieldName);
        const rawErrorsArray = errorsObj[fieldKey];
        const rawErrorMsg = Array.isArray(rawErrorsArray) && rawErrorsArray.length > 0 ? rawErrorsArray[0] : '';

        const persianFieldError = this.translateServerErrorToPersian(rawFieldName, rawErrorMsg);

        if (controlName && this.form.get(controlName)) {
          this.form.get(controlName)?.setErrors({ serverError: persianFieldError });
          this.form.get(controlName)?.markAsTouched();
          hasMappedFieldError = true;
        }
      }
    }

    if (!hasMappedFieldError) {
      if (typeof err?.error === 'string') {
        generalMessage = this.translateServerErrorToPersian('', err.error);
      } else if (err?.error?.detail) {
        generalMessage = this.translateServerErrorToPersian('', err.error.detail);
      } else if (err?.error?.message) {
        generalMessage = this.translateServerErrorToPersian('', err.error.message);
      } else if (err?.error?.title) {
        generalMessage = this.translateServerErrorToPersian('', err.error.title);
      }
      this.formError.set(generalMessage);
    } else {
      const fieldNotice = 'لطفاً خطاهای مشخص‌شده در فرم را بررسی و اصلاح فرمایید.';
      this.formError.set(fieldNotice);
    }
  }

  private mapFieldKeyToControlName(key: string): string | null {
    const type = this.selectedLeaveType();
    switch (key.toLowerCase()) {
      case 'leavecategoryid':
        return 'leaveCategoryId';
      case 'startdate':
        return type === 'daily' ? 'startDate' : 'date';
      case 'enddate':
        return type === 'daily' ? 'endDate' : 'date';
      case 'starttime':
        return 'startTime';
      case 'endtime':
        return 'endTime';
      case 'reason':
        return 'reason';
      default:
        return null;
    }
  }

  private translateServerErrorToPersian(field: string, msg: string): string {
    if (!msg) return 'مقدار وارد شده معتبر نمی‌باشد.';

    const lowerMsg = msg.toLowerCase();

    if (lowerMsg.includes('could not be converted to system.dateonly') || lowerMsg.includes('invalid date')) {
      return 'فرمت تاریخ وارد شده معتبر نمی‌باشد.';
    }
    if (lowerMsg.includes('required') || lowerMsg.includes('is mandatory')) {
      return 'ورود این فیلد الزامی است.';
    }
    if (lowerMsg.includes('insufficient balance') || lowerMsg.includes('balance')) {
      return 'موجودی مرخصی شما برای این درخواست کافی نیست.';
    }
    if (lowerMsg.includes('overlap') || lowerMsg.includes('conflict') || lowerMsg.includes('duplicate')) {
      return 'برای تاریخ انتخاب‌شده، درخواست مرخصی دیگری ثبت شده است.';
    }

    if (/[\u0600-\u06FF]/.test(msg)) {
      return msg;
    }

    return 'مقدار وارد شده معتبر نمی‌باشد.';
  }
}
