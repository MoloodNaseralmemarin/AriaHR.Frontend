import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PersianDateService } from '../../../../core/services/persian-date.service';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { TrustedDeviceFlowService } from '../../services/trusted-device-flow.service';
import { DeviceReplacementService } from '../../services/device-replacement.service';
import {
  DeviceReplacementRequestDto,
  DeviceReplacementRequestStatus,
} from '../../models/device-replacement.models';

const REQUEST_STORAGE_PREFIX = 'aria_hr_device_replacement_requests_';

const REPLACEMENT_REASONS = [
  'گم شدن گوشی',
  'خرابی گوشی',
  'تعویض گوشی',
  'تعویض دستگاه کاری',
  'سایر موارد',
];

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
        @if (deviceRegisteredAt()) {
          <p><span class="font-medium">تاریخ ثبت:</span> {{ deviceRegisteredAt() }}</p>
        }
      </div>

      @if (loadingHistory()) {
        <p class="text-xs text-slate-500">در حال بارگذاری درخواست‌ها...</p>
      }

      @if (requests().length > 0) {
        <div class="space-y-3">
          <h3 class="text-sm font-bold text-slate-700">تاریخچه درخواست‌ها</h3>
          @for (r of requests(); track r.id) {
            <div class="rounded-xl border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
              <p><span class="font-medium">وضعیت درخواست:</span> {{ statusLabel(r.status) }}</p>
              <p><span class="font-medium">دلیل:</span> {{ r.replacementReason }}</p>
              <p><span class="font-medium">تاریخ ثبت:</span> {{ formatDate(r.createdAtUtc) }}</p>
              @if (r.approvedAtUtc) {
                <p><span class="font-medium">تاریخ تأیید:</span> {{ formatDate(r.approvedAtUtc) }}</p>
              }
              @if (r.rejectionReason) {
                <p><span class="font-medium">دلیل رد:</span> {{ r.rejectionReason }}</p>
              }
              @if (isPendingStatus(r.status)) {
                <p class="text-amber-700">درخواست تغییر دستگاه شما ارسال شده و منتظر تأیید مدیر مرکز است. دستگاه جدید تا زمان تأیید قابل استفاده نیست و دستگاه قبلی همچنان معتبر است.</p>
                <button
                  type="button"
                  (click)="cancel(r)"
                  [disabled]="submitting()"
                  class="mt-2 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                >لغو درخواست</button>
              }
            </div>
          }
        </div>
      }

      @if (hasPending()) {
        <p class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
          شما یک درخواست در انتظار بررسی دارید. تا تعیین تکلیف آن نمی‌توانید درخواست جدیدی ثبت کنید.
        </p>
      } @else {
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
          <button
            type="button"
            (click)="submit()"
            [disabled]="submitting() || !reason || !hasActiveDevice()"
            class="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >{{ submitting() ? 'در حال ارسال...' : 'ارسال درخواست تغییر دستگاه' }}</button>
          @if (!hasActiveDevice()) {
            <p class="text-[11px] text-rose-600">برای ثبت درخواست باید یک دستگاه ثبت‌شده فعال داشته باشید.</p>
          }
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
  private readonly persianDate = inject(PersianDateService);

  readonly reasons = REPLACEMENT_REASONS;

  readonly deviceId = signal<string>('ثبت نشده');
  readonly deviceStatus = signal<string>('نامشخص');
  readonly deviceRegisteredAt = signal<string>('');
  readonly requests = signal<DeviceReplacementRequestDto[]>([]);
  readonly loadingHistory = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  reason = '';
  explanation = '';

  hasActiveDevice(): boolean {
    // A revoked local device must not count as active; the server remains the
    // authority for whether the device may register attendance.
    return this.flow.hasActiveDevice();
  }

  hasPending(): boolean {
    return this.requests().some((r) => this.isPendingStatus(r.status));
  }

  isPendingStatus(status: unknown): boolean {
    if (typeof status === 'number') return status === 0;
    return String(status).toLowerCase() === 'pending' || String(status) === '0';
  }

  ngOnInit(): void {
    const current = this.flow.device();
    if (current) {
      this.deviceId.set(current.deviceId);
      this.deviceStatus.set(this.deviceStatusLabel(current.status));
      this.deviceRegisteredAt.set(this.formatDate(current.createdAtUtc));
    } else {
      void this.flow.ensureDevice().then((d) => {
        if (d) {
          this.deviceId.set(d.deviceId);
          this.deviceStatus.set(this.deviceStatusLabel(d.status));
          this.deviceRegisteredAt.set(this.formatDate(d.createdAtUtc));
        }
      });
    }
    this.loadHistory();
  }

  private loadHistory(): void {
    const ids = this.storedRequestIds();
    if (ids.length === 0) return;
    this.loadingHistory.set(true);
    const results: DeviceReplacementRequestDto[] = [];
    let remaining = ids.length;
    ids.forEach((id) => {
      this.replacementService.getDetails(id).subscribe({
        next: (r) => {
          results.push(r);
          remaining -= 1;
          if (remaining <= 0) {
            results.sort((a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime());
            this.requests.set(results);
            this.loadingHistory.set(false);
          }
        },
        error: () => {
          remaining -= 1;
          if (remaining <= 0) {
            results.sort((a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime());
            this.requests.set(results);
            this.loadingHistory.set(false);
          }
        },
      });
    });
  }

  async submit(): Promise<void> {
    if (this.submitting() || !this.reason || this.hasPending()) return;
    if (this.reason === 'سایر موارد' && !this.explanation.trim()) {
      this.errorMessage.set('برای «سایر موارد» توضیح تکمیلی الزامی است.');
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set(null);
    const replacementReason = this.explanation.trim()
      ? `${this.reason} - ${this.explanation.trim()}`
      : this.reason;

    let current = this.flow.device();
    if (!current) {
      current = await this.flow.ensureDevice();
    }
    if (!current) {
      this.submitting.set(false);
      this.errorMessage.set('دستگاه جدید قابل ثبت نیست. صفحه را به‌روزرسانی کنید.');
      return;
    }

    const newDeviceId = current.deviceId;
    const identifierHash = await this.flow.keyService.hashIdentifier(newDeviceId);
    const payload = {
      newDeviceId,
      replacementReason,
      newDevicePublicKey: current.publicKeyPem,
      newDeviceKeyAlgorithm: current.keyAlgorithm,
      newDevicePublicKeyThumbprint: current.publicKeyThumbprint,
      newDeviceIdentifierHash: identifierHash,
      newDevicePlatform: current.platform,
      newDeviceName: current.deviceName,
    };
    this.replacementService.submit(payload).subscribe({
      next: (r) => {
        this.requests.set([r, ...this.requests()]);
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

  cancel(r: DeviceReplacementRequestDto): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.replacementService.cancel(r.id).subscribe({
      next: (updated) => {
        this.requests.set(this.requests().map((item) => (item.id === r.id ? updated : item)));
        this.submitting.set(false);
      },
      error: (error) => {
        this.submitting.set(false);
        this.errorMessage.set(resolveApiErrorMessage(error, 'لغو درخواست انجام نشد.'));
      },
    });
  }

  statusLabel(status: unknown): string {
    switch (status) {
      case 'Pending':
      case 0:
        return 'در انتظار تأیید مدیر مرکز';
      case 'Approved':
      case 1:
        return 'تأیید شده';
      case 'Rejected':
      case 2:
        return 'رد شده';
      case 'Cancelled':
      case 3:
        return 'لغو شده';
      default:
        return 'نامشخص';
    }
  }

  formatDate(value: string | null | undefined): string {
    return this.persianDate.toJalaliString(value, 'persian', 'YYYY-MM-DD') || (value ?? '');
  }

  private deviceStatusLabel(status: string): string {
    switch (status) {
      case 'Active':
        return 'ثبت‌شده در این مرورگر';
      case 'Pending':
        return 'در انتظار تأیید';
      case 'Revoked':
        return 'لغو شده';
      case 'Deactivated':
        return 'غیرفعال شده';
      default:
        return 'نامشخص';
    }
  }

  private storageKey(): string {
    const user = this.authService.userDetails() ?? this.authService.currentUser();
    const id = user?.id ?? 'default';
    return `${REQUEST_STORAGE_PREFIX}${id}`;
  }

  private storedRequestIds(): string[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private storeRequestId(id: string): void {
    if (typeof localStorage === 'undefined') return;
    const current = this.storedRequestIds();
    if (!current.includes(id)) {
      current.unshift(id);
      localStorage.setItem(this.storageKey(), JSON.stringify(current));
    }
  }
}
