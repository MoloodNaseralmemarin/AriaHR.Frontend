import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { AttendanceService } from '../../services/attendance.service';
import { AttendanceRecordDto } from '../../models/employee-attendance.models';
import {
  AttendanceCorrectionRequestDto,
  SubmitAttendanceCorrectionRequestDto,
} from '../../models/attendance-correction.models';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ToastComponent, ToastTone } from '../../../../shared/components/toast/toast.component';
import { JalaliDatePickerComponent } from '../../../../shared/components/jalali-date-picker/jalali-date-picker.component';
import { JalaliDateTimePickerComponent } from '../../../../shared/components/jalali-datetime-picker/jalali-datetime-picker.component';
import { JalaliPipe } from '../../../../shared/pipes/jalali.pipe';

@Component({
  selector: 'app-employee-correction-requests',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, EmptyStateComponent, ToastComponent, JalaliPipe, JalaliDatePickerComponent, JalaliDateTimePickerComponent],
  template: `
    <div class="space-y-6">
      <app-toast [message]="toastMessage()" [tone]="toastTone()"></app-toast>

      <div class="flex items-center justify-between gap-3">
        <h1 class="text-lg font-bold text-slate-900">درخواست‌های اصلاح حضور</h1>
        <button type="button" (click)="showForm.set(!showForm())" class="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700">
          {{ showForm() ? 'بستن فرم' : 'ثبت درخواست جدید' }}
        </button>
      </div>

      @if (showForm()) {
        <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">نوع اصلاح</label>
              <select formControlName="correctionType" class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <option value="MissingCheckIn">ثبت ورود نشده</option>
                <option value="MissingCheckOut">ثبت خروج نشده</option>
                <option value="MissingBoth">هر دو ثبت نشده</option>
                <option value="IncorrectTimestamp">زمان اشتباه</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">تاریخ حضور</label>
              <app-jalali-date-picker formControlName="attendanceDate"></app-jalali-date-picker>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">زمان ورود درخواستی</label>
              <app-jalali-datetime-picker formControlName="requestedCheckIn"></app-jalali-datetime-picker>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">زمان خروج درخواستی</label>
              <app-jalali-datetime-picker formControlName="requestedCheckOut"></app-jalali-datetime-picker>
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-slate-700">علت (الزامی)</label>
            <textarea formControlName="reason" rows="3" class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"></textarea>
          </div>
          @if (formError()) {
            <p class="text-xs text-rose-600">{{ formError() }}</p>
          }
          <button type="submit" [disabled]="isSubmitting()" class="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
            @if (isSubmitting()) { در حال ارسال... } @else { ارسال درخواست }
          </button>
        </form>
      }

      <div>
        <h2 class="mb-3 text-sm font-bold text-slate-800">درخواست‌های من</h2>
        @if (isLoading()) {
          <div class="h-24 animate-pulse rounded-2xl bg-slate-200"></div>
        } @else if (requests().length === 0) {
          <app-empty-state title="درخواستی ثبت نشده" description="تاکنون درخواست اصلاح حضوری ثبت نکرده‌اید."></app-empty-state>
        } @else {
          <div class="space-y-3">
            @for (req of requests(); track req.id) {
              <div class="rounded-2xl border border-slate-200 bg-white p-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p class="text-sm font-bold text-slate-900">{{ req.correctionType }}</p>
                    <p class="text-xs text-slate-500">تاریخ حضور: <bdi dir="ltr">{{ req.attendanceDate }}</bdi></p>
                  </div>
                  <span class="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700">{{ req.status }}</span>
                </div>
                <p class="mt-2 text-xs text-slate-600">{{ req.reason }}</p>
                @if (req.rejectionReason) {
                  <p class="mt-1 text-xs text-rose-600">علت رد: {{ req.rejectionReason }}</p>
                }
                <p class="mt-2 text-[11px] text-slate-400">ثبت شده: <bdi dir="ltr">{{ req.submittedAtUtc | jalali }}</bdi></p>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeCorrectionRequestsComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly fb = inject(FormBuilder);

  readonly showForm = signal(false);
  readonly isLoading = signal(true);
  readonly isSubmitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly requests = signal<AttendanceCorrectionRequestDto[]>([]);
  readonly records = signal<AttendanceRecordDto[]>([]);
  readonly currentRecord = signal<AttendanceRecordDto | null>(null);

  readonly toastMessage = signal('');
  readonly toastTone = signal<ToastTone>('success');

  readonly form: FormGroup = this.fb.group({
    correctionType: ['MissingCheckIn', Validators.required],
    attendanceDate: ['', Validators.required],
    requestedCheckIn: [''],
    requestedCheckOut: [''],
    reason: ['', Validators.required],
  });

  ngOnInit(): void {
    this.loadRequests();
    this.loadAttendance();
  }

  loadAttendance(): void {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 14);
    this.attendanceService.getMyAttendanceHistory({ startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }).subscribe({
      next: (res) => this.records.set(res ?? []),
      error: () => this.records.set([]),
    });
    this.attendanceService.getCurrentAttendance().subscribe({
      next: (r) => this.currentRecord.set(r),
      error: () => this.currentRecord.set(null),
    });
  }

  loadRequests(): void {
    this.isLoading.set(true);
    this.attendanceService.getMyCorrectionRequests().subscribe({
      next: (res) => {
        this.requests.set(res ?? []);
        this.isLoading.set(false);
      },
      error: () => {
        this.requests.set([]);
        this.isLoading.set(false);
      },
    });
  }

  submit(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.formError.set('لطفاً فیلدهای الزامی را تکمیل کنید.');
      return;
    }
    this.isSubmitting.set(true);
    this.formError.set(null);

    const v = this.form.value;
    const employeeId = this.currentRecord()?.employeeId || this.records()[0]?.employeeId || '';
    const dto: SubmitAttendanceCorrectionRequestDto = {
      employeeId,
      attendanceDate: v.attendanceDate,
      correctionType: v.correctionType,
      requestedCheckInTimeUtc: v.requestedCheckIn ? new Date(v.requestedCheckIn).toISOString() : null,
      requestedCheckOutTimeUtc: v.requestedCheckOut ? new Date(v.requestedCheckOut).toISOString() : null,
      reason: v.reason.trim(),
    };

    this.attendanceService.submitCorrectionRequest(dto).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.toastMessage.set('درخواست با موفقیت ثبت شد.');
        this.toastTone.set('success');
        this.showForm.set(false);
        this.form.reset({ correctionType: 'MissingCheckIn' });
        this.loadRequests();
      },
      error: (err) => {
        this.isSubmitting.set(false);
        const msg = err?.error?.detail || err?.error?.title || 'ثبت درخواست انجام نشد.';
        this.formError.set(msg);
        this.toastMessage.set(msg);
        this.toastTone.set('error');
      },
    });
  }
}
