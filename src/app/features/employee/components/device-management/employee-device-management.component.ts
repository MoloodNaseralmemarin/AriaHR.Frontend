import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { DeviceReplacementService } from '../../services/device-replacement.service';
import {
  DeviceReplacementRequestDto,
  DeviceReplacementRequestStatus,
} from '../../models/device-replacement.models';

const REQUEST_STORAGE_PREFIX = 'aria_hr_device_replacement_request_';

@Component({
  selector: 'app-employee-device-management',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 class="text-base font-bold text-slate-800">مدیریت دستگاه</h2>
        <p class="mt-1 text-xs text-slate-500">وضعیت دستگاه ثبت‌شده و درخواست تغییر دستگاه</p>
      </div>
      <div class="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
        <p><span class="font-medium">شناسه دستگاه فعلی:</span> <bdi dir="ltr">{{ deviceId() }}</bdi></p>
        <p><span class="font-medium">وضعیت:</span> {{ deviceStatus() }}</p>
      </div>
      @if (request(); as r) {
        <div class="rounded-xl border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
          <p><span class="font-medium">وضعیت درخواست:</span> {{ statusLabel(r.status) }}</p>
          <p><span class="font-medium">تاریخ ثبت:</span> {{ r.createdAtUtc }}</p>
          @if (r.rejectionReason) {
            <p><span class="font-medium">دلیل رد:</span> {{ r.rejectionReason }}</p>
          }
          @if (r.status === 'Pending') {
            <p class="text-amber-700">درخواست تغییر دستگاه شما ارسال شده و منتظر تأیید مدیر مرکز است.</p>
            <button type="button" (click)="cancel()" [disabled]="submitting()" class="mt-2 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60">لغو درخواست</button>
          }
        </div>
      }
      @if (!request() || request()?.status === 'Rejected' || request()?.status === 'Cancelled') {
        <div class="space-y-3">
          <label class="block text-xs font-medium text-slate-500">
            دلیل تغییر دستگاه
            <select [(ngModel)]="reason" class="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="">انتخاب کنید</option>
              @for (item of reasons; track item) {
                <option [value]="item">{{ item }}</option>
              }
            </select>
          </label>
          <label class="block text-xs font-medium text-slate-500">
            توضیح تکمیلی (اختیاری)
            <textarea [(ngModel)]="explanation" rows="3" class="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"></textarea>
          </label>
          <button type="button" (click)="submit()" [disabled]="submitting() || !reason" class="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{{ submitting() ? 'در حال ارسال...' : 'ارسال درخواست تغییر دستگاه' }}</button>
        </div>
      }
      @if (errorMessage()) {
        <p class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{{ errorMessage() }}</p>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDeviceManagementComponent implements OnInit {
  private readonly flow = inject(TrustedDeviceFlowService);
  private readonly replacementService = inject(DeviceReplacementService);
  private readonly authService = inject(AuthService);
  private readonly notifications = inject(NotificationService);

  readonly reasons = [
    'خرابی گوشی قبلی',
    'خرید گوشی جدید',
    'مفقود شدن گوشی',
    'سایر موارد',
  ];

  readonly deviceId = signal<string>('ثبت نشده');
  readonly deviceStatus = signal<string>('نامشخص');
  readonly request = signal<DeviceReplacementRequestDto | null>(null);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  reason = '';
  explanation = '';

  ngOnInit(): void {
    const current = this.flow.device();
    if (current) {
      this.deviceId.set(current.deviceId);
      this.deviceStatus.set(this.deviceStatusLabel(current.status));
    } else {
      void this.flow.ensureDevice().then((d) => {
        if (d) {
          this.deviceId.set(d.deviceId);
          this.deviceStatus.set(this.deviceStatusLabel(d.status));
        }
      });
    }
    this.loadRequest();
  }

  private loadRequest(): void {
    const id = this.storedRequestId();
    if (!id) {
      return;
    }
    this.replacementService.getDetails(id).subscribe({
      next: (r) => this.request.set(r),
      error: () => this.request.set(null),
    });
  }

  submit(): void {
    if (this.submitting() || !this.reason) {
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set(null);
    const newDeviceId = this.deviceId();
    const payload = {
      newDeviceId: newDeviceId === 'ثبت نشده' ? '' : newDeviceId,
      replacementReason: this.explanation ? `${this.reason} - ${this.explanation}` : this.reason,
    };
    this.replacementService.submit(payload).subscribe({
      next: (r) => {
        this.request.set(r);
        this.storeRequestId(r.id);
        this.reason = '';
        this.explanation = '';
        this.submitting.set(false);
        this.notifications.showSuccess('درخواست تغییر دستگاه ارسال شد.');
      },
      error: (error) => {
        this.submitting.set(false);
        this.errorMessage.set(resolveApiErrorMessage(error, 'ارسال درخواست انجام نشد.'));
      },
    });
  }

  cancel(): void {
    const r = this.request();
    if (!r || this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.replacementService.cancel(r.id).subscribe({
      next: (updated) => {
        this.request.set(updated);
        this.submitting.set(false);
      },
      error: (error) => {
        this.submitting.set(false);
        this.errorMessage.set(resolveApiErrorMessage(error, 'لغو درخواست انجام نشد.'));
      },
    });
  }

  statusLabel(status: string | DeviceReplacementRequestStatus): string {
    switch (status) {
      case 'Pending':
        return 'در انتظار بررسی';
      case 'Approved':
        return 'تأیید شده';
      case 'Rejected':
        return 'رد شده';
      case 'Cancelled':
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  private deviceStatusLabel(status: string): string {
    switch (status) {
      case 'Active':
        return 'دستگاه فعلی ثبت و فعال است';
      case 'Pending':
        return 'در انتظار تأیید';
      case 'Revoked':
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  private storageKey(): string {
    const user = this.authService.userDetails() ?? this.authService.currentUser();
    const id = user?.id ?? 'default';
    return `${REQUEST_STORAGE_PREFIX}${id}`;
  }

  private storedRequestId(): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    return localStorage.getItem(this.storageKey());
  }

  private storeRequestId(id: string): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.storageKey(), id);
    }
  }
}
