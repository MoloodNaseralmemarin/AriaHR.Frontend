import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { resolveApiErrorMessage } from '../../../../core/http/api-error.util';
import { DeviceReplacementService } from '../../../employee/services/device-replacement.service';
import {
  DeviceReplacementRequestDto,
  DeviceReplacementRequestStatus,
} from '../../../employee/models/device-replacement.models';

@Component({
  selector: 'app-device-replacement-requests',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-base font-bold text-slate-800">درخواست‌های تغییر دستگاه</h2>
          <p class="mt-1 text-xs text-slate-500">بررسی و تأیید درخواست‌های کارمندان</p>
        </div>
        <button
          type="button"
          (click)="load()"
          class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          به‌روزرسانی
        </button>
      </div>

      @if (loading()) {
        <p class="text-xs text-slate-500">در حال بارگذاری...</p>
      }

      @if (!loading() && requests().length === 0) {
        <p class="text-xs text-slate-500">درخواستی یافت نشد.</p>
      }

      <div class="space-y-3">
        @for (r of requests(); track r.id) {
          <div class="rounded-xl border border-slate-200 p-3 text-xs text-slate-600 space-y-2">
            <p><span class="font-medium">شناسه کارمند:</span> <bdi dir="ltr">{{ r.employeeId }}</bdi></p>
            <p><span class="font-medium">دلیل:</span> {{ r.replacementReason }}</p>
            <p><span class="font-medium">تاریخ ثبت:</span> {{ r.createdAtUtc }}</p>
            <p><span class="font-medium">وضعیت:</span> {{ statusLabel(r.status) }}</p>
            @if (r.rejectionReason) {
              <p><span class="font-medium">دلیل رد:</span> {{ r.rejectionReason }}</p>
            }

            @if (r.status === 'Pending') {
              <div class="flex flex-wrap gap-2">
                <button
                  type="button"
                  (click)="approve(r)"
                  [disabled]="processingId() === r.id"
                  class="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  تأیید
                </button>
                <button
                  type="button"
                  (click)="startReject(r)"
                  [disabled]="processingId() === r.id"
                  class="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  رد
                </button>
              </div>

              @if (rejectingId() === r.id) {
                <div class="space-y-2">
                  <input
                    type="text"
                    [(ngModel)]="rejectionReason"
                    placeholder="دلیل رد"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <div class="flex gap-2">
                    <button
                      type="button"
                      (click)="confirmReject(r)"
                      [disabled]="processingId() === r.id || !rejectionReason.trim()"
                      class="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      ثبت رد
                    </button>
                    <button
                      type="button"
                      (click)="cancelReject()"
                      class="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              }
            }
          </div>
        }
      </div>

      @if (errorMessage()) {
        <p class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {{ errorMessage() }}
        </p>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceReplacementRequestsComponent implements OnInit {
  private readonly replacementService = inject(DeviceReplacementService);
  private readonly authService = inject(AuthService);
  private readonly notifications = inject(NotificationService);

  readonly requests = signal<DeviceReplacementRequestDto[]>([]);
  readonly loading = signal(true);
  readonly processingId = signal<string | null>(null);
  readonly rejectingId = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  rejectionReason = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    // Only managers may view pending replacement requests.
    const role = this.authService.getUserRole();
    if (role !== 'CenterManager' && role !== 'SystemAdmin') {
      this.loading.set(false);
      this.errorMessage.set('شما دسترسی لازم برای مشاهده این درخواست‌ها را ندارید.');
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.replacementService.getPending().subscribe({
      next: (list) => {
        this.requests.set(list ?? []);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.errorMessage.set(resolveApiErrorMessage(error, 'بارگذاری درخواست‌ها انجام نشد.'));
      },
    });
  }

  approve(r: DeviceReplacementRequestDto): void {
    if (this.processingId()) {
      return;
    }
    const confirmed = window.confirm(
      'با تأیید این درخواست، دستگاه قبلی کارمند غیرفعال شده و دستگاه جدید جایگزین آن خواهد شد. آیا مطمئن هستید؟',
    );
    if (!confirmed) {
      return;
    }
    this.processingId.set(r.id);
    this.errorMessage.set(null);
    this.replacementService.approve(r.id, r.newDeviceId).subscribe({
      next: (updated) => {
        this.requests.set(this.requests().map((item) => (item.id === r.id ? updated : item)));
        this.processingId.set(null);
        this.notifications.showSuccess('درخواست تأیید شد.');
      },
      error: (error) => {
        this.processingId.set(null);
        this.errorMessage.set(resolveApiErrorMessage(error, 'تأیید درخواست انجام نشد.'));
      },
    });
  }

  startReject(r: DeviceReplacementRequestDto): void {
    this.rejectingId.set(r.id);
    this.rejectionReason = '';
  }

  cancelReject(): void {
    this.rejectingId.set(null);
    this.rejectionReason = '';
  }

  confirmReject(r: DeviceReplacementRequestDto): void {
    if (this.processingId() || !this.rejectionReason.trim()) {
      return;
    }
    this.processingId.set(r.id);
    this.errorMessage.set(null);
    this.replacementService.reject(r.id, this.rejectionReason.trim()).subscribe({
      next: (updated) => {
        this.requests.set(this.requests().map((item) => (item.id === r.id ? updated : item)));
        this.processingId.set(null);
        this.rejectingId.set(null);
        this.rejectionReason = '';
        this.notifications.showSuccess('درخواست رد شد.');
      },
      error: (error) => {
        this.processingId.set(null);
        this.errorMessage.set(resolveApiErrorMessage(error, 'رد درخواست انجام نشد.'));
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
}